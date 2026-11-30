const { test } = require("node:test");
const assert = require("node:assert/strict");
const {
  purchaseMonth,
  purchaseInput,
} = require("../dist/modules/purchases/router");
test("Korean calendar months have exclusive correct boundaries across short months and years", () => {
  for (const [month, start, end] of [
    ["2026-11", "2026-10-31T15:00:00.000Z", "2026-11-30T15:00:00.000Z"],
    ["2024-02", "2024-01-31T15:00:00.000Z", "2024-02-29T15:00:00.000Z"],
    ["2026-12", "2026-11-30T15:00:00.000Z", "2026-12-31T15:00:00.000Z"],
  ]) {
    const range = purchaseMonth(month);
    assert.equal(range.start.toISOString(), start);
    assert.equal(range.end.toISOString(), end);
  }
  for (const invalid of [undefined, "2026-13", "26-11", ["2026-11"], "1999-11"])
    assert.throws(() => purchaseMonth(invalid), { status: 400 });
});
test("purchase input cannot claim OCR/order verification and rejects invalid money, quantity and dates", () => {
  const input = {
    cafeName: " 카페 ",
    menuName: "커피",
    quantity: 2,
    unitPrice: 2500,
    caffeineMg: null,
    purchasedAt: "2024-02-29T12:00:00+09:00",
    source: "manual",
  };
  assert.equal(purchaseInput(input).cafeName, "카페");
  for (const patch of [
    { source: "ocr" },
    { source: "order" },
    { verified: true },
    { receiptId: "fake" },
    { quantity: 0 },
    { quantity: 1.1 },
    { unitPrice: -1 },
    { unitPrice: Infinity },
    { purchasedAt: "2024-02-30T12:00:00+09:00" },
    { purchasedAt: "2024-02-29" },
    { purchasedAt: "2099-01-01T00:00:00Z" },
  ])
    assert.throws(() => purchaseInput({ ...input, ...patch }), { status: 400 });
});
