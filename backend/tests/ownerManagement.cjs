const { test } = require("node:test");
const assert = require("node:assert/strict");
process.env.NODE_ENV = "test";
const {
  menuInput,
  menuRevision,
  optionCaffeine,
  sizeKey,
} = require("../dist/modules/ownerManagement/menuModel");
const {
  statisticsPeriod,
  percentageChange,
} = require("../dist/modules/ownerManagement/statistics");

test("owner input preserves unknown options, validates types and normalizes aliases", () => {
  const input = menuInput({
    name: "디카페인 카페라떼",
    category: "DECAF",
    size: "r",
    temperature: "ice",
    price: 3200,
    caffeineMg: 0,
    available: false,
  });
  assert.equal(input.name, "카페라떼");
  assert.equal(input.decaf, true);
  assert.equal(input.size, "Regular");
  assert.equal(input.temperature, "ICE");
  assert.equal(input.available, false);
  assert.equal(
    menuInput({ name: "차", size: "기본", temperature: null, price: 1000 })
      .temperature,
    ""
  );
  assert.equal(sizeKey("L"), "large");
  for (const invalid of [
    { price: "1000" },
    { price: -1 },
    { price: null },
    { name: null },
    { available: "false" },
    { caffeineMg: -1 },
    { temperature: "WARM" },
    { size: "" },
    { category: "UNKNOWN" },
  ])
    assert.throws(() => menuInput({ name: "메뉴", price: 1000, ...invalid }), {
      status: 400,
    });
});
test("option caffeine keeps presence separate from the amount and validates contradictions", () => {
  const amount = optionCaffeine({ caffeineMg: 0 }, 0);
  assert.deepEqual(amount, { mg: 0, present: null });
  assert.deepEqual(optionCaffeine({ caffeinePresent: false }, null), { mg: null, present: false });
  const current = { caffeine_present: 1, caffeine_mg: 110 };
  assert.deepEqual(optionCaffeine({ caffeineMg: null }, null, current), { mg: null, present: true });
  assert.deepEqual(optionCaffeine({}, null, current), { mg: 110, present: true });
  assert.deepEqual(optionCaffeine({ caffeinePresent: null, caffeineMg: null }, null, current),
    { mg: null, present: null });
  assert.throws(() => optionCaffeine({ caffeinePresent: false }, null, current), { status: 400 });
  assert.throws(() => optionCaffeine({ caffeinePresent: 'false' }, null), { status: 400 });
  assert.deepEqual(optionCaffeine({ caffeineMg: 0 }, 0, current), { mg: 0, present: null });
});
test("menu revision changes for editable fields and is stable across MySQL numeric representation", () => {
  const menu = {
    standard_name: "라떼",
    category: "LATTE",
    is_decaf: 0,
    size: "Regular",
    option_name: "ICE",
    price: 3000,
    sale_status: "ON_SALE",
    caffeine_regular_mg: null,
    caffeine_large_mg: 100,
  };
  assert.equal(
    menuRevision(menu),
    menuRevision({
      ...menu,
      price: "3000",
      is_decaf: "0",
      caffeine_large_mg: "100",
    })
  );
  for (const change of [
    { price: 3100 },
    { sale_status: "SOLD_OUT" },
    { standard_name: "새 메뉴" },
    { option_name: "HOT" },
    { caffeine_regular_mg: 0 },
    { caffeine_present: 1 },
  ])
    assert.notEqual(menuRevision(menu), menuRevision({ ...menu, ...change }));
});
test("statistics use KST calendar days, zero-filled range boundaries and bounded valid dates", () => {
  const beforeMidnight = Date.parse("2026-11-29T14:59:59Z");
  assert.deepEqual(statisticsPeriod(undefined, undefined, beforeMidnight), {
    from: "2026-11-23",
    to: "2026-11-29",
    start: Date.parse("2026-11-22T15:00:00Z"),
    end: beforeMidnight,
    days: 7,
    previousStart: Date.parse("2026-11-15T15:00:00Z"),
    previousFrom: "2026-11-16",
    previousTo: "2026-11-22",
  });
  assert.equal(
    statisticsPeriod(undefined, undefined, beforeMidnight + 1000).to,
    "2026-11-30"
  );
  for (const [from, to] of [
    ["2026-02-30", "2026-03-01"],
    ["2026-11-30", "2026-11-30"],
    ["2026-11-29", "2026-11-28"],
    ["2026-01-01", "2026-11-29"],
    [[], "2026-11-29"],
  ])
    assert.throws(() => statisticsPeriod(from, to, beforeMidnight), {
      status: 400,
    });
  assert.equal(percentageChange(0, 0), 0);
  assert.equal(percentageChange(1, 0), null);
  assert.equal(percentageChange(3, 2), 50);
  assert.equal(percentageChange(0, 2), -100);
});
