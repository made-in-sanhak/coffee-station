process.env.NODE_ENV = 'test';
const assert = require('node:assert/strict');
const { randomBytes, randomUUID } = require('node:crypto');
const { once } = require('node:events');
const { test } = require('node:test');

process.env.JWT_SECRET = randomBytes(32).toString('hex');
const { app } = require('../dist/app');
const { pool } = require('../dist/config/db');
const { push } = require('../dist/common/push');
const { signAccessToken } = require('../dist/modules/auth/tokens');
const { userStore } = require('../dist/modules/auth/userStore');
const { transitionOrder } = require('../dist/modules/commerce/payments');
const { orderIdOf } = require('../dist/modules/notifications/orderReady');

const OWNER = 5, CUSTOMER = 42;
const orderRow = (id, status) => ({
  id, user_id: CUSTOMER, cafe_id: 9, cafe_name: '행신 카페', menu_name: '아이스 아메리카노', quantity: 2,
  pickup_code: 'A12', status, payment_state: 'APPROVED', tid: 'T1', unit_price: 3000, original_price: 4000, total: 6000,
  expires_at: new Date(Date.now() + 600_000), accept_deadline: new Date(Date.now() + 600_000),
});

// withOrder가 쓰는 연결을 흉내 냅니다. 주문 상태는 UPDATE에 따라 바뀝니다.
function fakeConnection(t, { orderId, status, ownerId = OWNER, notificationError }) {
  const state = { status, committed: false, rolledBack: false, inserts: [], released: 0 };
  const conn = {
    query: async (sql, params = []) => {
      if (sql.includes('GET_LOCK')) return [[{ locked: 1 }], []];
      if (sql.includes('RELEASE_LOCK')) return [[{ released: 1 }], []];
      if (sql.startsWith('SELECT o.')) return [[{ ...orderRow(orderId, state.status) }], []];
      if (sql.startsWith('SELECT cafe_id FROM cafes')) return [params[1] === ownerId ? [{ cafe_id: 9 }] : [], []];
      if (sql.startsWith('UPDATE commerce_orders SET status=?')) { state.pending = params[0]; return [{ affectedRows: 1 }, []]; }
      if (sql.startsWith('INSERT INTO commerce_order_history')) return [{ affectedRows: 1 }, []];
      if (sql.startsWith('INSERT INTO notifications')) {
        if (notificationError) throw notificationError;
        state.inserts.push(params);
        return [{ affectedRows: 1, insertId: 77 }, []];
      }
      throw new Error('Unexpected DB call: ' + sql);
    },
    beginTransaction: async () => {},
    commit: async () => { state.committed = true; if (state.pending) state.status = state.pending; },
    rollback: async () => { state.rolledBack = true; state.pending = undefined; },
    release() { state.released++; },
    destroy() {},
  };
  t.mock.method(pool, 'getConnection', async () => conn);
  return state;
}

test('픽업 준비 완료는 READY와 같은 트랜잭션에서 손님에게 알림을 한 번 남기고, 커밋 뒤 푸시를 시도합니다', async (t) => {
  const orderId = randomUUID();
  const state = fakeConnection(t, { orderId, status: 'ACCEPTED' });
  const sent = [];
  t.mock.method(push.sender, 'send', async (userId, message) => {
    // 커밋된 뒤에만 보냅니다.
    assert.equal(state.committed, true);
    sent.push([userId, message]);
    throw new Error('push down');
  });
  const output = await transitionOrder(orderId, OWNER, 'ready');
  assert.equal(output.status, 'READY');
  assert.equal(state.inserts.length, 1);
  const [userId, type, title, body, dedupeKey] = state.inserts[0];
  assert.equal(userId, CUSTOMER);
  assert.equal(type, 'ORDER_READY');
  assert.equal(title, '픽업 준비가 끝났어요');
  assert.equal(body, '행신 카페 · 아이스 아메리카노 2잔 · 픽업 번호 A12');
  assert.equal(dedupeKey, `ORDER_READY:${orderId}`);
  // 푸시 실패는 상태 변경 결과에 영향을 주지 않습니다.
  assert.equal(sent.length, 1);
  assert.equal(sent[0][0], CUSTOMER);
  assert.equal(sent[0][1].notificationId, 77);
  assert.equal(state.released, 1);
});

test('이미 READY인 주문은 알림을 새로 만들지 않습니다', async (t) => {
  const orderId = randomUUID();
  const state = fakeConnection(t, { orderId, status: 'READY' });
  const send = t.mock.method(push.sender, 'send', async () => true);
  const output = await transitionOrder(orderId, OWNER, 'ready');
  assert.equal(output.status, 'READY');
  assert.equal(state.inserts.length, 0);
  assert.equal(send.mock.callCount(), 0);
});

test('수락·픽업 완료 전이는 알림을 만들지 않습니다', async (t) => {
  const orderId = randomUUID();
  const state = fakeConnection(t, { orderId, status: 'PAID' });
  await transitionOrder(orderId, OWNER, 'accept');
  assert.equal(state.status, 'ACCEPTED');
  state.status = 'READY';
  await transitionOrder(orderId, OWNER, 'complete');
  assert.equal(state.status, 'PICKED_UP');
  assert.equal(state.inserts.length, 0);
});

test('다른 매장 점주는 여전히 거절되고 알림도 남지 않습니다', async (t) => {
  const orderId = randomUUID();
  const state = fakeConnection(t, { orderId, status: 'ACCEPTED', ownerId: 6 });
  await assert.rejects(transitionOrder(orderId, OWNER, 'ready'), (error) => error.status === 403);
  assert.equal(state.status, 'ACCEPTED');
  assert.equal(state.inserts.length, 0);
});

test('알림 저장이 실패하면 READY 변경도 되돌립니다', async (t) => {
  const orderId = randomUUID();
  const state = fakeConnection(t, {
    orderId, status: 'ACCEPTED',
    notificationError: Object.assign(new Error('notifications insert failed'), { code: 'ER_NO_REFERENCED_ROW_2' }),
  });
  const send = t.mock.method(push.sender, 'send', async () => true);
  await assert.rejects(transitionOrder(orderId, OWNER, 'ready'), /notifications insert failed/);
  assert.equal(state.rolledBack, true);
  assert.equal(state.committed, false);
  assert.equal(state.status, 'ACCEPTED');
  assert.equal(send.mock.callCount(), 0);
});

test('같은 알림이 이미 있으면 READY는 저장하고 푸시는 보내지 않습니다', async (t) => {
  const orderId = randomUUID();
  const state = fakeConnection(t, {
    orderId, status: 'ACCEPTED',
    notificationError: Object.assign(new Error('duplicate notification'), { code: 'ER_DUP_ENTRY' }),
  });
  const send = t.mock.method(push.sender, 'send', async () => true);
  assert.equal((await transitionOrder(orderId, OWNER, 'ready')).status, 'READY');
  assert.equal(state.committed, true);
  assert.equal(send.mock.callCount(), 0);
});

test('주문 알림의 dedupe_key에서만 주문 번호를 읽습니다', () => {
  assert.equal(orderIdOf('ORDER_READY', 'ORDER_READY:abc'), 'abc');
  assert.equal(orderIdOf('ORDER_READY', 'ORDER_READY:'), null);
  assert.equal(orderIdOf('ORDER_READY', null), null);
  assert.equal(orderIdOf('CAFFEINE_LIMIT', 'CAFFEINE_LIMIT:2026-12-07'), null);
});

test('GET /api/notifications는 주문 알림에 orderId를 주고, 주문 알림 그만 받기는 400입니다', async (t) => {
  const orderId = randomUUID();
  const updates = [];
  t.mock.method(userStore, 'authenticate', async (claims) => ({ id: claims.userId, role: 'USER' }));
  t.mock.method(pool, 'execute', async (sql, params) => {
    if (sql.includes('FROM notifications WHERE user_id = ? AND dismissed_at IS NULL')) {
      assert.match(sql, /dedupe_key/);
      return [[
        { id: '3', type: 'ORDER_READY', title: '픽업 준비가 끝났어요', body: '행신 카페', target_id: null,
          dedupe_key: `ORDER_READY:${orderId}`, created_at: 1765000000, read_at: null, muted: 0 },
        { id: '2', type: 'CAFFEINE_LIMIT', title: '오늘 기준에 가까워요', body: null, target_id: null,
          dedupe_key: 'CAFFEINE_LIMIT:2026-12-07', created_at: 1764990000, read_at: 1764990100, muted: 0 },
      ]];
    }
    if (sql.startsWith('SELECT type FROM notifications')) return [[{ type: params[0] === '3' ? 'ORDER_READY' : 'CAFFEINE_LIMIT' }]];
    if (sql.startsWith('UPDATE notifications')) { updates.push(sql); return [{ affectedRows: 1 }]; }
    throw new Error('Unexpected DB call: ' + sql);
  });
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const token = signAccessToken({ userId: CUSTOMER, role: 'USER', sessionId: '11111111-1111-4111-8111-111111111111' });
  const call = async (path, method = 'GET') => {
    const response = await fetch(`http://127.0.0.1:${server.address().port}/api/notifications${path}`, {
      method, headers: { Authorization: `Bearer ${token}` },
    });
    return { status: response.status, body: await response.json() };
  };
  try {
    const list = await call('');
    assert.equal(list.status, 200);
    assert.equal(list.body.data.items[0].orderId, orderId);
    assert.equal(list.body.data.items[0].targetId, null);
    assert.equal(list.body.data.items[1].orderId, null);
    assert.equal(list.body.data.unreadCount, 1);
    const mute = await call('/3/mute', 'POST');
    assert.equal(mute.status, 400);
    assert.equal(updates.length, 0);
  } finally {
    server.close();
    await once(server, 'close');
  }
});
