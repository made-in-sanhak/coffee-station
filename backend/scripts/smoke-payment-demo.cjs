// 로컬 개발용 매장에만 시연 상품을 준비하고 실제 HTTP/DB로 주문 생성·취소를 검사한다.
// --provider-ready를 명시한 경우에만 테스트 결제 준비/조회 API를 실제 호출한다.
// 결제 인증·승인·환불 성공을 대신 만들지 않는다.
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { env } = require('../dist/config/env');
const { DEV_CAFE_ID } = require('../dist/modules/ownerInvites/router');
const { pool } = require('../dist/config/db');
const { trustedPaymentUrl } = require('../dist/modules/commerce/gateway');

async function main() {
  if (env.nodeEnv !== 'development' || !['127.0.0.1', 'localhost', '::1'].includes(env.db.host)
    || process.env.KAKAOPAY_CID?.trim() !== 'TC0ONETIME') {
    throw new Error('로컬 development와 테스트 CID TC0ONETIME 환경에서만 실행하세요.');
  }
  const args = process.argv.slice(2);
  if (args.some(arg => arg.startsWith('--') && arg !== '--provider-ready')) throw new Error('지원하지 않는 실행 옵션입니다.');
  const providerReady = args.includes('--provider-ready');
  const days = Number(args.find(arg => !arg.startsWith('--')) || 17);
  if (!Number.isInteger(days) || days < 1 || days > 30) throw new Error('판매 기간은 1~30일입니다.');
  const base = `http://127.0.0.1:${env.port}`;
  let session, orderId, cancelled = false;
  async function api(path, body, authenticated = true) {
    const response = await fetch(base + path, {
      method: body === undefined ? 'GET' : 'POST',
      headers: { 'Content-Type': 'application/json', ...(authenticated && session ? { Authorization: `Bearer ${session.accessToken}` } : {}) },
      body: body === undefined ? undefined : JSON.stringify(body), signal: AbortSignal.timeout(15000), redirect: 'error',
    });
    const result = await response.json();
    if (!response.ok || !result.success) throw new Error(`${path}: HTTP ${response.status} (서버 실행·개발용 코드·권한·설정 확인)`);
    return result.data;
  }
  try {
    session = await api('/auth/dev/owner', { code: process.env.DEV_OWNER_CODE?.trim() || 'DEVOWN' }, false);
    const owner = await api('/api/owner/me');
    assert.equal(owner.cafe?.id, String(DEV_CAFE_ID), '개발용 매장 이외의 데이터는 변경하지 않습니다.');
    const menus = await api(`/api/cafes/${DEV_CAFE_ID}/menus`);
    const menu = menus.find(m => m.available && /아메리카노/.test(m.name) && !/디카페인/.test(m.name) && m.temperature === 'ICE')
      || menus.find(m => m.available && m.price > 0);
    assert.ok(menu, '개발용 매장에 판매 중인 메뉴가 필요합니다.');
    const existing = await api(`/api/owner/deals?cafeId=${DEV_CAFE_ID}`);
    let deal = existing.find(d => d.active && d.stock > 0 && Date.parse(d.startsAt) <= Date.now() && Date.parse(d.endsAt) > Date.now());
    if (!deal) {
      const day = new Date(Date.now() + 9 * 3600000).toISOString().slice(0, 10);
      const startsAt = `${day}T00:00:00+09:00`;
      deal = await api('/api/owner/deals', {
        cafeId: String(DEV_CAFE_ID), menuId: menu.id, price: Math.min(1000, menu.price), stock: 20, active: true,
        startsAt, endsAt: new Date(Date.parse(startsAt) + days * 86400000).toISOString(),
        idempotencyKey: `payment-demo-${day}-${menu.id}-${days}`,
      });
      console.log('OK: 개발용 매장에 테스트 결제용 타임딜 준비');
    } else console.log('OK: 기존 판매 중 타임딜 재사용 (가격·기간·재고 덮어쓰기 없음)');
    const publicDeals = await api('/api/deals', undefined, false);
    assert.ok(publicDeals.some(d => d.id === deal.id));
    const events = await api('/api/events', undefined, false);
    assert.ok(events.some(e => e.dealId === deal.id));
    console.log('OK: 공개 타임딜·이벤트 목록 노출');
    const quote = await api('/api/orders/quote', { dealId: deal.id, quantity: 1 });
    assert.equal(quote.total, deal.price);
    const input = { dealId: deal.id, quantity: 1, expectedTotal: quote.total, idempotencyKey: randomUUID(),
      termsAccepted: true, privacyAccepted: true, pickupMinutes: 10, requestNote: '로컬 주문 API 사전 점검' };
    const order = await api('/api/orders', input); orderId = order.id;
    assert.equal(order.status, 'PENDING_PAYMENT');
    assert.equal((await api('/api/orders', input)).id, orderId);
    assert.equal((await api(`/api/deals/${deal.id}`, undefined, false)).stock, deal.stock - 1);
    const ownerOrders = await api(`/api/owner/orders?cafeId=${DEV_CAFE_ID}`);
    assert.ok(!ownerOrders.some(o => o.id === orderId), '결제 전 주문은 점주 접수 목록에 노출하지 않습니다.');
    console.log('OK: 서버 견적·주문 생성·중복 요청 방지·재고 예약·미결제 주문 접수 차단');
    if (providerReady) {
      assert.equal(quote.paymentAvailable, true, '백엔드에 결제 설정이 필요합니다.');
      const paymentKey = `${input.idempotencyKey}-payment`;
      const ready = await api(`/api/orders/${orderId}/pay`, { idempotencyKey: paymentKey });
      assert.equal(ready.orderId, orderId);
      assert.ok(trustedPaymentUrl(ready.paymentUrl));
      const retry = await api(`/api/orders/${orderId}/pay`, { idempotencyKey: paymentKey });
      assert.equal(retry.paymentUrl, ready.paymentUrl);
      assert.equal((await api(`/api/orders/${orderId}`)).status, 'PENDING_PAYMENT');
      console.log('OK: 실제 카카오페이 테스트 ready·공식 결제 URL 수신·중복 준비 요청 복구');
      // state를 추측한 외부 요청은 승인/취소를 진행하지 못해야 한다.
      const callbackBase = process.env.KAKAOPAY_CALLBACK_BASE_URL;
      if (callbackBase) {
        const response = await fetch(`${new URL(callbackBase).origin}/api/payments/kakaopay/cancel?orderId=${orderId}&state=invalid-check-state`, {
          redirect: 'manual', signal: AbortSignal.timeout(15000),
        });
        assert.equal(response.status, 403, 'HTTPS 중계에서 잘못된 state는 거절되어야 합니다.');
        assert.equal((await api(`/api/orders/${orderId}`)).status, 'PENDING_PAYMENT');
        console.log('OK: 외부 HTTPS 복귀 경로의 잘못된 state 차단·주문 유지');
      }
    }
    assert.equal((await api(`/api/orders/${orderId}/cancel`, {})).status, 'CANCELLED'); cancelled = true;
    assert.equal((await api(`/api/orders/${orderId}/cancel`, {})).status, 'CANCELLED');
    assert.equal((await api(`/api/deals/${deal.id}`, undefined, false)).stock, deal.stock);
    assert.ok((await api(`/api/owner/orders?cafeId=${DEV_CAFE_ID}`)).some(o => o.id === orderId && o.status === 'CANCELLED'));
    console.log('OK: 미결제 주문 취소·중복 취소·재고 복원');
    console.log(JSON.stringify({ cafe: owner.cafe.name, dealId: deal.id, menu: deal.menuName, price: deal.price,
      stock: deal.stock, endsAt: deal.endsAt, paymentAvailable: quote.paymentAvailable }, null, 2));
    console.log(providerReady ? '실제 테스트 결제 준비·조회만 호출했습니다. 기기 인증·승인·환불·앱 복귀는 미검증입니다.'
      : '결제사 호출·결제 인증·승인·환불·앱 복귀는 수행하지 않았습니다.');
    if (!quote.paymentAvailable) throw new Error('주문 검사는 통과했지만 백엔드의 결제 설정이 비어 있습니다.');
  } finally {
    if (orderId && !cancelled) {
      try { await api(`/api/orders/${orderId}/cancel`, {}); }
      catch { console.error('점검 주문 취소 상태를 앱에서 확인하세요.'); }
    }
    if (session?.refreshToken) {
      try { await api('/api/auth/logout', { refreshToken: session.refreshToken }, false); }
      catch { console.error('점검 로그인 세션 종료를 확인하지 못했습니다.'); }
    }
  }
}
main().catch(e => { console.error(e.message); process.exitCode = 1; }).finally(() => pool.end());
