process.env.NODE_ENV = "test";
const { test } = require("node:test");
const assert = require("node:assert/strict");
const http = require("node:http");
const { once } = require("node:events");
const { createRelay } = require("../scripts/payment-callback-relay.cjs");

test("결제 복귀 중계는 GET 콜백만 전달하고 다른 API·외부 리디렉션을 차단한다", async () => {
  const calls = [];
  let location = "coffeestation://payment-return?orderId=test-order";
  const backend = http.createServer((req, res) => {
    calls.push({
      path: req.url,
      cookie: req.headers.cookie,
      authorization: req.headers.authorization,
    });
    res.writeHead(303, { Location: location }).end();
  });
  backend.listen(0, "127.0.0.1");
  await once(backend, "listening");
  const relay = createRelay(backend.address().port);
  relay.listen(0, "127.0.0.1");
  await once(relay, "listening");
  const base = `http://127.0.0.1:${relay.address().port}`;
  try {
    for (const path of [
      "/auth/dev/owner",
      "/health",
      "/api/orders",
      "/api/payments/kakaopay/approve/extra",
      "/api/payments/kakaopay/%61pprove",
    ]) {
      assert.equal((await fetch(base + path)).status, 404);
    }
    assert.equal(
      (await fetch(base + "/api/payments/kakaopay/approve", { method: "POST" }))
        .status,
      405
    );
    assert.equal(calls.length, 0);
    for (const action of ["approve", "cancel", "fail"]) {
      const path = `/api/payments/kakaopay/${action}?orderId=test-order&state=nonce&pg_token=test`;
      const response = await fetch(base + path, {
        redirect: "manual",
        headers: { Cookie: "private", Authorization: "private" },
      });
      assert.equal(response.status, 303);
      assert.equal(response.headers.get("location"), location);
      assert.equal(response.headers.get("cache-control"), "no-store");
      assert.equal(response.headers.get("referrer-policy"), "no-referrer");
      assert.deepEqual(calls.at(-1), {
        path,
        cookie: undefined,
        authorization: undefined,
      });
    }
    for (location of [
      "https://evil.example",
      "coffeestation://owner/invite?code=test",
      "coffeestation://user@payment-return?orderId=test",
    ]) {
      assert.equal(
        (
          await fetch(base + "/api/payments/kakaopay/approve", {
            redirect: "manual",
          })
        ).status,
        502
      );
    }
    await new Promise((resolve) => backend.close(resolve));
    assert.equal(
      (await fetch(base + "/api/payments/kakaopay/fail")).status,
      502
    );
  } finally {
    relay.closeAllConnections();
    backend.closeAllConnections();
    await new Promise((resolve) => relay.close(resolve));
    if (backend.listening)
      await new Promise((resolve) => backend.close(resolve));
  }
});

test("relay forwards only the allowlisted invalid-state marker on a backend 403, without body or private headers", async () => {
  let status = 403,
    result = "invalid-state";
  const backend = http.createServer((_req, res) => {
    res
      .writeHead(status, {
        "Content-Type": "text/html",
        "X-Coffee-Payment-Callback-Result": result,
        "Set-Cookie": "private-cookie",
        "X-Private-Header": "private-value",
      })
      .end("<html>private-backend-error</html>");
  });
  backend.listen(0, "127.0.0.1");
  await once(backend, "listening");
  const relay = createRelay(backend.address().port);
  relay.listen(0, "127.0.0.1");
  await once(relay, "listening");
  const url =
    "http://127.0.0.1:" +
    relay.address().port +
    "/api/payments/kakaopay/cancel?orderId=test&state=invalid";
  try {
    const verified = await fetch(url);
    assert.equal(verified.status, 403);
    assert.equal(
      verified.headers.get("x-coffee-payment-callback-result"),
      "invalid-state"
    );
    assert.equal(verified.headers.get("set-cookie"), null);
    assert.equal(verified.headers.get("x-private-header"), null);
    assert.ok(!(await verified.text()).includes("private-backend-error"));
    for (const pair of [
      [403, "proxy-forbidden"],
      [400, "invalid-state"],
      [502, "invalid-state"],
    ]) {
      [status, result] = pair;
      const response = await fetch(url);
      assert.equal(response.status, status);
      assert.equal(
        response.headers.get("x-coffee-payment-callback-result"),
        null
      );
    }
  } finally {
    relay.closeAllConnections();
    backend.closeAllConnections();
    await new Promise((resolve) => relay.close(resolve));
    await new Promise((resolve) => backend.close(resolve));
  }
});
