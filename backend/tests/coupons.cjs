const { test } = require("node:test");
const assert = require("node:assert/strict");
process.env.NODE_ENV = "test";

const { parseReceipt } = require("../dist/modules/receipts/model");
const { receiptFingerprint, registerReceiptScan } = require("../dist/modules/coupons/rewards");
const { couponOutput } = require("../dist/modules/coupons/router");

const clova = (paymentInfo) => ({
  images: [{
    inferResult: "SUCCESS",
    receipt: { result: {
      storeInfo: { name: { text: "메가MGC커피" } },
      paymentInfo,
      totalPrice: { price: { text: "2,000" } },
      subResults: [],
    } },
  }],
});

test("the card approval number is kept for duplicate checks only", () => {
  const withNumber = parseReceipt(clova({
    date: { formatted: { year: "2026", month: "12", day: "12" } },
    time: { formatted: { hour: "08", minute: "42", second: "10" } },
    confirmNum: { text: "3012 4455" },
  }));
  assert.equal(withNumber.transactionRef, "30124455");
  const without = parseReceipt(clova({ confirmNum: { text: "승인" } }));
  assert.equal(without.transactionRef, undefined);
});

test("the same receipt read twice gets the same fingerprint, other payments do not", () => {
  const base = { storeName: "메가MGC커피 행신역점", purchasedAt: "2026-12-12T08:42:10+09:00", total: 2000, transactionRef: "1" };
  assert.equal(receiptFingerprint(base), receiptFingerprint({ ...base, storeName: "메가 MGC 커피 행신역점" }));
  assert.notEqual(receiptFingerprint(base), receiptFingerprint({ ...base, total: 2500 }));
  assert.notEqual(receiptFingerprint(base), receiptFingerprint({ ...base, transactionRef: "2" }));
  assert.notEqual(receiptFingerprint(base), receiptFingerprint({ ...base, purchasedAt: "2026-12-12T08:42:11+09:00" }));
});

test("receipts that cannot be verified never touch the database", async () => {
  const db = { query: async () => { throw new Error("must not query"); } };
  const now = new Date("2026-12-12T12:00:00+09:00");
  const ok = { storeName: "카페", purchasedAt: "2026-12-12T08:00:00+09:00", total: 2000 };
  for (const [userId, receipt] of [
    [null, ok],
    [1, { ...ok, storeName: "" }],
    [1, { ...ok, purchasedAt: "" }],
    [1, { ...ok, total: null }],
    [1, { ...ok, purchasedAt: "2026-11-01T08:00:00+09:00" }],
    [1, { ...ok, purchasedAt: "2026-12-12T13:00:00+09:00" }],
  ]) {
    const result = await registerReceiptScan(userId, receipt, "hash", now, db);
    assert.ok(result.verificationNote && !result.id, JSON.stringify(receipt));
  }
});

test("coupon status is computed from the expiry date when read", () => {
  const row = { id: 7, title: "영수증 인증 쿠폰", cafeId: null, type: "FIXED", value: 1000, minSpend: 0, code: "12345678901234", status: "ACTIVE", usedAt: null, issuedAt: new Date("2026-12-01T00:00:00Z") };
  const now = new Date("2026-12-12T00:00:00Z");
  assert.equal(couponOutput({ ...row, validUntil: new Date("2026-12-13T00:00:00Z") }, now).status, "ACTIVE");
  assert.equal(couponOutput({ ...row, validUntil: new Date("2026-12-11T00:00:00Z") }, now).status, "EXPIRED");
  const used = couponOutput({ ...row, status: "USED", usedAt: new Date("2026-12-10T00:00:00Z"), validUntil: new Date("2026-12-11T00:00:00Z") }, now);
  assert.equal(used.status, "USED");
  assert.equal(used.id, "7");
  assert.equal(used.cafeId, undefined);
});
