import { randomUUID, createHash } from "node:crypto";
import type { RowDataPacket, PoolConnection } from "mysql2/promise";
import { pool } from "../../config/db";
import { transaction } from "../../config/transaction";
import { AppError } from "../../common/AppError";
import { id, integer, object, text } from "../community/validation";
import { couponIdOf, couponDiscount, reserveCoupon, settleCoupon } from './coupons';
import { regularOrderEligibleSql } from "./regularOrderEligibility";
import { normalizeMenuSize, normalizeMenuTemperature } from "../../common/menuOption";
export type Db = typeof pool | PoolConnection;
export const nowSql = "(UTC_TIMESTAMP(3) + INTERVAL 9 HOUR)";
export const fingerprint = (v: unknown) =>
  createHash("sha256").update(JSON.stringify(v)).digest("hex");
export function uuid(v: unknown) {
  if (
    typeof v !== "string" ||
    !/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(v)
  )
    throw new AppError(400, "번호를 확인해 주세요.");
  return v;
}
export function requestKey(v: unknown, max = 100) {
  if (
    typeof v !== "string" ||
    !new RegExp("^[A-Za-z0-9_-]{8," + max + "}$").test(v)
  )
    throw new AppError(400, "요청 키를 확인해 주세요.");
  return v;
}
export function instant(v: unknown) {
  if (
    typeof v !== "string" ||
    !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d{1,3})?)?(?:Z|[+-]\d{2}:\d{2})$/.test(
      v
    ) ||
    !Number.isFinite(Date.parse(v))
  )
    throw new AppError(400, "시간대를 포함한 날짜·시간을 입력해 주세요.");
  const [y, m, d] = v.slice(0, 10).split("-").map(Number),
    check = new Date(Date.UTC(y, m - 1, d));
  if (
    y < 2000 ||
    y > 9998 ||
    check.getUTCMonth() + 1 !== m ||
    check.getUTCDate() !== d
  )
    throw new AppError(400, "날짜를 확인해 주세요.");
  return new Date(v);
}
export const iso = (v: Date | string | null) =>
  v == null ? undefined : new Date(v).toISOString();
export async function owned(
  db: Db,
  cafeId: string,
  userId: number,
  lock = false
) {
  const [r] = await db.query<RowDataPacket[]>(
    "SELECT cafe_id FROM cafes WHERE cafe_id=? AND owner_id=?" +
      (lock ? " FOR UPDATE" : ""),
    [cafeId, userId]
  );
  if (!r.length) throw new AppError(403, "연결된 매장만 관리할 수 있습니다.");
}
export async function cafeFor(userId: number, value: unknown) {
  if (value !== undefined) {
    const c = id(value, "매장 번호");
    await owned(pool, c, userId);
    return c;
  }
  const [r] = await pool.query<RowDataPacket[]>(
    "SELECT CAST(cafe_id AS CHAR) id FROM cafes WHERE owner_id=? ORDER BY cafe_id LIMIT 1",
    [userId]
  );
  if (!r.length) throw new AppError(403, "연결된 매장이 없습니다.");
  return r[0].id as string;
}
export const dealSelect =
  "SELECT d.*,c.name cafe_name,p.sale_status FROM commerce_deals d JOIN cafes c ON c.cafe_id=d.cafe_id JOIN menu_prices p ON p.price_id=d.price_id";
export async function dealRow(db: Db, dealId: string, lock = false) {
  const [r] = await db.query<RowDataPacket[]>(
    dealSelect + " WHERE d.id=?" + (lock ? " FOR UPDATE" : ""),
    [dealId]
  );
  if (!r.length) throw new AppError(404, "타임딜을 찾을 수 없습니다.");
  return r[0];
}
export function dealOutput(r: RowDataPacket) {
  return {
    id: r.id,
    cafeId: String(r.cafe_id),
    cafeName: r.cafe_name,
    menuId: String(r.price_id),
    menuName: r.menu_name,
    originalPrice: r.original_price,
    price: r.price,
    stock: r.stock,
    active: !r.closed_at && !!r.active && r.sale_status === "ON_SALE",
    size: r.size,
    temperature: r.temperature,
    startsAt: iso(r.starts_at),
    endsAt: iso(r.ends_at),
    revision: r.revision,
  };
}
export function saleable(r: RowDataPacket, quantity: number, now = Date.now()) {
  if (
    r.closed_at ||
    !r.active ||
    r.sale_status !== "ON_SALE" ||
    new Date(r.starts_at).getTime() > now ||
    new Date(r.ends_at).getTime() <= now ||
    r.stock < quantity
  )
    throw new AppError(409, "판매 기간이 아니거나 재고가 부족한 타임딜입니다.");
}
const orderCafe = "COALESCE(d.cafe_id,o.regular_cafe_id)";
// 주문 출처 제약으로 두 조회 결과가 겹치지 않는다.
export const cafeOrderIds = `
  SELECT id FROM commerce_orders WHERE regular_cafe_id=?
  UNION ALL
  SELECT deal_order.id FROM commerce_deals cafe_deal
  JOIN commerce_orders deal_order ON deal_order.deal_id=cafe_deal.id
  WHERE cafe_deal.cafe_id=?`;
export const orderSelect =
  `SELECT o.*,${orderCafe} cafe_id,COALESCE(d.menu_name,o.regular_menu_name) menu_name,
   COALESCE(d.size,o.regular_size) menu_size,COALESCE(d.temperature,o.regular_temperature) menu_temperature,
   c.name cafe_name,od.coupon_id,COALESCE(od.discount,0) coupon_discount,
   EXISTS(SELECT 1 FROM commerce_order_history h WHERE h.order_id=o.id AND h.reason='OWNER_CANCEL_REQUESTED') owner_cancelled,
   p.state payment_state,p.tid,p.request_key payment_key,p.callback_hash,p.payment_url,p.pg_token
   FROM commerce_orders o LEFT JOIN commerce_deals d ON d.id=o.deal_id
   JOIN cafes c ON c.cafe_id=${orderCafe} LEFT JOIN commerce_payments p ON p.order_id=o.id
   LEFT JOIN commerce_order_discounts od ON od.order_id=o.id`;
export async function orderRow(db: Db, orderId: string, lock = false) {
  const [r] = await db.query<RowDataPacket[]>(
    orderSelect + " WHERE o.id=?" + (lock ? " FOR UPDATE" : ""),
    [orderId]
  );
  if (!r.length) throw new AppError(404, "주문을 찾을 수 없습니다.");
  return r[0];
}
export function orderOutput(r: RowDataPacket) {
  const regular = r.deal_id == null;
  const size = r.menu_size ?? undefined;
  const temperature = r.menu_temperature ?? undefined;
  return {
    id: r.id,
    dealId: r.deal_id,
    ...(r.regular_price_id == null ? {} : { menuId: String(r.regular_price_id) }),
    cafeId: String(r.cafe_id),
    cafeName: r.cafe_name,
    menuName: r.menu_name,
    size: regular && size !== undefined ? normalizeMenuSize(size) : size,
    temperature: regular && temperature !== undefined ? normalizeMenuTemperature(temperature) : temperature,
    quantity: r.quantity,
    unitPrice: r.unit_price,
    subtotal: r.unit_price * r.quantity,
    discount: Number(r.coupon_discount ?? 0),
    total: r.total,
    originalSubtotal: r.original_price * r.quantity,
    dealDiscount: (r.original_price - r.unit_price) * r.quantity,
    couponDiscount: Number(r.coupon_discount ?? 0),
    ...(r.coupon_id == null ? {} : { couponId: String(r.coupon_id) }),
    status: r.status,
    pickupCode: r.pickup_code,
    pickupMinutes: r.pickup_minutes,
    requestNote: r.request_note,
    createdAt: iso(r.created_at),
    paidAt: iso(r.paid_at),
    paymentUrl:
      r.status === "PENDING_PAYMENT" ? r.payment_url ?? undefined : undefined,
    cancellationPending: r.payment_state === "REFUNDING",
    cancellationSource: r.owner_cancelled ? 'OWNER' : undefined,
  };
}
export async function history(
  conn: PoolConnection,
  orderId: string,
  status: string,
  reason: string,
  actor: number | null = null
) {
  await conn.query(
    "INSERT INTO commerce_order_history(order_id,status,reason,actor_id,created_at) VALUES(?,?,?,?,?)",
    [orderId, status, reason, actor, new Date()]
  );
}
export async function terminal(
  conn: PoolConnection,
  r: RowDataPacket,
  status: "CANCELLED" | "FAILED",
  reason: string
) {
  if (["CANCELLED", "FAILED"].includes(r.status)) return;
  // One reserved flag is the sole authority for restoring stock, including retries.
  if (r.stock_reserved)
    await conn.query(
      "UPDATE commerce_deals SET stock=stock+?,revision=revision+1 WHERE id=?",
      [r.quantity, r.deal_id]
    );
  // 생성과 같은 매장 재고 → 쿠폰 잠금 순서를 유지합니다.
  await settleCoupon(conn, r.id, String(r.cafe_id), false);
  await conn.query(
    "UPDATE commerce_orders SET status=?,stock_reserved=FALSE,updated_at=? WHERE id=?",
    [status, new Date(), r.id]
  );
  await history(conn, r.id, status, reason);
}
export async function paid(conn: PoolConnection, r: RowDataPacket) {
  if (["PAID", "ACCEPTED", "READY", "PICKED_UP"].includes(r.status)) return;
  if (r.status !== "PENDING_PAYMENT")
    throw new AppError(409, "종료된 주문의 결제 결과를 확인해야 합니다.");
  const now = new Date();
  await settleCoupon(conn, r.id, String(r.cafe_id), true);
  await conn.query(
    "UPDATE commerce_orders SET status='PAID',paid_at=?,accept_deadline=?,updated_at=? WHERE id=?",
    [now, new Date(now.getTime() + 180000), now, r.id]
  );
  await history(conn, r.id, "PAID", "PROVIDER_CONFIRMED");
}
export function orderSource(v: Record<string, unknown>) {
  if (v.dealId !== undefined) {
    if (v.cafeId !== undefined || v.menuId !== undefined)
      throw new AppError(400, "타임딜 또는 일반 메뉴 중 하나를 선택해 주세요.");
    return { dealId: uuid(v.dealId) };
  }
  return { cafeId: id(v.cafeId, "매장 번호"), menuId: id(v.menuId, "메뉴 옵션 번호") };
}
export async function orderItem(db: Db, source: ReturnType<typeof orderSource>, quantity: number, lock = false) {
  if (source.dealId) {
    const deal = await dealRow(db, source.dealId, lock);
    saleable(deal, quantity);
    return deal;
  }
  const [[menu]] = await db.query<RowDataPacket[]>(
    "SELECT p.cafe_id,p.price,p.price original_price,m.standard_name menu_name,p.size,p.option_name temperature " +
      "FROM menu_prices p JOIN menus m ON m.menu_id=p.menu_id JOIN cafes c ON c.cafe_id=p.cafe_id " +
      `WHERE p.price_id=? AND p.cafe_id=? AND ${regularOrderEligibleSql}` + (lock ? " FOR UPDATE OF p" : ""),
    [source.menuId, source.cafeId]
  );
  if (!menu)
    throw new AppError(409, "현재 주문할 수 없는 매장 메뉴입니다.");
  return menu;
}
export function orderInput(value: unknown) {
  const v = object(value);
  if (v.termsAccepted !== true || v.privacyAccepted !== true)
    throw new AppError(400, "주문 확인과 개인정보 제공 동의가 필요합니다.");
  const pickup = integer(v.pickupMinutes ?? 10, "픽업 시간", 10, 30);
  if (![10, 20, 30].includes(pickup))
    throw new AppError(400, "픽업 시간을 확인해 주세요.");
  return {
    couponId: couponIdOf(v.couponId),
    ...orderSource(v),
    quantity: integer(v.quantity, "수량", 1, 20),
    expectedTotal: integer(v.expectedTotal, "확인한 결제 금액", 1, 20000000),
    pickupMinutes: pickup,
    requestNote: text(v.requestNote ?? "", "요청사항", 300, true),
    termsAccepted: true,
    privacyAccepted: true,
  };
}
export async function createOrder(userId: number, value: unknown) {
  const v = object(value),
    input = orderInput(v),
    key = requestKey(v.idempotencyKey);
  // Price confirmation gates new reservations, not recovery of an existing key.
  const { expectedTotal, couponId, ...oldIdentity } = input;
  const identity = couponId ? { ...oldIdentity, couponId } : oldIdentity;
  const hash = fingerprint(identity);
  return transaction(async (conn) => {
    // Serialize this account's request identities before reserving stock.
    await conn.query("SELECT user_id FROM users WHERE user_id=? FOR UPDATE", [
      userId,
    ]);
    const [existing] = await conn.query<RowDataPacket[]>(
      "SELECT id,fingerprint FROM commerce_orders WHERE user_id=? AND request_key=?",
      [userId, key]
    );
    if (existing.length) {
      if (existing[0].fingerprint !== hash)
        throw new AppError(409, "이미 다른 주문으로 사용한 요청 키입니다.");
      return orderOutput(await orderRow(conn, existing[0].id));
    }
    const d = await orderItem(conn, input, input.quantity, true);
    const subtotal = d.price * input.quantity;
    const discount = await couponDiscount(conn, input.couponId, userId, String(d.cafe_id), subtotal, true);
    if (subtotal - discount !== expectedTotal)
      throw new AppError(
        409,
        "결제 금액이 변경됐습니다. 새 금액을 확인하고 다시 동의해 주세요."
      );
    const orderId = randomUUID(),
      now = new Date();
    if (input.dealId)
      await conn.query(
        "UPDATE commerce_deals SET stock=stock-?,revision=revision+1 WHERE id=?",
        [input.quantity, input.dealId]
      );
    await conn.query(
      "INSERT INTO commerce_orders(id,user_id,deal_id,request_key,fingerprint,quantity,unit_price,original_price,total,coupon_discount,status,pickup_code,pickup_minutes,request_note,created_at,expires_at,updated_at,stock_reserved,regular_cafe_id,regular_price_id,regular_menu_name,regular_size,regular_temperature) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
      [
        orderId,
        userId,
        input.dealId ?? null,
        key,
        hash,
        input.quantity,
        d.price,
        d.original_price,
        subtotal - discount,
        discount,
        "PENDING_PAYMENT",
        orderId.slice(0, 8).toUpperCase(),
        input.pickupMinutes,
        input.requestNote,
        now,
        new Date(now.getTime() + 900000),
        now,
        !!input.dealId,
        input.dealId ? null : d.cafe_id,
        input.menuId ?? null,
        input.dealId ? null : d.menu_name,
        input.dealId ? null : normalizeMenuSize(d.size),
        input.dealId ? null : normalizeMenuTemperature(d.temperature),
      ]
    );
    await reserveCoupon(conn, input.couponId, orderId, discount);
    await conn.query(
      "INSERT INTO commerce_payments(order_id,state,updated_at) VALUES(?,'NONE',?)",
      [orderId, now]
    );
    await history(conn, orderId, "PENDING_PAYMENT", "CREATED", userId);
    return orderOutput(await orderRow(conn, orderId));
  });
}
