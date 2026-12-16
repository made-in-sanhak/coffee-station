import type { Coupon, Order, OrderStatus } from '../../app/domain';

export type OrderSource = { dealId: string } | { cafeId: string; menuId: string };
export type OrderInput = OrderSource & {
  quantity: number;
  expectedTotal?: number;
  idempotencyKey: string;
  termsAccepted: true;
  privacyAccepted?: true;
  pickupMinutes?: 10 | 20 | 30;
  requestNote?: string;
  couponId?: string;
};
interface Transport {
  post<T>(path: string, body?: unknown): Promise<T>;
}
export interface PaymentAttempt {
  input?: OrderInput;
  orderId?: string;
  pending?: Promise<{ orderId: string; paymentUrl: string }>;
}
export function paymentDestination(
  status: OrderStatus,
): 'OrderComplete' | 'PaymentFailure' | null {
  if (['PAID', 'ACCEPTED', 'READY', 'PICKED_UP'].includes(status))
    return 'OrderComplete';
  if (status === 'FAILED' || status === 'CANCELLED') return 'PaymentFailure';
  return null;
}
// 일반 주문에 고를 수 있는 쿠폰인지 미리 봅니다. 최종 판단과 할인 금액은 서버 견적이 정합니다.
export function couponUnavailableReason(
  coupon: Coupon,
  cafeId: string,
  subtotal: number,
  now = Date.now(),
): string | null {
  if (coupon.status !== 'ACTIVE' || Date.parse(coupon.expiresAt) <= now) return '사용할 수 없는 쿠폰';
  if (coupon.reserved) return '다른 주문에 적용 중';
  if (coupon.cafeId && coupon.cafeId !== cafeId) return '이 매장에서는 쓸 수 없어요';
  if (coupon.type !== 'FIXED' && coupon.type !== 'PERCENT') return '매장에서만 쓸 수 있어요';
  if (subtotal < coupon.minSpend) return `${coupon.minSpend.toLocaleString('ko-KR')}원 이상 주문 시`;
  if (subtotal <= 1) return '할인할 수 없는 금액';
  return null;
}
export function canCancelOrder(status: OrderStatus) {
  return status === 'PENDING_PAYMENT' || status === 'PAID';
}
export function trustedPaymentUrl(url: string) {
  return /^https:\/\/online-payment\.kakaopay\.com\/(?!\/)[^\s\\]*$/i.test(url);
}
// 서버가 PAYMENT_MODE=mock이면 결제창 대신 앱 복귀 주소를 돌려준다(이미 승인됨).
export function isMockPaymentUrl(url: string) {
  return url.startsWith('coffeestation://payment-return?');
}
export function isPaymentReturn(url: string, orderId: string) {
  const match = /^coffeestation:\/\/payment-return\?([^#]*)$/.exec(url);
  if (!match) return false;
  try {
    const values = match[1]
      .split('&')
      .map(part => {
        const [key, ...value] = part.split('=');
        return [
          decodeURIComponent(key),
          decodeURIComponent(value.join('=').replace(/\+/g, ' ')),
        ];
      })
      .filter(([key]) => key === 'orderId');
    return values.length === 1 && values[0][1] === orderId;
  } catch {
    return false;
  }
}
export function remainingTime(endsAt?: string, now = Date.now()) {
  const end = endsAt ? Date.parse(endsAt) : NaN;
  if (!Number.isFinite(end)) return '--:--';
  const seconds = Math.max(0, Math.ceil((end - now) / 1000));
  return `${Math.floor(seconds / 60)
    .toString()
    .padStart(2, '0')}:${(seconds % 60).toString().padStart(2, '0')}`;
}
export function paymentDeadline(createdAt?: string): string | undefined {
  const created = createdAt ? Date.parse(createdAt) : NaN;
  return Number.isFinite(created)
    ? new Date(created + 15 * 60 * 1000).toISOString()
    : undefined;
}
export async function beginPayment(
  transport: Transport,
  state: PaymentAttempt,
  input: OrderInput,
): Promise<{ orderId: string; paymentUrl: string }> {
  if (state.pending) return state.pending;
  const pending = preparePayment(transport, state, input);
  state.pending = pending;
  try {
    return await pending;
  } finally {
    delete state.pending;
  }
}
async function preparePayment(
  transport: Transport,
  state: PaymentAttempt,
  input: OrderInput,
): Promise<{ orderId: string; paymentUrl: string }> {
  if (!state.orderId) {
    // A lost create response may already have reserved stock. Reuse the exact
    // confirmed request rather than attaching a refreshed quote to its key.
    state.input ??= { ...input };
    const order = await transport.post<Order>('/api/orders', state.input);
    state.orderId = order.id;
  }
  const result = await transport.post<{ orderId: string; paymentUrl: string }>(
    `/api/orders/${encodeURIComponent(state.orderId)}/pay`,
    {
      idempotencyKey: `${
        state.input?.idempotencyKey ?? input.idempotencyKey
      }-payment`,
    },
  );
  if (
    result.orderId !== state.orderId ||
    !(
      trustedPaymentUrl(result.paymentUrl) ||
      isPaymentReturn(result.paymentUrl, state.orderId)
    )
  )
    throw new Error('안전한 카카오페이 결제 주소를 확인하지 못했습니다.');
  return result;
}
