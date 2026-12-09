const {test} = require('node:test');
const assert = require('node:assert/strict');
process.env.NODE_ENV = 'test';
process.env.MVP_CATALOG_MODE = 'mysql-seed';
const {productConditions} = require('../dist/modules/recommendations/productContract');
const {searchProducts} = require('../dist/modules/recommendations/productSearch');

const row = (overrides = {}) => ({cafe_id:'11', cafe_name:'행신 카페', address:'행신로 1',
  latitude:'37.62',longitude:'126.83',rating_avg:'0',review_count:0,has_drive_thru:0,
  price_id:'101',menu_name:'아메리카노',category:'COFFEE',size:'기본',option_name:'ICE',
  price:3000,source:'DEMO',price_scope:'STORE',option_rank:1,...overrides});

test('validates only supported product filters', () => {
  assert.deepEqual(productConditions({maxPrice:5000,purpose:'DRIVE_THRU',tastes:['MILK']}),
    {maxPrice:5000,purpose:'DRIVE_THRU',tastes:['MILK']});
  for (const value of [null, {purpose:'STUDY'}, {tastes:['SWEET']}, {maxPrice:-1},
    {lat:37}, {lat:91,lng:127}, {tastes:['MILK','MILK']}, {budget:5000},
    {travelMode:'walk',travelMinutes:5}, {lat:37,lng:127,travelMinutes:5},
    {lat:37,lng:127,travelMode:'walk'}, {lat:37,lng:127,travelMode:'bike',travelMinutes:5},
    {lat:37,lng:127,travelMode:'walk',travelMinutes:0}, {lat:37,lng:127,travelMode:'walk',travelMinutes:2.5},
    {lat:37,lng:127,travelMode:'drive',travelMinutes:61}, {lat:37,lng:127,travelMode:'walk',travelMinutes:Number.MAX_VALUE}]) {
    assert.throws(() => productConditions(value), error => error.status === 422);
  }
});

test('이동 시간의 직선 반경을 적용한 뒤 가격순 상위 3곳을 고른다', async () => {
  const center = {lat:37.62,lng:126.83};
  const select = async () => [
    row({cafe_id:'12',price_id:'102',latitude:'37.627',price:1000}),
    row({cafe_id:'13',price_id:'103',latitude:'37.626',price:1500}),
    row({cafe_id:'14',price_id:'104',latitude:'37.624',price:2000}),
    row({cafe_id:'15',price_id:'105',latitude:'37.622',price:2500}),
  ];
  const nearby = await searchProducts({...center,travelMode:'walk',travelMinutes:5},select);
  assert.deepEqual(nearby.items.map(item => item.cafe.id),['15']);
  assert.equal(nearby.items[0].cafe.distance,222);
  const wider = await searchProducts({...center,travelMode:'walk',travelMinutes:10},select);
  assert.deepEqual(wider.items.map(item => item.cafe.id),['13','14','15']);
  const drive = await searchProducts({...center,travelMode:'drive',travelMinutes:10},select);
  assert.deepEqual(drive.items.map(item => item.cafe.id),['12','13','14']);
});

test('이동 반경은 후보 수 제한 전에 SQL에서 먼저 거른다', async () => {
  const center = {lat:37.62,lng:126.83};
  let statement, parameters;
  // 반경 조건이 SQL에 없으면 반경 밖 매장 501곳이 섞여 503이 되는 상황을 흉내 냅니다.
  const far = Array.from({length:501}, (_, i) =>
    row({cafe_id:String(100 + i),price_id:String(1000 + i),latitude:'37.7',price:1000}));
  const select = async (sql, params) => {
    statement = sql; parameters = params;
    return /ASIN\(SQRT/.test(sql) ? [row({cafe_id:'15',price_id:'105',latitude:'37.622',price:2500})] : far;
  };
  const result = await searchProducts({...center,travelMode:'walk',travelMinutes:5},select);
  assert.deepEqual(result.items.map(item => item.cafe.id),['15']);
  assert.match(statement,/f\.latitude BETWEEN \? AND \?/);
  assert.ok(statement.indexOf('ASIN(SQRT') < statement.indexOf('LIMIT 501'));
  assert.equal(parameters.at(-1),350);
  assert.deepEqual(parameters.slice(-4,-1),[37.62,37.62,126.83]);
  const [south,north,west,east] = parameters.slice(-8,-4);
  assert.ok(south < 37.62 && north > 37.62 && west < 126.83 && east > 126.83);
  assert.ok(north - 37.62 > 350 / 111320 * 0.99 && north - 37.62 < 350 / 111320 * 1.01);
});

test('이동 시간이 없으면 위치가 있어도 반경 조건을 붙이지 않는다', async () => {
  let statement;
  await searchProducts({lat:37.62,lng:126.83}, async sql => { statement = sql; return []; });
  assert.doesNotMatch(statement,/ASIN\(SQRT|BETWEEN/);
});

test('binds filters and returns one evidenced offer per cafe in price order', async () => {
  let statement, parameters;
  const select = async (sql, params) => {
    statement = sql; parameters = params;
    return [row({cafe_id:'12',price_id:'102',price:4000}), row()];
  };
  const result = await searchProducts({maxPrice:5000,purpose:'DRIVE_THRU',tastes:['DECAF','MILK'],lat:37.62,lng:126.83},select);
  assert.match(statement,/ROW_NUMBER\(\) OVER \(PARTITION BY f.cafe_id/);
  assert.match(statement,/f.has_drive_thru = 1/);
  assert.match(statement,/m.is_decaf = 1/);
  assert.match(statement,/m.has_milk = 1/);
  assert.deepEqual(parameters,[5000]);
  assert.deepEqual(result.items.map(item => item.matchedMenu.id),['101','102']);
  assert.equal(result.items[0].matchedMenu.isDemo,true);
  assert.equal(result.items[0].matchedMenu.checkedAt,null);
  assert.equal(result.items[0].cafe.distance,0);
});

test('empty results and database failures stay distinct', async () => {
  assert.deepEqual((await searchProducts({},async()=>[])).items,[]);
  await assert.rejects(searchProducts({},async()=>{throw Error('private DB detail');}),
    error => error.status === 503 && !error.message.includes('private'));
  await assert.rejects(searchProducts({},async()=>[row({source:'COLLECTED'})]),
    error => error.status === 503);
  await assert.rejects(searchProducts({maxPrice:2999},async()=>[row()]),
    error => error.status === 503);
});

test("owner-confirmed prices remain searchable with their date and provenance", async () => {
  const result = await searchProducts({}, async (sql) => {
    assert.match(sql, /p\.source = 'OWNER' AND p\.owner_verified = 1/);
    return [
      row({ source: "OWNER", owner_verified: 1, checked_at: "2026-11-25" }),
    ];
  });
  const item = result.items[0];
  assert.equal(item.matchedMenu.source, "OWNER");
  assert.equal(item.matchedMenu.isDemo, false);
  assert.equal(item.matchedMenu.checkedAt, "2026-11-25");
  assert.ok(item.cafe.tags.includes("점주 확인"));
  assert.ok(!item.cafe.tags.includes("시연 가격"));
  assert.match(item.reasons[0], /점주 확인 가격/);
  for (const invalid of [
    { owner_verified: 0, checked_at: "2026-11-25" },
    { owner_verified: 1, checked_at: null },
  ]) {
    await assert.rejects(
      searchProducts({}, async () => [row({ source: "OWNER", ...invalid })]),
      (e) => e.status === 503
    );
  }
});
