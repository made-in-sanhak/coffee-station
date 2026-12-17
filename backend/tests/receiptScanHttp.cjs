const assert = require('node:assert/strict');
const { once } = require('node:events');
const { mkdtemp, rm, rmdir } = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { test } = require('node:test');

process.env.NODE_ENV = 'test';
const { app } = require('../dist/app');
const { scanReceipt } = require('../dist/routes/receipts');
const { parseReceipt } = require('../dist/modules/receipts/model');
const { matchReceiptMenus, matchReceiptMenusWithinDeadline } = require('../dist/modules/receipts/menuMatching');
const { pool } = require('../dist/config/db');

test('matches store aliases and options to a single menu ID, preserving the OCR text', async t => {
  t.mock.method(pool, 'execute', async (sql, parameters) => {
    if (!sql.includes('FROM menu_prices') && sql.includes('FROM cafes')) return [[{ id: '9002', name: '스타벅스 행신역점' }]];
    assert.deepEqual(parameters, ['9002']);
    return [[
      { id: '1', name: '아메리카노', size: 'Tall', temperature: 'ICE', caffeineMg: 155.5 },
      { id: '1', name: '아메리카노', size: 'Tall', temperature: 'HOT', caffeineMg: 150 },
      { id: '1', name: '아메리카노', size: 'Grande', temperature: 'ICE', caffeineMg: null },
      { id: '341', name: '블론드 카페 아메리카노', size: 'Tall' },
      { id: '42', name: '중복 메뉴', size: 'Tall' },
      { id: '43', name: '중복메뉴', size: 'Tall' },
      { id: '44', name: '아이스 퓨어 말차', size: 'Tall' },
      { id: '45', name: '아이스 티', size: 'Tall' },
      { id: '46', name: '티', size: 'Tall' },
      { id: '47', name: '수박 주스 (착즙)', size: 'Tall' },
    ]];
  });
  const names = [
    '[포장] (ICE)카페 아메리카노 Tall', '블론드 카페 아메리카노', '중복 메뉴', '디카페인 아메리카노',
    '아이스 퓨어 말차 Tall', '아메리카노(H) T/O', '아메리카노（Ｉ） Ｔ ／ Ｏ', '아이스 티 Tall',
    '아이스 티', '아메리카노 H', 'T/O 아메리카노',
    '카페 아메리카노 (ICE Tall)', '카페 아메리카노 [ICE Tall]',
    '카페 아메리카노 (ICE 특별)', '수박 주스 (착즙) [ICE Tall]',
    '카페 아메리카노 (ICE/Tall)', '카페 아메리카노 [ICE,Tall]',
    '카페 아메리카노 (ICE/특별)', '수박 주스 (착즙) [ICE, Tall]',
    '아메리카노', '아메리카노 (ICE/Grande)', '아메리카노 (HOT/Grande)',
  ];
  const draft = { ...parseReceipt(receipt), storeName: '스타벅스 (행신역점)', items: names.map(menuName => ({ menuName })) };
  const matched = await matchReceiptMenus(draft);
  assert.deepEqual(matched.items.map(item => item.matchedMenuId), [
    '1', '341', undefined, undefined, '44', '1', '1', undefined, '45', undefined, undefined,
    '1', '1', undefined, '47',
    '1', '1', undefined, '47',
    '1', '1', '1',
  ]);
  assert.deepEqual(matched.items.map(item => item.menuName), names);
  assert.equal(matched.items[0].standardMenuName, '아메리카노');
  assert.equal(matched.items[0].matchedCaffeineMg, 155.5);
  assert.equal(matched.items[5].matchedCaffeineMg, 150);
  assert.equal(matched.items[15].matchedCaffeineMg, 155.5);
  assert.deepEqual(matched.items.slice(-3).map(item => item.matchedCaffeineMg), [
    undefined, undefined, undefined,
  ]);
  assert.equal(matched.verified, false);
  assert.deepEqual(await matchReceiptMenus({ ...draft, storeName: '스타벅스' }), { ...draft, storeName: '스타벅스' });
});

test('uses a unique road address for a misread cafe name and preserves exact name matching', async t => {
  const cafes = [
    { id: '9004', name: '컴포즈커피 고양행신점', address: '경기도 고양시 덕양구 충경로 38' },
    { id: '9015', name: '컴포즈커피 행신햇빛마을점', address: '경기도 고양시 덕양구 중앙로558번길 13' },
  ];
  const menuLookups = [];
  t.mock.method(pool, 'execute', async (sql, parameters) => {
    if (!sql.includes('FROM menu_prices') && sql.includes('FROM cafes')) return [cafes];
    menuLookups.push(parameters[0]);
    return [[{ id: '1', name: '아메리카노', size: '기본' }]];
  });
  const response = structuredClone(receipt);
  const result = response.images[0].receipt.result;
  result.storeInfo = {
    name: field('컴포즈카이신'),
    addresses: [{ text: '고양시 덕양구 충경로 38 (행신동)' }],
  };
  const draft = { ...parseReceipt(response), items: [{ menuName: '아메리카노' }] };
  const matched = await matchReceiptMenus(draft);
  assert.equal(matched.storeName, cafes[0].name);
  assert.equal(matched.storeMatch, 'address');
  assert.equal(matched.items[0].matchedMenuId, '1');

  const exact = await matchReceiptMenus({ ...draft, storeName: cafes[0].name });
  assert.equal(exact.matchedCafeId, '9004');
  assert.equal(exact.storeMatch, undefined);
  for (const region of ['경기', '경기도']) {
    const withRegion = await matchReceiptMenus({
      ...draft, storeAddresses: [`${region} 고양시 덕양구 충경로 38`],
    });
    assert.equal(withRegion.matchedCafeId, '9004');
    assert.equal(withRegion.storeMatch, 'address');
  }
  const distinctAddresses = await matchReceiptMenus({
    ...draft, storeName: cafes[1].name,
    storeAddresses: ['충경로 38', '중앙로558번길 13'],
  });
  // 주소 후보가 여럿이어도 매장명이 정확한 후보가 하나면 그 매장으로 확정합니다.
  assert.equal(distinctAddresses.storeMatch, undefined);
  assert.equal(distinctAddresses.matchedCafeId, '9015');
  assert.equal(distinctAddresses.storeName, cafes[1].name);
  const distinctMisread = await matchReceiptMenus({ ...draft, storeAddresses: ['충경로 38', '중앙로558번길 13'] });
  assert.equal(distinctMisread.storeMatch, 'ambiguous');
  assert.equal(distinctMisread.matchedCafeId, undefined);
  assert.deepEqual(distinctMisread.items, draft.items);
  const conflict = await matchReceiptMenus({ ...draft, storeName: cafes[1].name });
  assert.equal(conflict.storeMatch, 'conflict');
  assert.equal(conflict.matchedCafeId, undefined);
  assert.deepEqual(await matchReceiptMenus({ ...draft, storeAddresses: ['충경로 380'] }), {
    ...draft, storeAddresses: ['충경로 380'],
  });
  assert.deepEqual(await matchReceiptMenus({ ...draft, storeAddresses: ['서울시 강남구 충경로 38'] }), {
    ...draft, storeAddresses: ['서울시 강남구 충경로 38'],
  });
  cafes.push({ id: '9999', name: '같은 건물 카페', address: cafes[0].address });
  const ambiguous = await matchReceiptMenus(draft);
  assert.equal(ambiguous.storeMatch, 'ambiguous');
  assert.equal(ambiguous.storeName, '컴포즈카이신');
  assert.equal(ambiguous.matchedCafeId, undefined);
  assert.deepEqual(menuLookups, ['9004', '9004', '9004', '9004', '9015']);
});

test('narrows cafes sharing a road address by exact name, then by brand, without guessing branches', async t => {
  const address = '경기도 고양시 덕양구 충경로 52';
  const cafes = [
    { id: '9006', name: '우지커피 행신역점', address, brand: '우지커피' },
    { id: '9007', name: '빽다방 행신역점', address, brand: '빽다방' },
    { id: '9018', name: '빽다방 행신햇빛마을점', address: '경기도 고양시 덕양구 중앙로 554', brand: '빽다방' },
  ];
  t.mock.method(pool, 'execute', async sql => {
    assert.match(sql, /FROM cafes c LEFT JOIN brands b/);
    return [cafes];
  });
  const draft = { ...parseReceipt(receipt), items: [], storeAddresses: ['경기 고양시 덕양구 충경로 52'] };
  const match = storeName => matchReceiptMenus({ ...draft, storeName });

  const exact = await match('빽다방 행신역점');
  assert.equal(exact.matchedCafeId, '9007');
  assert.equal(exact.storeMatch, undefined);
  assert.equal((await match('우지커피 행신역점')).matchedCafeId, '9006');

  for (const storeName of ['빽다방', '빽다방 행신점']) {
    const byBrand = await match(storeName);
    assert.equal(byBrand.matchedCafeId, '9007');
    assert.equal(byBrand.storeMatch, 'address');
    assert.equal(byBrand.storeName, '빽다방 행신역점');
  }
  for (const storeName of ['', '커피', '스타벅스']) {
    const ambiguous = await match(storeName);
    assert.equal(ambiguous.storeMatch, 'ambiguous');
    assert.equal(ambiguous.matchedCafeId, undefined);
  }
  const conflict = await match('빽다방 행신햇빛마을점');
  assert.equal(conflict.storeMatch, 'conflict');
  assert.equal(conflict.matchedCafeId, undefined);

  // 주소 없이 브랜드명만 있으면 지점을 추측하지 않고, 같은 브랜드 매장을 확인용 후보로만 줍니다.
  const brandOnly = { ...draft, storeName: '빽다방', storeAddresses: [] };
  const brandOnlyResult = await matchReceiptMenus(brandOnly);
  assert.equal(brandOnlyResult.matchedCafeId, undefined);
  assert.equal(brandOnlyResult.storeMatch, undefined);
  assert.equal(brandOnlyResult.storeName, '빽다방');
  assert.deepEqual(brandOnlyResult.storeCandidates.map(c => c.cafeId), ['9007', '9018']);
  assert.deepEqual(brandOnlyResult.storeCandidates[0], { cafeId: '9007', name: '빽다방 행신역점', address });

  // 확정한 매장은 후보 맨 앞에 두고, 충돌·모호한 경우에도 확인할 후보를 함께 줍니다.
  assert.deepEqual((await match('빽다방')).storeCandidates.map(c => c.cafeId), ['9007', '9006', '9018']);
  assert.deepEqual(conflict.storeCandidates.map(c => c.cafeId), ['9018', '9006', '9007']);
  assert.deepEqual((await match('커피')).storeCandidates.map(c => c.cafeId), ['9006', '9007']);
  assert.equal((await match('스타벅스')).storeCandidates.length, 2);

  // 인증 매장으로 서명할 후보는 확정 매장, 또는 OCR 주소·전체 이름 근거가 있는 매장만입니다.
  // A(9007) 영수증에 함께 보이는 같은 브랜드 다른 지점 B(9018)는 인증 후보가 아닙니다.
  assert.deepEqual(exact.storeProofCafeIds, ['9007']);
  assert.deepEqual((await match('빽다방')).storeProofCafeIds, ['9007']);
  assert.deepEqual((await match('커피')).storeProofCafeIds, ['9006', '9007']);
  assert.deepEqual(conflict.storeProofCafeIds, ['9018', '9006', '9007']);
  assert.equal(brandOnlyResult.storeProofCafeIds, undefined);

  // 같은 주소에 같은 브랜드가 둘이면 브랜드로도 좁히지 않습니다.
  cafes.push({ id: '9999', name: '빽다방 행신2호점', address, brand: '빽다방' });
  assert.equal((await match('빽다방')).storeMatch, 'ambiguous');
  assert.equal((await match('빽다방 행신역점')).matchedCafeId, '9007');
});

test('returns OCR when catalog lookup exceeds its deadline and skips the next query', async t => {
  let finishLookup;
  const pendingLookup = new Promise(resolve => { finishLookup = resolve; });
  const lookup = t.mock.method(pool, 'execute', () => pendingLookup);
  const draft = parseReceipt(receipt);
  assert.equal(await matchReceiptMenusWithinDeadline(draft, 10), draft);
  finishLookup([[{ id: '1', name: draft.storeName }]]);
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(lookup.mock.callCount(), 1);
});

test('keeps an address-matched cafe when only the menu query exceeds the deadline', async t => {
  const cafe = { id: '9004', name: '컴포즈커피 고양행신점', address: '경기도 고양시 덕양구 충경로 38' };
  let finishMenus;
  const menus = new Promise(resolve => { finishMenus = resolve; });
  const lookup = t.mock.method(pool, 'execute', sql => (!sql.includes('FROM menu_prices') && sql.includes('FROM cafes')) ? Promise.resolve([[cafe]]) : menus);
  const draft = { ...parseReceipt(receipt), storeName: '컴포즈카이신', storeAddresses: ['경기 고양시 덕양구 충경로 38'] };
  try {
    const result = await matchReceiptMenusWithinDeadline(draft, 10);
    assert.equal(lookup.mock.callCount(), 2);
    assert.equal(result.storeName, cafe.name);
    assert.equal(result.matchedCafeId, cafe.id);
    assert.equal(result.storeMatch, 'address');
    assert.deepEqual(result.items, draft.items);
  } finally {
    finishMenus([[{ id: '1', name: '라떼', size: '기본' }]]);
  }
});

test('receipt image scans are blocked before parsing when disabled', async () => {
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const url = `http://127.0.0.1:${server.address().port}/api/receipts/scan`;

  try {
    const blocked = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{',
    });
    assert.equal(blocked.status, 503);
    assert.equal((await blocked.json()).success, false);
  } finally {
    await new Promise(resolve => server.close(resolve));
  }
});

const receiptUrl = 'https://test.apigw.ntruss.com/custom/v1/test/test/document/receipt';
const field = value => ({ formatted: { value } });
const receipt = { images: [{ inferResult: 'SUCCESS', receipt: { result: {
  storeInfo: { name: field('커피 주유소'), subName: { text: '행신점' } },
  paymentInfo: {
    date: { formatted: { year: '2026', month: '11', day: '29' } },
    time: { formatted: { hour: '12', minute: '30' } },
    cardInfo: { number: field('test-private-card') },
  },
  totalPrice: { price: field('6,000원') },
  subResults: [{ items: [
    { name: field('라떼'), count: field('2'), price: { price: field('6,000') } },
    { name: field('무료 샷'), count: field('1'), price: { price: field('0') } },
  ] }],
} } }] };

test('leaves the purchase time empty if OCR did not read a valid hour and minute', () => {
  const parseWithTime = time => {
    const response = structuredClone(receipt);
    response.images[0].receipt.result.paymentInfo.time = time;
    return parseReceipt(response).purchasedAt;
  };

  for (const time of [
    undefined,
    { formatted: { hour: '12' } },
    { formatted: { minute: '30' } },
    { formatted: { hour: '', minute: '30' } },
    { formatted: { hour: '24', minute: '30' } },
    { formatted: { hour: '12', minute: '60' } },
  ]) {
    assert.equal(parseWithTime(time), '', JSON.stringify(time));
  }
  assert.equal(
    parseWithTime({ formatted: { hour: 0, minute: '00' } }),
    '2026-11-28T15:00:00.000Z',
  );
});

test('keeps named items when OCR omits the receipt total, quantity or amount', () => {
  const response = structuredClone(receipt);
  const result = response.images[0].receipt.result;
  delete result.totalPrice;
  result.subResults[0].items = [
    { name: field('커피'), count: field('1'), price: { price: field('4,000') } },
    { name: field('라떼'), price: { unitPrice: field('5,000') } },
    { name: field('차'), count: field('2') },
    { name: field('무료 샷'), price: { price: field('0') } },
  ];
  const parsed = parseReceipt(response);
  assert.equal(parsed.total, null);
  assert.deepEqual(parsed.items, [
    { menuName: '커피', quantity: 1, unitPrice: 4000, caffeineMg: null },
    { menuName: '라떼', quantity: null, unitPrice: 5000, caffeineMg: null },
    { menuName: '차', quantity: 2, unitPrice: null, caffeineMg: null },
    { menuName: '무료 샷', quantity: null, unitPrice: null, lineTotal: 0, caffeineMg: null },
  ]);
});

test('keeps unnamed OCR items with recognized quantity or price without a receipt total', () => {
  const response = structuredClone(receipt);
  const result = response.images[0].receipt.result;
  delete result.totalPrice;
  result.subResults[0].items = [
    { name: field('커피'), count: field('1'), price: { price: field('4,000') } },
    { count: field('1'), price: { price: field('5,000') } },
    { count: field('2') },
    { price: { price: field('0') } },
    { price: { unitPrice: field('2000') } },
    { name: field(' '), count: field('0'), price: { price: field('?') } },
  ];
  const parsed = parseReceipt(response);
  assert.equal(parsed.total, null);
  assert.deepEqual(parsed.items, [
    { menuName: '커피', quantity: 1, unitPrice: 4000, caffeineMg: null },
    { menuName: '', quantity: 1, unitPrice: 5000, caffeineMg: null },
    { menuName: '', quantity: 2, unitPrice: null, caffeineMg: null },
    { menuName: '', quantity: null, unitPrice: null, lineTotal: 0, caffeineMg: null },
    { menuName: '', quantity: null, unitPrice: 2000, caffeineMg: null },
  ]);
});

test('photo uploads use the receipt model and concurrent scans share one attempt', async () => {
  const directory = await mkdtemp(path.join(os.tmpdir(), 'coffee-ocr-test-'));
  const budget = { directory, month: '2026-11', limit: 1 };
  const settings = { url: new URL(receiptUrl), secret: 'test-key', budget };
  const body = { type: 'image/jpeg', base64: Buffer.from([255, 216, 255, 217]).toString('base64') };
  let calls = 0;
  const send = async (url, options) => {
    calls++;
    assert.equal(options.headers['X-OCR-SECRET'], 'test-key');
    assert.equal(options.redirect, 'error');
    const request = JSON.parse(options.body);
    assert.equal(String(url), receiptUrl);
    assert.equal(request.version, 'V2');
    assert.equal('enableTableDetection' in request, false);
    assert.deepEqual(request.images, [{ name: 'receipt', format: 'jpg', data: body.base64 }]);
    return Response.json(receipt);
  };
  try {
    await assert.rejects(scanReceipt({ ...body, type: 'image/png' }, settings, send), { status: 400 });
    const attempts = await Promise.allSettled([
      scanReceipt(body, settings, send), scanReceipt(body, settings, send),
    ]);
    assert.deepEqual(attempts.find(attempt => attempt.status === 'fulfilled')?.value, {
      storeName: '커피 주유소 행신점',
      purchasedAt: '2026-11-29T03:30:00.000Z',
      total: 6000,
      items: [
        { menuName: '라떼', quantity: 2, unitPrice: 3000, caffeineMg: null },
        { menuName: '무료 샷', quantity: 1, unitPrice: 0, caffeineMg: null },
      ],
      scanned: true, verified: false,
    });
    assert.equal(attempts.find(attempt => attempt.status === 'rejected')?.reason.status, 429);
    assert.equal(calls, 1);
  } finally {
    await rm(path.join(directory, budget.month, '1'), { force: true });
    await rmdir(path.join(directory, budget.month));
    await rmdir(directory);
  }
});


test('receipt and menu OCR share the same directory and monthly budget',async()=>{
 const {env}=require('../dist/config/env');const {readMenuPhotos,menuPhotos}=require('../dist/modules/menuBoard/ocr');
 const {ocrUsageDirectory}=require('../dist/config/ocrUsage');
 const directory=await mkdtemp(path.join(os.tmpdir(),'coffee-shared-ocr-'));
 const month=new Date(Date.now()+9*3600000).toISOString().slice(0,7);
 const saved={nodeEnv:env.nodeEnv,host:env.host};
 const settings={CLOVA_OCR_USAGE_DIR:directory,CLOVA_OCR_BUDGET_MONTH:month,CLOVA_OCR_CALL_LIMIT:'1',CLOVA_OCR_URL:'https://test.apigw.ntruss.com/general',CLOVA_OCR_SECRET:'test-only'};
 const previous=Object.fromEntries(Object.keys(settings).map(k=>[k,process.env[k]]));
 try {
  Object.assign(process.env,settings);env.nodeEnv='development';env.host='127.0.0.1';
  assert.equal(ocrUsageDirectory(),directory);
  const body={type:'image/jpeg',base64:Buffer.from([255,216,255,217]).toString('base64')};
  await scanReceipt(body,{url:new URL(receiptUrl),secret:'test-only',budget:{directory:ocrUsageDirectory(),month,limit:1}},async()=>Response.json(receipt));
  await assert.rejects(readMenuPhotos(menuPhotos([body])),{status:429});
 } finally {
  Object.assign(env,saved);for(const [k,v]of Object.entries(previous)){if(v===undefined)delete process.env[k];else process.env[k]=v;}
  await rm(path.join(directory,month,'1'),{force:true});await rmdir(path.join(directory,month));await rmdir(directory);
 }
});
