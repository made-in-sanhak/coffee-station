process.env.NODE_ENV = 'test';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const mysql = require('mysql2/promise');
const { menuCaffeineMgSql } = require('../dist/modules/caffeine/menuCaffeine');
const port = process.env.PRODUCTION_DEMO_TEST_PORT;

test('Made_In_Sanhak caffeine SQL: missing values, stored values, scope and integer defaults',
  { skip: !port, timeout: 30000 }, async () => {
    const db = 'coffee_demo_caffeine_test_' + process.pid;
    assert.match(db, /^coffee_demo_caffeine_test_\d+$/);
    const conn = await mysql.createConnection({ host: '127.0.0.1', port: Number(port),
      user: 'root', password: 'production-demo-test-only' });
    try {
      await conn.query(`CREATE DATABASE ${db} CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`);
      await conn.changeUser({ database: db });
      await conn.query('CREATE TABLE cafes(cafe_id BIGINT PRIMARY KEY, name VARCHAR(100))');
      await conn.query("INSERT INTO cafes VALUES (990101,'Made_In_Sanhak'),(990102,'다른 매장')");
      async function read({ cafe = 990101, name = '아메리카노', size = 'Regular', temperature = 'HOT',
        decaf = 0, regular = null, large = null, option = false, mg = null, present = null } = {}) {
        const [[row]] = await conn.query(`SELECT ${menuCaffeineMgSql} AS mg
          FROM (SELECT ? AS cafe_id, ? AS size, ? AS option_name) p
          CROSS JOIN (SELECT ? AS standard_name, ? AS is_decaf,
            CAST(? AS DECIMAL(10,3)) AS caffeine_regular_mg, CAST(? AS DECIMAL(10,3)) AS caffeine_large_mg) m
          CROSS JOIN (SELECT ? AS price_id, CAST(? AS DECIMAL(10,3)) AS caffeine_mg, ? AS caffeine_present) n`,
          [cafe, size, temperature, name, decaf, regular, large, option ? 1 : null, mg, present]);
        return row.mg;
      }
      for (const temperature of ['HOT', 'ICE']) {
        for (const name of ['아메리카노', '카페라떼']) {
          assert.equal(await read({ name, temperature }), 126);
          assert.equal(await read({ name, temperature, option: true }), 126);
        }
      }
      assert.equal(await read({ name: '에스프레소' }), 63);
      assert.equal(await read({ name: '개발용 아메리카노', size: '기본' }), 126);
      assert.equal(await read({ name: '카페라떼', temperature: 'ICE', option: true, mg: 100 }), 100);
      assert.equal(await read({ name: '아이스티', option: true, mg: 0 }), 0);
      assert.equal(await read({ option: true, mg: 0 }), 0);
      assert.equal(await read({ option: true, present: 0 }), 0);
      assert.equal(await read({ option: true, mg: 123.45 }), 123.45);
      assert.equal(await read({ regular: 90.5 }), 90.5);
      assert.equal(await read({ regular: 90.5, option: true }), 126);
      for (const input of [{ cafe: 990102 }, { size: 'Large' }, { size: 'Tall' },
        { decaf: 1 }, { name: '디카페인 아메리카노' }, { name: '아이스티' },
        { name: '초코라떼' }, { temperature: 'UNKNOWN' }]) {
        assert.equal(await read(input), null, JSON.stringify(input));
      }
      assert.equal(await read({ cafe: 990102, regular: 77.7 }), 77.7);
      assert.equal(await read({ cafe: 990102, option: true, mg: 88.8 }), 88.8);
      assert.equal(await read({ size: 'Large', large: 190.5 }), 190.5);
      await conn.query("UPDATE cafes SET name='made_in_sanhak' WHERE cafe_id=990101");
      assert.equal(await read(), null);
      await conn.query("UPDATE cafes SET name='다른 매장' WHERE cafe_id=990101");
      assert.equal(await read(), null);
    } finally {
      await conn.query(`DROP DATABASE IF EXISTS ${db}`);
      await conn.end();
    }
  });
