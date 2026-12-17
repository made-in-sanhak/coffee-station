process.env.NODE_ENV = 'test';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const mysql = require('mysql2/promise');
const { randomBytes, randomUUID } = require('node:crypto');
const { once } = require('node:events');
const port = process.env.PRODUCTION_DEMO_TEST_PORT;
const appDb = 'coffee_caffeine_review_test_' + process.pid;
if (port) {
  process.env.DB_HOST = '127.0.0.1';
  process.env.DB_PORT = port;
  process.env.DB_USER = 'root';
  process.env.DB_PASSWORD = 'production-demo-test-only';
  process.env.DB_NAME = appDb;
}
process.env.JWT_SECRET = randomBytes(32).toString('hex');
process.env.EXTRACTION_MODE = 'mock';
process.env.MVP_CATALOG_MODE = 'mysql-seed';
const { menuCaffeineMgSql } = require('../dist/modules/caffeine/menuCaffeine');
const { referenceCaffeineMgSql } = require('../dist/modules/cafes/caffeineReferences');
const connectionOptions = { host: '127.0.0.1', port: Number(port),
  user: 'root', password: 'production-demo-test-only', multipleStatements: true };

test('reference caffeine is separate from measured SQL and respects explicit unknown, zero and scope',
  { skip: !port, timeout: 30000 }, async () => {
    const db = 'coffee_demo_caffeine_test_' + process.pid;
    assert.match(db, /^coffee_demo_caffeine_test_\d+$/);
    const conn = await mysql.createConnection(connectionOptions);
    try {
      await conn.query(`CREATE DATABASE ${db} CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`);
      await conn.changeUser({ database: db });
      await conn.query('CREATE TABLE cafes(cafe_id BIGINT PRIMARY KEY, name VARCHAR(100))');
      await conn.query("INSERT INTO cafes VALUES (990101,'Made_In_Sanhak'),(990102,'다른 매장')");
      async function read({ cafe = 990101, name = '아메리카노', size = 'Regular', temperature = 'HOT',
        decaf = 0, regular = null, large = null, option = false, mg = null, present = null } = {}) {
        const [[row]] = await conn.query(`SELECT ${menuCaffeineMgSql} AS mg, ${referenceCaffeineMgSql} AS referenceMg
          FROM (SELECT ? AS cafe_id, ? AS size, ? AS option_name) p
          CROSS JOIN (SELECT ? AS standard_name, ? AS is_decaf,
            CAST(? AS DECIMAL(10,3)) AS caffeine_regular_mg, CAST(? AS DECIMAL(10,3)) AS caffeine_large_mg) m
          CROSS JOIN (SELECT ? AS price_id, CAST(? AS DECIMAL(10,3)) AS caffeine_mg, ? AS caffeine_present) n`,
          [cafe, size, temperature, name, decaf, regular, large, option ? 1 : null, mg, present]);
        return row;
      }
      for (const temperature of ['HOT', 'ICE']) {
        for (const name of ['아메리카노', '카페라떼']) {
          assert.deepEqual(await read({ name, temperature }), { mg: null, referenceMg: 126 });
          assert.deepEqual(await read({ name, temperature, option: true }), { mg: null, referenceMg: null });
        }
      }
      assert.deepEqual(await read({ name: '에스프레소' }), { mg: null, referenceMg: 63 });
      assert.deepEqual(await read({ name: '개발용 아메리카노', size: '기본' }), { mg: null, referenceMg: 126 });
      for (const input of [{ mg: 100 }, { mg: 0 }, { mg: 123.45 }])
        assert.deepEqual(await read({ ...input, option: true }), { mg: input.mg, referenceMg: null });
      assert.deepEqual(await read({ option: true, present: 0 }), { mg: 0, referenceMg: null });
      assert.deepEqual(await read({ regular: 90.5 }), { mg: 90.5, referenceMg: null });
      assert.deepEqual(await read({ regular: 90.5, option: true }), { mg: null, referenceMg: null });
      for (const input of [{ cafe: 990102 }, { size: 'Large' }, { size: 'Tall' },
        { decaf: 1 }, { name: '디카페인 아메리카노' }, { name: '아이스티' },
        { name: '초코라떼' }, { temperature: 'UNKNOWN' }])
        assert.deepEqual(await read(input), { mg: null, referenceMg: null }, JSON.stringify(input));
      assert.deepEqual(await read({ cafe: 990102, regular: 77.7 }), { mg: 77.7, referenceMg: null });
      assert.deepEqual(await read({ size: 'Large', large: 190.5 }), { mg: 190.5, referenceMg: null });
      for (const name of ['made_in_sanhak', '다른 매장']) {
        await conn.query('UPDATE cafes SET name=? WHERE cafe_id=990101', [name]);
        assert.deepEqual(await read(), { mg: null, referenceMg: null });
      }
    } finally {
      await conn.query(`DROP DATABASE IF EXISTS ${db}`);
      await conn.end();
    }
  });

test('real HTTP/MySQL: 260mg + unknown stays UNKNOWN; owner 110mg -> null survives patch and reread',
  { skip: !port, timeout: 60000 }, async () => {
    assert.match(appDb, /^coffee_caffeine_review_test_\d+$/);
    const conn = await mysql.createConnection(connectionOptions);
    let server;
    let pool;
    try {
      await conn.query(`CREATE DATABASE ${appDb} CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`);
      await conn.changeUser({ database: appDb });
      const { deploy } = require('../scripts/production-db.cjs');
      await deploy(conn, { apply: true, database: appDb, backup: 'isolated-review-test', maintenance: true, seed: false }, () => {});
      ({ pool } = require('../dist/config/db'));
      const { userStore } = require('../dist/modules/auth/userStore');
      const { newRefreshToken, signAccessToken } = require('../dist/modules/auth/tokens');
      const owner = await userStore.upsertKakaoUser({ kakaoId: 'caffeine-review-owner', nickname: 'owner', profileImageUrl: null });
      const sessionId = randomUUID(), refresh = newRefreshToken();
      await userStore.saveRefreshToken(owner.id, refresh.hash, refresh.expiresAt, sessionId);
      const token = signAccessToken({ userId: owner.id, role: owner.role, sessionId });
      await conn.query("INSERT INTO cafes(cafe_id,owner_id,name,address,latitude,longitude) VALUES(990101,?,'Made_In_Sanhak','주소',37.61255,126.83415)", [owner.id]);
      await conn.query("INSERT INTO menus(menu_id,standard_name,category) VALUES(701,'아메리카노','COFFEE'),(702,'카페라떼','LATTE')");
      await conn.query("INSERT INTO menu_prices(price_id,cafe_id,menu_id,size,option_name,price,source,owner_verified,verified_at) VALUES(701,990101,701,'Regular','HOT',1700,'OWNER',1,CURRENT_DATE),(702,990101,702,'Regular','HOT',2200,'OWNER',1,CURRENT_DATE)");
      const { app } = require('../dist/app');
      server = app.listen(0, '127.0.0.1');
      await once(server, 'listening');
      async function call(url, method = 'GET', body) {
        const response = await fetch('http://127.0.0.1:' + server.address().port + url, {
          method, headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
          ...(body === undefined ? {} : { body: JSON.stringify(body) }),
        });
        const result = await response.json();
        assert.equal(response.status, 200, JSON.stringify(result));
        return result.data;
      }
      const menus = () => call('/api/cafes/990101/menus');
      const refs = () => call('/api/cafes/990101/caffeine-references');
      const initial = await menus();
      assert.equal(initial.find(m => m.id === '701').caffeineMg, null);
      assert.equal(initial.find(m => m.id === '702').caffeineMg, null);
      assert.ok(initial.every(m => !Object.hasOwn(m, 'referenceCaffeineMg')));
      assert.deepEqual((await refs()).map(m => [m.menuId, m.referenceCaffeineMg, m.measured, m.basis]),
        [['701',126,false,'REFERENCE_RECIPE'],['702',126,false,'REFERENCE_RECIPE']]);
      const consumedAt = new Date(Date.now() - 60000).toISOString();
      const date = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Seoul' }).format(new Date(consumedAt));
      const save = items => call('/api/caffeine/intakes/batch', 'POST', { idempotencyKey: randomUUID(), items });
      await save([{ source: 'manual', menuName: '기존 기록', consumedAt, quantity: 1, labelCaffeineMg: 260 }]);
      const assessment = await call('/api/caffeine/assessment?date=' + date + '&menuId=701');
      assert.equal(assessment.status, 'UNKNOWN');
      assert.equal(assessment.knownCaffeineMg, 260);
      assert.equal(assessment.projectedCaffeineMg, null);
      assert.equal(assessment.candidate.caffeineMg, null);
      const saved = await save([{ source: 'manual', menuId: '701', menuName: '아메리카노', consumedAt, quantity: 1 }]);
      assert.equal(saved[0].caffeineMg, null);
      assert.equal(saved[0].totalCaffeineMg, null);
      const daily = await call('/api/caffeine/daily?date=' + date);
      assert.equal(daily.knownCaffeineMg, 260);
      assert.equal(daily.unknownCount, 1);
      const { buildSnapshot } = require('../dist/modules/caffeineCoach/snapshot');
      const snapshot = await buildSnapshot(owner.id, new Date(consumedAt), 400);
      assert.equal(snapshot.exactTodayMg, 260);
      assert.equal(snapshot.remainingExactMg, 140);
      assert.equal(snapshot.todayUnknownCount, 1);
      const { lookupMenu } = require('../dist/modules/caffeineCoach/steps');
      const lookup = await lookupMenu({ name: null, size: null, decafOnly: false, priceId: '701' });
      assert.equal(lookup.status, 'FOUND');
      assert.equal(lookup.menu.caffeineMg, null);
      let latte = (await menus()).find(m => m.id === '702');
      latte = await call('/api/owner/menus/702', 'PATCH', { caffeineMg: 110, revision: latte.revision });
      assert.equal(latte.caffeineMg, 110);
      assert.equal((await menus()).find(m => m.id === '702').caffeineMg, 110);
      assert.ok(!(await refs()).some(m => m.menuId === '702'));
      latte = await call('/api/owner/menus/702', 'PATCH', { caffeineMg: null, revision: latte.revision });
      assert.equal(latte.caffeineMg, null);
      assert.equal((await menus()).find(m => m.id === '702').caffeineMg, null);
      assert.ok(!(await refs()).some(m => m.menuId === '702'));
      const [[nutrition]] = await conn.query('SELECT caffeine_mg FROM menu_option_caffeine WHERE price_id=702');
      assert.equal(nutrition.caffeine_mg, null);
      // Owner input replaces the reference but never rewrites the earlier unknown intake.
      const americano = (await menus()).find(m => m.id === '701');
      await call('/api/owner/menus/701', 'PATCH', { caffeineMg: 120, revision: americano.revision });
      assert.equal((await call('/api/caffeine/daily?date=' + date)).knownCaffeineMg, 260);
      assert.ok(!(await refs()).some(m => m.menuId === '701'));
    } finally {
      if (server) { server.closeAllConnections(); await new Promise(resolve => server.close(resolve)); }
      if (pool) await pool.end();
      await conn.query(`DROP DATABASE IF EXISTS ${appDb}`);
      await conn.end();
    }
  });
