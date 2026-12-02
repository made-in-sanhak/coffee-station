process.env.NODE_ENV = "test";
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { runPaymentDemo } = require("../scripts/smoke-payment-demo.cjs");
const settings = {
  nodeEnv: "development",
  db: { host: "127.0.0.1" },
  port: 8080,
};
function fixture(options = {}) {
  const calls = [],
    deals = [],
    orders = new Map(),
    logs = [];
  let linked = options.linked !== false,
    creations = 0,
    lostOrder = false,
    lostDeal = false;
  const response = (data, status = 200) =>
    new Response(JSON.stringify({ success: status < 400, data }), {
      status,
      headers: { "Content-Type": "application/json" },
    });
  const fetchImpl = async (url, init = {}) => {
    const path = new URL(url).pathname + new URL(url).search,
      body = init.body ? JSON.parse(init.body) : undefined;
    calls.push({
      path,
      body,
      headers: init.headers,
      origin: new URL(url).origin,
    });
    if (new URL(url).protocol === "https:")
      return new Response(options.callbackBody ?? "", {
        status: options.callbackStatus ?? 403,
        headers: options.callbackHeaders ?? {
          "X-Coffee-Payment-Callback-Result": "invalid-state",
        },
      });
    if (path === "/auth/dev/payment-demo")
      return response(
        {
          protocolVersion: options.protocolVersion ?? 1,
          callbackOrigin: options.callbackOrigin,
        },
        options.blockServer ? 503 : 200
      );
    if (path === "/auth/dev/owner")
      return response({
        accessToken: "private-access-token",
        refreshToken: "private-refresh-token",
      });
    if (path === "/api/owner/me")
      return response({
        linked,
        cafe: linked
          ? {
              id: options.otherCafe ? "other" : "990101",
              name: "Made_In_Sanhak",
            }
          : null,
      });
    if (path === "/api/owner/invites/verify")
      return response({ valid: true, cafe: { id: "990101" } });
    if (path === "/api/owner/invites/accept") {
      linked = true;
      return response({ valid: true, cafe: { id: "990101" } });
    }
    if (path === "/api/cafes/990101/menus")
      return response([
        {
          id: "option-one",
          name: "아메리카노",
          temperature: "ICE",
          price: 2000,
          available: true,
        },
      ]);
    if (path === "/api/owner/deals?cafeId=990101") return response(deals);
    if (path === "/api/owner/deals") {
      let deal = deals.find((d) => d.key === body.idempotencyKey);
      if (!deal) {
        deal = {
          id: "deal-" + (deals.length + 1),
          menuName: "아메리카노",
          key: body.idempotencyKey,
          ...body,
        };
        deals.push(deal);
      }
      if (options.loseDealResponse && !lostDeal) {
        lostDeal = true;
        throw new TypeError("response lost");
      }
      return response(deal);
    }
    if (path === "/api/deals")
      return response(deals.filter((d) => d.active && d.stock > 0));
    if (path === "/api/events")
      return response(
        deals
          .filter((d) => d.active && d.stock > 0)
          .map((d) => ({ dealId: d.id }))
      );
    if (path === "/api/orders/quote")
      return response({
        total: deals.find((d) => d.id === body.dealId).price,
        paymentAvailable: true,
      });
    if (path === "/api/orders") {
      if (options.rejectOrder) return response(null, 409);
      let order = orders.get(body.idempotencyKey);
      if (!order) {
        creations++;
        order = {
          id: "order-" + creations,
          status: "PENDING_PAYMENT",
          dealId: body.dealId,
        };
        orders.set(body.idempotencyKey, order);
        deals.find((d) => d.id === body.dealId).stock--;
      }
      if (
        options.loseEveryOrderResponse ||
        (options.loseOrderResponse && !lostOrder)
      ) {
        lostOrder = true;
        throw new TypeError("response lost");
      }
      if ((options.loseOrderBody || options.loseOrder500) && !lostOrder) {
        lostOrder = true;
        return options.loseOrder500
          ? response(null, 500)
          : new Response('{"success":');
      }
      return response(order);
    }
    if (path.startsWith("/api/deals/")) {
      if (options.failAfterOrder && orders.size) return response(null, 500);
      return response(deals.find((d) => d.id === path.split("/").at(-1)));
    }
    if (path === "/api/owner/orders?cafeId=990101")
      return response(
        [...orders.values()].filter((o) => o.status === "CANCELLED")
      );
    if (/^\/api\/orders\/[^/]+\/pay$/.test(path))
      return response({
        orderId: path.split("/")[3],
        paymentUrl: "https://online-payment.kakaopay.com/pay/private-test",
      });
    if (/^\/api\/orders\/[^/]+$/.test(path))
      return response(
        [...orders.values()].find((o) => o.id === path.split("/")[3])
      );
    if (/^\/api\/orders\/[^/]+\/cancel$/.test(path)) {
      const order = [...orders.values()].find(
        (o) => o.id === path.split("/")[3]
      );
      if (order.status !== "CANCELLED") {
        order.status = "CANCELLED";
        deals.find((d) => d.id === order.dealId).stock++;
      }
      return response(order);
    }
    if (path === "/api/auth/logout") return response({});
    throw Error("Unexpected path " + path);
  };
  return {
    calls,
    deals,
    orders,
    logs,
    get creations() {
      return creations;
    },
    run: (args = []) =>
      runPaymentDemo({
        settings,
        args,
        fetchImpl,
        log: (m) => logs.push(m),
        errorLog: (m) => logs.push(m),
      }),
  };
}
async function configured(work) {
  const original = process.env.KAKAOPAY_CID;
  process.env.KAKAOPAY_CID = "TC0ONETIME";
  try {
    await work();
  } finally {
    if (original === undefined) delete process.env.KAKAOPAY_CID;
    else process.env.KAKAOPAY_CID = original;
  }
}
test("unsafe or old actual server is rejected before development login or any write", () =>
  configured(async () => {
    for (const options of [{ blockServer: true }, { protocolVersion: 0 }]) {
      const f = fixture(options);
      await assert.rejects(f.run());
      assert.deepEqual(
        f.calls.map((c) => c.path),
        ["/auth/dev/payment-demo"]
      );
    }
  }));
test("a fresh unlinked development cafe is verified and accepted before creating a deal", () =>
  configured(async () => {
    const f = fixture({ linked: false });
    await f.run();
    assert.ok(
      f.calls.findIndex((c) => c.path === "/api/owner/invites/accept") <
        f.calls.findIndex((c) => c.path === "/api/owner/deals" && c.body)
    );
    assert.equal(f.creations, 1);
    assert.equal(f.deals[0].stock, 20);
    assert.ok(f.calls.every((c) => c.headers["X-Coffee-Payment-Demo"] === "1"));
  }));
test("an account linked to another cafe never gets relinked or writes demo data", () =>
  configured(async () => {
    const f = fixture({ otherCafe: true });
    await assert.rejects(f.run());
    assert.ok(!f.calls.some((c) => c.path === "/api/owner/invites/accept"));
    assert.equal(f.creations, 0);
    assert.equal(f.deals.length, 0);
  }));
test("a lost committed order response reuses identical input and key, recovers one reservation and cancels it", () =>
  configured(async () => {
    const f = fixture({ loseOrderResponse: true });
    await f.run();
    const writes = f.calls.filter((c) => c.path === "/api/orders");
    assert.equal(writes.length, 3);
    assert.deepEqual(writes[0].body, writes[1].body);
    assert.deepEqual(writes[1].body, writes[2].body);
    assert.equal(f.creations, 1);
    assert.equal(f.orders.values().next().value.status, "CANCELLED");
    assert.equal(f.deals[0].stock, 20);
    assert.equal(f.calls.filter((c) => c.path.endsWith("/cancel")).length, 2);
    assert.ok(!f.calls.some((c) => c.path.endsWith("/pay")));
  }));
test("a known order rejection is not retried and does not reserve stock", () =>
  configured(async () => {
    const f = fixture({ rejectOrder: true });
    await assert.rejects(f.run(), /HTTP 409/);
    assert.equal(f.calls.filter((c) => c.path === "/api/orders").length, 1);
    assert.equal(f.creations, 0);
  }));
test("two uncertain responses stop after one recovery attempt and report the stable key without tokens", () =>
  configured(async () => {
    const f = fixture({ loseEveryOrderResponse: true });
    await assert.rejects(f.run());
    const writes = f.calls.filter((c) => c.path === "/api/orders");
    assert.equal(writes.length, 2);
    assert.deepEqual(writes[0].body, writes[1].body);
    assert.equal(f.creations, 1);
    assert.ok(f.logs.some((m) => m.includes(writes[0].body.idempotencyKey)));
    assert.ok(!f.logs.join(" ").includes("private-access-token"));
    assert.ok(f.calls.some((c) => c.path === "/api/auth/logout"));
  }));
test("later check failure still cancels the recovered order in finally", () =>
  configured(async () => {
    const f = fixture({ loseOrderResponse: true, failAfterOrder: true });
    await assert.rejects(f.run());
    assert.equal(f.orders.values().next().value.status, "CANCELLED");
    assert.equal(f.deals[0].stock, 20);
  }));
test("same-day ended and sold-out deals get new creation keys without overwriting the previous deal", () =>
  configured(async () => {
    const f = fixture();
    await f.run();
    f.deals[0].active = false;
    await f.run();
    f.deals[1].stock = 0;
    await f.run();
    assert.equal(f.deals.length, 3);
    assert.equal(new Set(f.deals.map((d) => d.key)).size, 3);
    assert.equal(f.deals[0].active, false);
    assert.equal(f.deals[1].stock, 0);
  }));
test("lost deal creation response retries the same creation key and creates one deal", () =>
  configured(async () => {
    const f = fixture({ loseDealResponse: true });
    await f.run();
    const writes = f.calls.filter(
      (c) => c.path === "/api/owner/deals" && c.body
    );
    assert.equal(writes.length, 2);
    assert.deepEqual(writes[0].body, writes[1].body);
    assert.equal(f.deals.length, 1);
  }));

test("lost order body and ambiguous 5xx both recover the same committed reservation", () =>
  configured(async () => {
    for (const options of [{ loseOrderBody: true }, { loseOrder500: true }]) {
      const f = fixture(options);
      await f.run();
      const writes = f.calls.filter((c) => c.path === "/api/orders");
      assert.equal(writes.length, 3);
      assert.deepEqual(writes[0].body, writes[1].body);
      assert.equal(f.creations, 1);
      assert.equal(f.orders.values().next().value.status, "CANCELLED");
      assert.equal(f.deals[0].stock, 20);
    }
  }));

test("provider-ready uses the actual server origin even when the script origin is absent or different", () =>
  configured(async () => {
    const saved = process.env.KAKAOPAY_CALLBACK_BASE_URL;
    try {
      for (const localOrigin of [
        undefined,
        "https://other-user.ngrok-free.dev",
      ]) {
        if (localOrigin === undefined)
          delete process.env.KAKAOPAY_CALLBACK_BASE_URL;
        else process.env.KAKAOPAY_CALLBACK_BASE_URL = localOrigin;
        const f = fixture({
          callbackOrigin: "https://server-user.ngrok-free.dev",
        });
        await f.run(["--provider-ready"]);
        const callbacks = f.calls.filter((c) => c.origin.startsWith("https:"));
        assert.equal(callbacks.length, 1);
        assert.equal(callbacks[0].origin, "https://server-user.ngrok-free.dev");
        assert.ok(callbacks[0].path.includes("state=invalid-check-state"));
        assert.equal(f.calls.filter((c) => c.path.endsWith("/pay")).length, 2);
        assert.equal(f.orders.values().next().value.status, "CANCELLED");
      }
    } finally {
      if (saved === undefined) delete process.env.KAKAOPAY_CALLBACK_BASE_URL;
      else process.env.KAKAOPAY_CALLBACK_BASE_URL = saved;
    }
  }));
test("missing or invalid server origin blocks provider-ready before login, writes and payment preparation", () =>
  configured(async () => {
    const saved = process.env.KAKAOPAY_CALLBACK_BASE_URL;
    process.env.KAKAOPAY_CALLBACK_BASE_URL =
      "https://valid-but-wrong.ngrok-free.dev";
    try {
      for (const callbackOrigin of [
        undefined,
        null,
        "",
        "invalid",
        "http://server.ngrok-free.dev",
        "https://localhost",
        "https://user:pass@server.ngrok-free.dev",
        "https://server.ngrok-free.dev/api",
        "https://server.ngrok-free.dev?query=1",
      ]) {
        const f = fixture({ callbackOrigin });
        await assert.rejects(f.run(["--provider-ready"]), /HTTPS 콜백/);
        assert.deepEqual(
          f.calls.map((c) => c.path),
          ["/auth/dev/payment-demo"]
        );
        assert.equal(f.creations, 0);
      }
    } finally {
      if (saved === undefined) delete process.env.KAKAOPAY_CALLBACK_BASE_URL;
      else process.env.KAKAOPAY_CALLBACK_BASE_URL = saved;
    }
  }));
test("provider-ready cannot pass without the server callback returning forbidden state", () =>
  configured(async () => {
    const f = fixture({
      callbackOrigin: "https://server-user.ngrok-free.dev",
      callbackStatus: 502,
    });
    await assert.rejects(f.run(["--provider-ready"]));
    assert.equal(
      f.calls.filter((c) => c.origin.startsWith("https:")).length,
      1
    );
    assert.equal(f.orders.values().next().value.status, "CANCELLED");
    assert.equal(f.deals[0].stock, 20);
  }));

test("tunnel HTML 403 and unknown result markers cannot pass callback verification", () =>
  configured(async () => {
    for (const callbackHeaders of [
      { "Content-Type": "text/html" },
      { "X-Coffee-Payment-Callback-Result": "proxy-forbidden" },
    ]) {
      const f = fixture({
        callbackOrigin: "https://server-user.ngrok-free.dev",
        callbackStatus: 403,
        callbackHeaders,
        callbackBody: "<html>Access denied by proxy</html>",
      });
      await assert.rejects(f.run(["--provider-ready"]), /실제 백엔드/);
      assert.equal(f.orders.values().next().value.status, "CANCELLED");
      assert.equal(f.deals[0].stock, 20);
      assert.ok(
        !f.logs.some((m) =>
          m.includes("서버 HTTPS 복귀 경로의 잘못된 state 차단")
        )
      );
    }
  }));
