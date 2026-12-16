import type { PoolConnection, RowDataPacket } from 'mysql2/promise';
import { AppError } from '../../common/AppError';
import { pool } from '../../config/db';

type Db = Pick<typeof pool, 'query'>;
export function couponIdOf(value: unknown): string | null {
  if (value == null) return null;
  if (typeof value !== 'string' || !/^[1-9]\d{0,17}$/.test(value))
    throw new AppError(400, '쿠폰 번호를 확인해 주세요.');
  return value;
}
// 쿠폰은 일반 메뉴 주문에만 씁니다. 타임딜 할인가에는 겹쳐 쓰지 않습니다.
export function assertCouponAllowed(source: { dealId?: string | null }, couponId: string | null) {
  if (couponId && source.dealId) throw new AppError(422, '타임딜에는 쿠폰을 쓸 수 없어요.');
}
export function discountFor(row: RowDataPacket, userId: number, cafeId: string, subtotal: number, now = new Date()) {
  if (!row || Number(row.user_id) !== userId) throw new AppError(404, '쿠폰을 찾을 수 없어요.');
  if (row.status !== 'ACTIVE' || row.claimed_order || new Date(row.valid_until).getTime() <= now.getTime())
    throw new AppError(409, '이미 사용 중이거나 만료된 쿠폰이에요.');
  if (row.cafe_id != null && String(row.cafe_id) !== cafeId) throw new AppError(400, '이 매장에서는 쓸 수 없는 쿠폰이에요.');
  if (subtotal < Number(row.min_spend)) throw new AppError(400, '쿠폰 최소 주문 금액을 확인해 주세요.');
  if (!['FIXED', 'PERCENT'].includes(row.discount_type)) throw new AppError(422, '이 쿠폰은 온라인 주문에 사용할 수 없어요.');
  const raw = row.discount_type === 'FIXED' ? Number(row.discount_value) : Math.floor(subtotal * Number(row.discount_value) / 100);
  // 카카오페이 결제는 최소 1원을 남깁니다. 0원 가짜 결제 경로를 만들지 않습니다.
  const discount = Math.min(raw, subtotal - 1);
  if (!Number.isSafeInteger(discount) || discount <= 0) throw new AppError(400, '할인할 수 없는 주문 금액이에요.');
  return discount;
}
export async function couponDiscount(db: Db, couponId: string | null, userId: number, cafeId: string, subtotal: number, lock = false) {
  if (!couponId) return 0;
  // 쿠폰 행 잠금은 앱 내 수동 사용 처리와도 공유합니다.
  const [rows] = await db.query<RowDataPacket[]>('SELECT * FROM coupons WHERE coupon_id=?' + (lock ? ' FOR UPDATE' : ''), [couponId]);
  const [claims] = await db.query<RowDataPacket[]>('SELECT order_id FROM coupon_order_claims WHERE coupon_id=?', [couponId]);
  return discountFor(rows[0] && { ...rows[0], claimed_order: claims[0]?.order_id } as RowDataPacket, userId, cafeId, subtotal);
}
export async function reserveCoupon(conn: PoolConnection, couponId: string | null, orderId: string, discount: number) {
  if (!couponId) return;
  await conn.query('INSERT INTO commerce_order_discounts(order_id,coupon_id,discount) VALUES(?,?,?)', [orderId, couponId, discount]);
  await conn.query('INSERT INTO coupon_order_claims(coupon_id,order_id) VALUES(?,?)', [couponId, orderId]);
}
export async function settleCoupon(conn: PoolConnection, orderId: string, cafeId: string, used: boolean) {
  const [rows] = await conn.query<RowDataPacket[]>('SELECT coupon_id FROM commerce_order_discounts WHERE order_id=?', [orderId]);
  if (!rows.length) return;
  const couponId = rows[0].coupon_id;
  await conn.query('SELECT coupon_id FROM coupons WHERE coupon_id=? FOR UPDATE', [couponId]);
  const [claims] = await conn.query<RowDataPacket[]>('SELECT order_id FROM coupon_order_claims WHERE coupon_id=?', [couponId]);
  if (claims[0]?.order_id !== orderId) return;
  if (used) await conn.query("UPDATE coupons SET status='USED',used_at=COALESCE(used_at,CURRENT_TIMESTAMP),used_cafe_id=? WHERE coupon_id=?", [cafeId, couponId]);
  else {
    await conn.query("UPDATE coupons SET status='ACTIVE',used_at=NULL,used_cafe_id=NULL WHERE coupon_id=?", [couponId]);
    await conn.query('DELETE FROM coupon_order_claims WHERE coupon_id=? AND order_id=?', [couponId, orderId]);
  }
}
