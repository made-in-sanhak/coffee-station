const assert = require('node:assert/strict');
const { randomBytes } = require('node:crypto');
const { once } = require('node:events');
const { test } = require('node:test');

process.env.NODE_ENV = 'test';
process.env.EXTRACTION_MODE = 'claude';
process.env.ANTHROPIC_API_KEY = 'fixture-key';
process.env.JWT_SECRET = randomBytes(32).toString('hex');
const { app } = require('../dist/app');
const { pool } = require('../dist/config/db');
const { signAccessToken } = require('../dist/modules/auth/tokens');
const { userStore } = require('../dist/modules/auth/userStore');
const { llm } = require('../dist/common/llm');

test('caffeine API confirms records, separates unknown from zero and isolates accounts', async () => {
  const fetch = global.fetch;
  const rows = new Map();
  const batches = new Map();
  const execute = async (sql, params) => {
    const [a, b, c, d] = params;
    if (sql.includes('FOR UPDATE')) return [[]];
    if (sql.includes('recommendation_quota')) return [[]];
    if (sql.includes('FROM menu_prices')) {
      const amounts = { 101: 75, 102: 250, 103: 251, 104: null };
      return [Object.hasOwn(amounts, a)
        ? [{ menuName: '라떼', size: 'Regular', temperature: 'ICE', caffeineMg: amounts[a] }] : []];
    }
    if (sql.startsWith('SELECT request_hash')) return [[batches.get(a + b)].filter(Boolean)];
    if (sql.startsWith('INSERT INTO caffeine_intake_batches')) {
      batches.set(a + b, { request_hash: c, intake_ids: JSON.parse(d) });
      return [[]];
    }
    if (sql.startsWith('INSERT INTO caffeine_intakes')) {
      rows.set(a, { id: a, userId: b, date: c, intake: JSON.parse(d) });
      return [[]];
    }
    if (sql.startsWith('SELECT id, intake')) return [params.slice(1).map(id => rows.get(id)).filter(row => row?.userId === a)];
    if (sql.startsWith('SELECT intake')) return [[...rows.values()].filter(row => row.userId === a && row.date === b)];
    if (sql.startsWith('SELECT user_id =')) return [rows.has(b) ? [{ owned: Number(rows.get(b).userId === a) }] : []];
    if (sql.startsWith('DELETE FROM caffeine_intakes')) {
      assert.equal(rows.get(a).userId, b);
      rows.delete(a);
      return [[]];
    }
    throw new Error(sql);
  };
  let snapshot;
  const connection = {
    execute,
    query: async () => [[{ now_ms: Date.now() }]],
    beginTransaction: async () => { snapshot = new Map(rows); },
    commit: async () => {},
    rollback: async () => {
      rows.clear();
      for (const [id, row] of snapshot) rows.set(id, row);
    },
    release() {},
  };
  pool.getConnection = async () => connection;
  pool.execute = execute;
  userStore.authenticate = async claims => ({ id: claims.userId, role: 'USER' });
  let extractedTime = null;
  const extract = llm.extract;
  // 모델이 함량(caffeineMg)을 지어내도 서버는 쓰지 않습니다.
  llm.extract = async () => ({ items: [{ menuName: '라떼', quantity: 1, consumedAt: extractedTime, caffeineMg: 800 }] });
  const server = app.listen(0, '127.0.0.1');
  try {
    await once(server, 'listening');
    const base = `http://127.0.0.1:${server.address().port}/api/caffeine`;
    const call = async (path, method = 'GET', body, userId = 7) => {
      const response = await fetch(base + path, {
        method,
        headers: {
          'Content-Type': 'application/json',
          ...(userId && { Authorization: `Bearer ${signAccessToken({
            userId, role: 'USER', sessionId: '11111111-1111-4111-8111-111111111111',
          })}` }),
        },
        body: JSON.stringify(body),
      });
      return { status: response.status, ...(await response.json()) };
    };
    assert.equal((await call('/daily', 'GET', undefined, 0)).status, 401);
    const preview = await call('/intakes/preview', 'POST', { message: '오전에 라떼 한 잔 마셨어' });
    assert.equal(preview.data.status, 'NEEDS_CLARIFICATION');
    assert.deepEqual(preview.data.items, [{ source: 'naturalLanguage', menuName: '라떼', quantity: 1 }]);
    assert.equal(rows.size, 0);
    for (const time of ['2026-02-30T09:00:00+09:00', '2026-02-29T09:00:00+09:00', '2028-02-29T24:00:00+09:00']) {
      extractedTime = time;
      const invalidPreview = await call('/intakes/preview', 'POST', { message: '라떼 한 잔' });
      assert.equal(invalidPreview.data.status, 'NEEDS_CLARIFICATION');
      assert.equal(invalidPreview.data.items[0].consumedAt, undefined);
    }
    extractedTime = '2028-02-29T09:00:00+09:00';
    const validPreview = await call('/intakes/preview', 'POST', { message: '라떼 한 잔' });
    assert.equal(validPreview.data.status, 'AWAITING_CONFIRMATION');
    assert.equal(validPreview.data.items[0].consumedAt, extractedTime);
    const leapDay = await call('/intakes/batch', 'POST', {
      idempotencyKey: 'leap-day', items: validPreview.data.items,
    });
    assert.equal(leapDay.status, 200);
    assert.equal(leapDay.data[0].consumedAt, '2028-02-29T00:00:00.000Z');
    assert.equal((await call('/intakes/preview', 'POST', { orderId: '10' })).status, 503);
    const entry = { source: 'manual', menuName: '음료', quantity: 2, consumedAt: '2026-11-29T15:00:00Z' };
    const body = { idempotencyKey: 'sample', items: [
      { ...entry, menuId: '101' }, { ...entry, labelCaffeineMg: 0 }, entry,
    ] };
    const result = await call('/intakes/batch', 'POST', body);
    assert.equal(result.status, 200);
    assert.deepEqual(result.data.map(row => row.totalCaffeineMg), [150, 0, null]);
    assert.equal(result.data[0].menuName, '라떼');
    assert.deepEqual((await call('/intakes/batch', 'POST', body)).data, result.data);
    assert.equal((await call('/intakes/batch', 'POST', { ...body, items: [entry] })).status, 409);
    assert.equal((await call('/intakes/batch', 'POST', {
      idempotencyKey: 'rejected', items: [entry, { ...entry, menuId: '99' }],
    })).status, 404);
    const daily = await call('/daily?date=2026-11-30');
    assert.equal(daily.data.knownCaffeineMg, 150);
    assert.equal(daily.data.unknownCount, 1);
    assert.equal(daily.data.items.length, 3);
    assert.equal(daily.data.remainingCaffeineMg, 250);
    assert.equal(daily.data.overReferenceMg, 0);
    for (const [menuId, projectedCaffeineMg, status] of [
      ['101', 225, 'BELOW_REFERENCE'], ['102', 400, 'AT_REFERENCE'],
      ['103', 401, 'ABOVE_REFERENCE'], ['104', null, 'UNKNOWN'],
    ]) {
      const assessment = await call('/assessment?date=2026-11-30&menuId=' + menuId);
      assert.equal(assessment.status, 200);
      assert.equal(assessment.data.projectedCaffeineMg, projectedCaffeineMg);
      assert.equal(assessment.data.status, status);
      assert.equal(assessment.data.unknownCount, 1);
      assert.deepEqual(assessment.data.recommendationConditions,
        status === 'ABOVE_REFERENCE' ? { tastes: ['DECAF'] } : null);
    }
    assert.equal((await call('/assessment?menuId=99')).status, 404);
    assert.equal((await call('/assessment?menuId=0')).status, 400);
    assert.equal((await call('/assessment?menuId=101', 'GET', undefined, 0)).status, 401);
    assert.equal((await call('/daily?date=2026-11-29')).data.items.length, 0);
    assert.equal((await call('/daily?date=2026-11-30', 'GET', undefined, 8)).data.items.length, 0);
    const deletePath = '/intakes/' + result.data[0].id;
    assert.equal((await call(deletePath, 'DELETE', undefined, 8)).status, 403);
    assert.equal((await call(deletePath, 'DELETE')).status, 200);
    assert.equal((await call('/daily?date=2026-11-30')).data.knownCaffeineMg, 0);
  } finally {
    llm.extract = extract;
    global.fetch = fetch;
    server.closeAllConnections();
    await new Promise(resolve => server.close(resolve));
  }
});
