const { test } = require('node:test');
const assert = require('node:assert/strict');
const { once } = require('node:events');
process.env.NODE_ENV = 'test';
const { app } = require('../dist/app');
const { pool } = require('../dist/config/db');
const { userStore } = require('../dist/modules/auth/userStore');
const { signAccessToken } = require('../dist/modules/auth/tokens');
const { assertCouponAllowed } = require('../dist/modules/commerce/coupons');

const dealId = '12345678-1234-4234-8234-123456789012';
const coupon = {
  coupon_id: 55, user_id: 7, status: 'ACTIVE', valid_until: new Date(Date.now() + 86400000),
  cafe_id: null, min_spend: 0, discount_type: 'FIXED', discount_value: 1000,
};

async function post(t, path, body) {
  t.mock.method(userStore, 'authenticate', async () => ({ id: 7, nickname: 'member', profileImageUrl: null, role: 'USER' }));
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  try {
    const response = await fetch(`http://127.0.0.1:${server.address().port}/api${path}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + signAccessToken({ userId: 7, role: 'USER' }) },
      body: JSON.stringify(body),
    });
    return { status: response.status, body: await response.json() };
  } finally {
    server.closeAllConnections();
    await new Promise(resolve => server.close(resolve));
  }
}

test('쿠폰은 일반 메뉴 주문에만 허용하고 타임딜에는 422로 거절한다', () => {
  assert.throws(() => assertCouponAllowed({ dealId }, '55'), { status: 422 });
  assert.doesNotThrow(() => assertCouponAllowed({ dealId }, null));
  assert.doesNotThrow(() => assertCouponAllowed({ cafeId: '101', menuId: '1' }, '55'));
});

test('타임딜 견적에 쿠폰을 넣으면 DB를 조회하기 전에 거절한다', async t => {
  const query = t.mock.method(pool, 'query', async () => [[]]);
  const result = await post(t, '/orders/quote', { dealId, quantity: 1, couponId: '55' });
  assert.equal(result.status, 422);
  assert.match(result.body.message, /타임딜에는 쿠폰을 쓸 수 없어요/);
  assert.equal(query.mock.callCount(), 0);
});

test('일반 메뉴 견적은 선택한 쿠폰을 할인한다', async t => {
  t.mock.method(pool, 'query', async sql => {
    if (sql.startsWith('SELECT p.cafe_id')) return [[{ cafe_id: 101, price: 3000, original_price: 3000, menu_name: '아메리카노', size: 'Regular', temperature: 'ICE' }]];
    if (sql.startsWith('SELECT * FROM coupons')) return [[coupon]];
    return [[]];
  });
  const result = await post(t, '/orders/quote', { cafeId: '101', menuId: '1', quantity: 1, couponId: '55' });
  assert.equal(result.status, 200, JSON.stringify(result.body));
  assert.equal(result.body.data.couponDiscount, 1000);
  assert.equal(result.body.data.total, 2000);
});

test('새 타임딜 주문의 쿠폰은 재고를 잡기 전에 거절한다', async t => {
  const calls = [];
  const conn = {
    async beginTransaction() {}, async commit() {}, async rollback() {}, release() {}, destroy() {},
    async query(sql) { calls.push(sql); return sql.startsWith('SELECT') ? [[]] : [{}]; },
  };
  t.mock.method(pool, 'getConnection', async () => conn);
  const result = await post(t, '/orders', {
    dealId, couponId: '55', quantity: 1, expectedTotal: 1500, termsAccepted: true, privacyAccepted: true,
    idempotencyKey: 'deal-coupon-key-1234',
  });
  assert.equal(result.status, 422);
  // 같은 요청 키의 기존 주문은 먼저 찾아 복구할 수 있게 두고, 새 주문만 막습니다.
  assert.ok(calls.some(sql => sql.startsWith('SELECT id,fingerprint FROM commerce_orders')));
  assert.ok(!calls.some(sql => sql.startsWith('UPDATE commerce_deals') || sql.startsWith('INSERT INTO commerce_orders')));
});
