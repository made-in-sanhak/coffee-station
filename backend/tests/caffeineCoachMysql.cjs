const { test } = require('node:test');
const assert = require('node:assert/strict');
const { once } = require('node:events');
const { randomBytes, randomUUID } = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = randomBytes(32).toString('hex');
delete process.env.ANTHROPIC_API_KEY;

test(
  'real MySQL coach settings, advice, chat history, constraints and account deletion',
  { skip: !process.env.COACH_TEST_DB },
  async () => {
    assert.match(process.env.DB_NAME || '', /^coffee_coach_test_\d+$/);
    const { pool } = require('../dist/config/db');
    let server;
    try {
      // 013은 두 번 적용해도 같아야 합니다(CREATE TABLE IF NOT EXISTS).
      for (const name of ['schema.sql', 'migrations/006_community_schema.sql', 'migrations/007_caffeine_intakes.sql',
        'migrations/013_caffeine_coach.sql', 'migrations/013_caffeine_coach.sql',
        'migrations/011_commerce.sql','migrations/014_receipt_coupons.sql','migrations/015_service_completion.sql','migrations/018_review_deletion.sql']) {
        const sql = fs.readFileSync(path.join(__dirname, '../sql', name), 'utf8');
        for (const statement of sql.replace(/^\s*--.*$/gm, '').split(';').filter(s => s.trim())) await pool.query(statement);
      }
      const { userStore } = require('../dist/modules/auth/userStore');
      const { newRefreshToken, signAccessToken } = require('../dist/modules/auth/tokens');
      const users = [];
      for (const name of ['coach-alice', 'coach-bob']) {
        const u = await userStore.upsertKakaoUser({ kakaoId: name + '-' + randomBytes(4).toString('hex'), nickname: name, profileImageUrl: null });
        const r = newRefreshToken(), sessionId = randomUUID();
        await userStore.saveRefreshToken(u.id, r.hash, r.expiresAt, sessionId);
        users.push({ id: u.id, token: signAccessToken({ userId: u.id, role: u.role, sessionId }) });
      }
      const [alice, bob] = users;
      server = require('../dist/app').app.listen(0, '127.0.0.1');
      await once(server, 'listening');
      const call = async (route, method = 'GET', body, user = alice) => {
        const r = await fetch(`http://127.0.0.1:${server.address().port}/api/caffeine${route}`, {
          method,
          headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + user.token },
          ...(body ? { body: JSON.stringify(body) } : {}),
        });
        return { status: r.status, ...(await r.json()) };
      };

      // 설정: 행이 없으면 기본값, 부분 변경은 합쳐지고 TIME은 HH:MM으로 돌아옵니다.
      assert.deepEqual((await call('/coach/settings')).data, {
        dailyLimitMg: 400, remainingAlert: true, lateAlert: true, lateAlertTime: '17:00', logHelper: false,
        weeklyReport: true, quietStart: '22:00', quietEnd: '08:00', maxAlertsPerDay: 3,
      });
      assert.equal((await call('/coach/settings', 'PATCH', { dailyLimitMg: 300, quietStart: '23:30' })).status, 200);
      // 동시에 다른 필드를 바꿔도 둘 다 남아야 합니다(사용자 행 잠금).
      const results = await Promise.all([
        call('/coach/settings', 'PATCH', { logHelper: true }),
        call('/coach/settings', 'PATCH', { weeklyReport: false }),
      ]);
      assert.deepEqual(results.map(r => r.status), [200, 200]);
      const saved = (await call('/coach/settings')).data;
      assert.equal(saved.dailyLimitMg, 300);
      assert.equal(saved.quietStart, '23:30');
      assert.equal(saved.logHelper, true);
      assert.equal(saved.weeklyReport, false);
      assert.equal((await call('/coach/settings', 'GET', undefined, bob)).data.dailyLimitMg, 400);
      // 이후 알림 판단이 테스트를 돌리는 시각(방해 금지 시간)에 따라 달라지지 않게 끕니다.
      for (const user of [alice, bob]) {
        assert.equal((await call('/coach/settings', 'PATCH', { quietStart: '00:00', quietEnd: '00:00' }, user)).status, 200);
      }

      // 조언: 실제 섭취 기록 API로 저장한 기록을 오늘 합계로 읽습니다(몇 초 전 기록이라 자정에도 같은 날).
      const at = seconds => new Date(Date.now() - seconds * 1000).toISOString();
      const batch = await call('/intakes/batch', 'POST', {
        idempotencyKey: 'coach-' + randomUUID(),
        items: [
          { source: 'manual', menuName: '아메리카노', quantity: 1, consumedAt: at(3), labelCaffeineMg: 150 },
          { source: 'manual', menuName: '라떼', quantity: 1, consumedAt: at(2), labelCaffeineMg: 100 },
          { source: 'manual', menuName: '편의점 커피', quantity: 1, consumedAt: at(1) },
        ],
      });
      assert.equal(batch.status, 200, batch.message);
      const advice = (await call('/coach/advice')).data;
      assert.deepEqual(
        { todayMg: advice.todayMg, limitMg: advice.limitMg, remainingMg: advice.remainingMg, unknownCount: advice.unknownCount },
        { todayMg: 250, limitMg: 300, remainingMg: 50, unknownCount: 1 },
      );
      assert.equal((await call('/coach/advice', 'GET', undefined, bob)).data.todayMg, 0);

      // 대화: AI 키가 없으면 규칙과 템플릿으로 답하고 대화를 저장합니다.
      const today = (await call('/coach/chat', 'POST', { message: '오늘 기록 보기' })).data;
      assert.equal(today.intent, 'TODAY_LOG');
      assert.equal(today.model, null);
      assert.match(today.reply, /오늘 3건, 합계 250mg/);
      // 모의 카탈로그에서는 메뉴 후보 대신 안내 문구를 주고 대화는 성공합니다.
      const more = (await call('/coach/chat', 'POST', { message: '한 잔 더 마셔도 돼?' })).data;
      assert.equal(more.intent, 'CAN_DRINK_MORE');
      assert.deepEqual(more.menus.recommended, []);
      assert.match(more.menus.notice, /메뉴 후보/);
      const history = (await call('/coach/messages')).data;
      assert.deepEqual(history.map(m => m.role), ['USER', 'COACH', 'USER', 'COACH']);
      assert.equal(history[0].content, '오늘 기록 보기');
      assert.equal(history[1].context.remainingMg, 50);
      assert.ok(Math.abs(Date.parse(history[0].createdAt) - Date.now()) < 5 * 60_000);
      assert.equal(history[0].createdAt, today.createdAt);
      assert.deepEqual((await call('/coach/messages', 'GET', undefined, bob)).data, []);

      // 주간 리포트: 지난주 기록으로 통계를 계산해 저장하고, 다시 읽어도 새로 만들지 않습니다.
      const { lastWeekStart } = require('../dist/modules/caffeineCoach/report');
      const lastMonday = lastWeekStart(new Date());
      const tuesday = new Date(Date.parse(lastMonday + 'T00:00:00Z') + 86400000).toISOString().slice(0, 10);
      assert.equal((await call('/intakes/batch', 'POST', { idempotencyKey: 'coach-' + randomUUID(), items: [
        { source: 'manual', menuName: '콜드브루', quantity: 2, consumedAt: tuesday + 'T15:00:00+09:00', labelCaffeineMg: 200 },
      ] })).status, 200);
      const report = (await call('/coach/reports/weekly')).data;
      assert.equal(report.stats.periodStart, lastMonday);
      assert.equal(report.stats.recordedDays, 1);
      assert.equal(report.stats.averageMg, 400);
      assert.equal(report.stats.overLimitDays, 1);
      assert.equal(report.stats.peakHour, 15);
      assert.equal(report.model, null);
      assert.match(report.summaryText, /1일 기록했고 하루 평균 400mg이에요\. 기준 300mg을 넘은 날은 1일/);
      const again = (await call('/coach/reports/weekly')).data;
      assert.equal(again.generatedAt, report.generatedAt);
      const [[{ count }]] = await pool.query("SELECT COUNT(*) AS count FROM caffeine_reports WHERE user_id = ?", [alice.id]);
      assert.equal(Number(count), 1);
      assert.equal((await call('/coach/reports/weekly', 'GET', undefined, bob)).data.stats.recordedDays, 0);

      // 월간 카페인 보기: 오늘 기록 3건(250mg, 미확인 1건)이 이번 달 오늘 칸에 모이고, 기준은 내 설정(300mg)입니다.
      const thisMonth = new Date(Date.now() + 9 * 3600_000).toISOString().slice(0, 7);
      const monthly = (await call(`/monthly?month=${thisMonth}`)).data;
      assert.equal(monthly.limitMg, 300);
      const todayCell = monthly.days.find(day => day.date === advice.date);
      assert.deepEqual({ total: todayCell.totalMg, unknown: todayCell.unknownCount, count: todayCell.items.length },
        { total: 250, unknown: 1, count: 3 });
      assert.deepEqual(todayCell.items.map(item => item.menuName), ['아메리카노', '라떼', '편의점 커피']);
      assert.equal(monthly.stats.periodType, 'MONTH');
      // 리포트 화면의 코치 분석은 서버 통계와 같은 숫자로 시작합니다(앞 단계의 지난주 400mg 기록이 이번 달이면 초과 1일).
      assert.equal(monthly.analysis[0].title, monthly.stats.overLimitDays
        ? `기준 300mg을 넘은 날이 ${monthly.stats.overLimitDays}일이에요` : '기준 300mg을 넘은 날이 없어요');
      assert.ok(monthly.analysis.some(line => line.kind === 'UNKNOWN'));
      assert.deepEqual((await call(`/monthly?month=${thisMonth}`, 'GET', undefined, bob)).data.days, []);
      assert.equal((await call('/monthly?month=2026-13')).status, 400);

      // 앱 안 알림: 기록 직후 서버가 판단한 결과(250/300mg = 83%)가 알림 목록에 쌓입니다.
      const inbox = async (route = '', method = 'GET', user = alice) => {
        const r = await fetch(`http://127.0.0.1:${server.address().port}/api/notifications${route}`, {
          method, headers: { Authorization: 'Bearer ' + user.token },
        });
        return { status: r.status, ...(await r.json()) };
      };
      const lateNow = new Date(Date.now() + 9 * 3600_000).getUTCHours() >= 17;
      let list = (await inbox()).data;
      const limit = list.items.find(item => item.type === 'CAFFEINE_LIMIT');
      assert.deepEqual({ title: limit.title, body: limit.body, readAt: limit.readAt, muted: limit.muted },
        { title: '오늘 기준의 80%를 넘었어요', body: '지금까지 250mg, 기준 300mg까지 50mg 남았어요.', readAt: null, muted: false });
      assert.equal(list.items.some(item => item.type === 'CAFFEINE_LATE'), lateNow);
      assert.equal(list.unreadCount, list.items.length);
      assert.deepEqual((await inbox('', 'GET', bob)).data, { items: [], unreadCount: 0 });
      // 읽음, 남의 알림은 404, 잘못된 번호는 400
      assert.equal((await inbox(`/${limit.id}/read`, 'POST')).status, 200);
      list = (await inbox()).data;
      assert.ok(list.items.find(item => item.id === limit.id).readAt);
      assert.equal(list.unreadCount, list.items.length - 1);
      assert.equal((await inbox(`/${limit.id}/read`, 'POST', bob)).status, 404);
      assert.equal((await inbox('/abc/read', 'POST')).status, 400);
      // 그만 받기: 코치 설정의 해당 알림이 꺼지고, 설정에서 다시 켜면 풀립니다.
      assert.deepEqual((await inbox(`/${limit.id}/mute`, 'POST')).data, { type: 'CAFFEINE_LIMIT', setting: 'remainingAlert' });
      assert.equal((await call('/coach/settings')).data.remainingAlert, false);
      assert.equal((await inbox()).data.items.find(item => item.id === limit.id).muted, true);
      await call('/coach/settings', 'PATCH', { remainingAlert: true });
      assert.equal((await inbox()).data.items.find(item => item.id === limit.id).muted, false);
      // 닫기: 목록에서 빠집니다.
      assert.equal((await inbox(`/${limit.id}/dismiss`, 'POST')).status, 200);
      assert.equal((await inbox()).data.items.some(item => item.id === limit.id), false);

      // 시각을 고정한 판단·저장: 월요일 17:30, 330/400mg + 17:20 기록 → 기준 알림과 늦은 시간 알림 한 번씩
      const { runAlerts } = require('../dist/modules/caffeineCoach/alerts');
      const record = (mg, at) => call('/intakes/batch', 'POST', { idempotencyKey: 'coach-' + randomUUID(),
        items: [{ source: 'manual', menuName: '아메리카노', quantity: 1, consumedAt: at, labelCaffeineMg: mg }] }, bob);
      await record(180, '2026-12-07T09:00:00+09:00');
      await record(150, '2026-12-07T17:20:00+09:00');
      const monday = new Date('2026-12-07T17:30:00+09:00');
      const first = await runAlerts(bob.id, monday, { kind: 'INTAKE', consumedAt: '2026-12-07T17:20:00+09:00' });
      assert.deepEqual(first.map(item => [item.type, item.title]), [
        ['CAFFEINE_LIMIT', '오늘 기준의 80%를 넘었어요'], ['CAFFEINE_LATE', '오후 5시 이후 카페인이에요']]);
      assert.deepEqual(await runAlerts(bob.id, monday, { kind: 'INTAKE', consumedAt: '2026-12-07T17:20:00+09:00' }), []);
      // 서버 두 대가 동시에 판단해도 알림은 하나만 만들어집니다.
      await record(350, '2026-12-09T10:00:00+09:00');
      const wednesday = new Date('2026-12-09T10:05:00+09:00');
      const both = await Promise.all([1, 2].map(() => runAlerts(bob.id, wednesday, { kind: 'INTAKE', consumedAt: '2026-12-09T10:00:00+09:00' })));
      assert.equal(both.flat().length, 1);
      const [[{ bobCount }]] = await pool.query('SELECT COUNT(*) AS bobCount FROM notifications WHERE user_id = ?', [bob.id]);
      assert.equal(Number(bobCount), 3);
      // 리뷰: 하루 최대 1건일 때, 서로 다른 키(주간 리포트·늦은 시간)를 동시에 판단해도 1건만 만들어집니다.
      // 월요일 09:00에 스케줄 판단과 08:00 이후 기록 판단이 함께 들어오는 경우입니다.
      assert.equal((await call('/coach/settings', 'PATCH', { maxAlertsPerDay: 1, lateAlertTime: '08:00' }, bob)).status, 200);
      await record(50, '2026-12-14T09:00:00+09:00');
      const nextMonday = new Date('2026-12-14T09:00:00+09:00');
      const raced = await Promise.all([
        runAlerts(bob.id, nextMonday, { kind: 'SCHEDULE' }),
        runAlerts(bob.id, nextMonday, { kind: 'INTAKE', consumedAt: '2026-12-14T09:00:00+09:00' }),
      ]);
      assert.equal(raced.flat().length, 1);
      const [[{ racedCount }]] = await pool.query(
        "SELECT COUNT(*) AS racedCount FROM notifications WHERE user_id = ? AND dedupe_key IN ('REPORT:W:2026-12-14', 'LATE:2026-12-14')", [bob.id]);
      assert.equal(Number(racedCount), 1);

      // 리뷰 P1: 연결 풀(10개)보다 많은 12명이 동시에 기록해도, 트랜잭션 연결을 돌려준 뒤 코치가 판단하므로 모두 응답합니다.
      const crowd = [];
      for (let i = 0; i < 12; i++) {
        const u = await userStore.upsertKakaoUser({ kakaoId: 'crowd-' + i + '-' + randomBytes(3).toString('hex'), nickname: 'crowd' + i, profileImageUrl: null });
        const r = newRefreshToken(), sessionId = randomUUID();
        await userStore.saveRefreshToken(u.id, r.hash, r.expiresAt, sessionId);
        crowd.push({ id: u.id, token: signAccessToken({ userId: u.id, role: u.role, sessionId }) });
      }
      const started = Date.now();
      const saves = Promise.all(crowd.map(user => call('/intakes/batch', 'POST', { idempotencyKey: 'crowd-' + randomUUID(),
        items: [{ source: 'manual', menuName: '아메리카노', quantity: 1, consumedAt: new Date().toISOString(), labelCaffeineMg: 350 }] }, user)));
      const crowdResults = await Promise.race([saves, new Promise((_, reject) => setTimeout(() => reject(new Error('동시 저장이 15초 안에 끝나지 않음')), 15_000))]);
      assert.deepEqual(crowdResults.map(r => r.status), Array(12).fill(200));
      assert.ok(Date.now() - started < 15_000);
      // 각자 350/400mg(87%)이라 기준 알림이 하나씩 만들어집니다(방해 금지 시간이면 0개).
      const [[{ crowdAlerts }]] = await pool.query(
        `SELECT COUNT(*) AS crowdAlerts FROM notifications WHERE type = 'CAFFEINE_LIMIT' AND user_id IN (${crowd.map(() => '?').join(',')})`,
        crowd.map(user => user.id));
      const kstMinutes = (new Date(Date.now() + 9 * 3600_000).getUTCHours()) * 60 + new Date().getUTCMinutes();
      const quiet = kstMinutes >= 22 * 60 || kstMinutes < 8 * 60;
      assert.equal(Number(crowdAlerts), quiet ? 0 : 12);

      // 리뷰: 소수 경곗값. 400 - 399.8 = 0.19999…로 넘어와도 실제 DB(DECIMAL(8,3))의 0.2mg 메뉴는 상한 안에 들어갑니다.
      const { env } = require('../dist/config/env');
      const { searchProducts } = require('../dist/modules/recommendations/productSearch');
      await pool.query("INSERT INTO cafes (cafe_id, name, address, latitude, longitude) VALUES (9001, '경계 카페', '주소', 37.6, 126.8)");
      await pool.query("INSERT INTO menus (menu_id, standard_name, category) VALUES (901, '보리차', 'TEA'), (902, '현미차', 'TEA')");
      await pool.query(`INSERT INTO menu_prices (price_id, cafe_id, menu_id, size, option_name, price, source, verified_at)
        VALUES (901, 9001, 901, 'Regular', 'ICE', 1000, 'DEMO', CURRENT_DATE), (902, 9001, 902, 'Regular', 'ICE', 1100, 'DEMO', CURRENT_DATE)`);
      await pool.query('INSERT INTO menu_option_caffeine (price_id, caffeine_mg, verified_at) VALUES (901, 0.2, CURRENT_DATE), (902, 0.201, CURRENT_DATE)');
      const catalogMode = env.catalogMode;
      env.catalogMode = 'mysql-seed';
      try {
        const bound = 400 - 399.8;
        assert.notEqual(bound, 0.2);
        const conditions = { maxPrice: null, purpose: null, tastes: [], knownCaffeineOnly: true };
        const ids = result => result.items.map(item => item.matchedMenu.id);
        assert.deepEqual(ids(await searchProducts(conditions, undefined, { maxMg: bound })), ['901']);
        assert.deepEqual(ids(await searchProducts(conditions, undefined, { overMg: bound })), ['902']);
      } finally {
        env.catalogMode = catalogMode;
      }

      // DB 제약: 기준은 200/300/400만, 발화자는 USER/COACH만, 리포트 기간은 사용자별로 하나
      await assert.rejects(pool.query('UPDATE caffeine_coach_settings SET daily_limit_mg = 250 WHERE user_id = ?', [alice.id]));
      await assert.rejects(pool.query("INSERT INTO caffeine_coach_messages (user_id, role, content) VALUES (?, 'BOT', 'x')", [alice.id]));
      await assert.rejects(pool.query("INSERT INTO caffeine_reports (user_id, period_type, period_start, stats) VALUES (?, 'WEEK', ?, '{}')", [alice.id, lastMonday]));
      // 알림 중복 방지: 같은 dedupe_key는 한 번만 들어갑니다(INSERT IGNORE의 affectedRows로 발송 여부 판단).
      const notify = () => pool.query("INSERT IGNORE INTO notifications (user_id, type, title, dedupe_key) VALUES (?, 'CAFFEINE_LIMIT', '알림', 'LIMIT:2026-12-07')", [alice.id]);
      assert.equal((await notify())[0].affectedRows, 1);
      assert.equal((await notify())[0].affectedRows, 0);

      // 회원 삭제 시 코치 데이터도 함께 지워집니다.
      await pool.query('DELETE FROM caffeine_intakes WHERE user_id = ?', [alice.id]);
      await pool.query('DELETE FROM refresh_tokens WHERE user_id = ?', [alice.id]);
      await pool.query('DELETE FROM users WHERE user_id = ?', [alice.id]);
      for (const table of ['caffeine_coach_settings', 'caffeine_coach_messages', 'caffeine_reports', 'notifications']) {
        const [[row]] = await pool.query(`SELECT COUNT(*) AS count FROM ${table} WHERE user_id = ?`, [alice.id]);
        assert.equal(Number(row.count), 0, table);
      }
    } finally {
      if (server) { server.closeAllConnections(); await new Promise(resolve => server.close(resolve)); }
      await pool.end();
    }
  },
);
