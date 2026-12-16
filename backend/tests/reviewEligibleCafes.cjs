const { test } = require('node:test');
const assert = require('node:assert/strict');
const { once } = require('node:events');
process.env.NODE_ENV = 'test';
const { app } = require('../dist/app');
const { pool } = require('../dist/config/db');
const { userStore } = require('../dist/modules/auth/userStore');
const { signAccessToken } = require('../dist/modules/auth/tokens');

async function withServer(t, run) {
  t.mock.method(userStore, 'authenticate', async () => ({
    id: 7, nickname: 'member', profileImageUrl: null, role: 'USER',
  }));
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const base = `http://127.0.0.1:${server.address().port}/api/reviews`;
  const token = 'Bearer ' + signAccessToken({ userId: 7, role: 'USER' });
  try {
    await run(base, token);
  } finally {
    server.closeAllConnections();
    await new Promise(resolve => server.close(resolve));
  }
}

test("GET /api/reviews/eligible-cafes groups the signed-in user's unused verified receipts by cafe", async t => {
  const queries = [];
  t.mock.method(pool, 'execute', async (sql, params) => {
    queries.push({ sql, params });
    return [[
      { receiptId: 'r3', purchasedAt: '2026-12-16T03:00:00.000Z', total: '3500', cafeId: 9003, cafeName: '메가MGC커피 행신역점', address: '경기도 고양시 덕양구 충장로 22', reviewedToday: 0 },
      { receiptId: 'r2', purchasedAt: '2026-12-15T03:00:00.000Z', total: 4500, cafeId: 9007, cafeName: '빽다방 행신역점', address: '경기도 고양시 덕양구 충경로 52', reviewedToday: 1 },
      { receiptId: 'r1', purchasedAt: '2026-12-14T03:00:00.000Z', total: 2000, cafeId: 9003, cafeName: '메가MGC커피 행신역점', address: '경기도 고양시 덕양구 충장로 22', reviewedToday: 0 },
    ]];
  });
  await withServer(t, async (base, token) => {
    const response = await fetch(base + '/eligible-cafes', { headers: { Authorization: token } });
    assert.equal(response.status, 200);
    assert.equal(response.headers.get('cache-control'), 'no-store');
    assert.deepEqual((await response.json()).data, [
      {
        cafeId: '9003', cafeName: '메가MGC커피 행신역점', address: '경기도 고양시 덕양구 충장로 22', reviewedToday: false,
        receipts: [
          { receiptId: 'r3', purchasedAt: '2026-12-16T03:00:00.000Z', total: 3500 },
          { receiptId: 'r1', purchasedAt: '2026-12-14T03:00:00.000Z', total: 2000 },
        ],
      },
      {
        cafeId: '9007', cafeName: '빽다방 행신역점', address: '경기도 고양시 덕양구 충경로 52', reviewedToday: true,
        receipts: [{ receiptId: 'r2', purchasedAt: '2026-12-15T03:00:00.000Z', total: 4500 }],
      },
    ]);
  });
  // 리뷰 상세('/:id')가 아니라 한 번의 목록 쿼리로 처리합니다.
  assert.equal(queries.length, 1);
  const [{ sql, params }] = queries;
  assert.deepEqual(params, ['7']);
  for (const condition of [
    'r.user_id=?', "r.status='CONFIRMED'", 'JOIN receipt_cafes rc ON rc.receipt_id=r.receipt_id',
    'NOT EXISTS(SELECT 1 FROM review_receipts rr WHERE rr.receipt_id=r.receipt_id)',
    'cr.author_id=r.user_id AND cr.cafe_id=c.cafe_id', 'ORDER BY r.paid_at DESC',
  ]) assert.ok(sql.includes(condition), condition);
  // 삭제한 리뷰도 하루 제한에 포함하므로 deleted_at으로 거르지 않습니다.
  assert.doesNotMatch(sql, /deleted_at/);
});

test('GET /api/reviews/eligible-cafes requires login and returns an empty list without receipts', async t => {
  const execute = t.mock.method(pool, 'execute', async () => [[]]);
  await withServer(t, async (base, token) => {
    assert.equal((await fetch(base + '/eligible-cafes')).status, 401);
    assert.equal(execute.mock.callCount(), 0);
    const empty = await fetch(base + '/eligible-cafes', { headers: { Authorization: token } });
    assert.deepEqual((await empty.json()).data, []);
  });
});

test("POST /api/reviews still rejects receipts that are not the user's verified receipt for that cafe", async t => {
  const receiptQueries = [];
  const conn = {
    async beginTransaction() {}, async commit() {}, async rollback() {}, release() {}, destroy() {},
    async execute(sql, params) {
      if (sql.startsWith('SELECT user_id')) return [[{ user_id: 7 }]];
      if (sql.startsWith('SELECT cafe_id')) return [[{ cafe_id: 9006 }]];
      if (sql.startsWith('SELECT 1 FROM community_reviews')) return [[]];
      if (sql.startsWith('SELECT r.receipt_id')) {
        receiptQueries.push({ sql, params });
        return [[]];
      }
      throw new Error('unexpected write: ' + sql);
    },
  };
  t.mock.method(pool, 'getConnection', async () => conn);
  await withServer(t, async (base, token) => {
    const receiptId = '11111111-1111-4111-8111-111111111111';
    const response = await fetch(base, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: token },
      body: JSON.stringify({ cafeId: '9006', rating: 5, text: '좋아요', category: '리뷰', receiptId }),
    });
    assert.equal(response.status, 403);
    assert.deepEqual(receiptQueries[0].params, [receiptId, '7', '9006']);
    assert.match(receiptQueries[0].sql, /r\.user_id=\? AND r\.status='CONFIRMED' AND rc\.cafe_id=\?/);
  });
});
