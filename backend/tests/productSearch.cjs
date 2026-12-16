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
    return [row({cafe_id:'12',price_id:'102',price:4000,caffeine_mg:0,caffeine_present:0}),
      row({caffeine_mg:null,caffeine_present:1})];
  };
  const result = await searchProducts({maxPrice:5000,purpose:'DRIVE_THRU',tastes:['DECAF','MILK'],lat:37.62,lng:126.83},select);
  assert.match(statement,/ROW_NUMBER\(\) OVER \(PARTITION BY f.cafe_id/);
  assert.match(statement,/f.has_drive_thru = 1/);
  assert.match(statement,/m.is_decaf = 1/);
  assert.match(statement,/m.has_milk = 1/);
  assert.deepEqual(parameters,[5000]);
  assert.deepEqual(result.items.map(item => item.matchedMenu.id),['101','102']);
  assert.deepEqual(result.items.map(({matchedMenu}) => [matchedMenu.caffeineMg, matchedMenu.caffeinePresent]),
    [[null, true], [0, false]]);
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

// 매장 특징(features) 검색: 가격순 후보 4곳(11~14)과 리뷰 조회를 흉내 냅니다. 14가 가장 비쌉니다.
const priced = () => [
  row({cafe_id:'11',price_id:'101',cafe_name:'가 카페',price:2000}),
  row({cafe_id:'12',price_id:'102',cafe_name:'나 카페',price:2500}),
  row({cafe_id:'13',price_id:'103',cafe_name:'다 카페',price:3000}),
  row({cafe_id:'14',price_id:'104',cafe_name:'라 카페',price:6000}),
];
const review = (cafe_id, content, verified = 0, source = 'USER') => ({cafe_id, content, verified, source});
function featureSearch(reviews) {
  const calls = [];
  const select = async (sql, params) => {
    calls.push({sql, params});
    return /review_rank/.test(sql) ? reviews : priced();
  };
  return {calls, select};
}

test('메뉴명만으로 판매 중인 메뉴를 먼저 거르고, 해당 메뉴가 없으면 빈 결과를 반환한다', async () => {
  const search = (menuName, matches) => searchProducts({menuName}, async (sql, params) => {
    const ranked = sql.slice(sql.indexOf('FROM (SELECT'), sql.indexOf(') ranked'));
    assert.match(ranked, /p\.sale_status = 'ON_SALE'/);
    assert.match(ranked, /REGEXP_REPLACE\(LOWER\(m\.standard_name\).* IN \(\?\)/);
    assert.deepEqual(params, [menuName.toLowerCase().replace(/\s+/g, '')]);
    return matches;
  });
  const found = await search('바닐라 라떼', [row({menu_name: '바닐라라떼'})]);
  assert.equal(found.items[0].matchedMenu.name, '바닐라라떼');
  assert.deepEqual((await search('없는 메뉴', [])).items, []);
  assert.throws(() => productConditions({menuName: 42}), error => error.status === 422);
});

test('가격순 3위 밖이어도 리뷰가 특징과 맞는 매장이 1위로 나오고, 미인증 리뷰는 인증처럼 표시하지 않는다', async () => {
  const {calls, select} = featureSearch([review('14','콘센트 있어서 작업하기 좋은 곳')]);
  const result = await searchProducts({features:['OUTLET','QUIET']}, select);
  assert.deepEqual(result.items.map(item => item.cafe.id), ['14']);
  const [first, ...rest] = result.items[0].reasons;
  assert.equal(first, '방문자 리뷰: “콘센트 있어서 작업하기 좋은 곳”');
  assert.ok(rest.includes('조용한지는 아직 리뷰에서 확인되지 않았어요.'));
  assert.ok(!result.items[0].reasons.some(reason => reason.includes('영수증 인증')));
  // 리뷰는 결과 개수를 제한하기 전에 후보 전체에 대해 한 번 조회한다.
  const reviewCall = calls.find(call => /review_rank/.test(call.sql));
  assert.deepEqual(reviewCall.params, ['11','12','13','14']);
  assert.match(reviewCall.sql, /rv\.deleted_at IS NULL/);
  assert.match(reviewCall.sql, /rv\.cafe_id IN \(\?, \?, \?, \?\)/);
});

test('일치한 특징이 많은 매장이 앞서고, 같으면 가격순이며 인증 리뷰는 인증이라고 쓴다', async () => {
  const {select} = featureSearch([
    review('11','조용해요.'),
    review('13','조용하고 콘센트도 많아요.', 1),
    review('12','콘센트가 넉넉해요.'),
  ]);
  const result = await searchProducts({features:['OUTLET','QUIET']}, select);
  assert.deepEqual(result.items.map(item => item.cafe.id), ['13','11','12']);
  assert.equal(result.items[0].reasons[0], '영수증 인증 방문자의 리뷰: “조용하고 콘센트도 많아요.”');
  assert.equal(result.items[0].reasons.filter(reason => reason.includes('확인되지 않았어요')).length, 0);
  assert.equal(result.items[1].reasons[1], '콘센트가 있는지는 아직 리뷰에서 확인되지 않았어요.');
});

test('부정 리뷰만 있거나 부정이 더 많은 매장은 나오지 않고, 맞는 매장이 없으면 빈 결과다', async () => {
  const {select} = featureSearch([
    review('11','콘센트가 없어요'),
    review('12','콘센트 있어요'), review('12','콘센트 자리가 부족해요'), review('12','콘센트가 없네요'),
    review('13','조용한데 콘센트는 없어요'),
  ]);
  assert.deepEqual((await searchProducts({features:['OUTLET']}, select)).items, []);
  const quiet = await searchProducts({features:['QUIET']}, select);
  assert.deepEqual(quiet.items.map(item => item.cafe.id), ['13']);
  assert.equal(quiet.items[0].reasons[0], '방문자 리뷰: “조용한데 콘센트는 없어요”');
});

test('예시 리뷰의 긍정·부정을 집계하고, 인용할 때 출처를 표시한다', async () => {
  const {calls, select} = featureSearch([
    review('11','콘센트가 있어요', 0, 'GENERATED'),
    review('12','콘센트가 없어요', 0, 'GENERATED'),
    review('12','콘센트가 있어요'),
    review('13','아메리카노 맛있어요. 다음에도 주문하고 싶어요.', 0, 'GENERATED'),
    review('14','콘센트가 많아요', 0, 'GENERATED'),
    review('14','콘센트가 넉넉해요'),
  ]);
  const {items} = await searchProducts({features:['OUTLET']}, select);
  assert.deepEqual(items.map(item => item.cafe.id), ['11','14']);
  assert.equal(items[0].reasons[0], '예시 리뷰: “콘센트가 있어요”');
  assert.equal(items[1].reasons[0], '방문자 리뷰: “콘센트가 넉넉해요”');
  assert.match(calls[1].sql, /SELECT cafe_id, content, source, verified/);
  assert.doesNotMatch(calls[1].sql, /GENERATED/);
});

test('특징이 없으면 리뷰를 추가로 조회하지 않고 결과가 이전과 같다', async () => {
  const {calls, select} = featureSearch([review('14','콘센트 있어서 작업하기 좋은 곳')]);
  const result = await searchProducts({}, select);
  assert.equal(calls.length, 1);
  assert.doesNotMatch(calls[0].sql, /review_rank/);
  assert.deepEqual(result.items.map(item => item.cafe.id), ['11','12','13']);
  assert.deepEqual(result.items[0].reasons, ['아메리카노 ICE 기본 2000원은 선택한 예산 조건에 맞는 가격입니다.']);
});

test('특징 리뷰 조회 실패는 503이고 DB 내용은 감춘다', async () => {
  const select = async (sql) => {
    if (/review_rank/.test(sql)) throw Error('private DB detail');
    return priced();
  };
  await assert.rejects(searchProducts({features:['QUIET']}, select),
    error => error.status === 503 && !error.message.includes('private'));
});

test('특징 조건은 허용 코드만, 중복 없이 받고 비어 있으면 키를 두지 않는다', () => {
  assert.deepEqual(productConditions({features:['OUTLET','QUIET']}), {maxPrice:null,purpose:null,tastes:[],features:['OUTLET','QUIET']});
  assert.equal(Object.hasOwn(productConditions({features:[]}), 'features'), false);
  for (const features of [['OUTLET','OUTLET'], ['VIEW'], 'QUIET', [1]])
    assert.throws(() => productConditions({features}), error => error.status === 422);
});
