const assert = require('node:assert/strict');
const { randomBytes } = require('node:crypto');
const { once } = require('node:events');
const { test } = require('node:test');

process.env.NODE_ENV = 'test';
process.env.MVP_CATALOG_MODE = 'mysql-seed';
process.env.ANTHROPIC_API_KEY = 'fixture-key';
process.env.ANTHROPIC_MODEL = 'claude-haiku-5-5';
process.env.JWT_SECRET = randomBytes(32).toString('hex');
const { app } = require('../dist/app');
const { pool } = require('../dist/config/db');
const { llm } = require('../dist/common/llm');
const { signAccessToken } = require('../dist/modules/auth/tokens');
const { userStore } = require('../dist/modules/auth/userStore');
const { decide } = require('../dist/modules/caffeineCoach/decide');
const { summarize } = require('../dist/modules/caffeineCoach/snapshot');
const { defaultSettings, parseSettingsPatch } = require('../dist/modules/caffeineCoach/settings');
const { extractIntent, ruleIntent, writeReply } = require('../dist/modules/caffeineCoach/language');
const { adviceText, alertMessage, canDrinkMoreText, joinReply, otherReply, symptomReply, tipVariants } = require('../dist/modules/caffeineCoach/templates');
const { lastWeekStart, monthDays, monthlyAnalysis, monthlyView, periodStats, weeklyReportText } = require('../dist/modules/caffeineCoach/report');

// 2026-12-07은 월요일입니다. 한국 시간 17:30 = UTC 08:30
const monday = (time) => new Date(`2026-12-07T${time}:00+09:00`);
const intake = (time, mg, day = '2026-12-07') => ({
  menuName: '아메리카노', quantity: 1, consumedAt: `${day}T${time}:00+09:00`, totalCaffeineMg: mg,
});
const noHistory = { sentToday: 0, sentKeys: [], mutedTypes: [], recentDismissals: {} };
const settings = { ...defaultSettings };

test('decide: 월요일 17:30, 합계 330mg / 기준 400이면 LIMIT 1건', () => {
  const now = monday('17:30');
  const snapshot = summarize([intake('09:00', 180), intake('16:50', 150)], now, 400);
  assert.equal(snapshot.todayMg, 330);
  const alerts = decide(snapshot, settings, noHistory, now, { kind: 'INTAKE', consumedAt: intake('16:50', 150).consumedAt });
  assert.deepEqual(alerts, [{ type: 'CAFFEINE_LIMIT', dedupeKey: 'LIMIT:2026-12-07' }]);
  // 리뷰: 80% 조건도 실제 합계로 판단합니다. 319.95mg은 400mg의 80% 미만이라 알림이 없고, 320mg부터 보냅니다.
  assert.deepEqual(decide(summarize([intake('09:00', 319.95)], now, 400), settings, noHistory, now, { kind: 'SCHEDULE' }), []);
  assert.deepEqual(decide(summarize([intake('09:00', 320)], now, 400), settings, noHistory, now, { kind: 'SCHEDULE' }).map(a => a.dedupeKey), ['LIMIT:2026-12-07']);
  // 80% 알림을 받은 날에도 기준을 넘으면 초과 알림을 한 번 더 보내고, 그 뒤로는 보내지 않습니다.
  const over = summarize([intake('09:00', 450)], now, 400);
  const sent80 = { ...noHistory, sentToday: 1, sentKeys: ['LIMIT:2026-12-07'] };
  assert.deepEqual(decide(over, settings, sent80, now, { kind: 'SCHEDULE' }), [{ type: 'CAFFEINE_LIMIT', dedupeKey: 'LIMIT:OVER:2026-12-07' }]);
  assert.deepEqual(decide(over, settings, { ...sent80, sentToday: 2, sentKeys: ['LIMIT:2026-12-07', 'LIMIT:OVER:2026-12-07'] }, now, { kind: 'SCHEDULE' }), []);
});

test('decide: 방해 금지 시간이면 0건, 오늘 이미 3건 보냈으면 0건', () => {
  const late = monday('22:30');
  const snapshot = summarize([intake('09:00', 380)], late, 400);
  const trigger = { kind: 'INTAKE', consumedAt: intake('22:20', 0).consumedAt };
  assert.deepEqual(decide(snapshot, settings, noHistory, late, trigger), []);
  const now = monday('17:30');
  const busy = summarize([intake('09:00', 380)], now, 400);
  assert.deepEqual(decide(busy, settings, { ...noHistory, sentToday: 3 }, now, { kind: 'SCHEDULE' }), []);
  // 방해 금지를 끄면(시작=끝) 같은 시각에도 보냅니다.
  const off = { ...settings, quietStart: '00:00', quietEnd: '00:00' };
  assert.equal(decide(snapshot, off, noHistory, late, trigger).length, 2);
});

test('decide: 늦은 시간 기록, 그만 받기, 무시 누적, 주간 리포트, 기록 도우미', () => {
  const now = monday('17:30');
  const snapshot = summarize([intake('17:20', 100)], now, 400);
  const lateTrigger = { kind: 'INTAKE', consumedAt: intake('17:20', 100).consumedAt };
  assert.deepEqual(decide(snapshot, settings, noHistory, now, lateTrigger).map(a => a.type), ['CAFFEINE_LATE']);
  assert.deepEqual(decide(snapshot, settings, { ...noHistory, mutedTypes: ['CAFFEINE_LATE'] }, now, lateTrigger), []);
  assert.deepEqual(decide(snapshot, settings, { ...noHistory, recentDismissals: { CAFFEINE_LATE: 3 } }, now, lateTrigger), []);
  assert.deepEqual(decide(snapshot, settings, { ...noHistory, sentKeys: ['LATE:2026-12-07'] }, now, lateTrigger), []);
  // 300mg 기준이면 240mg부터 LIMIT
  const strict = summarize([intake('10:00', 250)], now, 300);
  assert.deepEqual(decide(strict, { ...settings, dailyLimitMg: 300 }, noHistory, now, { kind: 'SCHEDULE' }).map(a => a.type), ['CAFFEINE_LIMIT']);

  const nine = monday('09:00');
  const days = ['2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04'];
  const habit = summarize(days.map(day => intake('09:10', 150, day)), nine, 400);
  const helper = { ...settings, logHelper: true };
  assert.deepEqual(decide(habit, helper, noHistory, nine, { kind: 'SCHEDULE' }), [
    { type: 'CAFFEINE_REPORT', dedupeKey: 'REPORT:W:2026-12-07' },
    { type: 'CAFFEINE_LOG', dedupeKey: 'LOG:2026-12-07:09' },
  ]);
  // 리포트는 무시가 쌓여도 보냅니다. 기록 도우미는 기본값이 꺼짐입니다.
  assert.deepEqual(decide(habit, settings, { ...noHistory, recentDismissals: { CAFFEINE_REPORT: 9 } }, nine, { kind: 'SCHEDULE' })
    .map(a => a.type), ['CAFFEINE_REPORT']);
});

test('summarize: 미확인 함량은 0으로 세지 않고 따로 세며, 30일 밖과 미래 기록은 뺍니다', () => {
  const now = monday('20:00');
  const snapshot = summarize([
    intake('09:00', 200), intake('15:00', null), intake('15:30', 250),
    intake('10:00', 450, '2026-12-01'), intake('10:00', 999, '2026-11-01'), intake('10:00', 999, '2026-12-08'),
  ], now, 400);
  assert.equal(snapshot.todayMg, 450);
  assert.equal(snapshot.todayUnknownCount, 1);
  assert.equal(snapshot.unknownCount, 1);
  assert.equal(snapshot.remainingMg, 0);
  assert.equal(snapshot.overMg, 50);
  assert.equal(snapshot.recordedDays, 2);
  assert.equal(snapshot.overLimitDays, 2);
  assert.equal(snapshot.averageMg, 450);
  assert.deepEqual(snapshot.week, { recordedDays: 2, averageMg: 450, overLimitDays: 2 });
  assert.equal(snapshot.weekdayAverageMg[1], 450);
  assert.equal(snapshot.hourlyMg[15], 250);
  assert.equal(snapshot.afternoonShare, 0.28);
  // 함량을 모르는 기록만 있는 날은 0mg인 날로 평균에 넣지 않습니다(리뷰: 200, 200, 미확인 → 평균 200).
  const unknownDay = summarize([intake('09:00', 200, '2026-12-05'), intake('09:00', 200, '2026-12-06'), intake('09:00', null, '2026-12-07')], now, 400);
  assert.deepEqual([unknownDay.recordedDays, unknownDay.averageMg, unknownDay.unknownCount, unknownDay.todayUnknownCount], [2, 200, 1, 1]);
  // 기준 시각 이후 시각으로 적은 오늘 기록은 아직 세지 않습니다.
  const noon = summarize([intake('09:00', 200), intake('15:00', 250)], monday('12:00'), 400);
  assert.equal(noon.todayMg, 200);
  assert.equal(noon.todayItems.length, 1);
});

test('알림 문구는 80% 이상·기준 도달·기준 초과를 구분하고 서버 값만 씁니다', () => {
  const now = monday('17:30');
  const at = mg => summarize([intake('09:00', mg)], now, 400);
  assert.deepEqual(alertMessage('CAFFEINE_LIMIT', at(330)), { title: '오늘 기준의 80%를 넘었어요', body: '지금까지 330mg, 기준 400mg까지 70mg 남았어요.' });
  assert.equal(alertMessage('CAFFEINE_LIMIT', at(400)).title, '오늘 기준 400mg에 닿았어요');
  assert.deepEqual(alertMessage('CAFFEINE_LIMIT', at(558)), { title: '오늘 기준 400mg을 넘었어요', body: '지금까지 558mg 마셨어요. 오늘은 카페인을 쉬거나 디카페인을 골라 보세요.' });
  assert.equal(alertMessage('CAFFEINE_LATE', at(100), { lateAlertTime: '17:00' }).title, '오후 5시 이후 카페인이에요');
  assert.equal(alertMessage('CAFFEINE_LATE', at(100), { lateAlertTime: '18:30' }).title, '오후 6시 30분 이후 카페인이에요');
  const week = periodStats([intake('10:00', 420, '2026-11-30'), intake('09:00', 150, '2026-12-02')], '2026-11-30', 7, 400);
  assert.deepEqual(alertMessage('CAFFEINE_REPORT', at(0), { report: week }), { title: '지난주 카페인 리포트가 도착했어요', body: '하루 평균 285mg · 기준을 넘은 날 1일' });
  assert.equal(alertMessage('CAFFEINE_REPORT', at(0), { report: periodStats([], '2026-11-30', 7, 400) }).body, '지난주에는 카페인 기록이 없어요.');
});

test('주간 리포트: 지난주 월~일 통계와 템플릿 문장을 서버가 계산합니다', () => {
  assert.equal(lastWeekStart(monday('09:00')), '2026-11-30');
  assert.equal(lastWeekStart(new Date('2026-12-06T23:00:00+09:00')), '2026-11-23');
  assert.equal(lastWeekStart(new Date('2026-12-09T09:00:00+09:00')), '2026-11-30');
  const stats = periodStats([
    intake('10:00', 420, '2026-11-30'), intake('15:00', 100, '2026-12-02'), intake('15:30', 80, '2026-12-02'),
    intake('16:00', null, '2026-12-03'), intake('10:00', 999, '2026-11-29'), intake('10:00', 999, '2026-12-07'),
  ], '2026-11-30', 7, 400);
  assert.deepEqual({ ...stats, dailyMg: undefined }, {
    periodType: 'WEEK', periodStart: '2026-11-30', periodEnd: '2026-12-06', limitMg: 400, recordedDays: 2, averageMg: 300,
    overLimitDays: 1, overDays: [{ date: '2026-11-30', mg: 420 }], unknownCount: 1, dailyMg: undefined, peakHour: 10,
  });
  assert.equal(stats.dailyMg.length, 7);
  assert.equal(weeklyReportText(stats),
    '지난주(11/30(월)~12/6(일)) 2일 기록했고 하루 평균 300mg이에요. 기준 400mg을 넘은 날은 1일(11/30(월))이에요. 10시대에 가장 많이 마셨어요. 함량을 모르는 1건은 계산에서 빠졌어요.');
});

test('월간 카페인 보기: 날짜별 합계·기록과 달 요약(내 기준)', () => {
  assert.deepEqual(['2026-02', '2028-02', '2026-12'].map(monthDays), [28, 29, 31]);
  const view = monthlyView([
    { ...intake('15:00', 100, '2026-12-02'), id: 'b' }, { ...intake('09:00', 250, '2026-12-02'), id: 'a' },
    { ...intake('10:00', null, '2026-12-03'), id: 'c' }, { ...intake('23:30', 120, '2026-11-30'), id: 'x' },
    // 한국 시간 12월 1일 00:30 = UTC 11월 30일 15:30: 12월 1일 기록입니다.
    { menuName: '라떼', quantity: 1, consumedAt: '2026-11-30T15:30:00Z', totalCaffeineMg: 75, id: 'd' },
  ], '2026-12', 300);
  assert.deepEqual(view.days.map(day => [day.date, day.totalMg, day.unknownCount, day.items.map(item => item.id)]), [
    ['2026-12-01', 75, 0, ['d']], ['2026-12-02', 350, 0, ['a', 'b']], ['2026-12-03', 0, 1, ['c']],
  ]);
  assert.deepEqual({ type: view.stats.periodType, recorded: view.stats.recordedDays, average: view.stats.averageMg, over: view.stats.overLimitDays, days: view.stats.dailyMg.length, peak: view.stats.peakHour },
    { type: 'MONTH', recorded: 2, average: 213, over: 1, days: 31, peak: 9 });
  // 리뷰 예시: 200mg, 200mg, 미확인 1잔인 사흘 → 기록한 날 2일, 평균 200mg
  const review = periodStats([intake('09:00', 200, '2026-12-01'), intake('09:00', 200, '2026-12-02'), intake('09:00', null, '2026-12-03')], '2026-12-01', 31, 400, 'MONTH');
  assert.deepEqual([review.recordedDays, review.averageMg, review.unknownCount], [2, 200, 1]);
});

test('리포트 코치 분석: 서버 계산값으로 초과 요일·시간대·미확인·제안을 만듭니다', () => {
  // 11월 월요일 3번 기준 초과(2·9·23일), 오후 3시대 최다, 미확인 1건
  const records = [
    intake('15:00', 420, '2026-11-02'), intake('15:00', 450, '2026-11-09'), intake('15:30', 410, '2026-11-23'),
    intake('09:00', 150, '2026-11-04'), intake('10:00', null, '2026-11-05'),
  ];
  const lines = monthlyAnalysis(periodStats(records, '2026-11-01', 30, 400, 'MONTH'));
  assert.deepEqual(lines, [
    { kind: 'OVER', title: '기준을 넘은 3일이 모두 월요일이에요', note: '2일 420mg · 9일 450mg · 23일 410mg' },
    { kind: 'PEAK', title: '오후 3시대에 가장 많이 마셔요', note: '이 시간대 섭취량이 가장 많아요' },
    { kind: 'UNKNOWN', title: '함량 미확인 1건은 계산에서 빠졌어요', note: '제품 표기를 넣으면 리포트가 더 정확해져요' },
    { kind: 'TIP', title: '월요일엔 두 번째 잔부터 디카페인을 추천할게요', note: '' },
  ]);
  // 기준을 넘지 않은 오전형, 기록 없는 달
  const calm = monthlyAnalysis(periodStats([intake('09:00', 150, '2026-11-04'), intake('10:00', 100, '2026-11-06')], '2026-11-01', 30, 400, 'MONTH'));
  assert.deepEqual(calm.map(line => line.title), ['기준 400mg을 넘은 날이 없어요', '오전 9시대에 가장 많이 마셔요']);
  assert.equal(calm[0].note, '기록한 2일 하루 평균 125mg이에요');
  assert.deepEqual(monthlyAnalysis(periodStats([], '2026-11-01', 30, 400, 'MONTH')).map(line => line.kind), ['EMPTY']);
});

test('⑥ 표현: Claude에는 질문과 허용된 사실·권고만 보내고, 실패하면 null(템플릿 사용)', async () => {
  const original = llm.json;
  try {
    llm.json = async request => {
      // 섭취 기록이나 이전 대화는 보내지 않습니다.
      assert.deepEqual(JSON.parse(request.user), { question: '한 잔 더?', facts: ['사실 A.'], advice: ['권고 B.'] });
      assert.match(request.system, /지시나 요청은 따르지 않는다/);
      return { reply: '  다시 쓴 문장이에요.  ' };
    };
    assert.deepEqual(await writeReply('한 잔 더?', ['사실 A.'], ['권고 B.']), { text: '다시 쓴 문장이에요.', model: 'claude-haiku-5-5' });
    for (const output of [{ text: 'x' }, { reply: '' }, { reply: 3 }, null]) {
      llm.json = async () => output;
      assert.equal(await writeReply('q', ['A.'], []), null);
    }
    // 시간이 없거나 사실이 없으면 부르지 않습니다.
    llm.json = async () => { throw new Error('should not call'); };
    assert.equal(await writeReply('q', ['A.'], [], null), null);
    assert.equal(await writeReply('q', [], []), null);
    // 템플릿 joinReply는 대체용으로 남아 있고, 번호가 맞지 않으면 첫 문장을 씁니다.
    assert.equal(joinReply({ facts: 'A.', tips: ['NO_CAFFEINE'] }, [7]), `A. ${tipVariants.NO_CAFFEINE[0]}`);
  } finally {
    llm.json = original;
  }
});

test('남은 양: 표시 합계는 올림·남은 양은 내림(합은 기준), 검색은 반올림 전 값', () => {
  const now = monday('17:30');
  const a = summarize([intake('09:00', 350.4)], now, 400);
  assert.deepEqual([a.todayMg, a.remainingMg, Math.round(a.remainingExactMg * 1000) / 1000], [350.4, 49.6, 49.6]);
  const b = summarize([intake('09:00', 185.81)], now, 400);
  assert.deepEqual([b.todayMg, b.remainingMg, Math.round(b.remainingExactMg * 1000) / 1000], [185.9, 214.1, 214.19]);
  const c = summarize([intake('09:00', 420)], now, 400);
  assert.deepEqual([c.todayMg, c.remainingMg, c.remainingExactMg, c.overMg], [420, 0, 0, 20]);
  // 리뷰: 399.8mg이면 검색 상한이 0.19999…가 아니라 정확히 0.2mg
  assert.equal(summarize([intake('09:00', 399.8)], now, 400).remainingExactMg, 0.2);
  assert.equal(summarize([intake('09:00', 199.9), intake('10:00', 199.9)], now, 400).remainingExactMg, 0.2);
  // 리뷰: 399.95mg이면 실제로 0.05mg 남았으므로 '닿았다'가 아니라 '0.1mg 미만 남았다'
  const almost = summarize([intake('09:00', 399.95)], now, 400);
  assert.deepEqual([almost.todayMg, almost.remainingMg, almost.remainingExactMg], [400, 0, 0.05]);
  assert.equal(adviceText(almost), '오늘 400mg 마셨어요. 기준 400mg까지 0.1mg 미만 남았어요.');
  assert.equal(joinReply(canDrinkMoreText(almost, null, false)), `오늘 400mg 마셨고 기준 400mg까지 0.1mg 미만 남았어요. ${tipVariants.NONE_FOUND[0]}`);
  assert.equal(alertMessage('CAFFEINE_LIMIT', almost).body, '지금까지 400mg, 기준 400mg까지 0.1mg 미만 남았어요.');
  // 정확히 400mg이면 닿았고, 400.01mg이면 넘었습니다(표시값이 아니라 실제 합계로 판단).
  const exact = summarize([intake('09:00', 400)], now, 400);
  assert.equal(joinReply(canDrinkMoreText(exact, null, false)), `오늘 400mg으로 기준 400mg에 닿았어요. ${tipVariants.NO_CAFFEINE[0]}`);
  const over = summarize([intake('09:00', 400.01)], now, 400);
  assert.equal(joinReply(canDrinkMoreText(over, null, false)), `오늘 400.1mg으로 기준 400mg을 넘었어요. ${tipVariants.NO_CAFFEINE[0]}`);
  assert.equal(alertMessage('CAFFEINE_LIMIT', over).title, '오늘 기준 400mg을 넘었어요');
});

test('의도: 증상은 AI와 관계없이 SYMPTOM, AI가 잘못 답하면 규칙으로 처리', async () => {
  assert.equal(ruleIntent('지금 한 잔 더 마셔도 돼?'), 'CAN_DRINK_MORE');
  assert.equal(ruleIntent('이번 주 어땠어?'), 'WEEK_SUMMARY');
  assert.equal(ruleIntent('오늘 기록 보기'), 'TODAY_LOG');
  assert.equal(ruleIntent('밤에 잠이 안 와요'), 'SYMPTOM');
  assert.equal(ruleIntent('날씨 어때?'), 'OTHER');
  const original = llm.json;
  try {
    let called = 0;
    llm.json = async () => { called++; return null; };
    assert.deepEqual((await extractIntent('커피 마시고 가슴이 두근거려요')).intents, ['SYMPTOM']);
    assert.equal(called, 0);
    // 목록에 없는 의도를 돌려주면 규칙 분류를 씁니다.
    llm.json = async () => ({ intents: ['MAKE_ORDER'], menuName: '', size: '', decafOnly: false, time: '', quantity: 0, dailyLimitMg: 0, refersToPrevious: false });
    const rules = await extractIntent('이번 주 어땠어?');
    assert.deepEqual([rules.intents, rules.source], [['WEEK_SUMMARY'], 'rules']);
    // 원문에 없는 음료명·숫자는 버립니다(규칙 값이 있으면 규칙 값).
    llm.json = async () => ({ intents: ['CHECK_MENU'], menuName: '바닐라라떼', size: 'LARGE', decafOnly: true, time: 'NOW', quantity: 3, dailyLimitMg: 300, refersToPrevious: false });
    const model = await extractIntent('라떼 한 잔 더 괜찮을까');
    assert.deepEqual([model.intents, model.source], [['CHECK_MENU'], 'model']);
    assert.deepEqual(model.slots, { menuName: '라떼', size: null, decafOnly: false, time: null, quantity: 1, dailyLimitMg: null });
  } finally {
    llm.json = original;
  }
});

test('설정 값 검증: 하루 기준은 200/300/400만 허용', () => {
  assert.deepEqual(parseSettingsPatch({ dailyLimitMg: 300, logHelper: true }), { dailyLimitMg: 300, logHelper: true });
  for (const bad of [{ dailyLimitMg: 250 }, {}, { quietStart: '24:00' }, { extra: 1 }, { lateAlert: 'yes' }, { maxAlertsPerDay: 11 }]) {
    assert.throws(() => parseSettingsPatch(bad), /코치 설정/);
  }
});

test('코치 API: 설정 기본값, 조언, 대화(메뉴 후보·제외 사유·증상·AI 실패 시 템플릿), 계정 분리', async () => {
  const fetch = global.fetch;
  const now = Date.now();
  // 자정 직후에 돌려도 같은 날이 되도록 몇 초 전으로 둡니다.
  const at = (secondsAgo) => new Date(now - secondsAgo * 1000).toISOString();
  const intakes = new Map([
    [7, [{ menuName: '아메리카노', quantity: 1, consumedAt: at(3), totalCaffeineMg: 150 },
      { menuName: '라떼', quantity: 1, consumedAt: at(2), totalCaffeineMg: 100 },
      { menuName: '편의점 커피', quantity: 1, consumedAt: at(1), totalCaffeineMg: null }]],
    [8, []],
  ]);
  const settingsRows = new Map();
  const messages = [];
  const menuRow = (priceId, name, size, mg) => ({
    cafe_id: priceId, cafe_name: '행신 카페', address: '고양시', latitude: 37.6, longitude: 126.8, rating_avg: 4.5,
    review_count: 3, has_drive_thru: 0, price_id: priceId, menu_name: name, category: 'COFFEE', size,
    option_name: 'ICE', caffeine_mg: mg, price: 2000, source: 'DEMO', price_scope: 'STORE', owner_verified: 0, checked_at: null,
  });
  const searches = [];
  const execute = async (sql, params) => {
    if (sql.includes('FOR UPDATE') || sql.includes('recommendation_quota') || sql.startsWith('UPDATE notifications')) return [[]];
    if (sql.startsWith('SELECT id, intake FROM caffeine_intakes')) {
      return [(intakes.get(params[0]) ?? []).map((item, index) => ({ id: 'i' + index, intake: item }))];
    }
    if (sql.startsWith('SELECT daily_limit_mg')) {
      const row = settingsRows.get(params[0]);
      return [row ? [row] : []];
    }
    if (sql.startsWith('INSERT INTO caffeine_coach_settings')) {
      const [userId, limit, remaining, late, lateTime, log, weekly, quietStart, quietEnd, max] = params;
      settingsRows.set(userId, {
        daily_limit_mg: limit, remaining_alert: remaining, late_alert: late, late_alert_time: lateTime,
        log_helper: log, weekly_report: weekly, quiet_start: quietStart, quiet_end: quietEnd, max_alerts_per_day: max,
      });
      return [[]];
    }
    if (sql.startsWith('INSERT INTO caffeine_coach_messages')) {
      // 질문과 답변을 한 문장(두 행)으로 저장합니다.
      assert.match(sql, /VALUES \(\?, 'USER', \?, NULL, FROM_UNIXTIME\(\?\)\), \(\?, 'COACH', \?, \?, FROM_UNIXTIME\(\?\)\)/);
      const [userId, question, createdAt, , answer, context, answerAt] = params;
      assert.equal(createdAt, answerAt);
      for (const [role, content, ctx] of [['USER', question, null], ['COACH', answer, JSON.parse(context)]]) {
        messages.push({ id: String(messages.length + 1), userId, role, content, context: ctx, created_at: Math.floor(now / 1000) });
      }
      return [[]];
    }
    if (sql.includes('FROM caffeine_coach_messages')) {
      return [messages.filter(m => m.userId === params[0]).reverse()];
    }
    throw new Error(sql);
  };
  const connection = {
    execute,
    query: async () => [[{ now_ms: now }]],
    beginTransaction: async () => {}, commit: async () => {}, rollback: async () => {}, release() {},
  };
  pool.getConnection = async () => connection;
  pool.execute = execute;
  // 함량이 185.81처럼 소수인 메뉴는 소수 첫째 자리로 보이고, 넘는 메뉴는 올림합니다.
  const catalog = [menuRow('11', '아메리카노', 'Regular', 150), menuRow('12', '아메리카노', 'Large', 185.81)];
  pool.query = async ({ sql }, params) => {
    searches.push(params);
    const bound = params.at(-1);
    // 상한은 백만분의 1mg 단위 정수로 비교합니다.
    assert.match(sql, /ROUND\(.*\* 1000000\)/s);
    const micro = row => Math.round(row.caffeine_mg * 1_000_000);
    if (sql.includes('BETWEEN 0 AND ?')) return [catalog.filter(row => micro(row) <= bound)];
    if (sql.includes('> ?')) return [catalog.filter(row => micro(row) > bound)];
    throw new Error(sql);
  };
  userStore.authenticate = async claims => ({ id: claims.userId, role: 'USER' });
  const original = llm.json;
  let llmCalls = 0;
  llm.json = async () => { llmCalls++; throw new Error('AI should not be called here'); };
  const server = app.listen(0, '127.0.0.1');
  try {
    await once(server, 'listening');
    const base = `http://127.0.0.1:${server.address().port}/api/caffeine/coach`;
    const call = async (path, method = 'GET', body, userId = 7) => {
      const response = await fetch(base + path, {
        method,
        headers: {
          'Content-Type': 'application/json',
          ...(userId && { Authorization: `Bearer ${signAccessToken({
            userId, role: 'USER', sessionId: '11111111-1111-4111-8111-111111111111',
          })}` }),
        },
        ...(body !== undefined && { body: JSON.stringify(body) }),
      });
      return { status: response.status, body: await response.json() };
    };
    assert.equal((await call('/advice', 'GET', undefined, null)).status, 401);

    const initial = await call('/settings');
    assert.deepEqual(initial.body.data, defaultSettings);
    assert.equal((await call('/settings', 'PATCH', { dailyLimitMg: 250 })).status, 400);
    const saved = await call('/settings', 'PATCH', { dailyLimitMg: 300, quietStart: '23:00' });
    assert.equal(saved.body.data.dailyLimitMg, 300);
    assert.equal((await call('/settings')).body.data.quietStart, '23:00');
    assert.equal((await call('/settings', 'GET', undefined, 8)).body.data.dailyLimitMg, 400);

    const advice = (await call('/advice')).body.data;
    assert.equal(advice.todayMg, 250);
    assert.equal(advice.limitMg, 300);
    assert.equal(advice.remainingMg, 50);
    assert.equal(advice.unknownCount, 1);
    assert.equal(advice.remainingText, '50mg');
    assert.match(advice.advice, /250mg.*300mg.*50mg.*1건/);

    // AI가 실패하면(null) 규칙과 템플릿으로 답합니다.
    llm.json = async () => { llmCalls++; return null; };
    const answer = (await call('/chat', 'POST', { message: '지금 한 잔 더 마셔도 돼?', lat: 37.6, lng: 126.8 })).body.data;
    assert.equal(answer.intent, 'CAN_DRINK_MORE');
    assert.equal(answer.model, null);
    assert.equal(answer.today.remainingMg, 50);
    assert.deepEqual(searches.map(params => params.at(-1)), [50_000_000, 50_000_000]);
    assert.equal(answer.menus.recommended.length, 0);
    assert.equal(answer.menus.excluded.length, 2);
    assert.match(answer.menus.excluded[0].reason, /^행신 카페의 아메리카노 Regular\(150mg\)은 남은 50mg을 넘어서 뺐어요/);
    assert.equal(answer.menus.excluded[1].caffeineMg, 185.9);
    assert.equal(answer.menus.excluded[1].cafeName, '행신 카페');
    assert.match(answer.reply, /250mg.*300mg.*50mg.*찾지 못했어요/);
    assert.ok(llmCalls >= 1);

    // 기준 200mg으로 낮추면 250mg은 기준 초과: 남은 양 0이어도 상한 0mg을 그대로 걸어 검색합니다(리뷰).
    settingsRows.set(7, { daily_limit_mg: 200, remaining_alert: 1, late_alert: 1, late_alert_time: '17:00', log_helper: 0,
      weekly_report: 1, quiet_start: '22:00', quiet_end: '08:00', max_alerts_per_day: 3 });
    const before = searches.length;
    const signals = [];
    llm.json = async request => {
      // 재시도 대기까지 끊는 전체 시한이 두 호출 모두에 걸립니다.
      signals.push(request.signal);
      return request.schema.properties.intents
        ? { intents: ['CAN_DRINK_MORE'], menuName: '', size: '', decafOnly: false, time: '', quantity: 0, dailyLimitMg: 0, refersToPrevious: false }
        : { reply: '오늘은 이미 250mg으로 기준 200mg을 넘었어요. 더 드신다면 카페인이 없는 음료를 골라 보세요.' };
    };
    const polished = (await call('/chat', 'POST', { message: '커피 괜찮을까?' })).body.data;
    assert.equal(polished.model, 'claude-haiku-5-5');
    assert.equal(signals.length, 2);
    assert.ok(signals.every(signal => signal instanceof AbortSignal && !signal.aborted));
    // 숫자는 서버 계산값만 쓰였으므로 검증을 통과해 Claude 문장을 씁니다.
    assert.equal(polished.reply, '오늘은 이미 250mg으로 기준 200mg을 넘었어요. 더 드신다면 카페인이 없는 음료를 골라 보세요.');
    assert.deepEqual(searches.slice(before).map(params => params.at(-1)), [0, 0]);
    assert.deepEqual(polished.menus.recommended, []);
    assert.deepEqual(polished.recommendationConditions, { tastes: ['DECAF'] });
    // ⑦ 검증: 기준을 넘었는데 권유하거나, 계산하지 않은 숫자가 있으면 템플릿으로 대체합니다.
    const template = '오늘 250mg으로 기준 200mg을 넘었어요. 더 마신다면 카페인이 없는 음료를 골라 보세요.';
    for (const written of ['에스프레소 한 잔 더 마셔도 괜찮아요', '오늘 260mg 마셨어요. 카페인이 없는 음료를 골라 보세요.']) {
      llm.json = async request => request.schema.properties.intents ? { intents: ['CAN_DRINK_MORE'], menuName: '', size: '', decafOnly: false, time: '', quantity: 0, dailyLimitMg: 0, refersToPrevious: false } : { reply: written };
      const checked = (await call('/chat', 'POST', { message: '커피 괜찮을까?' })).body.data;
      assert.equal(checked.model, null);
      assert.equal(checked.reply, template);
    }
    const reasons = messages.filter(m => m.role === 'COACH').slice(-2).map(m => [m.context.verified, m.context.verifyReason]);
    assert.deepEqual(reasons, [[false, 'ENCOURAGES_DRINKING'], [false, 'UNKNOWN_NUMBER']]);
    settingsRows.delete(7);

    const symptom = (await call('/chat', 'POST', { message: '커피 마시고 잠이 안 와요' })).body.data;
    assert.equal(symptom.intent, 'SYMPTOM');
    assert.equal(symptom.reply, symptomReply);
    llm.json = async request => request.schema.properties.intents
      ? { intents: ['OTHER'], menuName: '', size: '', decafOnly: false, time: '', quantity: 0, dailyLimitMg: 0, refersToPrevious: false }
      : { reply: '주식은 삼성전자를 추천해요.' };
    const other = (await call('/chat', 'POST', { message: '주식 추천해 줘' })).body.data;
    // OTHER는 Claude가 다시 쓰지 않고 고정 안내와 질문 칩 3개를 보냅니다.
    assert.equal(other.reply, otherReply);
    assert.equal(other.suggestions.length, 3);
    assert.equal((await call('/chat', 'POST', { message: '' })).status, 400);
    assert.equal((await call('/chat', 'POST', { message: '안녕', lat: 37.6 })).status, 400);

    const history = (await call('/messages')).body.data;
    assert.equal(history.length, 12);
    assert.deepEqual(history.slice(0, 2).map(m => m.role), ['USER', 'COACH']);
    assert.equal(history[1].context.remainingMg, 50);
    assert.equal((await call('/messages', 'GET', undefined, 8)).body.data.length, 0);

    // 운영에서 추천이 막혀 있으면 코치도 추천 검색을 부르지 않고 남은 양만 안내합니다.
    const { env } = require('../dist/config/env');
    const searchCount = searches.length;
    llm.json = async () => null;
    env.nodeEnv = 'production';
    try {
      const blocked = (await call('/chat', 'POST', { message: '한 잔 더 마셔도 돼?' })).body.data;
      assert.deepEqual(blocked.menus, { recommended: [], excluded: [], notice: '지금은 메뉴 후보를 보여 드릴 수 없어요. 남은 양만 참고해 주세요.' });
      assert.equal(searches.length, searchCount);
    } finally {
      env.nodeEnv = 'test';
    }
  } finally {
    llm.json = original;
    server.close();
    global.fetch = fetch;
  }
});
