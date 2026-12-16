process.env.NODE_ENV = "test";
const port = process.env.PRODUCTION_DEMO_TEST_PORT;
if (port) {
  process.env.DB_HOST = "127.0.0.1";
  process.env.DB_PORT = port;
  process.env.DB_USER = "root";
  process.env.DB_PASSWORD = "production-demo-test-only";
  process.env.DB_NAME = "coffee_deploy_test_" + process.pid;
}
const { test } = require("node:test");
const assert = require("node:assert/strict");
const mysql = require("mysql2/promise");
const fs = require("node:fs/promises");
const path = require("node:path");
const { fork } = require("node:child_process");
const { once } = require("node:events");
const { deploy, seedPreflight } = require("../scripts/production-db.cjs");

test(
  "actual MySQL: initial four-table RDS, stable IDs, seed refresh, replay and shared OCR cap",
  { skip: !port, timeout: 60000 },
  async (t) => {
    const db = process.env.DB_NAME;
    assert.match(db, /^coffee_deploy_test_\d+$/);
    const conn = await mysql.createConnection({
      host: "127.0.0.1",
      port: Number(port),
      user: "root",
      password: "production-demo-test-only",
      multipleStatements: true,
    });
    const { pool } = require("../dist/config/db");
    try {
      await conn.query(
        "CREATE DATABASE " +
          db +
          " CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci"
      );
      await conn.changeUser({ database: db });
      await conn.query(
        await fs.readFile(
          path.join(__dirname, "fixtures/rds-initial-schema.sql"),
          "utf8"
        )
      );
      await conn.query(
        "INSERT INTO brands(brand_id,name) VALUES(10,'투썸플레이스'),(100,'비대상'); INSERT INTO cafes(cafe_id,brand_id,name,address,latitude,longitude) VALUES(9001,10,'투썸플레이스 행신역점','old',1,1),(888,100,'보존 매장','보존 주소',2,2); INSERT INTO menus(menu_id,standard_name,category) VALUES(50,'아메리카노','COFFEE'); INSERT INTO menu_prices(price_id,cafe_id,menu_id,size,option_name,price,source,verified_at) VALUES(501,9001,50,'Regular','HOT',999,'DEMO','2026-01-01'),(502,888,50,'Regular','HOT',1234,'OWNER','2026-01-01')"
      );
      const before = (
        await conn.query("SELECT * FROM menu_prices WHERE price_id=502")
      )[0];
      await conn.query(
        "UPDATE menu_prices SET source='OWNER' WHERE price_id=501"
      );
      await assert.rejects(
        deploy(conn, { apply: false, seed: true }, () => {}),
        /보호할 가격/
      );
      assert.equal((await conn.query("SHOW TABLES"))[0].length, 4);
      await conn.query(
        "UPDATE menu_prices SET source='COLLECTED' WHERE price_id=501"
      );
      // 기본 계획 모드는 테이블도 만들지 않는다.
      await deploy(conn, { apply: false, seed: true }, () => {});
      assert.equal((await conn.query("SHOW TABLES"))[0].length, 4);
      for (const file of ["008_menu_option_caffeine.sql", "010_owner_option_caffeine.sql"])
        await conn.query(await fs.readFile(path.join(__dirname, "../sql/migrations", file), "utf8"));
      await conn.query(`INSERT INTO menu_option_caffeine(price_id,caffeine_mg,serving_ml,source_url,verified_at)
        VALUES(502,123.45,350,'https://example.com/nutrition','2026-01-01')`);
      const opts = {
        apply: true,
        database: db,
        backup: "isolated-test-snapshot",
        maintenance: true,
        seed: true,
        seedConfirmed: true,
      };
      await deploy(conn, opts, () => {});
      const [[existingCaffeine]] = await conn.query(`SELECT CAST(caffeine_mg AS DOUBLE) caffeineMg,
        caffeine_present, serving_ml, source_url FROM menu_option_caffeine WHERE price_id=502`);
      assert.deepEqual(existingCaffeine, { caffeineMg: 123.45, caffeine_present: null,
        serving_ml: 350, source_url: "https://example.com/nutrition" });
      assert.equal(
        (
          await conn.query("SELECT price FROM menu_prices WHERE price_id=501")
        )[0][0].price,
        4500
      );
      assert.equal(
        (
          await conn.query("SELECT source FROM menu_prices WHERE price_id=501")
        )[0][0].source,
        "DEMO"
      );
      assert.deepEqual(
        (await conn.query("SELECT * FROM menu_prices WHERE price_id=502"))[0],
        before
      );
      const [[counts]] = await conn.query(
        "SELECT (SELECT COUNT(*) FROM cafes) cafes,(SELECT COUNT(*) FROM menu_prices) prices"
      );
      assert.equal(Number(counts.cafes), 22);
      assert.equal(Number(counts.prices), 2741);
      assert.equal(
        (await conn.query("SELECT COUNT(*) n FROM community_reviews"))[0][0].n,
        0
      );
      const steps = (
        await conn.query(
          "SELECT * FROM deployment_schema_steps WHERE status<>'APPLIED'"
        )
      )[0];
      assert.equal(steps.length, 0);
      await deploy(conn, opts, () => {});
      assert.deepEqual(
        (
          await conn.query(
            "SELECT (SELECT COUNT(*) FROM cafes) cafes,(SELECT COUNT(*) FROM menu_prices) prices"
          )
        )[0][0],
        counts
      );
      await t.test("지도에 같은 브랜드의 동일 판매 옵션만 연결하고 기존 함량을 지킨다", async () => {
        const { nearby } = require("../dist/modules/cafes/router");
        const { haengsinSeedParts } = require("../scripts/haengsin-seed.cjs");
        const [, supplement] = haengsinSeedParts(
          await fs.readFile(path.join(__dirname, "../sql/seeds/haengsin_caffeine.sql"), "utf8"), "caffeine"
        );
        const map = (menu) => nearby(
          { latitude: "37.6119", longitude: "126.8341", radius: "1000", menu, temperature: "ICE" },
          async (sql, params) => (await conn.query(sql, params))[0]
        );
        const vanilla = (await map("바닐라 라떼")).find(c => c.id === "9011");
        assert.equal(vanilla.menus.length, 1);
        assert.equal(vanilla.menus[0].caffeineMg, 236);
        const decaf = await map("디카페인 아메리카노");
        assert.ok(decaf.some(c => c.id === "9007"));
        assert.ok(decaf.every(c => c.id !== "9011"));
        assert.ok((await map("카라멜 마키아또")).some(c => c.id === "9011"));

        const [[flags]] = await conn.query(
          "SELECT has_milk, category FROM menus JOIN menu_prices USING(menu_id) WHERE price_id=?",
          [vanilla.menus[0].id]
        );
        assert.deepEqual(flags, { has_milk: 1, category: "LATTE" });

        await conn.beginTransaction();
        try {
          const id = vanilla.menus[0].id;
          await conn.query("UPDATE cafes SET has_drive_thru=1 WHERE cafe_id=9011");
          await conn.query("UPDATE menu_option_caffeine SET caffeine_mg=42, source_url=NULL WHERE price_id=?", [id]);
          await conn.query(supplement);
          const updated = (await map("바닐라라떼")).find(c => c.id === "9011");
          assert.deepEqual(updated.tags, ["DT"]);
          assert.equal(updated.menus[0].caffeineMg, 42);
          await conn.query("DELETE FROM menu_option_caffeine WHERE price_id=?", [id]);
          await conn.query("UPDATE menu_prices SET source='OWNER', owner_verified=1 WHERE price_id=?", [id]);
          await conn.query(supplement);
          const owner = (await map("바닐라라떼")).find(c => c.id === "9011");
          assert.equal(owner.menus[0].caffeineMg, null);
        } finally {
          await conn.rollback();
        }
      });

      const seed = await fs.readFile(
        path.join(__dirname, "../sql/seeds/haengsin.sql"),
        "utf8"
      );
      await conn.query(
        "UPDATE menu_prices SET source='OWNER' WHERE price_id=501"
      );
      await assert.rejects(seedPreflight(conn, seed), /보호할 가격/);
      await conn.query(
        "UPDATE menu_prices SET source='DEMO' WHERE price_id=501"
      );
      const {
        reserveOcrAttempts,
      } = require("../dist/modules/receipts/ocrBudget");
      const [[clock]] = await conn.query(
        "SELECT DATE_FORMAT(UTC_TIMESTAMP()+INTERVAL 9 HOUR,'%Y-%m') month"
      );
      const childRun = async () => {
        const child = fork(
          path.join(__dirname, "fixtures/ocrReservation.cjs"),
          [],
          { env: { ...process.env, TEST_BUDGET_MONTH: clock.month } }
        );
        const exited = once(child, "exit");
        const [codes] = await Promise.race([
          once(child, "message"),
          exited.then(() => {
            throw Error("OCR test child exited early");
          }),
        ]);
        assert.equal((await exited)[0], 0);
        return codes;
      };
      const attempts = (await Promise.all([childRun(), childRun()])).flat();
      assert.equal(attempts.filter((x) => x === 200).length, 5);
      assert.equal(attempts.filter((x) => x === 429).length, 7);
      assert.equal(
        (await conn.query("SELECT attempted FROM ocr_monthly_budget"))[0][0]
          .attempted,
        5
      );
      await assert.rejects(
        reserveOcrAttempts(clock.month, 6, 1),
        (e) => e.status === 503
      );
      await assert.rejects(
        reserveOcrAttempts("2000-01", 5, 1),
        (e) => e.status === 503
      );
      // 영수증·메뉴판 실제 호출 경로도 같은 DB 한도를 소비한다. 제공자만 대체한다.
      const { env } = require("../dist/config/env");
      const { scanReceipt } = require("../dist/routes/receipts");
      const {
        readMenuPhotos,
        menuPhotos,
      } = require("../dist/modules/menuBoard/ocr");
      const saved = {
        nodeEnv: env.nodeEnv,
        db: env.db,
        productionDemo: env.productionDemo,
      };
      const setting = {
        CLOVA_OCR_BUDGET_MONTH: clock.month,
        CLOVA_OCR_CALL_LIMIT: "5",
        CLOVA_OCR_URL: "https://test.apigw.ntruss.com/general",
        CLOVA_OCR_SECRET: "test-only",
      };
      const oldSetting = Object.fromEntries(
        Object.keys(setting).map((k) => [k, process.env[k]])
      );
      const originalFetch = global.fetch;
      let sent = 0;
      try {
        env.nodeEnv = "production";
        env.productionDemo = { map: false, recommendations: false, ocr: true };
        env.db = { ...env.db, sslCaFile: "/test/ca.pem" };
        Object.assign(process.env, setting);
        await conn.query("UPDATE ocr_monthly_budget SET attempted=0");
        const body = {
          type: "image/jpeg",
          base64: Buffer.from([255, 216, 255, 217]).toString("base64"),
        };
        const settings = {
          url: new URL("https://test.apigw.ntruss.com/document/receipt"),
          secret: "test-only",
          budget: {
            month: clock.month,
            limit: 5,
            directory: "/unused-in-production",
            userId: "1",
          },
        };
        const send = async () => {
          sent++;
          return Response.json({
            images: [
              {
                inferResult: "SUCCESS",
                receipt: {
                  result: { storeInfo: { name: { text: "테스트" } } },
                },
              },
            ],
          });
        };
        assert.equal(
          (await scanReceipt(body, settings, send)).storeName,
          "테스트"
        );
        await assert.rejects(
          scanReceipt(body, settings, async () => {
            sent++;
            throw Error("provider unavailable");
          }),
          (e) => e.status === 502
        );
        await conn.query("UPDATE ocr_monthly_budget SET attempted=4");
        global.fetch = async () => {
          sent++;
          throw Error("provider unavailable");
        };
        await assert.rejects(
          readMenuPhotos(menuPhotos([body, body]), "2"),
          (e) => e.status === 429
        );
        assert.equal(sent, 2); // 여러 장은 전부 예약 불가하면 0회 전송
        await assert.rejects(
          readMenuPhotos(menuPhotos([body]), "2"),
          (e) => e.status === 502
        );
        await assert.rejects(
          scanReceipt(
            body,
            { ...settings, budget: { ...settings.budget, userId: "3" } },
            send
          ),
          (e) => e.status === 429
        );
        assert.equal(sent, 3);
        assert.equal(
          (await conn.query("SELECT attempted FROM ocr_monthly_budget"))[0][0]
            .attempted,
          5
        );
        // 한 장의 빠른 실패가 다른 장의 진행 중 슬롯을 해제하지 않아야 한다.
        await conn.query("UPDATE ocr_monthly_budget SET attempted=0");
        let finish,
          ready,
          running = 0;
        const waiting = new Promise((resolve) => {
          finish = resolve;
        });
        const started = new Promise((resolve) => {
          ready = resolve;
        });
        global.fetch = async () => {
          if (++running === 1) throw Error("first page failed");
          ready();
          await waiting;
          return Response.json({ images: [] });
        };
        const batch = readMenuPhotos(menuPhotos([body, body]), "4").then(
          () => null,
          (error) => error
        );
        try {
          await started;
          await assert.rejects(
            readMenuPhotos(menuPhotos([body]), "4"),
            (e) => e.status === 429
          );
          assert.equal(running, 2);
        } finally {
          finish();
        }
        assert.equal((await batch).status, 502);
      } finally {
        Object.assign(env, saved);
        global.fetch = originalFetch;
        for (const [k, v] of Object.entries(oldSetting)) {
          if (v === undefined) delete process.env[k];
          else process.env[k] = v;
        }
      }
      // 실패하거나 내용이 바뀐 migration은 자동 재실행하지 않는다.
      await conn.query(
        "UPDATE deployment_schema_steps SET status='STARTED' WHERE id='012_ocr_budget'"
      );
      await assert.rejects(
        deploy(conn, opts, () => {}),
        /미완료/
      );
      const empty = db + "_empty";
      await conn.query(
        "CREATE DATABASE " +
          empty +
          " CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci"
      );
      try {
        await conn.changeUser({ database: empty });
        await deploy(conn, { ...opts, database: empty, seed: false }, () => {});
        const [[emptyCount]] = await conn.query("SELECT COUNT(*) n FROM users");
        assert.equal(Number(emptyCount.n), 0);
        await deploy(conn, { ...opts, database: empty, seed: false }, () => {});
      } finally {
        await conn.query("DROP DATABASE " + empty);
      }
    } finally {
      await pool.end();
      await conn.query("DROP DATABASE IF EXISTS " + db);
      await conn.end();
    }
  }
);
