process.env.NODE_ENV = "test";
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { once } = require("node:events");
const { randomUUID } = require("node:crypto");
const { pool } = require("../dist/config/db");
const { AppError } = require("../dist/common/AppError");
const { fingerprint } = require("../dist/modules/commerce/model");
const payments = require("../dist/modules/commerce/payments");
const { paymentGateway } = require("../dist/modules/commerce/gateway");
const { createRelay } = require("../scripts/payment-callback-relay.cjs");
test("only real payment state rejection gets the result marker through the callback relay", async (t) => {
  const orderId = randomUUID(),
    queries = [];
  let exists = true,
    providerCalls = 0;
  const conn = {
    query: async (sql) => {
      queries.push(sql);
      if (sql.includes("GET_LOCK")) return [[{ locked: 1 }], []];
      if (sql.includes("RELEASE_LOCK")) return [[{ released: 1 }], []];
      if (sql.startsWith("SELECT o."))
        return [
          exists
            ? [
                {
                  id: orderId,
                  callback_hash: fingerprint("correct-state"),
                  status: "PENDING_PAYMENT",
                },
              ]
            : [],
          [],
        ];
      throw Error("Unexpected DB call");
    },
    release() {},
  };
  t.mock.method(pool, "getConnection", async () => conn);
  for (const method of ["ready", "approve", "lookup", "cancel"])
    t.mock.method(paymentGateway, method, async () => {
      providerCalls++;
      throw Error("Provider must not be called");
    });
  const backend = require("../dist/app").app.listen(0, "127.0.0.1");
  await once(backend, "listening");
  const relay = createRelay(backend.address().port);
  relay.listen(0, "127.0.0.1");
  await once(relay, "listening");
  const origin = "http://127.0.0.1:" + backend.address().port,
    forward = "http://127.0.0.1:" + relay.address().port;
  const path = (action) =>
    "/api/payments/kakaopay/" +
    action +
    "?orderId=" +
    orderId +
    "&state=wrong-state" +
    (action === "approve" ? "&pg_token=test-pg" : "");
  try {
    for (const action of ["approve", "cancel", "fail"]) {
      const direct = await fetch(origin + path(action));
      assert.equal(direct.status, 403);
      assert.equal(
        direct.headers.get("x-coffee-payment-callback-result"),
        "invalid-state"
      );
      const viaRelay = await fetch(forward + path(action));
      assert.equal(viaRelay.status, 403);
      assert.equal(
        viaRelay.headers.get("x-coffee-payment-callback-result"),
        "invalid-state"
      );
      assert.equal(
        await viaRelay.text(),
        "결제 처리 결과는 앱에서 확인해 주세요."
      );
    }
    const malformed = await fetch(
      origin + "/api/payments/kakaopay/cancel?orderId=bad&state=wrong"
    );
    assert.equal(malformed.status, 400);
    assert.equal(
      malformed.headers.get("x-coffee-payment-callback-result"),
      null
    );
    exists = false;
    const missing = await fetch(forward + path("cancel"));
    assert.equal(missing.status, 404);
    assert.equal(missing.headers.get("x-coffee-payment-callback-result"), null);
    t.mock.method(payments, "paymentCallback", async () => {
      throw new AppError(403, "Other forbidden response");
    });
    const other = await fetch(forward + path("cancel"));
    assert.equal(other.status, 403);
    assert.equal(other.headers.get("x-coffee-payment-callback-result"), null);
    assert.equal(providerCalls, 0);
    assert.ok(queries.every((sql) => sql.startsWith("SELECT")));
  } finally {
    relay.closeAllConnections();
    backend.closeAllConnections();
    await new Promise((resolve) => relay.close(resolve));
    await new Promise((resolve) => backend.close(resolve));
  }
});
