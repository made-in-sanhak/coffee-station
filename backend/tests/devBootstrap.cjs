const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { randomBytes } = require('node:crypto');
process.env.NODE_ENV = 'test';
const {
  prepareDevelopmentDatabase,
} = require('../scripts/prepare-development-db.cjs');
test('automatic setup refuses remote databases before making any connection', async () => {
  await assert.rejects(
    prepareDevelopmentDatabase({
      db: { host: 'rds.example.com', name: 'app', user: 'app' },
    }),
    /로컬 DB/,
  );
});
test('a failed development setup never opens the HTTP server', async () => {
  const module = require('../scripts/prepare-development-db.cjs'),
    original = module.prepareDevelopmentDatabase;
  const { env } = require('../dist/config/env');
  const saved = { ...env };
  const { app } = require('../dist/app');
  const originalListen = app.listen;
  let listened = false;
  try {
    env.nodeEnv = 'development';
    env.devDbAutoSetup = true;
    module.prepareDevelopmentDatabase = async () => {
      throw new Error('setup rejected');
    };
    app.listen = () => {
      listened = true;
      throw new Error('must not listen');
    };
    await assert.rejects(
      require('../dist/server').startServer(),
      /setup rejected/,
    );
    assert.equal(listened, false);
  } finally {
    Object.assign(env, saved);
    module.prepareDevelopmentDatabase = original;
    app.listen = originalListen;
  }
});

test('both MVP modes start without DB preparation even with an inherited true flag', async t => {
  // Capture rapid startup logs so Node 22's test IPC receives only test events.
  t.mock.method(console, 'log', () => {});
  const { mvpSettings } = require('../scripts/start-mvp.cjs');
  const { env, loadSettings } = require('../dist/config/env');
  const module = require('../scripts/prepare-development-db.cjs');
  const original = module.prepareDevelopmentDatabase;
  const saved = { ...env };
  let prepared = 0;
  try {
    module.prepareDevelopmentDatabase = async () => {
      prepared++;
      throw new Error('MVP must not modify its database');
    };
    for (const mode of ['mock', 'mysql-seed']) {
      for (const flag of [undefined, 'false', 'true']) {
        Object.assign(
          env,
          loadSettings(mvpSettings(mode, { DEV_DB_AUTO_SETUP: flag })),
          { port: 0, host: '127.0.0.1' },
        );
        const server = await require('../dist/server').startServer();
        await new Promise(resolve => server.close(resolve));
        assert.equal(env.devDbAutoSetup, false);
        assert.equal(env.catalogMode, mode);
      }
    }
    assert.equal(prepared, 0);
  } finally {
    module.prepareDevelopmentDatabase = original;
    Object.assign(env, saved);
  }
});
test(
  'fresh dev server is ready with all cafe/menu/review data; restarts preserve user content',
  { skip: !process.env.DEV_BOOTSTRAP_TEST },
  async t => {
    t.mock.method(console, 'log', () => {});
    const mysql = require('mysql2/promise'),
      { env } = require('../dist/config/env');
    assert.match(env.db.name, /^coffee_features_test_\d+$/);
    const { name: database, ...settings } = env.db;
    const conn = await mysql.createConnection({
      ...settings,
      database,
      multipleStatements: true,
      dateStrings: true,
    });
    const backupDir = await fs.mkdtemp(
      path.join(os.tmpdir(), 'coffee-db-backup-'),
    );
    const opts = { db: env.db, backupDir, log: () => {} };
    const [initial] = await conn.query('SHOW TABLES');
    assert.equal(initial.length, 0);
    const saved = { ...env },
      serverModule = require('../dist/server');
    let server, concurrentServer;
    try {
      env.nodeEnv = 'development';
      env.devDbAutoSetup = true;
      env.devSeedHaengsin = true;
      env.port = 0;
      env.host = '127.0.0.1';
      env.catalogMode = 'mysql-seed';
      env.jwtSecret = randomBytes(32).toString('hex');
      // Only this validated EMPTY disposable test DB may be dropped. Both
      // callers must see it missing before either starts CREATE DATABASE.
      await conn.query('DROP DATABASE ' + mysql.escapeId(database));
      const createConnection = mysql.createConnection.bind(mysql);
      let missing = 0,
        release;
      const bothMissing = new Promise(resolve => {
        release = resolve;
      });
      const connectionMock = t.mock.method(
        mysql,
        'createConnection',
        async options => {
          try {
            return await createConnection(options);
          } catch (error) {
            if (
              options.database === database &&
              error.code === 'ER_BAD_DB_ERROR'
            ) {
              if (++missing === 2) release();
              let timer;
              try {
                await Promise.race([
                  bothMissing,
                  new Promise((_, reject) => {
                    timer = setTimeout(
                      () =>
                        reject(
                          new Error('Concurrent missing DB barrier timed out'),
                        ),
                      10000,
                    );
                  }),
                ]);
              } finally {
                clearTimeout(timer);
              }
            }
            throw error;
          }
        },
      );
      try {
        const starts = await Promise.allSettled([
          serverModule.startServer(),
          serverModule.startServer(),
        ]);
        [server, concurrentServer] = starts.map(result =>
          result.status === 'fulfilled' ? result.value : undefined,
        );
        for (const result of starts)
          if (result.status === 'rejected') throw result.reason;
        assert.equal(missing, 2);
      } finally {
        connectionMock.mock.restore();
      }
      await conn.changeUser({ database });
      concurrentServer.closeAllConnections();
      await new Promise(resolve => concurrentServer.close(resolve));
      concurrentServer = undefined;
      const url = 'http://127.0.0.1:' + server.address().port;
      const health = await (await fetch(url + '/health')).json();
      assert.equal(health.data.db, 'ok');
      const cafes = await (await fetch(url + '/api/cafes')).json();
      assert.equal(cafes.data.length, 21);
      const menus = await (await fetch(url + '/api/cafes/9001/menus')).json();
      assert.ok(menus.data.length > 2);
      const paikMenus = (await (await fetch(url + '/api/cafes/9007/menus')).json()).data;
      for (const [name, size, temperature, caffeineMg] of [
        ['아메리카노', 'Regular', 'HOT', 197],
        ['아메리카노', 'Regular', 'ICE', 166],
        ['아메리카노', '빽사이즈', 'ICE', 293],
        ['초코라떼', 'Regular', 'HOT', 15.78],
        ['초코라떼', 'Regular', 'ICE', 15.76],
      ]) {
        const menu = paikMenus.find(m => m.name === name && m.size === size && m.temperature === temperature);
        assert.equal(menu?.caffeineMg, caffeineMg);
      }
      const [[nutrition]] = await conn.query(`
        SELECT SUM(p.cafe_id BETWEEN 9001 AND 9008) originals,
               SUM(p.cafe_id BETWEEN 9009 AND 9021) branches
        FROM menu_option_caffeine n JOIN menu_prices p USING (price_id)`);
      assert.equal(Number(nutrition.originals), 466);
      assert.equal(Number(nutrition.branches), 782);
      const [classified] = await conn.query(`
        SELECT m.standard_name, m.category, m.is_decaf, m.has_milk
        FROM menus m JOIN brands b USING (brand_id)
        WHERE (b.name,m.standard_name) IN (('메가MGC커피','카라멜마끼아또'),
          ('빽다방','디카페인 아메리카노'), ('우지커피','바닐라라떼'),
          ('빽다방','디카페인 바닐라라떼'))
        ORDER BY b.name, m.standard_name`);
      assert.deepEqual(classified.map(m => [m.standard_name, m.category, m.is_decaf, m.has_milk]), [
        ['카라멜마끼아또', 'COFFEE', 0, 1],
        ['디카페인 바닐라라떼', 'LATTE', 1, 1],
        ['디카페인 아메리카노', 'COFFEE', 1, 0],
        ['바닐라라떼', 'LATTE', 0, 0],
      ]);
      const [[purchaseTables]] = await conn.query(
        'SELECT (SELECT COUNT(*) FROM user_purchases) purchases, (SELECT COUNT(*) FROM purchase_batches) batches',
      );
      assert.deepEqual(purchaseTables, { purchases: 0, batches: 0 });
      const reviews = await (
        await fetch(url + '/api/reviews?cafeId=9001')
      ).json();
      assert.equal(reviews.data.length, 5);
      const [brands] = await conn.query(
        'SELECT name,COUNT(*) n FROM brands GROUP BY name',
      );
      assert.equal(brands.length, 8);
      assert.ok(brands.every(b => Number(b.n) === 1));
      const [before] = await conn.query(
        'SELECT (SELECT COUNT(*) FROM menu_prices) prices,(SELECT COUNT(*) FROM community_reviews) reviews',
      );
      assert.equal(Number(before[0].prices), 2740);
      assert.equal(Number(before[0].reviews), 105);
      await conn.query(
        "INSERT INTO users(user_id,kakao_id,nickname) VALUES(999,'999999','user-content')",
      );
      const { signAccessToken } = require('../dist/modules/auth/tokens');
      const { userStore } = require('../dist/modules/auth/userStore');
      const sessionId = '11111111-1111-4111-8111-111111111111';
      await userStore.saveRefreshToken(999, randomBytes(32).toString('hex'), new Date(Date.now() + 3600000), sessionId);
      const authorization = `Bearer ${signAccessToken({
        userId: 999, role: 'USER', sessionId,
      })}`;
      const headers = { Authorization: authorization, 'Content-Type': 'application/json' };
      const orderedOptions = [
        ['아메리카노', 'Regular', 'HOT'],
        ['아메리카노', 'Regular', 'ICE'],
        ['아메리카노', '빽사이즈', 'ICE'],
        ['딸기라떼', 'Regular', 'ICE'],
      ];
      const batch = {
        idempotencyKey: 'paik-caffeine-integration',
        items: orderedOptions.map(([name, size, temperature]) => {
          const menu = paikMenus.find(m => m.name === name && m.size === size && m.temperature === temperature);
          assert.ok(menu, `${name} ${size} ${temperature}`);
          return {
            source: 'manual', menuId: menu.id, menuName: menu.name,
            quantity: 1, consumedAt: '2026-11-29T15:00:00Z',
          };
        }),
      };
      const save = () => fetch(url + '/api/caffeine/intakes/batch', {
        method: 'POST', headers, body: JSON.stringify(batch),
      });
      const savedResponse = await save();
      assert.equal(savedResponse.status, 200);
      const { data: savedIntakes } = await savedResponse.json();
      assert.deepEqual(savedIntakes.map(item => item.caffeineMg), [197, 166, 293, null]);
      assert.deepEqual(savedIntakes.map(item => item.totalCaffeineMg), [197, 166, 293, null]);
      const retry = await save();
      assert.equal(retry.status, 200);
      assert.deepEqual((await retry.json()).data, savedIntakes);
      const dailyResponse = await fetch(url + '/api/caffeine/daily?date=2026-11-30', { headers });
      assert.equal(dailyResponse.status, 200);
      const { data: daily } = await dailyResponse.json();
      assert.equal(daily.knownCaffeineMg, 656);
      assert.equal(daily.remainingCaffeineMg, 0);
      assert.equal(daily.overReferenceMg, 256);
      assert.equal(daily.unknownCount, 1);
      assert.equal(daily.items.length, 4);
      const [[storedIntakes]] = await conn.query(
        "SELECT COUNT(*) AS n FROM caffeine_intakes WHERE user_id = 999 AND consumed_on = '2026-11-30'",
      );
      assert.equal(Number(storedIntakes.n), 4);
      const assessmentDate = '2026-12-01';
      const baseline = await fetch(url + '/api/caffeine/intakes/batch', {
        method: 'POST', headers,
        body: JSON.stringify({
          idempotencyKey: 'paik-caffeine-assessment',
          items: batch.items.slice(0, 2).map(item => ({ ...item, consumedAt: assessmentDate + 'T00:00:00+09:00' })),
        }),
      });
      assert.equal(baseline.status, 200);
      const assess = async menuId => {
        const response = await fetch(url + '/api/caffeine/assessment?date=' + assessmentDate + '&menuId=' + menuId, { headers });
        assert.equal(response.status, 200);
        return (await response.json()).data;
      };
      const warning = await assess(batch.items[2].menuId);
      assert.equal(warning.knownCaffeineMg, 363);
      assert.equal(warning.remainingCaffeineMg, 37);
      assert.equal(warning.projectedCaffeineMg, 656);
      assert.equal(warning.status, 'ABOVE_REFERENCE');
      const recommendations = await fetch(url + '/api/recommendations/search', {
        method: 'POST', headers, body: JSON.stringify({ conditions: { ...warning.recommendationConditions, knownCaffeineOnly: true } }),
      });
      assert.equal(recommendations.status, 200);
      const decafItems = (await recommendations.json()).data.items;
      assert.ok(decafItems.length > 0);
      assert.ok(decafItems.every(item => typeof item.matchedMenu.caffeineMg === 'number'));
      const decafIce = paikMenus.find(m => m.name === '디카페인 아메리카노' && m.size === 'Regular' && m.temperature === 'ICE');
      const alternative = await assess(decafIce.id);
      assert.equal(alternative.projectedCaffeineMg, 364.2);
      assert.equal(alternative.status, 'BELOW_REFERENCE');
      const afterAssessment = await fetch(url + '/api/caffeine/daily?date=' + assessmentDate, { headers });
      assert.equal((await afterAssessment.json()).data.items.length, 2);
      await conn.query(
        "INSERT INTO community_reviews(id,cafe_id,author_id,author_nickname,rating,content) VALUES('manual-review',9001,999,'user-content',4,'KEEP ME')",
      );
      await conn.query(
        "UPDATE menu_prices SET price=8765,source='OWNER' WHERE price_id=(SELECT id FROM (SELECT MIN(price_id) id FROM menu_prices) q)",
      );
      await conn.query(
        "INSERT INTO community_review_images(id,review_id,position,mime_type,image_data) VALUES('00000000-0000-4000-8000-000000000001','manual-review',0,'image/png',X'00FF01')",
      );
      const [originalDate] = await conn.query(
        "SELECT created_at FROM community_reviews WHERE id='manual-review'",
      );
      await conn.query(
        'UPDATE cafes SET latitude=37.6000000 WHERE cafe_id=9001',
      );
      // Re-apply seed and canonical-schema steps to prove retry/recovery is additive.
      await conn.query(
        "DELETE FROM app_migrations WHERE id LIKE 'dev-haengsin-%' OR id='006_community_schema'",
      );
      const results = await Promise.all([
        prepareDevelopmentDatabase(opts),
        prepareDevelopmentDatabase(opts),
      ]);
      assert.ok(results.some(r => r.backupFile));
      const [r] = await conn.query(
        "SELECT content FROM community_reviews WHERE id='manual-review'",
      );
      assert.equal(r[0].content, 'KEEP ME');
      const [after] = await conn.query(
        'SELECT (SELECT COUNT(*) FROM menu_prices) prices,(SELECT COUNT(*) FROM community_reviews) reviews',
      );
      assert.equal(after[0].prices, before[0].prices);
      assert.equal(Number(after[0].reviews), 106);
      const [location] = await conn.query(
        'SELECT latitude FROM cafes WHERE cafe_id=9001',
      );
      assert.equal(Number(location[0].latitude), 37.6);
      const [price] = await conn.query(
        "SELECT COUNT(*) n FROM menu_prices WHERE price=8765 AND source='OWNER'",
      );
      assert.equal(Number(price[0].n), 1);
      const files = await fs.readdir(backupDir);
      assert.ok(files.length);
      const sql = await fs.readFile(path.join(backupDir, files[0]), 'utf8');
      assert.ok(sql.includes('KEEP ME'));
      assert.ok(sql.includes('created_at'));
      const repeat = await prepareDevelopmentDatabase(opts);
      assert.equal(repeat.applied.length, 0);
      assert.equal(repeat.backupFile, null);
      const [legacy] = await conn.query(
        "SELECT COALESCE(MAX(menu_id), 0) + 1 id FROM menus",
      );
      const legacyId = legacy[0].id;
      const legacyName = '디카페인 기존 함량 테스트';
      await conn.execute(
        "INSERT INTO menus (menu_id, standard_name, category, is_decaf, caffeine_regular_mg, caffeine_large_mg) VALUES (?, ?, 'DECAF', 1, 4, 7)",
        [legacyId, legacyName],
      );
      await conn.execute(
        `INSERT INTO menu_prices (price_id, cafe_id, menu_id, size, option_name, price, source, verified_at)
         SELECT ids.max_id + sizes.offset_id, 9007, ?, sizes.size, 'ICE', 1, 'DEMO', CURRENT_DATE()
         FROM (SELECT MAX(price_id) max_id FROM menu_prices) ids
         CROSS JOIN (SELECT 1 offset_id, 'Tall' size UNION ALL SELECT 2, 'Jumbo' UNION ALL SELECT 3, ' Large ') sizes`,
        [legacyId],
      );
      const updatedMenus = (await (await fetch(url + '/api/cafes/9007/menus')).json()).data;
      const legacyOptions = ['Tall', 'Jumbo', ' Large '].map(size => {
        const menu = updatedMenus.find(m => m.name === legacyName && m.size === size);
        assert.ok(menu, size);
        return menu;
      });
      assert.deepEqual(legacyOptions.map(menu => menu.caffeineMg), [null, null, 7]);
      const legacySaved = await fetch(url + '/api/caffeine/intakes/batch', {
        method: 'POST', headers, body: JSON.stringify({
          idempotencyKey: 'legacy-size-fallback', items: legacyOptions.map(menu => ({
            source: 'manual', menuId: menu.id, menuName: menu.name,
            quantity: 1, consumedAt: '2026-11-30T03:00:00Z',
          })),
        }),
      });
      assert.equal(legacySaved.status, 200);
      const legacyIntakes = (await legacySaved.json()).data;
      assert.deepEqual(legacyIntakes.map(item => item.caffeineMg), legacyOptions.map(menu => menu.caffeineMg));
      const largeOption = legacyOptions[2];
      const knownDecaf = async () => {
        const response = await fetch(url + '/api/recommendations/search', {
          method: 'POST', headers,
          body: JSON.stringify({ conditions: { maxPrice: 1, tastes: ['DECAF'], knownCaffeineOnly: true } }),
        });
        assert.equal(response.status, 200);
        const { data } = await response.json();
        return data.items.map(({ matchedMenu }) => [matchedMenu.id, matchedMenu.caffeineMg]);
      };
      assert.deepEqual(await knownDecaf(), [[largeOption.id, 7]]);
      await conn.execute(
        'INSERT INTO menu_option_caffeine (price_id, caffeine_mg, verified_at) VALUES (?, NULL, CURRENT_DATE())',
        [largeOption.id],
      );
      assert.deepEqual(await knownDecaf(), []);
      await conn.execute('UPDATE menu_option_caffeine SET caffeine_mg = 0 WHERE price_id = ?', [largeOption.id]);
      assert.deepEqual(await knownDecaf(), [[largeOption.id, 0]]);
      // Recreate the upgrade state with the price seed already recorded and no official caffeine rows.
      const editedPriceId = batch.items[1].menuId;
      await conn.query('DELETE FROM menu_option_caffeine WHERE source_url IS NOT NULL');
      await conn.query("DELETE FROM app_migrations WHERE id LIKE 'dev-caffeine-options-%'");
      await conn.query("UPDATE users SET role='OWNER' WHERE user_id=999");
      await conn.query('UPDATE cafes SET owner_id=999 WHERE cafe_id=9007');
      const ownerAuthorization = 'Bearer ' + signAccessToken({ userId: 999, role: 'OWNER', sessionId });
      const edited = await fetch(url + '/api/owner/menus/' + editedPriceId, {
        method: 'PATCH',
        headers: { ...headers, Authorization: ownerAuthorization },
        body: JSON.stringify({ name: '점주 수정 아메리카노', size: 'Tall', temperature: 'HOT', caffeineMg: 123.45 }),
      });
      assert.equal(edited.status, 200, await edited.text());
      const upgraded = await prepareDevelopmentDatabase(opts);
      assert.ok(upgraded.applied.some(id => id.startsWith('dev-caffeine-options-')));
      assert.ok(!upgraded.applied.some(id => id.startsWith('dev-haengsin-')));
      // 기준점 9007이 점주 매장으로 바뀌면 9018·9019에 원본 함량을 전파하지 않는다.
      const [[official]] = await conn.query(`
        SELECT SUM(p.cafe_id BETWEEN 9001 AND 9008) originals,
               SUM(p.cafe_id IN (9018,9019)) ownerBranches,
               SUM(p.cafe_id IN (9011,9013)) megaBranches
        FROM menu_option_caffeine n JOIN menu_prices p USING (price_id)
        WHERE n.source_url IS NOT NULL`);
      assert.equal(Number(official.originals), 465);
      assert.equal(Number(official.ownerBranches), 0);
      assert.equal(Number(official.megaBranches), 126);
      const [[ownerValue]] = await conn.execute(
        'SELECT n.caffeine_mg, n.source_url, p.size, p.option_name, m.standard_name FROM menu_option_caffeine n JOIN menu_prices p ON p.price_id=n.price_id JOIN menus m ON m.menu_id=p.menu_id WHERE n.price_id=?',
        [editedPriceId],
      );
      assert.equal(Number(ownerValue.caffeine_mg), 123.45);
      assert.equal(ownerValue.source_url, null);
      assert.equal(ownerValue.size, 'Tall');
      assert.equal(ownerValue.option_name, 'HOT');
      assert.equal(ownerValue.standard_name, '점주 수정 아메리카노');
      assert.deepEqual((await prepareDevelopmentDatabase(opts)).applied, []);
      server.closeAllConnections();
      await new Promise(r => server.close(r));
      server = undefined;
      await conn.query(sql);
      const [restored] = await conn.query(
        "SELECT content,created_at FROM community_reviews WHERE id='manual-review'",
      );
      assert.equal(restored[0].content, 'KEEP ME');
      assert.equal(restored[0].created_at, originalDate[0].created_at);
      const [image] = await conn.query(
        "SELECT image_data FROM community_review_images WHERE review_id='manual-review'",
      );
      assert.deepEqual(image[0].image_data, Buffer.from([0, 255, 1]));
    } finally {
      if (concurrentServer) {
        concurrentServer.closeAllConnections();
        await new Promise(resolve => concurrentServer.close(resolve));
      }
      if (server) {
        server.closeAllConnections();
        await new Promise(r => server.close(r));
      }
      Object.assign(env, saved);
      await conn.end();
      await require('../dist/config/db').pool.end();
    }
  },
);
