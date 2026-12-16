const { test } = require('node:test');
const assert = require('node:assert/strict');
const { once } = require('node:events');
process.env.NODE_ENV = 'test';
const { app } = require('../dist/app');
const { pool } = require('../dist/config/db');
const { userStore } = require('../dist/modules/auth/userStore');
const { signAccessToken } = require('../dist/modules/auth/tokens');
const { matchReceiptMenus } = require('../dist/modules/receipts/menuMatching');
const { signStoreCandidates, storeCandidateAllowed, storeCandidatesProof } = require('../dist/modules/receipts/storeProof');

const receiptId = '11111111-1111-4111-8111-111111111111';
const item = {
  cafeName: '빽다방', menuName: '아메리카노', quantity: 1, unitPrice: 2000, caffeineMg: null,
  purchasedAt: new Date(Date.now() - 60000).toISOString(), source: 'ocr', receiptId,
};

// 구매 저장 트랜잭션의 쿼리를 기록하는 가짜 연결입니다. confirmedCount는 인증 후 누적 인증 수입니다.
function fakeConnection({ cafeExists = true, matched = true, confirmedCount = 1 } = {}) {
  const calls = [];
  let fingerprint;
  const conn = {
    calls,
    async beginTransaction() {}, async commit() {}, async rollback() {}, release() {}, destroy() {},
    async query(sql, params = []) {
      calls.push({ sql, params });
      if (sql.startsWith('INSERT IGNORE INTO purchase_batches')) { fingerprint = params[2]; return [{}]; }
      if (sql.startsWith('SELECT fingerprint')) return [[{ fingerprint }]];
      if (sql.startsWith('SELECT name FROM cafes')) return [cafeExists ? [{ name: '빽다방 행신역점' }] : []];
      if (sql.startsWith('SELECT status,dedupe_hash')) return [[{ status: 'PENDING', createdAt: new Date() }]];
      if (sql.startsWith('SELECT COUNT(*) total')) return [[{ total: confirmedCount }]];
      if (sql.startsWith('SELECT 1 FROM coupons')) return [[]];
      if (sql.startsWith('INSERT INTO coupons')) return [{ insertId: 55 }];
      if (sql.includes('FROM receipt_cafes rc')) return [matched ? [{ cafeId: '9007', cafeName: '빽다방 행신역점' }] : []];
      if (sql.startsWith('SELECT')) return [[]];
      return [{}];
    },
  };
  return conn;
}

async function save(t, body, connection) {
  t.mock.method(userStore, 'authenticate', async () => ({ id: 7, nickname: 'member', profileImageUrl: null, role: 'USER' }));
  t.mock.method(pool, 'getConnection', async () => connection);
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  try {
    const response = await fetch(`http://127.0.0.1:${server.address().port}/api/purchases/batch`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + signAccessToken({ userId: 7, role: 'USER' }) },
      body: JSON.stringify({ idempotencyKey: 'receipt-store-key', items: [item], ...body }),
    });
    return { status: response.status, body: await response.json() };
  } finally {
    server.closeAllConnections();
    await new Promise(resolve => server.close(resolve));
  }
}
// 스캔 때 서버가 이 영수증에 준 후보(빽다방 행신역점·빽다방 다른 지점)의 서명입니다.
const proof = signStoreCandidates(receiptId, ['9007', '9018']);
const index = (calls, prefix) => calls.findIndex(call => call.sql.startsWith(prefix));

test('서버가 찾은 매장을 확인하면 기존 인증 연결을 유지한다', async t => {
  const conn = fakeConnection();
  const result = await save(t, { receiptCafeId: '9007', receiptCafeProof: proof }, conn);
  assert.equal(result.status, 200, JSON.stringify(result.body));
  assert.equal(index(conn.calls, 'DELETE FROM receipt_cafes'), -1);
  assert.equal(index(conn.calls, 'INSERT INTO receipt_cafes'), -1);
  const purchase = conn.calls.find(call => call.sql.startsWith('INSERT INTO user_purchases'));
  assert.equal(purchase.params[3], '9007');
  assert.equal(purchase.params[4], '빽다방 행신역점');
});

test('OCR이 매장을 하나로 정하지 못해도 서명된 후보에서 고른 매장은 인증 매장으로 연결한다', async t => {
  const conn = fakeConnection({ matched: false });
  assert.equal((await save(t, { receiptCafeId: '9018', receiptCafeProof: proof }, conn)).status, 200);
  const linked = index(conn.calls, 'INSERT INTO receipt_cafes');
  assert.ok(linked > index(conn.calls, "UPDATE receipts SET status='CONFIRMED'"));
  assert.deepEqual(conn.calls[linked].params, [receiptId, '9018']);
  const purchase = conn.calls.find(call => call.sql.startsWith('INSERT INTO user_purchases'));
  assert.equal(purchase.params[3], '9018');
});

test('검색으로 고른 후보 밖 매장은 서명이 없어 인증 전에 거절한다(앱은 null과 매장명으로 보냄)', async t => {
  const conn = fakeConnection({ matched: false });
  assert.equal((await save(t, { receiptCafeId: '9007' }, conn)).status, 400);
  assert.equal(index(conn.calls, "UPDATE receipts SET status='CONFIRMED'"), -1);
  t.mock.restoreAll();
  const named = fakeConnection({ matched: false });
  const result = await save(t, { receiptCafeId: null, items: [{ ...item, cafeName: '검색한 매장' }] }, named);
  assert.equal(result.status, 200);
  assert.equal(index(named.calls, 'INSERT INTO receipt_cafes'), -1);
  const purchase = named.calls.find(call => call.sql.startsWith('INSERT INTO user_purchases'));
  assert.deepEqual(purchase.params.slice(3, 5), [null, '검색한 매장']);
});

test("'등록되지 않은 매장'을 고르면 서버가 찾은 매장 연결도 지우고 인증은 그대로 한다", async t => {
  const conn = fakeConnection();
  assert.equal((await save(t, { receiptCafeId: null }, conn)).status, 200);
  assert.ok(index(conn.calls, "UPDATE receipts SET status='CONFIRMED'") >= 0);
  assert.ok(index(conn.calls, 'DELETE FROM receipt_cafes') >= 0);
  assert.equal(index(conn.calls, 'INSERT INTO receipt_cafes'), -1);
});

test('방문 매장을 보내지 않은 이전 앱은 스캔 때 서버가 찾은 매장을 그대로 쓴다', async t => {
  const conn = fakeConnection();
  assert.equal((await save(t, {}, conn)).status, 200);
  assert.equal(index(conn.calls, 'DELETE FROM receipt_cafes'), -1);
  assert.equal(index(conn.calls, 'INSERT INTO receipt_cafes'), -1);
});

test('없는 매장·잘못된 형식·영수증 없는 기록의 방문 매장은 인증 전에 거절한다', async t => {
  const missing = fakeConnection({ cafeExists: false });
  assert.equal((await save(t, { receiptCafeId: '9007', receiptCafeProof: proof }, missing)).status, 400);
  assert.equal(index(missing.calls, "UPDATE receipts SET status='CONFIRMED'"), -1);
  for (const receiptCafeId of ['abc', 9007, '0']) {
    const conn = fakeConnection();
    assert.equal((await save(t, { receiptCafeId }, conn)).status, 400);
  }
  const manual = fakeConnection();
  const { receiptId: _receiptId, ...manualItem } = item;
  assert.equal((await save(t, { items: [{ ...manualItem, source: 'manual' }], receiptCafeId: '9007' }, manual)).status, 400);
});

test('영수증 인증 3장째마다 쿠폰을 한 장 발급하고 1·2장째에는 발급하지 않는다', async t => {
  for (const [confirmedCount, issued] of [[1, false], [2, false], [3, true], [6, true]]) {
    const conn = fakeConnection({ confirmedCount });
    assert.equal((await save(t, { receiptCafeId: '9007', receiptCafeProof: proof }, conn)).status, 200);
    const coupon = conn.calls.find(call => call.sql.startsWith('INSERT INTO coupons'));
    assert.equal(!!coupon, issued, `인증 ${confirmedCount}장`);
    if (coupon) assert.equal(coupon.params[2], `RECEIPT:7:${confirmedCount / 3}`);
    t.mock.restoreAll();
  }
});

test('서명된 후보 밖 매장이나 서명 없는 매장은 인증 매장으로 올리지 않는다', async t => {
  const other = '22222222-2222-4222-8222-222222222222';
  const cases = [
    { receiptCafeId: '9006', receiptCafeProof: proof },                          // 후보 밖 매장
    { receiptCafeId: '9007' },                                                 // 서명 없음
    { receiptCafeId: '9006', receiptCafeProof: '9006,9007.' + proof.split('.')[1] }, // 후보 목록 위조
    { receiptCafeId: '9007', receiptCafeProof: signStoreCandidates(other, ['9007']) }, // 다른 영수증의 서명
    { receiptCafeId: '9007', receiptCafeProof: 'x'.repeat(400) },
  ];
  for (const body of cases) {
    const conn = fakeConnection();
    const result = await save(t, body, conn);
    assert.equal(result.status, 400, JSON.stringify(body));
    assert.equal(index(conn.calls, "UPDATE receipts SET status='CONFIRMED'"), -1);
    assert.equal(index(conn.calls, 'INSERT INTO receipt_cafes'), -1);
    t.mock.restoreAll();
  }
  assert.equal(storeCandidateAllowed(receiptId, proof, '9018'), true);
  assert.equal(storeCandidateAllowed(receiptId, proof, '901'), false);
  assert.equal(signStoreCandidates(receiptId, []), undefined);
});

test('스캔 응답은 인증할 수 있는 영수증의 후보에만 서명을 붙인다', () => {
  const draft = { storeProofCafeIds: ['9007', '9018'] };
  assert.deepEqual(storeCandidatesProof(draft, { id: receiptId }), { storeCandidatesProof: proof });
  assert.deepEqual(storeCandidatesProof(draft, { verificationNote: '로그인' }), {});
  assert.deepEqual(storeCandidatesProof({}, { id: receiptId }), {});
});

test('A 지점 영수증 스캔의 서명으로 주소가 다른 같은 브랜드 B 지점을 인증 매장으로 고르지 못한다', async t => {
  const cafes = [
    { id: '9007', name: '빽다방 행신역점', address: '경기도 고양시 덕양구 충경로 52', brand: '빽다방' },
    { id: '9018', name: '빽다방 행신햇빛마을점', address: '경기도 고양시 덕양구 중앙로 554', brand: '빽다방' },
  ];
  t.mock.method(pool, 'execute', async () => [cafes]);
  const scanned = await matchReceiptMenus({
    storeName: '빽다방', storeAddresses: ['경기 고양시 덕양구 충경로 52'], purchasedAt: item.purchasedAt,
    total: 2000, items: [], scanned: true, verified: false,
  });
  // B는 확인용 후보로 보이지만 서명에는 들어가지 않습니다.
  assert.deepEqual(scanned.storeCandidates.map(c => c.cafeId), ['9007', '9018']);
  const { storeCandidatesProof: scanProof } = storeCandidatesProof(scanned, { id: receiptId });
  assert.equal(scanProof.split('.')[0], '9007');
  t.mock.restoreAll();
  const forged = fakeConnection({ matched: false });
  assert.equal((await save(t, { receiptCafeId: '9018', receiptCafeProof: scanProof }, forged)).status, 400);
  assert.equal(index(forged.calls, "UPDATE receipts SET status='CONFIRMED'"), -1);
  t.mock.restoreAll();
  const chosen = fakeConnection({ matched: false });
  assert.equal((await save(t, { receiptCafeId: '9007', receiptCafeProof: scanProof }, chosen)).status, 200);
  assert.deepEqual(chosen.calls[index(chosen.calls, 'INSERT INTO receipt_cafes')].params, [receiptId, '9007']);
});
