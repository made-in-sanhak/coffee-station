const { test } = require('node:test');
const assert = require('node:assert/strict');
const { once } = require('node:events');
const { randomUUID } = require('node:crypto');
process.env.NODE_ENV = 'test';

test('owner invitations and developer login against isolated MySQL', { skip: !process.env.OWNER_INVITE_TEST_DB }, async t => {
  assert.match(process.env.DB_NAME || '', /^coffee_owner_test_\d+$/);
  const { pool } = require('../dist/config/db');
  const fs = require('node:fs/promises');
  const path = require('node:path');
  const conn = await pool.getConnection();
  try {
    for (const file of ['schema.sql', 'migrations/006_community_schema.sql', 'migrations/007_owner_invites.sql', 'migrations/008_owner_management.sql', 'migrations/011_commerce.sql', 'migrations/016_commerce_deal_closure.sql']) {
      const sql = await fs.readFile(path.join(__dirname, '../sql', file), 'utf8');
      for (const statement of sql.replace(/^\s*--.*$/gm, '').split(';').filter(value => value.trim())) await conn.query(statement);
    }
    await conn.query("INSERT INTO cafes(cafe_id,name,address,latitude,longitude) VALUES(9003,'기준 매장','테스트 주소',37.61,126.83),(101,'연결 대상','주소',37.61,126.83),(102,'만료 대상','주소',37.61,126.83)");
    await conn.query("INSERT INTO menus(menu_id,standard_name,category) VALUES(1,'카페라떼','COFFEE')");
    await conn.query("INSERT INTO menu_prices(price_id,cafe_id,menu_id,size,option_name,price,source,verified_at) VALUES(1,9003,1,'Regular','ICE',3000,'DEMO',CURRENT_DATE)");
  } finally { conn.release(); }
  const { env } = require('../dist/config/env');
  env.nodeEnv = 'development'; env.host = '127.0.0.1';
  process.env.DEV_OWNER_ACCESS = 'true'; process.env.DEV_OWNER_CODE = 'DEVOWN';
  const { userStore } = require('../dist/modules/auth/userStore');
  const { newRefreshToken, signAccessToken } = require('../dist/modules/auth/tokens');
  const session = async (name, role = 'USER') => {
    const user = await userStore.upsertKakaoUser({ kakaoId: name, nickname: name, profileImageUrl: null });
    await pool.query('UPDATE users SET role=? WHERE user_id=?', [role, user.id]);
    const refresh = newRefreshToken(), sessionId = randomUUID();
    await userStore.saveRefreshToken(user.id, refresh.hash, refresh.expiresAt, sessionId);
    return { id: user.id, accessToken: signAccessToken({ userId: user.id, role, sessionId }) };
  };
  const admin = await session('admin', 'ADMIN'), alice = await session('alice'), bob = await session('bob');
  const { app } = require('../dist/app');
  const server = app.listen(0, '127.0.0.1'); await once(server, 'listening');
  const request = async (url, body, token) => {
    const response = await fetch('http://127.0.0.1:' + server.address().port + url, {
      method: body === undefined ? 'GET' : 'POST', headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}) },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
    return { status: response.status, ...(await response.json()) };
  };
  try {
    await t.test('only admins issue codes; verify does not consume; simultaneous accept has one winner', async () => {
      assert.equal((await request('/api/owner/invites', { cafeId: '101' })).status, 401);
      assert.equal((await request('/api/owner/invites', { cafeId: '101' }, alice.accessToken)).status, 403);
      const issued = await request('/api/owner/invites', { cafeId: '101' }, admin.accessToken);
      assert.equal(issued.status, 201);
      const code = issued.data.code;
      const [stored] = await pool.query('SELECT code_hash,used_at FROM owner_invites WHERE cafe_id=101');
      assert.notEqual(stored[0].code_hash, code); assert.equal(stored[0].used_at, null);
      const check = await request('/api/owner/invites/verify', { code }, alice.accessToken);
      assert.equal(check.data.valid, true);
      const results = await Promise.all([alice, bob].map(user => request('/api/owner/invites/accept', { code }, user.accessToken)));
      assert.deepEqual(results.map(value => value.status).sort(), [200, 409]);
      const winner = results[0].status === 200 ? alice : bob;
      const [rows] = await pool.query('SELECT owner_id FROM cafes WHERE cafe_id=101');
      assert.equal(Number(rows[0].owner_id), winner.id);
      assert.equal((await request('/api/owner/invites/verify', { code }, winner.accessToken)).data.valid, false);
      assert.equal((await request('/api/owner/invites', { cafeId: '101' }, admin.accessToken)).status, 409);
    });
    await t.test('attempt budget spans verify and accept; expiry and reissue invalidate codes', async () => {
      const user = await session('attempts');
      for (let i = 0; i < 5; i++) {
        const result = await request('/api/owner/invites/verify', { code: 'ZZZZZZ' }, user.accessToken);
        assert.equal(result.data.remainingAttempts, 4 - i);
      }
      assert.equal((await request('/api/owner/invites/accept', { code: 'ZZZZZZ' }, user.accessToken)).status, 429);
      const first = await request('/api/owner/invites', { cafeId: '102' }, admin.accessToken);
      const second = await request('/api/owner/invites', { cafeId: '102' }, admin.accessToken);
      const fresh = await session('expiry');
      assert.equal((await request('/api/owner/invites/verify', { code: first.data.code }, fresh.accessToken)).data.valid, false);
      await pool.query('UPDATE owner_invites SET expires_at=DATE_SUB(NOW(),INTERVAL 1 SECOND) WHERE cafe_id=102');
      assert.equal((await request('/api/owner/invites/verify', { code: second.data.code }, fresh.accessToken)).data.valid, false);
    });
    await t.test('successful developer logins reset the failure budget', async () => {
      for (let i = 0; i < 12; i++) {
        const login = await request('/auth/dev/owner', { code: 'DEVOWN' });
        assert.equal(login.status, 200, JSON.stringify(login));
      }
      for (let round = 0; round < 2; round++) {
        for (let i = 0; i < 9; i++) {
          assert.equal((await request('/auth/dev/owner', { code: 'WRONG1' })).status, 401);
        }
        assert.equal((await request('/auth/dev/owner', { code: 'DEVOWN' })).status, 200);
      }
    });
    await t.test('developer session links only the test cafe and serves a real dashboard; production denies its JWT and refresh', async () => {
      const before = await pool.query('SELECT owner_id FROM cafes WHERE cafe_id=9003');
      // A pre-existing development installation must migrate rather than collide with its reserved ID.
      await pool.query("UPDATE cafes SET name='개발용 점주 테스트 매장',latitude=37.6148,longitude=126.8345 WHERE cafe_id=990101");
      assert.equal((await request('/auth/dev/owner', { code: 'WRONG1' })).status, 401);
      const login = await request('/auth/dev/owner', { code: 'DEVOWN' });
      assert.equal(login.status, 200, JSON.stringify(login));
      const token = login.data.accessToken;
      const [profile] = await pool.query('SELECT name,latitude,longitude FROM cafes WHERE cafe_id=990101');
      assert.equal(profile[0].name,'Made_In_Sanhak');
      assert.equal(Number(profile[0].latitude),37.61255);
      assert.equal(Number(profile[0].longitude),126.83415);
      assert.equal((await request('/api/owner/invites/verify', { code: 'DEVOWN' }, token)).data.cafe.id, '990101');
      const accepted = await request('/api/owner/invites/accept', { code: 'DEVOWN' }, token);
      assert.equal(accepted.status, 200); assert.equal(accepted.data.menuCount, 1);
      assert.equal((await request('/api/owner/dashboard', undefined, token)).data.cafes[0].id, '990101');
      assert.equal((await request('/api/owner/me', undefined, token)).data.linked, true);
      assert.equal((await request('/api/owner/invites/verify', { code: 'DEVOWN' }, alice.accessToken)).data.valid, false);
      assert.deepEqual((await pool.query('SELECT owner_id FROM cafes WHERE cafe_id=9003'))[0], before[0]);
      env.nodeEnv = 'production';
      assert.equal((await request('/auth/dev/owner', { code: 'DEVOWN' })).status, 404);
      assert.equal((await request('/api/owner/me', undefined, token)).status, 401);
      assert.equal((await request('/api/auth/refresh', { refreshToken: login.data.refreshToken })).status, 401);
      env.nodeEnv = 'development'; process.env.DEV_OWNER_ACCESS = 'false';
      assert.equal((await request('/api/owner/me', undefined, token)).status, 401);
    });
    await t.test('ten failed developer logins still block a correct code', async () => {
      env.nodeEnv = 'development'; process.env.DEV_OWNER_ACCESS = 'true';
      assert.equal((await request('/auth/dev/owner', { code: 'DEVOWN' })).status, 200);
      for (let i = 0; i < 10; i++) {
        assert.equal((await request('/auth/dev/owner', { code: 'WRONG1' })).status, 401);
      }
      assert.equal((await request('/auth/dev/owner', { code: 'DEVOWN' })).status, 429);
    });
    await t.test('expired attempts reset, but failed session issuance does not reset the budget', async () => {
      const now = Date.now();
      const clock = t.mock.method(Date, 'now', () => now + 16 * 60000);
      try {
        assert.equal((await request('/auth/dev/owner', { code: 'DEVOWN' })).status, 200);
        for (let i = 0; i < 9; i++) {
          assert.equal((await request('/auth/dev/owner', { code: 'WRONG1' })).status, 401);
        }
        const log = t.mock.method(console, 'error', () => {});
        const failure = t.mock.method(userStore, 'saveRefreshToken', async () => { throw new Error('fixture session failure'); });
        try {
          assert.equal((await request('/auth/dev/owner', { code: 'DEVOWN' })).status, 500);
        } finally { failure.mock.restore(); log.mock.restore(); }
        assert.equal((await request('/auth/dev/owner', { code: 'DEVOWN' })).status, 429);
      } finally { clock.mock.restore(); }
    });
  } finally {
    await new Promise(resolve => server.close(resolve));
    await pool.end();
  }
});
