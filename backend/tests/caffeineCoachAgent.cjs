const assert = require('node:assert/strict');
const { test } = require('node:test');

process.env.NODE_ENV = 'test';
process.env.MVP_CATALOG_MODE = 'mysql-seed';
process.env.ANTHROPIC_API_KEY = 'fixture-key';
process.env.ANTHROPIC_MODEL = 'claude-haiku-5-5';
const { pool } = require('../dist/config/db');
const { env } = require('../dist/config/env');
const { llm } = require('../dist/common/llm');
const { chat } = require('../dist/modules/caffeineCoach/coach');
const { ruleIntents, ruleResult } = require('../dist/modules/caffeineCoach/language');
const { planFor, planNames } = require('../dist/modules/caffeineCoach/planner');
const { applyPolicy, templateReply } = require('../dist/modules/caffeineCoach/policy');
const { defaultSettings } = require('../dist/modules/caffeineCoach/settings');
const { summarize } = require('../dist/modules/caffeineCoach/snapshot');
const { fillFromState, validState, stateTtlMs } = require('../dist/modules/caffeineCoach/state');
const { consumedAtOf, emptyOutcome, execute } = require('../dist/modules/caffeineCoach/steps');
const { suggestionsFor } = require('../dist/modules/caffeineCoach/suggestions');
const { numbersIn, verifyReply } = require('../dist/modules/caffeineCoach/verify');
const { otherReply, symptomReply } = require('../dist/modules/caffeineCoach/templates');

// 2026-12-07(월) 한국 시간 14:00으로 고정합니다.
const now = new Date('2026-12-07T14:00:00+09:00');
const intake = (time, mg) => ({ menuName: '아메리카노', quantity: 1, consumedAt: `2026-12-07T${time}:00+09:00`, totalCaffeineMg: mg });
const settings = { ...defaultSettings };
const slots = (extra = {}) => ({ menuName: null, size: null, decafOnly: false, time: null, quantity: null, dailyLimitMg: null, ...extra });

test('규칙 분류: 요구 문장이 OTHER가 아닌 의도로 분류됩니다', () => {
  const expected = {
    '바닐라라떼 마셔도 돼?': ['CHECK_MENU'],
    '아메리카노 카페인 얼마야?': ['MENU_CAFFEINE'],
    '방금 라떼 마셨어': ['LOG_INTAKE'],
    '몇 시까지 마셔도 돼?': ['TIMING'],
    '나 보통 언제 많이 마셔?': ['MY_PATTERN'],
    '기준 300으로 바꿔줘': ['CHANGE_SETTING'],
    '디카페인도 카페인 있어?': ['FAQ'],
    '지금 마시면 잠에 영향 있어?': ['TIMING'],
    '방금 라떼 마셨는데 더 마셔도 돼?': ['LOG_INTAKE', 'CHECK_MENU'],
    '오늘 뭐 마셨어?': ['TODAY_LOG'],
    '밤에 잠이 안 와요': ['SYMPTOM'],
  };
  for (const [message, intents] of Object.entries(expected)) assert.deepEqual(ruleIntents(message), intents, message);
  // 슬롯도 원문에서만 뽑습니다.
  assert.deepEqual(ruleResult('바닐라라떼 L 마셔도 돼?').slots, slots({ menuName: '바닐라라떼', size: 'LARGE' }));
  assert.deepEqual(ruleResult('오후 3시에 아메리카노 두 잔 마셨어').slots, slots({ menuName: '아메리카노', time: '15:00', quantity: 2 }));
  assert.equal(ruleResult('기준 300으로 바꿔줘').slots.dailyLimitMg, 300);
  // '그럼 디카페인은?'은 혼자서는 OTHER이고, 이어 묻는 말로 표시됩니다(상태로 채움).
  const followUp = ruleResult('그럼 디카페인은?');
  assert.deepEqual([followUp.intents, followUp.refersToPrevious, followUp.slots.decafOnly], [['OTHER'], true, true]);
});

test('② 상태: 직전 메뉴로 빈칸을 채우고, 30분이 지나면 무시합니다', () => {
  const at = new Date(now.getTime() - 5 * 60_000).toISOString();
  const raw = { intent: 'CHECK_MENU', menu: { name: '아메리카노', size: 'LARGE', priceId: '12' }, suggestion: null, options: [], at };
  const state = validState(raw, now);
  // "그럼 디카페인은?" → 남은 양 안의 디카페인 메뉴(CAN_DRINK_MORE + decafOnly)
  const decaf = fillFromState(ruleResult('그럼 디카페인은?'), state, '그럼 디카페인은?');
  assert.deepEqual([decaf.intents, decaf.slots.decafOnly], [['CAN_DRINK_MORE'], true]);
  // "라떼는?" → 직전 의도(CHECK_MENU)를 새 메뉴로
  const latte = fillFromState(ruleResult('라떼는?'), state, '라떼는?');
  assert.deepEqual([latte.intents, latte.slots.menuName], [['CHECK_MENU'], '라떼']);
  // "그거 카페인 얼마야?" → 직전 메뉴와 priceId를 이어 씁니다.
  const caffeine = fillFromState(ruleResult('그거 카페인 얼마야?'), state, '그거 카페인 얼마야?');
  assert.deepEqual(caffeine.slots, { ...slots({ menuName: '아메리카노', size: 'LARGE' }), priceId: '12' });
  // 리뷰: 디카페인으로 바꿔 말하면 직전 일반 메뉴의 priceId를 쓰지 않고 새 조건(디카페인)으로 다시 찾습니다.
  const decafLog = fillFromState(ruleResult('그럼 디카페인으로 한 잔 방금 마셨어'), state, '그럼 디카페인으로 한 잔 방금 마셨어');
  assert.deepEqual([decafLog.intents, decafLog.slots.menuName, decafLog.slots.decafOnly, decafLog.slots.priceId],
    [['LOG_INTAKE'], '아메리카노', true, undefined]);
  // 리뷰: 기록 되묻기에 잔 수·시각을 나눠 답해도 이미 받은 값을 합칩니다.
  const asking = validState({ ...raw, intent: 'LOG_INTAKE', pendingIntake: { menuName: '라떼', size: null, priceId: null, decafOnly: false, quantity: null, time: '13:00' } }, now);
  const answered = fillFromState(ruleResult('두 잔'), asking, '두 잔');
  assert.deepEqual([answered.intents, answered.slots.menuName, answered.slots.quantity, answered.slots.time], [['LOG_INTAKE'], '라떼', 2, '13:00']);
  // 다른 질문이면 합치지 않습니다.
  assert.deepEqual(fillFromState(ruleResult('이번 주 어땠어?'), asking, '이번 주 어땠어?').intents, ['WEEK_SUMMARY']);
  // 새로 말한 기록에는 예전 메뉴를 넣지 않습니다.
  assert.equal(fillFromState(ruleResult('방금 마신 거 기록할래'), state, '방금 마신 거 기록할래').slots.menuName, null);
  // 되묻기 칩을 그대로 보내면 칩의 priceId를 씁니다.
  const chip = '행신 카페 바닐라라떼 Large 마셔도 돼?';
  const withOptions = validState({ ...raw, options: [{ message: chip, priceId: '31', name: '바닐라라떼', size: 'LARGE' }] }, now);
  assert.equal(fillFromState(ruleResult(chip), withOptions, chip).slots.priceId, '31');
  // 30분이 지났거나 모양이 틀리면 상태가 없습니다.
  assert.equal(validState({ ...raw, at: new Date(now.getTime() - stateTtlMs - 1000).toISOString() }, now), null);
  assert.equal(validState({ intent: 'CHECK_MENU' }, now), null);
  const stale = fillFromState(ruleResult('그럼 디카페인은?'), null, '그럼 디카페인은?');
  assert.deepEqual(stale.intents, ['OTHER']);
});

test('③ 계획: 의도별 단계, 의도 두 개 합치기(중복 제거), 슬롯 부족 시 되묻기', () => {
  assert.deepEqual(planNames(planFor(['CAN_DRINK_MORE'], slots())), ['todayStatus', 'menusUnderRemaining']);
  assert.deepEqual(planNames(planFor(['CHECK_MENU'], slots({ menuName: '라떼' }))), ['todayStatus', 'menuCaffeine', 'compareWithRemaining']);
  assert.deepEqual(planNames(planFor(['MENU_CAFFEINE'], slots({ menuName: '라떼' }))), ['menuCaffeine']);
  assert.deepEqual(planNames(planFor(['LOG_INTAKE'], slots({ menuName: '라떼', quantity: 1, time: 'NOW' }))), ['intakePreview']);
  assert.deepEqual(planNames(planFor(['TIMING'], slots())), ['todayStatus', 'settings', 'pattern']);
  assert.deepEqual(planNames(planFor(['MY_PATTERN'], slots())), ['pattern']);
  assert.deepEqual(planNames(planFor(['CHANGE_SETTING'], slots({ dailyLimitMg: 300 }))), ['settings', 'proposeSettingChange']);
  assert.deepEqual(planNames(planFor(['FAQ'], slots())), ['faqLookup']);
  // 두 의도: 같은 단계(todayStatus)는 한 번만
  assert.deepEqual(planNames(planFor(['TIMING', 'CAN_DRINK_MORE'], slots())),
    ['todayStatus', 'settings', 'pattern', 'menusUnderRemaining']);
  assert.deepEqual(planNames(planFor(['LOG_INTAKE', 'CHECK_MENU'], slots({ menuName: '라떼', quantity: 1, time: 'NOW' }))),
    ['intakePreview', 'todayStatus', 'menuCaffeine', 'compareWithRemaining']);
  // 슬롯 부족 → 되묻기(맨 뒤, 한 번)
  assert.deepEqual(planNames(planFor(['CHECK_MENU'], slots())), ['todayStatus', 'clarify:MENU']);
  assert.deepEqual(planNames(planFor(['LOG_INTAKE'], slots())), ['clarify:INTAKE_MENU']);
  assert.deepEqual(planNames(planFor(['LOG_INTAKE'], slots({ menuName: '라떼' }))), ['clarify:INTAKE_DETAIL']);
  assert.deepEqual(planNames(planFor(['CHANGE_SETTING'], slots())), ['settings', 'clarify:LIMIT']);
  // 증상은 다른 의도와 함께여도 고정 안내만, OTHER는 다른 의도가 있으면 뺍니다.
  assert.deepEqual(planNames(planFor(['SYMPTOM', 'CAN_DRINK_MORE'], slots())), ['symptom']);
  assert.deepEqual(planNames(planFor(['OTHER', 'FAQ'], slots())), ['faqLookup']);
});

const found = (caffeineMg, extra = {}) => ({
  status: 'FOUND', menu: { priceId: '21', name: '바닐라라떼', size: 'Large', cafeName: '행신 카페', caffeineMg, ...extra },
});
async function run(intents, slotValues, records, lookup = async () => found(150), message = '질문') {
  const snapshot = summarize(records, now, settings.dailyLimitMg);
  const plan = planFor(intents, slotValues);
  const outcome = await execute(plan, {
    message, intents, slots: slotValues, now, snapshot, settings, search: async () => ({ items: [] }), lookup,
  });
  return { outcome, snapshot, policy: applyPolicy(intents, outcome, snapshot, settings, now, null, slotValues.decafOnly) };
}

test('⑤ 정책: 기준 초과면 섭취 권유 없음, 메뉴가 남은 양을 넘으면 사실만, 함량 미확인, 400mg 초과 설정 없음', async () => {
  // 기준(400mg)을 넘은 상태: 카페인 없는 음료 안내만
  const over = await run(['TIMING'], slots(), [intake('09:00', 420)]);
  assert.equal(over.policy.noDrinking, true);
  assert.deepEqual(over.policy.advice, ['더 마신다면 카페인이 없는 음료를 골라 보세요.']);
  assert.ok(!templateReply(over.policy).includes('전에 마시는 걸 추천'));
  // 남은 100mg에 150mg 메뉴 → 기준을 넘는다는 사실만, 권고 없음
  const big = await run(['CHECK_MENU'], slots({ menuName: '바닐라라떼' }), [intake('09:00', 300)]);
  assert.equal(big.outcome.compare.fits, false);
  assert.match(big.policy.facts.join(' '), /행신 카페의 바닐라라떼 Large\(150mg\)을 마시면 기준 400mg을 넘어요/);
  assert.deepEqual(big.policy.advice, []);
  assert.equal(big.policy.noDrinking, true);
  // 남은 양 안이면 마신 뒤 합계를 서버가 계산합니다.
  const fits = await run(['CHECK_MENU'], slots({ menuName: '바닐라라떼' }), [intake('09:00', 100)]);
  assert.match(fits.policy.facts.join(' '), /오늘 합계가 250mg으로 기준 400mg 안이에요/);
  // 함량 미확인 메뉴는 추측하지 않습니다.
  const unknown = await run(['CHECK_MENU'], slots({ menuName: '바닐라라떼' }), [], async () => found(null));
  assert.match(templateReply(unknown.policy), /카페인 함량은 확인할 수 없어요/);
  assert.equal(unknown.outcome.compare, null);
  assert.equal(unknown.policy.noDrinking, true);
  // 설정: 요청한 값만 확인 버튼으로, 400mg 초과는 만들지 않습니다.
  const lower = await run(['CHANGE_SETTING'], slots({ dailyLimitMg: 300 }), []);
  assert.deepEqual(lower.policy.actions, [{ type: 'CONFIRM_SETTING', change: { dailyLimitMg: 300 } }]);
  const tooHigh = applyPolicy(['CHANGE_SETTING'], { ...emptyOutcome(), settingChange: { from: 400, to: 500 } },
    summarize([], now, 400), settings, now, null);
  assert.deepEqual(tooHigh.actions, []);
  assert.match(tooHigh.facts[0], /400mg보다 높게 바꿀 수 없어요/);
  const same = await run(['CHANGE_SETTING'], slots({ dailyLimitMg: 400 }), []);
  assert.deepEqual([same.policy.actions, same.policy.facts.at(-1)], [[], '이미 하루 기준이 400mg이에요.']);
});

test('④ 실행: 기록은 저장하지 않고 확인 버튼(미리보기)으로, 이름이 같은 메뉴가 여럿이면 후보 칩으로 되묻습니다', async () => {
  const log = await run(['LOG_INTAKE'], slots({ menuName: '라떼', quantity: 2, time: 'AGO:30' }), [], async () => found(75, { name: '카페라떼', size: 'Regular' }));
  assert.deepEqual(log.policy.actions, [{ type: 'CONFIRM_INTAKE', preview: {
    source: 'naturalLanguage', menuName: '카페라떼', quantity: 2, consumedAt: '2026-12-07T04:30:00.000Z',
    menuId: '21', size: 'Regular', caffeineMg: 75, totalCaffeineMg: 150,
  } }]);
  assert.match(templateReply(log.policy), /카페라떼 Regular 2잔 기록을 준비했어요.*카페인은 150mg/);
  // 미래 시각은 받지 않고 시각을 되묻습니다.
  assert.equal(consumedAtOf('18:00', now), null);
  const future = await run(['LOG_INTAKE'], slots({ menuName: '라떼', quantity: 1, time: '18:00' }), []);
  assert.equal(future.outcome.intake, null);
  assert.equal(future.policy.actions[0].type, 'CLARIFY');
  // 같은 이름, 다른 함량 → 매장·사이즈 후보
  const options = [
    { priceId: '31', name: '바닐라라떼', size: 'Large', cafeName: '행신 카페', caffeineMg: 150 },
    { priceId: '32', name: '바닐라라떼', size: 'Regular', cafeName: '능곡 카페', caffeineMg: 75 },
  ];
  const ambiguous = await run(['CHECK_MENU'], slots({ menuName: '바닐라라떼' }), [], async () => ({ status: 'AMBIGUOUS', options }));
  const clarify = ambiguous.policy.actions.find(action => action.type === 'CLARIFY');
  assert.deepEqual(clarify.options.map(option => option.message), ['행신 카페 바닐라라떼 Large 마셔도 돼?', '능곡 카페 바닐라라떼 Regular 마셔도 돼?']);
  assert.equal(ambiguous.outcome.clarify.options[0].priceId, '31');
  assert.equal(ambiguous.policy.expressible, false);
  // 메뉴가 없으면 되묻기, 기준 변경 값이 없으면 200/300 후보
  const limit = await run(['CHANGE_SETTING'], slots(), []);
  assert.deepEqual(limit.policy.actions[0].options.map(option => option.message), ['하루 기준 200mg으로 바꿔줘', '하루 기준 300mg으로 바꿔줘']);
  // FAQ: 출처 있는 항목만, 없으면 정확한 정보를 드리기 어렵다고 답합니다.
  const faq = await run(['FAQ'], slots(), [], undefined, '디카페인도 카페인 있어?');
  assert.deepEqual(faq.policy.facts, ['디카페인 음료에도 카페인이 소량 들어 있을 수 있어요.']);
  const none = await run(['FAQ'], slots(), [], undefined, '카페인은 언제 발견됐어?');
  assert.match(none.policy.facts[0], /정확한 정보를 드리기 어려워요/);
  // 패턴: 서버가 계산한 시간대·비율
  // 어제(일요일) 15:00 300mg, 오늘(월요일) 09:00 100mg
  const sunday = { ...intake('09:00', 300), consumedAt: '2026-12-06T15:00:00+09:00' };
  const pattern = await run(['MY_PATTERN'], slots(), [intake('09:00', 100), sunday]);
  assert.deepEqual(pattern.policy.facts, [
    '최근 30일 동안 오후 3시대에 가장 많이 마셨어요.', '요일별로는 일요일 평균이 가장 높아요.', '최근 30일 섭취량의 75%를 오후 2시 이후에 마셨어요.',
  ]);
});

test('⑦ 검증: 없는 숫자나, 기준 초과인데 권유하는 답은 거릅니다', () => {
  assert.deepEqual(numbersIn('오늘 1,250mg, 남은 49.6mg, 2.5mg/kg'), [1250, 49.6, 2.5]);
  const facts = ['오늘 350.4mg 마셨고 기준 400mg까지 49.6mg 남았어요.'];
  assert.deepEqual(verifyReply('지금까지 350.4mg, 남은 양은 49.6mg이에요.', facts, false), { ok: true });
  assert.deepEqual(verifyReply('지금까지 350mg 마셨어요.', facts, false), { ok: false, reason: 'UNKNOWN_NUMBER' });
  assert.deepEqual(verifyReply('오늘은 괜찮아요. 한 잔 더 드셔도 돼요.', ['오늘 420mg으로 기준 400mg을 넘었어요.'], true),
    { ok: false, reason: 'ENCOURAGES_DRINKING' });
  assert.deepEqual(verifyReply(' ', facts, false), { ok: false, reason: 'EMPTY' });
  assert.deepEqual(verifyReply('가'.repeat(401), facts, false), { ok: false, reason: 'TOO_LONG' });
});

test('질문 칩: 저녁·기준 초과·기록 없음에 맞춰 서버가 3개를 고르고, 방금 답한 의도는 뺍니다', () => {
  const evening = new Date('2026-12-07T19:00:00+09:00');
  assert.deepEqual(suggestionsFor(summarize([intake('09:00', 420)], evening, 400), settings, evening, ['TODAY_LOG']),
    ['지금 마시면 잠에 영향 있어?', '근처 디카페인 카페', '이번 주 어땠어?']);
  assert.deepEqual(suggestionsFor(summarize([], now, 400), settings, now, ['CAN_DRINK_MORE']),
    ['방금 마신 거 기록할래', '이번 주 어땠어?', '나 보통 언제 많이 마셔?']);
});

// 대화 API 흐름 전체(① ~ ⑧)를 DB 없이 확인합니다.
function stubDb({ records = [], menuRows = [] } = {}) {
  const messages = [];
  const lookups = [];
  const execute = async (sql, params) => {
    if (sql.includes('FOR UPDATE') || sql.includes('recommendation_quota')) return [[]];
    if (sql.startsWith('SELECT daily_limit_mg')) return [[]];
    if (sql.startsWith('SELECT id, intake FROM caffeine_intakes')) return [records.map((item, index) => ({ id: 'i' + index, intake: item }))];
    if (sql.startsWith('INSERT INTO caffeine_coach_messages')) {
      const [, question, , , answer, context] = params;
      messages.push({ role: 'USER', content: question, context: null }, { role: 'COACH', content: answer, context: JSON.parse(context) });
      return [[]];
    }
    if (sql.includes('FROM caffeine_coach_messages')) {
      return [messages.filter(m => m.role === 'COACH').reverse().slice(0, 1).map(m => ({ ...m, created_at: Math.floor(Date.now() / 1000) }))];
    }
    if (sql.includes('FROM menu_prices p JOIN cafes f')) { lookups.push({ sql, params }); return [typeof menuRows === 'function' ? menuRows(sql) : menuRows]; }
    throw new Error(sql);
  };
  const connection = { execute, query: async () => [[{ now_ms: Date.now() }]], beginTransaction: async () => {}, commit: async () => {}, rollback: async () => {}, release() {} };
  pool.execute = execute;
  pool.getConnection = async () => connection;
  return { messages, lookups };
}
const americano = { price_id: '41', cafe_name: '행신 카페', menu_name: '아메리카노', size: 'Large', caffeine_mg: 185.81 };

test('모델 on/off: 같은 입력이면 의도·계획·정책 결과가 같고 문장만 다릅니다', async () => {
  const original = llm.json;
  const key = env.anthropic.apiKey;
  const runs = [];
  try {
    for (const mode of ['off', 'on']) {
      const db = stubDb({ records: [intake('09:00', 150)], menuRows: [americano] });
      env.anthropic.apiKey = mode === 'on' ? 'fixture-key' : '';
      let calls = 0;
      llm.json = async request => {
        calls++;
        if (request.schema.properties.intents) {
          return { intents: ['CHECK_MENU'], menuName: '아메리카노', size: 'LARGE', decafOnly: false, time: '', quantity: 0, dailyLimitMg: 0, refersToPrevious: false };
        }
        const { facts } = JSON.parse(request.user);
        return { reply: `확인해 봤어요. ${facts.join(' ')}` };
      };
      const result = await chat(1, '아메리카노 L 마셔도 돼?', undefined, now, async () => ({ items: [] }));
      const context = db.messages.at(-1).context;
      runs.push({ result, context, calls });
    }
  } finally {
    llm.json = original;
    env.anthropic.apiKey = key;
  }
  const [off, on] = runs;
  assert.deepEqual([off.calls, on.calls], [0, 2]);
  for (const field of ['intents', 'plan', 'slots']) assert.deepEqual(on.context[field], off.context[field], field);
  assert.deepEqual(on.result.actions, off.result.actions);
  assert.deepEqual(on.result.recommendationConditions, off.result.recommendationConditions);
  assert.deepEqual([off.context.source, on.context.source], ['rules', 'model']);
  assert.equal(off.result.reply, '오늘 150mg 마셨고 기준 400mg까지 250mg 남았어요. 행신 카페의 아메리카노 Large(185.9mg)을 마시면 오늘 합계가 335.9mg으로 기준 400mg 안이에요.');
  assert.equal(on.result.reply, `확인해 봤어요. ${off.result.reply}`);
  assert.deepEqual([off.result.model, on.result.model, on.context.verified], [null, 'claude-haiku-5-5', true]);
  // 상태에는 다음 질문이 이어 쓸 메뉴가 남습니다.
  assert.deepEqual(on.context.state.menu, { name: '아메리카노', size: 'LARGE', priceId: '41' });
});

test('대화 이어 가기: "그럼 디카페인은?"이 직전 상태로 디카페인 메뉴 찾기가 됩니다', async () => {
  const original = llm.json;
  const key = env.anthropic.apiKey;
  env.anthropic.apiKey = '';
  try {
    const db = stubDb({ records: [intake('09:00', 150)], menuRows: [americano] });
    const searches = [];
    const search = async (conditions, _proposal, bound) => { searches.push([conditions.tastes, bound]); return { items: [] }; };
    await chat(1, '아메리카노 L 마셔도 돼?', undefined, now, search);
    const next = await chat(1, '그럼 디카페인은?', undefined, now, search);
    assert.deepEqual(next.intents, ['CAN_DRINK_MORE']);
    assert.deepEqual(searches.map(([tastes]) => tastes), [['DECAF'], ['DECAF']]);
    assert.deepEqual(next.recommendationConditions, { tastes: ['DECAF'] });
    assert.equal(db.messages.at(-1).context.slots.decafOnly, true);
  } finally {
    llm.json = original;
    env.anthropic.apiKey = key;
  }
});

test('증상은 Claude를 부르지 않고 고정 안내, 한도 초과(예약 실패)는 규칙·템플릿', async () => {
  const original = llm.json;
  try {
    let calls = 0;
    llm.json = async () => { calls++; return null; };
    stubDb();
    const symptom = await chat(1, '커피 마시고 가슴이 두근거려요', undefined, now);
    assert.deepEqual([symptom.intents, symptom.reply, calls], [['SYMPTOM'], symptomReply, 0]);
    // 한도 저장소가 예약을 거부하면(연결 실패 포함) Claude 없이 같은 판단으로 답합니다.
    const db = stubDb({ records: [intake('09:00', 150)] });
    pool.getConnection = async () => { throw new Error('quota unavailable'); };
    const limited = await chat(1, '기준 300으로 바꿔줘', undefined, now);
    assert.equal(calls, 0);
    assert.deepEqual(limited.actions, [{ type: 'CONFIRM_SETTING', change: { dailyLimitMg: 300 } }]);
    assert.equal(limited.reply, '하루 기준을 400mg에서 300mg으로 바꿀까요? 아래 버튼을 누르면 바뀌어요.');
    assert.equal(db.messages.at(-1).context.source, 'rules');
    const other = await chat(1, '주식 추천해 줘', undefined, now);
    assert.deepEqual([other.reply, other.suggestions.length], [otherReply, 3]);
  } finally {
    llm.json = original;
  }
});

test('리뷰: 일반 메뉴를 물은 뒤 "그럼 디카페인으로 한 잔 방금 마셨어"는 디카페인 메뉴로 다시 찾아 기록 미리보기를 만듭니다', async () => {
  const key = env.anthropic.apiKey;
  env.anthropic.apiKey = '';
  try {
    const decafRow = { price_id: '42', cafe_name: '행신 카페', menu_name: '디카페인 아메리카노', size: 'Regular', caffeine_mg: 5 };
    const db = stubDb({ menuRows: sql => (sql.includes('m.is_decaf = 1') ? [decafRow] : [americano]) });
    await chat(1, '아메리카노 L 마셔도 돼?', undefined, now, async () => ({ items: [] }));
    const result = await chat(1, '그럼 디카페인으로 한 잔 방금 마셨어', undefined, now, async () => ({ items: [] }));
    const lookup = db.lookups.at(-1);
    assert.ok(!lookup.sql.includes('p.price_id = CAST'), '이전 priceId로 찾지 않습니다');
    assert.ok(lookup.sql.includes('m.is_decaf = 1'));
    assert.deepEqual(result.actions, [{ type: 'CONFIRM_INTAKE', preview: {
      source: 'naturalLanguage', menuName: '디카페인 아메리카노', quantity: 1, consumedAt: now.toISOString(),
      menuId: '42', size: 'Regular', caffeineMg: 5, totalCaffeineMg: 5,
    } }]);
  } finally {
    env.anthropic.apiKey = key;
  }
});

test('리뷰: 기록에 필요한 잔 수·시각을 여러 발화로 답해도 이미 받은 값을 보존해 미리보기를 완성합니다', async () => {
  const key = env.anthropic.apiKey;
  env.anthropic.apiKey = '';
  const latte = { price_id: '51', cafe_name: '행신 카페', menu_name: '카페라떼', size: 'Regular', caffeine_mg: 75 };
  const preview = quantity => [{ type: 'CONFIRM_INTAKE', preview: {
    source: 'naturalLanguage', menuName: '카페라떼', quantity, consumedAt: '2026-12-07T04:00:00.000Z',
    menuId: '51', size: 'Regular', caffeineMg: 75, totalCaffeineMg: 75 * quantity,
  } }];
  try {
    // 시각 먼저 → 잔 수
    stubDb({ menuRows: [latte] });
    const first = await chat(1, '오후 1시에 라떼 마셨어', undefined, now);
    assert.equal(first.actions[0].type, 'CLARIFY');
    assert.match(first.actions[0].question, /몇 잔/);
    assert.deepEqual((await chat(1, '두 잔', undefined, now)).actions, preview(2));
    // 잔 수 먼저 → 시각
    stubDb({ menuRows: [latte] });
    const second = await chat(1, '라떼 두 잔 마셨어', undefined, now);
    assert.match(second.actions[0].question, /언제/);
    assert.deepEqual((await chat(1, '오후 1시', undefined, now)).actions, preview(2));
    // 메뉴 먼저 묻고 → 메뉴만 답해도 앞서 받은 잔 수·시각을 씁니다.
    stubDb({ menuRows: [latte] });
    const third = await chat(1, '방금 한 잔 마셨어', undefined, now);
    assert.match(third.actions[0].question, /어떤 음료/);
    const done = await chat(1, '라떼', undefined, now);
    assert.equal(done.actions[0].preview.quantity, 1);
    assert.equal(done.actions[0].preview.consumedAt, now.toISOString());
  } finally {
    env.anthropic.apiKey = key;
  }
});
