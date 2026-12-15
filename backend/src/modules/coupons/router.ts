import { Router } from 'express';
import type { RowDataPacket } from 'mysql2/promise';
import { pool } from '../../config/db';
import { transaction } from '../../config/transaction';
import { AppError } from '../../common/AppError';
import { ok } from '../../common/response';
import { requireAuth } from '../../middlewares/requireAuth';

// 쿠폰함 조회와 사용 처리. 발급은 영수증 인증(rewards.ts confirmReceipt)에서만 합니다.
// 만료는 따로 스케줄 작업을 두지 않고, 읽을 때 유효기간으로 EXPIRED를 계산합니다.
const columns = `c.coupon_id id, c.title, c.cafe_id cafeId, f.name cafeName, c.discount_type type,
  c.discount_value value, c.min_spend minSpend, c.coupon_code code, c.status, c.used_at usedAt,
  c.valid_until validUntil, c.issued_at issuedAt,
  EXISTS(SELECT 1 FROM coupon_order_claims cl WHERE cl.coupon_id=c.coupon_id) reserved`;

const iso = (value: unknown) =>
  value == null ? undefined : new Date(value as string | Date).toISOString();

export function couponOutput(row: RowDataPacket, now = new Date()) {
  const validUntil = new Date(row.validUntil);
  const status = row.status === 'USED' ? 'USED' : validUntil.getTime() <= now.getTime() ? 'EXPIRED' : 'ACTIVE';
  return {
    id: String(row.id),
    title: row.title,
    ...(row.cafeId == null ? {} : { cafeId: String(row.cafeId), cafeName: row.cafeName ?? undefined }),
    type: row.type,
    value: Number(row.value),
    minSpend: Number(row.minSpend),
    reserved: Boolean(Number(row.reserved ?? 0)),
    benefit: row.type === 'FIXED' ? `${Number(row.value).toLocaleString('ko-KR')}원 할인` : row.type === 'PERCENT' ? `${Number(row.value)}% 할인` : '상품 교환',
    expiresAt: validUntil.toISOString(),
    status,
    code: row.code,
    issuedAt: iso(row.issuedAt),
    ...(row.usedAt ? { usedAt: iso(row.usedAt) } : {}),
  };
}

const statuses = new Set(['ACTIVE', 'USED', 'EXPIRED']);
const router = Router();
router.use(requireAuth);

router.get('/', async (req, res) => {
  const filter = req.query.status;
  if (filter !== undefined && (typeof filter !== 'string' || !statuses.has(filter)))
    throw new AppError(400, '쿠폰 상태는 ACTIVE, USED, EXPIRED 중 하나예요.');
  const [rows] = await pool.query<RowDataPacket[]>(
    `SELECT ${columns} FROM coupons c LEFT JOIN cafes f ON f.cafe_id=c.cafe_id
     WHERE c.user_id=? ORDER BY c.status='USED', c.valid_until, c.coupon_id`,
    [res.locals.user.id],
  );
  const now = new Date();
  const coupons = rows.map(row => couponOutput(row, now));
  res.set('Cache-Control', 'no-store').json(ok(filter ? coupons.filter(c => c.status === filter) : coupons));
});

// 매장 직원이 쿠폰을 확인한 뒤 사용자가 누릅니다. 한 번만 사용 처리됩니다.
router.post('/:couponId/use', async (req, res) => {
  const couponId = req.params.couponId;
  if (!/^[1-9]\d{0,17}$/.test(couponId)) throw new AppError(404, '쿠폰을 찾을 수 없어요.');
  const body = (req.body ?? {}) as { cafeId?: unknown };
  let cafeId: string | null = null;
  if (body.cafeId != null) {
    if (typeof body.cafeId !== 'string' || !/^[1-9]\d{0,17}$/.test(body.cafeId))
      throw new AppError(400, '매장 번호를 확인해 주세요.');
    cafeId = body.cafeId;
  }
  const userId = res.locals.user.id;
  const coupon = await transaction(async conn => {
    const [rows] = await conn.query<RowDataPacket[]>(
      'SELECT cafe_id cafeId, status, valid_until validUntil FROM coupons WHERE coupon_id=? AND user_id=? FOR UPDATE',
      [couponId, userId],
    );
    const row = rows[0];
    if (!row) throw new AppError(404, '쿠폰을 찾을 수 없어요.');
    const [claims] = await conn.query<RowDataPacket[]>('SELECT order_id FROM coupon_order_claims WHERE coupon_id=?', [couponId]);
    if (claims.length) throw new AppError(409, '주문에 적용 중인 쿠폰이에요.');
    if (row.status === 'USED') throw new AppError(409, '이미 사용한 쿠폰이에요.');
    const now = new Date();
    if (new Date(row.validUntil).getTime() <= now.getTime()) throw new AppError(409, '유효기간이 지난 쿠폰이에요.');
    if (row.cafeId != null && cafeId !== null && String(row.cafeId) !== cafeId)
      throw new AppError(400, '이 매장에서는 쓸 수 없는 쿠폰이에요.');
    if (cafeId !== null) {
      const [cafes] = await conn.query<RowDataPacket[]>('SELECT 1 FROM cafes WHERE cafe_id=?', [cafeId]);
      if (!cafes.length) throw new AppError(400, '존재하지 않는 매장입니다.');
    }
    await conn.query(
      "UPDATE coupons SET status='USED',used_at=?,used_cafe_id=? WHERE coupon_id=?",
      [now, cafeId ?? (row.cafeId == null ? null : String(row.cafeId)), couponId],
    );
    const [updated] = await conn.query<RowDataPacket[]>(
      `SELECT ${columns} FROM coupons c LEFT JOIN cafes f ON f.cafe_id=c.cafe_id WHERE c.coupon_id=?`,
      [couponId],
    );
    return couponOutput(updated[0], now);
  });
  res.json(ok(coupon));
});

export default router;
