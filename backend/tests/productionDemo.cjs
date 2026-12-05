process.env.NODE_ENV = "test";
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { once } = require("node:events");
const { loadSettings, env } = require("../dist/config/env");
const { app } = require("../dist/app");
const { pool } = require("../dist/config/db");
const { userStore } = require("../dist/modules/auth/userStore");
const { signAccessToken } = require("../dist/modules/auth/tokens");
const {
  options,
  connectionSettings,
  checkBase,
  refreshSql,
} = require("../scripts/production-db.cjs");
const fs = require("node:fs/promises");
const path = require("node:path");

test("production activation is opt-in and deployment requires target, backup, maintenance and seed confirmation", () => {
  const { reserveOcrUser } = require("../dist/modules/receipts/ocrBudget");
  assert.throws(() => reserveOcrUser(""), { status: 401 });
  assert.deepEqual(loadSettings({ NODE_ENV: "production" }).productionDemo, {
    map: false,
    recommendations: false,
    ocr: false,
  });
  assert.throws(
    () => loadSettings({ PRODUCTION_DEMO_MAP_ENABLED: "yes" }),
    /Invalid setting/
  );
  assert.equal(options([]).apply, false);
  assert.throws(() => options(["--apply"]), /확인|필요/);
  assert.throws(
    () =>
      options([
        "--apply",
        "--confirm-db",
        "coffee_station",
        "--backup-id",
        "snapshot",
        "--maintenance-confirmed",
        "--refresh-haengsin",
      ]),
    /필요/
  );
  assert.throws(() => options(["--force"]), /알 수 없는/);
  assert.throws(() => connectionSettings({ DB_HOST: "remote" }), /DB_NAME/);
});

test("production gates preserve defaults, protect image parsing and block legacy AI even when products are enabled", async (t) => {
  const previous = {
    nodeEnv: env.nodeEnv,
    productionDemo: env.productionDemo,
    db: env.db,
    catalogMode: env.catalogMode,
    jwtSecret: env.jwtSecret,
    extractionMode: env.extractionMode,
    geminiApiKey: env.geminiApiKey,
    geminiModel: env.geminiModel,
  };
  let dbCalls = 0;
  t.mock.method(pool, "query", async () => {
    dbCalls++;
    return [[{ size: "Regular" }]];
  });
  t.mock.method(userStore, "authenticate", async (claims) => ({
    id: claims.userId,
    role: claims.role,
  }));
  const server = app.listen(0, "127.0.0.1");
  await once(server, "listening");
  const origin = "http://127.0.0.1:" + server.address().port;
  const send = (url, token, body = "{}") =>
    fetch(origin + url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(token ? { Authorization: "Bearer " + token } : {}),
      },
      body,
    });
  try {
    env.nodeEnv = "production";
    env.jwtSecret = require("node:crypto").randomBytes(32).toString("hex");
    env.productionDemo = { map: false, recommendations: false, ocr: false };
    assert.equal((await fetch(origin + "/api/cafes/options")).status, 503);
    assert.equal((await send("/api/recommendations/search")).status, 503);
    assert.equal((await send("/api/receipts/scan")).status, 503);
    assert.equal(dbCalls, 0);
    env.productionDemo = { map: true, recommendations: true, ocr: true };
    assert.equal((await fetch(origin + "/api/cafes/options")).status, 503);
    env.db = { ...env.db, sslCaFile: "/injected/ca.pem" };
    env.catalogMode = "mysql-seed";
    assert.equal((await fetch(origin + "/api/cafes/options")).status, 200);
    assert.equal((await send("/api/recommendations/search")).status, 401);
    for (const url of [
      "/api/recommendations/mvp/prepare",
      "/api/recommendations/prepare",
      "/api/recommendations/confirm",
    ])
      assert.equal((await send(url)).status, 503);
    // 잘못된 JSON도 인증 전에는 파싱하지 않는다.
    assert.equal(
      (await send("/api/receipts/scan", undefined, "{")).status,
      401
    );
    const token = signAccessToken({ userId: 1, role: "USER" });
    assert.equal((await send("/api/receipts/scan", token)).status, 503); // 제공자 설정 전 차단
    // 운영 제품 AI도 서비스 인증·사용자 소유 확인·공유 쿼터를 그대로 사용한다.
    const {
      MysqlQuotaStore,
    } = require("../dist/modules/recommendations/mysqlQuota");
    const { MockQuotaStore } = require("../dist/modules/recommendations/quota");
    const quota = new MockQuotaStore();
    t.mock.method(
      MysqlQuotaStore.prototype,
      "reserve",
      quota.reserve.bind(quota)
    );
    t.mock.method(
      MysqlQuotaStore.prototype,
      "release",
      quota.release.bind(quota)
    );
    const originalFetch = global.fetch;
    let providerCalls = 0;
    t.mock.method(global, "fetch", async (url, init) => {
      if (!String(url).startsWith("https://generativelanguage.googleapis.com/"))
        return originalFetch(url, init);
      providerCalls++;
      return Response.json({
        candidates: [
          {
            finishReason: "STOP",
            content: {
              parts: [
                {
                  text: JSON.stringify({
                    conditions: {
                      maxPrice: 5000,
                      purpose: null,
                      tastes: ["DECAF"],
                    },
                    evidence: { maxPrice: "5천 원 이하", tastes: "디카페인" },
                    unresolved: [],
                  }),
                },
              ],
            },
          },
        ],
      });
    });
    env.extractionMode = "gemini";
    env.geminiApiKey = "test-only";
    env.geminiModel = "test-model";
    const prepared = await send(
      "/api/recommendations/chat/prepare",
      token,
      JSON.stringify({ message: "5천 원 이하 디카페인 메뉴를 찾아줘" })
    );
    assert.equal(prepared.status, 200);
    const {
      data: { proposalId },
    } = await prepared.json();
    const other = signAccessToken({ userId: 2, role: "USER" });
    assert.equal(
      (
        await send(
          "/api/recommendations/chat/confirm",
          other,
          JSON.stringify({ proposalId, confirmed: true })
        )
      ).status,
      409
    );
    for (let n = 1; n < 10; n++)
      assert.equal(
        (
          await send(
            "/api/recommendations/chat/prepare",
            token,
            JSON.stringify({ message: "5천 원 이하 디카페인 메뉴를 찾아줘" })
          )
        ).status,
        200
      );
    assert.equal(
      (
        await send(
          "/api/recommendations/chat/prepare",
          token,
          JSON.stringify({ message: "5천 원 이하 디카페인 메뉴를 찾아줘" })
        )
      ).status,
      429
    );
    assert.equal(providerCalls, 10);
  } finally {
    Object.assign(env, previous);
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
  }
});

test("deployment schema drift is rejected before writes; refresh retains seed transaction", async () => {
  const base = await fs.readFile(
    path.join(__dirname, "../sql/schema.sql"),
    "utf8"
  );
  let queries = 0;
  await assert.rejects(
    checkBase(
      {
        query: async (sql) => {
          queries++;
          assert.match(sql, /^SELECT/);
          return sql.includes("ENGINE")
            ? [[{ engine: "InnoDB" }]]
            : [
                [
                  {
                    name: "brand_id",
                    type: "varchar(20)",
                    nullable: "NO",
                    key_kind: "PRI",
                  },
                ],
              ];
        },
      },
      base
    ),
    /구조가 기준과 다릅니다/
  );
  assert.equal(queries, 2);
  const seed = await fs.readFile(
    path.join(__dirname, "../sql/seeds/haengsin.sql"),
    "utf8"
  );
  const refreshed = refreshSql(seed);
  assert.ok(
    refreshed.indexOf("UPDATE menu_prices p") < refreshed.indexOf("COMMIT;")
  );
  assert.match(refreshed, /p.source='DEMO' AND p.owner_verified=0/);
});
