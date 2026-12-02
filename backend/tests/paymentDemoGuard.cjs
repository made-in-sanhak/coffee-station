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
    const data = (await profile.json()).data;
    assert.equal(data.protocolVersion, 1);
    assert.ok("callbackOrigin" in data);
    assert.deepEqual(Object.keys(data).sort(), [
      "callbackOrigin",
      "protocolVersion",
    ]);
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

test("server preflight exposes its canonical HTTPS callback origin without keys and reports invalid configuration as null", async (t) => {
  const saved = { nodeEnv: env.nodeEnv, host: env.host, dbHost: env.db.host };
  const names = [
    "KAKAOPAY_SECRET_KEY",
    "KAKAOPAY_CID",
    "KAKAOPAY_CALLBACK_BASE_URL",
    "DEV_OWNER_ACCESS",
  ];
  const previous = Object.fromEntries(names.map((k) => [k, process.env[k]]));
  let dbCalls = 0,
    providerCalls = 0;
  for (const method of ["query", "execute", "getConnection"])
    t.mock.method(pool, method, async () => {
      dbCalls++;
      throw Error("DB must not be accessed");
    });
  const localFetch = fetch;
  t.mock.method(global, "fetch", async () => {
    providerCalls++;
    throw Error("Provider must not be called");
  });
  const server = require("../dist/app").app.listen(0, "127.0.0.1");
  await once(server, "listening");
  const base = "http://127.0.0.1:" + server.address().port;
  async function profile() {
    const r = await localFetch(base + "/auth/dev/payment-demo", {
      headers: { "X-Coffee-Payment-Demo": "1" },
    });
    assert.equal(r.status, 200);
    return (await r.json()).data;
  }
  try {
    env.nodeEnv = "development";
    env.host = "127.0.0.1";
    env.db.host = "127.0.0.1";
    process.env.DEV_OWNER_ACCESS = "true";
    process.env.KAKAOPAY_CID = "TC0ONETIME";
    process.env.KAKAOPAY_SECRET_KEY = "server-only-test-secret";
    process.env.KAKAOPAY_CALLBACK_BASE_URL =
      "https://server-user.ngrok-free.dev/";
    assert.deepEqual(await profile(), {
      protocolVersion: 1,
      callbackOrigin: "https://server-user.ngrok-free.dev",
    });
    for (const value of [
      undefined,
      "invalid",
      "http://127.0.0.1:8080",
      "https://localhost",
      "https://server-user.ngrok-free.dev/api",
      "https://server-user.ngrok-free.dev?query=1",
      "https://user:pass@server-user.ngrok-free.dev",
    ]) {
      if (value === undefined) delete process.env.KAKAOPAY_CALLBACK_BASE_URL;
      else process.env.KAKAOPAY_CALLBACK_BASE_URL = value;
      assert.deepEqual(await profile(), {
        protocolVersion: 1,
        callbackOrigin: null,
      });
    }
    process.env.KAKAOPAY_CALLBACK_BASE_URL =
      "https://server-user.ngrok-free.dev";
    delete process.env.KAKAOPAY_SECRET_KEY;
    assert.equal((await profile()).callbackOrigin, null);
    assert.equal(dbCalls, 0);
    assert.equal(providerCalls, 0);
  } finally {
    env.nodeEnv = saved.nodeEnv;
    env.host = saved.host;
    env.db.host = saved.dbHost;
    for (const name of names)
      if (previous[name] === undefined) delete process.env[name];
      else process.env[name] = previous[name];
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
  }
});
