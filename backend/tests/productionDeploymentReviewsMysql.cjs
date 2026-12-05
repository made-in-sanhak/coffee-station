process.env.NODE_ENV = "test";
const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const path = require("node:path");
const os = require("node:os");
const mysql = require("mysql2/promise");
const { once } = require("node:events");
const { deploy } = require("../scripts/production-db.cjs");
const port = process.env.PRODUCTION_DEMO_TEST_PORT;
const settings = {
  host: "127.0.0.1",
  port: Number(port),
  user: "root",
  password: "production-demo-test-only",
  multipleStatements: true,
};
const sql = path.join(__dirname, "../sql");
let sequence = 0;

async function withDatabase(work) {
  const name = `coffee_deploy_review_${process.pid}_${++sequence}`;
  assert.match(name, /^coffee_deploy_review_\d+_\d+$/);
  const conn = await mysql.createConnection(settings);
  try {
    await conn.query(
      "CREATE DATABASE " +
        name +
        " CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci"
    );
    await conn.changeUser({ database: name });
    await work(conn, {
      apply: true,
      database: name,
      backup: "review-test-only",
      maintenance: true,
      seed: false,
    });
  } finally {
    await conn.query("DROP DATABASE IF EXISTS " + name);
    await conn.end();
  }
}

// 이전 배포에는 없었던 신규 단계가 대기 중인 상태를 격리 DB에 재현한다.
async function pendingOcrMigration(conn) {
  await conn.query(
    "DELETE FROM deployment_schema_steps WHERE id='012_ocr_budget'; DELETE FROM app_migrations WHERE id='012_ocr_budget'; DROP TABLE ocr_monthly_budget"
  );
}

function observedConnection(conn, mutations, afterLock) {
  return new Proxy(conn, {
    get(target, property) {
      if (["query", "execute"].includes(property))
        return async (...args) => {
          const statement = typeof args[0] === "string" ? args[0] : args[0].sql;
          if (
            /^\s*(CREATE|ALTER|INSERT|UPDATE|DELETE|DROP|RENAME|TRUNCATE)\b/i.test(
              statement
            )
          )
            mutations.push(statement);
          const result = await target[property](...args);
          if (
            statement.includes("GET_LOCK(CONCAT('coffee-deploy:'") &&
            afterLock
          )
            await afterLock();
          return result;
        };
      const value = target[property];
      return typeof value === "function" ? value.bind(target) : value;
    },
  });
}

test(
  "all unfinished history blocks omitted seed plans and writes, including a failure appearing at lock acquisition",
  { skip: !port, timeout: 30000 },
  async () => {
    await withDatabase(async (conn, opts) => {
      await deploy(conn, opts, () => {});
      await pendingOcrMigration(conn);
      const failedId = "production-haengsin-refresh-v1";
      const recordFailure = (connection) =>
        connection.execute(
          "INSERT INTO deployment_schema_steps(id,checksum,status,backup_reference) VALUES(?,?,'STARTED','test-only')",
          [failedId, "a".repeat(64)]
        );
      await recordFailure(conn);
      const mutations = [];
      const observed = observedConnection(conn, mutations);
      for (const apply of [false, true]) {
        await assert.rejects(
          deploy(observed, { ...opts, apply }, () => {}),
          /미완료 적용 단계: production-haengsin-refresh-v1/
        );
        assert.equal(mutations.length, 0);
      }
      // 테스트 상태를 복원하여 계획 이후 발생한 실패를 별도로 재현한다.
      await conn.execute("DELETE FROM deployment_schema_steps WHERE id=?", [
        failedId,
      ]);
      const other = await mysql.createConnection({
        ...settings,
        database: opts.database,
      });
      try {
        const raced = observedConnection(conn, mutations, () =>
          recordFailure(other)
        );
        await assert.rejects(
          deploy(raced, opts, () => {}),
          /미완료 적용 단계: production-haengsin-refresh-v1/
        );
        assert.equal(mutations.length, 0);
        const [rows] = await conn.query(
          "SHOW TABLES LIKE 'ocr_monthly_budget'"
        );
        assert.equal(rows.length, 0); // 후속 신규 단계도 실행하지 않음
        const [[lock]] = await other.query(
          "SELECT GET_LOCK(CONCAT('coffee-deploy:',MD5(DATABASE())),0) locked"
        );
        assert.equal(lock.locked, 1);
        await other.query(
          "SELECT RELEASE_LOCK(CONCAT('coffee-deploy:',MD5(DATABASE())))"
        );
      } finally {
        await other.end();
      }
    });
  }
);

test(
  "canonical copied options keep their price ID and appear in actual HOT/Regular map HTTP results",
  { skip: !port, timeout: 30000 },
  async (t) => {
    await withDatabase(async (conn, opts) => {
      await deploy(conn, opts, () => {});
      await conn.query(
        "INSERT INTO brands(brand_id,name) VALUES(10,'투썸플레이스'); INSERT INTO cafes(cafe_id,brand_id,name,address,latitude,longitude) VALUES(9001,10,'투썸플레이스 행신역점','old',1,1),(9009,10,'투썸플레이스 고양행신점','old',1,1); INSERT INTO menus(menu_id,standard_name,category) VALUES(50,'아메리카노','COFFEE'); INSERT INTO menu_prices(price_id,cafe_id,menu_id,size,option_name,price,source,verified_at) VALUES(501,9001,50,'Regular','HOT',1000,'DEMO','2026-01-01'),(502,9009,50,'기본',' hot ',1234,'DEMO','2026-01-01')"
      );
      await deploy(
        conn,
        { ...opts, seed: true, seedConfirmed: true },
        () => {}
      );
      const [options] = await conn.query(
        "SELECT price_id,size,option_name,price FROM menu_prices WHERE cafe_id=9009 AND menu_id=50 AND LOWER(IF(TRIM(size)='기본','regular',TRIM(size)))='regular' AND UPPER(TRIM(option_name))='HOT'"
      );
      assert.deepEqual(options, [
        { price_id: 502, size: "Regular", option_name: "HOT", price: 4500 },
      ]);
      // 생성된 실제 가격 데이터로 운영 지도 라우트의 필터·응답까지 검증한다.
      const { app } = require("../dist/app");
      const { pool } = require("../dist/config/db");
      const { env } = require("../dist/config/env");
      const saved = {
        nodeEnv: env.nodeEnv,
        catalogMode: env.catalogMode,
        productionDemo: env.productionDemo,
        db: env.db,
      };
      const query = t.mock.method(pool, "query", (...args) =>
        conn.query(...args)
      );
      const server = app.listen(0, "127.0.0.1");
      await once(server, "listening");
      try {
        env.nodeEnv = "production";
        env.catalogMode = "mysql-seed";
        env.productionDemo = { ...env.productionDemo, map: true };
        env.db = { ...env.db, sslCaFile: "/test/ca.pem" };
        const params = new URLSearchParams({
          latitude: "37.62",
          longitude: "126.8349",
          radius: "5000",
          menu: "아메리카노",
          temperature: "HOT",
          size: "Regular",
        });
        const response = await fetch(
          `http://127.0.0.1:${server.address().port}/api/cafes?${params}`
        );
        assert.equal(response.status, 200);
        const { data } = await response.json();
        const cafe = data.find((cafe) => cafe.id === "9009");
        assert.ok(
          cafe,
          "기존 가격 ID를 가진 복사 지점이 핫/Regular 지도 결과에 있어야 함"
        );
        const menu = cafe.menus.find((menu) => menu.id === "502");
        assert.equal(menu.price, 4500);
        assert.equal(menu.size, "Regular");
        assert.equal(menu.temperature, "HOT");
      } finally {
        Object.assign(env, saved);
        query.mock.restore();
        server.closeAllConnections();
        await new Promise((resolve) => server.close(resolve));
      }
      // 중복이 생성되지 않아 사전 검사와 동일 옵션 재실행도 계속 통과한다.
      await deploy(
        conn,
        { ...opts, seed: true, seedConfirmed: true },
        () => {}
      );
    });
  }
);

test(
  "frozen production base survives schema.sql edits and plan/reapply after a registered widening ALTER",
  { skip: !port, timeout: 30000 },
  async () => {
    await withDatabase(async (conn, opts) => {
      await deploy(conn, opts, () => {});
      const [[before]] = await conn.query(
        "SELECT checksum FROM deployment_schema_steps WHERE id='production-base-v1'"
      );
      await pendingOcrMigration(conn);
      const temporary = await fs.mkdtemp(
        path.join(os.tmpdir(), "coffee-forward-schema-")
      );
      try {
        await fs.cp(sql, path.join(temporary, "sql"), { recursive: true });
        const futureSql = path.join(temporary, "sql");
        await fs.appendFile(
          path.join(futureSql, "schema.sql"),
          "\nCREATE TABLE future_new_database_only(id INT PRIMARY KEY);\n"
        );
        // 이전 버전에는 없었던 등록 migration이 기본 열을 넓히는 다음 버전을 재현한다.
        await fs.appendFile(
          path.join(futureSql, "migrations/012_ocr_budget.sql"),
          "\nALTER TABLE brands MODIFY name VARCHAR(80) NOT NULL;\n"
        );
        await conn.query(
          "INSERT INTO brands(brand_id,name) VALUES(99,'보존 브랜드')"
        );
        await deploy(conn, opts, () => {}, futureSql);
        // 이후 계획과 적용은 v1의 VARCHAR(50)과 다시 비교하지 않는다.
        await deploy(conn, { ...opts, apply: false }, () => {}, futureSql);
        await deploy(conn, opts, () => {}, futureSql);
        const [[column]] = await conn.query(
          "SELECT COLUMN_TYPE type FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='brands' AND column_name='name'"
        );
        assert.equal(column.type, "varchar(80)");
        assert.equal(
          (await conn.query("SELECT name FROM brands WHERE brand_id=99"))[0][0]
            .name,
          "보존 브랜드"
        );
        const [[after]] = await conn.query(
          "SELECT checksum FROM deployment_schema_steps WHERE id='production-base-v1'"
        );
        assert.equal(after.checksum, before.checksum);
        assert.equal(
          (await conn.query("SHOW TABLES LIKE 'ocr_monthly_budget'"))[0].length,
          1
        );
        assert.equal(
          (await conn.query("SHOW TABLES LIKE 'future_new_database_only'"))[0]
            .length,
          0
        );
        const [[migration]] = await conn.query(
          "SELECT status FROM deployment_schema_steps WHERE id='012_ocr_budget'"
        );
        assert.equal(migration.status, "APPLIED");
        await conn.query(
          "UPDATE deployment_schema_steps SET checksum=REPEAT('0',64) WHERE id='production-base-v1'"
        );
        await assert.rejects(
          deploy(conn, { ...opts, apply: false }, () => {}, futureSql),
          /내용이 변경된 적용 단계/
        );
      } finally {
        assert.equal(path.dirname(temporary), os.tmpdir());
        assert.ok(
          path.basename(temporary).startsWith("coffee-forward-schema-")
        );
        await fs.rm(temporary, { recursive: true, force: true });
      }
    });
  }
);
