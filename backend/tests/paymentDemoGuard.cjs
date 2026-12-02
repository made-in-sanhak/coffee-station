process.env.NODE_ENV = "test";
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { once } = require("node:events");
const { env } = require("../dist/config/env");
const { pool } = require("../dist/config/db");
const {
  assertPaymentDemoServer,
} = require("../dist/modules/commerce/demoGuard");
test("actual server rechecks its own database and CID before every marked request without DB or provider calls", async (t) => {
  const saved = {
    nodeEnv: env.nodeEnv,
    host: env.host,
    dbHost: env.db.host,
    cid: process.env.KAKAOPAY_CID,
    access: process.env.DEV_OWNER_ACCESS,
  };
  let dbCalls = 0;
  t.mock.method(pool, "query", async () => {
    dbCalls++;
    throw Error("DB must not be accessed");
  });
  t.mock.method(pool, "execute", async () => {
    dbCalls++;
    throw Error("DB must not be accessed");
  });
  t.mock.method(pool, "getConnection", async () => {
    dbCalls++;
    throw Error("DB must not be accessed");
  });
  const server = require("../dist/app").app.listen(0, "127.0.0.1");
  await once(server, "listening");
  const base = "http://127.0.0.1:" + server.address().port;
  const request = (
    path,
    method = "GET",
    headers = { "X-Coffee-Payment-Demo": "1" }
  ) => fetch(base + path, { method, headers });
  try {
    env.nodeEnv = "development";
    env.host = "127.0.0.1";
    env.db.host = "127.0.0.1";
    process.env.DEV_OWNER_ACCESS = "true";
    process.env.KAKAOPAY_CID = "TC0ONETIME";
    const profile = await request("/auth/dev/payment-demo");
    assert.equal(profile.status, 200);
    assert.deepEqual((await profile.json()).data, { protocolVersion: 1 });
    assert.equal(profile.headers.get("cache-control"), "no-store");
    assert.equal(
      (await request("/auth/dev/payment-demo", "GET", {})).status,
      404
    );
    for (const unsafe of [
      () => {
        env.db.host = "remote.rds.example";
      },
      () => {
        process.env.KAKAOPAY_CID = "LIVE-CID";
      },
      () => {
        env.nodeEnv = "production";
      },
      () => {
        env.host = "0.0.0.0";
      },
      () => {
        process.env.DEV_OWNER_ACCESS = "false";
      },
    ]) {
      env.nodeEnv = "development";
      env.host = "127.0.0.1";
      env.db.host = "127.0.0.1";
      process.env.DEV_OWNER_ACCESS = "true";
      process.env.KAKAOPAY_CID = "TC0ONETIME";
      unsafe();
      for (const [path, method] of [
        ["/auth/dev/payment-demo", "GET"],
        ["/auth/dev/owner", "POST"],
        ["/api/owner/invites/accept", "POST"],
        ["/api/owner/deals", "POST"],
        ["/api/orders", "POST"],
        ["/api/orders/order-id/pay", "POST"],
        ["/api/orders/order-id/cancel", "POST"],
      ])
        assert.equal((await request(path, method)).status, 503, path);
    }
    env.nodeEnv = "development";
    env.host = "127.0.0.1";
    env.db.host = "127.0.0.1";
    process.env.DEV_OWNER_ACCESS = "true";
    process.env.KAKAOPAY_CID = "TC0ONETIME";
    assert.throws(
      () =>
        assertPaymentDemoServer({ socket: { remoteAddress: "203.0.113.1" } }),
      { status: 503 }
    );
    assert.equal(
      (
        await request("/auth/dev/payment-demo", "GET", {
          "X-Coffee-Payment-Demo": "2",
        })
      ).status,
      400
    );
    assert.equal(dbCalls, 0);
  } finally {
    env.nodeEnv = saved.nodeEnv;
    env.host = saved.host;
    env.db.host = saved.dbHost;
    for (const [key, value] of [
      ["KAKAOPAY_CID", saved.cid],
      ["DEV_OWNER_ACCESS", saved.access],
    ])
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
  }
});
