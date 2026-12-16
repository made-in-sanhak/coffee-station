const { test } = require("node:test");
const assert = require("node:assert/strict");
process.env.NODE_ENV = "test";
const {
  paymentGateway,
  paymentSettings,
  paymentAvailable,
  verifyPayment,
} = require("../dist/modules/commerce/gateway");
const {
  instant,
  orderInput,
  requestKey,
} = require("../dist/modules/commerce/model");
test("payment settings fail closed, callback origins reject credentials and production HTTP", () => {
  const saved = { ...process.env };
  try {
    delete process.env.KAKAOPAY_SECRET_KEY;
    delete process.env.KAKAOPAY_CID;
    delete process.env.KAKAOPAY_CALLBACK_BASE_URL;
    process.env.PAYMENT_MODE = "mock";
    assert.equal(paymentAvailable(), false);
    assert.throws(paymentSettings, { status: 503 });
    Object.assign(process.env, {
      KAKAOPAY_SECRET_KEY: "test-only",
      KAKAOPAY_CID: "TC0ONETIME",
      KAKAOPAY_CALLBACK_BASE_URL: "https://pay.example",
    });
    assert.equal(paymentAvailable(), true);
    for (const url of [
      "https://user:pass@pay.example",
      "https://pay.example/path",
      "https://pay.example?host=evil",
      "http://example.com",
    ]) {
      process.env.KAKAOPAY_CALLBACK_BASE_URL = url;
      assert.throws(paymentSettings, { status: 503 });
    }
    process.env.KAKAOPAY_CALLBACK_BASE_URL = "http://127.0.0.1:8080";
    process.env.NODE_ENV = "production";
    assert.throws(paymentSettings, { status: 503 });
  } finally {
    for (const key of Object.keys(process.env))
      if (!(key in saved)) delete process.env[key];
    Object.assign(process.env, saved);
  }
});
test("payment adapter uses official endpoints, server secret and fixed callback state; response identities and amount are checked", async () => {
  const saved = { ...process.env },
    originalFetch = global.fetch,
    calls = [];
  try {
    Object.assign(process.env, {
      KAKAOPAY_SECRET_KEY: "test-only",
      KAKAOPAY_CID: "TC0ONETIME",
      KAKAOPAY_CALLBACK_BASE_URL: "https://pay.example",
    });
    const order = {
      id: "order",
      userId: "member",
      menuName: "라떼",
      quantity: 2,
      total: 5000,
    };
    const good = {
      tid: "T-test",
      partner_order_id: "order",
      partner_user_id: "member",
      amount: { total: 5000 },
      status: "SUCCESS_PAYMENT",
    };
    global.fetch = async (url, options) => {
      calls.push({ url, ...options });
      return {
        ok: true,
        json: async () =>
          url.endsWith("/ready")
            ? {
                tid: "T-test",
                next_redirect_mobile_url:
                  "https://online-payment.kakaopay.com/pay/token",
              }
            : good,
      };
    };
    const ready = await paymentGateway.ready(order, "callback-test");
    assert.equal(ready.tid, "T-test");
    const request = JSON.parse(calls[0].body);
    assert.equal(request.total_amount, 5000);
    assert.equal(
      request.approval_url,
      "https://pay.example/api/payments/kakaopay/approve?orderId=order&state=callback-test"
    );
    assert.equal(calls[0].headers.Authorization, "SECRET_KEY test-only");
    const result = await paymentGateway.approve(order, ready.tid, "pg-test");
    verifyPayment(result, order, ready.tid);
    await paymentGateway.lookup(ready.tid);
    await paymentGateway.cancel(ready.tid, 5000);
    assert.deepEqual(
      calls.map((c) => c.url),
      ["ready", "approve", "order", "cancel"].map(
        (p) => "https://open-api.kakaopay.com/online/v1/payment/" + p
      )
    );
    for (const patch of [
      { tid: "wrong" },
      { partner_order_id: "other" },
      { partner_user_id: "other" },
      { amount: { total: 1 } },
    ])
      assert.throws(
        () => verifyPayment({ ...good, ...patch }, order, "T-test"),
        { status: 502 }
      );
    global.fetch = async () => ({
      ok: true,
      json: async () => ({
        tid: "test",
        next_redirect_mobile_url: "https://evil.example/pay",
      }),
    });
    await assert.rejects(paymentGateway.ready(order, "state"), { status: 502 });
    global.fetch = async () => ({ ok: false });
    await assert.rejects(paymentGateway.lookup("test"), { status: 502 });
  } finally {
    global.fetch = originalFetch;
    for (const key of Object.keys(process.env))
      if (!(key in saved)) delete process.env[key];
    Object.assign(process.env, saved);
  }
});
test("commerce input enforces timezone, real dates, quantity and both mandatory consents", () => {
  assert.equal(
    instant("2026-11-30T19:45:00+09:00").toISOString(),
    "2026-11-30T10:45:00.000Z"
  );
  for (const value of [
    "2026-11-30 19:45",
    "2026-02-30T19:45:00+09:00",
    "invalid",
  ])
    assert.throws(() => instant(value), { status: 400 });
  const input = {
    dealId: "12345678-1234-1234-1234-123456789012",
    quantity: 1,
    expectedTotal: 2500,
    termsAccepted: true,
    privacyAccepted: true,
  };
  assert.equal(orderInput(input).pickupMinutes, 10);
  for (const patch of [
    { termsAccepted: false },
    { privacyAccepted: false },
    { quantity: 21 },
    { quantity: 1.5 },
    { expectedTotal: undefined },
    { expectedTotal: -1 },
    { expectedTotal: 1.5 },
    { expectedTotal: 20000001 },
    { pickupMinutes: 15 },
    { couponId: "unavailable" },
  ])
    assert.throws(() => orderInput({ ...input, ...patch }), { status: 400 });
  assert.throws(() => requestKey("short"), { status: 400 });
});
