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
      // 012는 두 번 적용해도 같아야 합니다(CREATE TABLE IF NOT EXISTS).
      for (const name of ['schema.sql', 'migrations/006_community_schema.sql', 'migrations/007_caffeine_intakes.sql',
        'migrations/012_caffeine_coach.sql', 'migrations/012_caffeine_coach.sql']) {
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
