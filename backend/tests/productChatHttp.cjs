const { test } = require('node:test');
const assert = require('node:assert/strict');
const { once } = require('node:events');
const { fork } = require('node:child_process');
const { randomBytes, randomUUID } = require('node:crypto');
const { readFile } = require('node:fs/promises');
const { join } = require('node:path');
const { createPool } = require('mysql2/promise');

process.env.NODE_ENV = 'test';
process.env.EXTRACTION_MODE = 'claude';
process.env.ANTHROPIC_API_KEY = 'test-key';
process.env.MVP_CATALOG_MODE = 'mysql-seed';
process.env.JWT_SECRET = randomBytes(32).toString('hex');
const { userStore } = require('../dist/modules/auth/userStore');
const { signAccessToken } = require('../dist/modules/auth/tokens');
const { app } = require('../dist/app');
const { pool } = require('../dist/config/db');
const { MockQuotaStore } = require('../dist/modules/recommendations/quota');
const { MysqlQuotaStore } = require('../dist/modules/recommendations/mysqlQuota');
const { claudeOutput } = require('./fixtures/productChatServer.cjs');
const { llm } = require('../dist/common/llm');

test('product routes require a session, and only the owner can confirm the signed conditions', async t => {
  const searches = [];
  const combinedMessage = '디카페인 아메리카노 5천 원 이하인 조용한 카페 찾아줘';
  let aiCalls = 0;
  const quota = new MockQuotaStore();
  t.mock.method(MysqlQuotaStore.prototype, 'reserve', quota.reserve.bind(quota));
  t.mock.method(MysqlQuotaStore.prototype, 'release', quota.release.bind(quota));
  t.mock.method(userStore, 'authenticate', async claims =>
    claims.userId === 3 ? null : { id: claims.userId, role: claims.role });
  const token = userId => signAccessToken({ userId, role: 'USER' });
  const request = global.fetch;
  const extract = llm.extract;
  llm.extract = async ({user, schema}) => {
    aiCalls++;
    if (user === combinedMessage) {
      assert.ok(schema.properties.conditions.required.includes('menuName'));
      assert.ok(schema.properties.evidence.required.includes('menuName'));
      return {
        conditions: {maxPrice: 5000, purpose: null, tastes: [], menuName: '디카페인 아메리카노', features: ['QUIET']},
        evidence: {maxPrice: '5천 원 이하', purpose: null, tastes: null, menuName: '디카페인 아메리카노', features: '조용한'},
        unresolved: [],
      };
    }
    return claudeOutput();
  };
  t.mock.method(pool, 'query', async ({sql}, params) => {
    searches.push({sql, params});
    if (sql.includes('review_rank'))
      return [[{cafe_id: '11', content: '조용해요.', source: 'USER', verified: 0}]];
    return [[{
      cafe_id: '11', cafe_name: '행신 카페', address: '행신로 1',
      latitude: '37.62', longitude: '126.83', rating_avg: '0', review_count: 0,
      has_drive_thru: 0, price_id: '101', menu_name: '디카페인 아메리카노',
      category: 'COFFEE', size: '기본', option_name: 'ICE',
      price: 3000, source: 'DEMO', price_scope: 'STORE', option_rank: 1, caffeine_mg: 5,
    }]];
  });
  const server = app.listen(0, '127.0.0.1');
  try {
    await once(server, 'listening');
    const base = `http://127.0.0.1:${server.address().port}/api/recommendations`;
    const post = (path, body, accessToken = token(1)) => request(base + path, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}) },
      body: JSON.stringify(body),
    });

    for (const path of ['/search', '/chat/prepare', '/chat/confirm']) {
      assert.equal((await post(path, {}, null)).status, 401);
      assert.equal((await post(path, {}, token(3))).status, 401);
    }
    const search = await post('/search', { conditions: { maxPrice: 3000 } });
    assert.equal(search.status, 200);
    assert.equal((await search.json()).data.items[0].matchedMenu.caffeineMg, 5);
    assert.equal(aiCalls, 0);
    const prepared = await post('/chat/prepare', {
      message: combinedMessage, selectedConditions: {maxPrice: null, purpose: null, tastes: []},
    });
    assert.equal(prepared.status, 200);
    assert.equal(aiCalls, 1);
    const { data: { proposalId, conditions, status } } = await prepared.json();
    assert.equal(status, 'AWAITING_CONFIRMATION');
    assert.equal(conditions.menuName, '디카페인 아메리카노');
    assert.equal((await post('/chat/confirm', { proposalId, confirmed: true, userId: 1 }, token(2))).status, 409);
    assert.equal((await post('/chat/confirm', { proposalId })).status, 409);
    const confirmed = await post('/chat/confirm', {
      proposalId, confirmed: true, conditions: { maxPrice: 3000 },
    });
    assert.equal(confirmed.status, 200);
    const {data: {items: [item]}} = await confirmed.json();
    assert.equal(item.matchedMenu.name, '디카페인 아메리카노');
    assert.match(item.reasons[0], /조용해요/);
    assert.deepEqual(searches.map(search => search.params), [[3000], [5000, '아메리카노', '디카페인아메리카노'], ['11']]);
    assert.match(searches[1].sql, /p\.price <= \?/);
    assert.match(searches[1].sql, /m\.is_decaf = 1/);
    assert.match(searches[1].sql, /REGEXP_REPLACE\(LOWER\(m\.standard_name\).* IN \(\?, \?\)/);
    assert.equal(aiCalls, 1);
    for (let attempt = 1; attempt < 10; attempt++) {
      assert.equal((await post('/chat/prepare', { message: '5천 원 이하 디카페인 메뉴를 찾아줘' })).status, 200);
    }
    assert.equal((await post('/chat/prepare', { message: '5천 원 이하 디카페인 메뉴를 찾아줘' })).status, 429);
    assert.equal(aiCalls, 10);
    assert.equal((await post('/search', { conditions: {} })).status, 200);
    assert.equal((await post('/chat/prepare', { message: '5천 원 이하 디카페인 메뉴를 찾아줘' }, token(2))).status, 200);
    assert.equal(aiCalls, 11);
  } finally {
    llm.extract = extract;
    server.closeAllConnections();
    await new Promise(resolve => server.close(resolve));
  }
});

test('two backend processes share live sessions, proposal signing and the MySQL recommendation budget', {
  skip: !process.env.QUOTA_TEST_PORT, timeout: 20_000,
}, async t => {
  const settings = {
    host: '127.0.0.1', port: Number(process.env.QUOTA_TEST_PORT),
    database: 'coffee_quota_test', user: 'quota_test', password: 'quota-test-local',
    timezone: '+09:00', multipleStatements: true,
  };
  const db = createPool(settings);
  const users = [];
  t.after(async () => {
    try {
      for (const id of users) {
        const key = `product-recommendation:${id}`;
        await db.execute('DELETE FROM recommendation_quota_attempts WHERE user_id = ?', [key]);
        await db.execute('DELETE FROM recommendation_quota_users WHERE user_id = ?', [key]);
        await db.execute('DELETE FROM users WHERE user_id = ?', [id]);
      }
    } finally { await db.end(); }
  });
  // 실제 검색 SQL은 인증 리뷰도 조회합니다. 두 프로세스 모두 운영과 같은 스키마를 사용합니다.
  for (const file of ['schema.sql', 'migrations/001_recommendation_quota.sql',
    'migrations/006_community_schema.sql', 'migrations/011_commerce.sql',
    'migrations/013_caffeine_coach.sql', 'migrations/014_receipt_coupons.sql',
    'migrations/015_service_completion.sql', 'migrations/018_review_deletion.sql']) {
    await db.query(await readFile(join(__dirname, '../sql', file), 'utf8'));
  }
  const session = async () => {
    const id = randomBytes(16).toString('hex');
    const [{ insertId: userId }] = await db.execute('INSERT INTO users (kakao_id, nickname) VALUES (?, ?)', [id, '추천 테스트']);
    users.push(userId);
    const sessionId = randomUUID();
    await db.execute('INSERT INTO refresh_tokens (user_id, token_hash, session_id, expires_at) VALUES (?, ?, ?, ?)',
      [userId, randomBytes(32).toString('hex'), sessionId, new Date(Date.now() + 3_600_000)]);
    return { sessionId, token: signAccessToken({ userId, role: 'USER', sessionId }) };
  };
  const [alice, bob] = await Promise.all([session(), session()]);
  const start = async () => {
    const child = fork(join(__dirname, 'fixtures/productChatServer.cjs'), [], {
      env: { ...process.env, DB_HOST: settings.host, DB_PORT: String(settings.port), DB_NAME: settings.database,
        DB_USER: settings.user, DB_PASSWORD: settings.password },
    });
    const exited = once(child, 'exit');
    t.after(async () => {
      if (child.connected) child.disconnect();
      await exited;
    });
    const address = await Promise.race([
      once(child, 'message').then(([port]) => `http://127.0.0.1:${port}/api/recommendations`),
      exited.then(([code]) => { throw new Error(`Test backend exited before listening (${code})`); }),
    ]);
    return (path, body, { token } = alice) => fetch(address + path, {
      method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify(body),
    });
  };
  const [a, b] = await Promise.all([start(), start()]);
  const input = { message: '5천 원 이하 디카페인 메뉴를 찾아줘' };
  const first = await a('/chat/prepare', input);
  assert.equal(first.status, 200, await first.clone().text());
  const { data: { proposalId } } = await first.json();
  const confirm = { proposalId, confirmed: true };
  assert.equal((await b('/chat/confirm', confirm)).status, 200);
  assert.equal((await b('/chat/confirm', confirm, bob)).status, 409);
  for (let count = 1; count < 10; count++) {
    assert.equal((await (count % 2 ? b : a)('/chat/prepare', input)).status, 200);
  }
  assert.equal((await b('/chat/prepare', input)).status, 429);
  assert.equal((await b('/chat/prepare', input, bob)).status, 200);
  await db.execute('UPDATE refresh_tokens SET revoked_at = NOW() WHERE session_id = ?', [alice.sessionId]);
  assert.equal((await b('/chat/confirm', confirm)).status, 401);
});
