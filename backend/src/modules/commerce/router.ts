import { Router } from "express";
import { randomUUID } from "node:crypto";
import type { RowDataPacket } from "mysql2/promise";
import { pool } from "../../config/db";
import { transaction } from "../../config/transaction";
import { AppError } from "../../common/AppError";
import { ok } from "../../common/response";
import { requireAuth } from "../../middlewares/requireAuth";
import { assertCouponAllowed, couponDiscount, couponIdOf } from './coupons';
import { id, integer, object, text } from "../community/validation";
import {
  cafeFor,
  createOrder,
  dealOutput,
  dealRow,
  dealSelect,
  fingerprint,
  instant,
  nowSql,
  orderCafe,
  orderItem,
  orderOutput,
  orderSelect,
  orderSource,
  owned,
  requestKey,
  uuid,
} from "./model";
import { paymentAvailable } from "./gateway";
import {
  cancelOrder,
  getOrder,
  paymentCallback,
  InvalidPaymentCallbackStateError,
  preparePayment,
  transitionOrder,
} from "./payments";
export const ownerCommerceRouter = Router();
ownerCommerceRouter.use(requireAuth);
ownerCommerceRouter.get("/deals", async (req, res) => {
  const cafeId = await cafeFor(res.locals.user.id, req.query.cafeId);
  const [rows] = await pool.query<RowDataPacket[]>(
    dealSelect + " WHERE d.cafe_id=? AND d.closed_at IS NULL ORDER BY d.created_at DESC,d.id LIMIT 200",
    [cafeId]
  );
  res.json(ok(rows.map(dealOutput)));
});
function dealInput(value: unknown) {
  const v = object(value),
    startsAt = instant(v.startsAt),
    endsAt = instant(v.endsAt);
  if (endsAt <= startsAt || endsAt.getTime() <= Date.now())
    throw new AppError(
      400,
      "종료 시간은 시작 시간과 현재 시간 이후여야 합니다."
    );
  if (typeof v.active !== "boolean")
    throw new AppError(400, "공개 여부를 확인해 주세요.");
  return {
    cafeId: id(v.cafeId, "매장 번호"),
    menuId: id(v.menuId, "메뉴 옵션 번호"),
    price: integer(v.price, "판매 가격", 1, 1000000),
    stock: integer(v.stock, "남은 재고", 0, 100000),
    startsAt,
    endsAt,
    active: v.active,
  };
}
ownerCommerceRouter.post("/deals", async (req, res) => {
  const v = object(req.body),
    input = dealInput(v),
    key = requestKey(v.idempotencyKey),
    hash = fingerprint(input);
  const result = await transaction(async (conn) => {
    await owned(conn, input.cafeId, res.locals.user.id, true);
    const [existing] = await conn.query<RowDataPacket[]>(
      "SELECT id,create_hash FROM commerce_deals WHERE cafe_id=? AND create_key=?",
      [input.cafeId, key]
    );
    if (existing.length) {
      if (existing[0].create_hash !== hash)
        throw new AppError(409, "이미 다른 내용으로 사용한 요청 키입니다.");
      return dealOutput(await dealRow(conn, existing[0].id));
    }
    const [menus] = await conn.query<RowDataPacket[]>(
      "SELECT p.*,m.standard_name FROM menu_prices p JOIN menus m ON m.menu_id=p.menu_id WHERE p.price_id=? AND p.cafe_id=? FOR UPDATE",
      [input.menuId, input.cafeId]
    );
    const m = menus[0];
    if (!m || m.sale_status !== "ON_SALE")
      throw new AppError(400, "판매 중인 매장 메뉴를 선택해 주세요.");
    if (input.price > m.price)
      throw new AppError(400, "타임딜 가격은 메뉴 정가 이하여야 합니다.");
    const dealId = randomUUID();
    await conn.query(
      "INSERT INTO commerce_deals(id,cafe_id,price_id,menu_name,size,temperature,original_price,price,stock,active,starts_at,ends_at,created_at,create_key,create_hash) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
      [
        dealId,
        input.cafeId,
        input.menuId,
        m.standard_name,
        m.size,
        m.option_name,
        m.price,
        input.price,
        input.stock,
        input.active,
        input.startsAt,
        input.endsAt,
        new Date(),
        key,
        hash,
      ]
    );
    return dealOutput(await dealRow(conn, dealId));
  });
  res.status(201).json(ok(result));
});
ownerCommerceRouter.patch("/deals/:id", async (req, res) => {
  const dealId = uuid(req.params.id),
    v = object(req.body);
  const result = await transaction(async (conn) => {
    const lookup = await dealRow(conn, dealId);
    await owned(conn, String(lookup.cafe_id), res.locals.user.id, true);
    const d = await dealRow(conn, dealId, true);
    if (d.closed_at)
      throw new AppError(409, "종료된 이벤트는 수정할 수 없습니다.");
    if (integer(v.revision, "확인한 이벤트 버전", 1, 2147483647) !== d.revision)
      throw new AppError(
        409,
        "재고나 이벤트가 변경됐습니다. 다시 불러온 뒤 수정해 주세요."
      );
    // 판매 기간을 바꾸지 않고 공개를 중지할 수 있습니다.
    if (
      v.active === false &&
      Object.keys(v).every((k) => ["active", "revision"].includes(k))
    ) {
      await conn.query(
        "UPDATE commerce_deals SET active=FALSE,revision=revision+1 WHERE id=?",
        [dealId]
      );
      return dealOutput(await dealRow(conn, dealId));
    }
    const input = dealInput(v);
    if (
      input.cafeId !== String(d.cafe_id) ||
      input.menuId !== String(d.price_id)
    )
      throw new AppError(
        400,
        "등록한 이벤트의 매장·메뉴는 변경할 수 없습니다. 새로 등록해 주세요."
      );
    if (input.price > d.original_price)
      throw new AppError(400, "타임딜 가격은 등록 당시 정가 이하여야 합니다.");
    await conn.query(
      "UPDATE commerce_deals SET price=?,stock=?,active=?,starts_at=?,ends_at=?,revision=revision+1 WHERE id=?",
      [
        input.price,
        input.stock,
        input.active,
        input.startsAt,
        input.endsAt,
        dealId,
      ]
    );
    return dealOutput(await dealRow(conn, dealId));
  });
  res.json(ok(result));
});
ownerCommerceRouter.delete("/deals/:id", async (req, res) => {
  const dealId = uuid(req.params.id);
  const result = await transaction(async (conn) => {
    const d = await dealRow(conn, dealId);
    await owned(conn, String(d.cafe_id), res.locals.user.id, true);
    await conn.query(
      "UPDATE commerce_deals SET active=FALSE,closed_at=" + nowSql +
        ",revision=revision+1 WHERE id=? AND closed_at IS NULL",
      [dealId]
    );
    return dealOutput(await dealRow(conn, dealId));
  });
  res.json(ok(result));
});
ownerCommerceRouter.get("/orders", async (req, res) => {
  const cafeId = await cafeFor(res.locals.user.id, req.query.cafeId);
  const [rows] = await pool.query<RowDataPacket[]>(
    orderSelect +
      " WHERE " + orderCafe + "=? AND o.status IN ('PAID','ACCEPTED','READY','PICKED_UP','CANCELLED','FAILED') ORDER BY (o.status IN ('PAID','ACCEPTED','READY')) DESC,o.created_at DESC LIMIT 200",
    [cafeId]
  );
  res.json(ok(rows.map(orderOutput)));
});
for (const action of ["accept", "reject", "ready", "complete"] as const)
  ownerCommerceRouter.post("/orders/:id/" + action, async (req, res) => {
    const orderId = uuid(req.params.id);
    res.json(
      ok(
        action === "reject"
          ? await cancelOrder(orderId, res.locals.user.id, true)
          : await transitionOrder(orderId, res.locals.user.id, action)
      )
    );
  });
export const dealsRouter = Router();
const publicWhere =
  " d.closed_at IS NULL AND d.active=TRUE AND d.stock>0 AND p.sale_status='ON_SALE' AND d.starts_at<=" +
  nowSql +
  " AND d.ends_at>" +
  nowSql;
dealsRouter.get("/", async (req, res) => {
  const params: unknown[] = [];
  let where = publicWhere;
  if (req.query.cafeId !== undefined) {
    where += " AND d.cafe_id=?";
    params.push(id(req.query.cafeId));
  }
  const [rows] = await pool.query<RowDataPacket[]>(
    dealSelect + " WHERE" + where + " ORDER BY d.ends_at,d.id LIMIT 200",
    params
  );
  res.json(ok(rows.map(dealOutput)));
});
dealsRouter.get("/:id", async (req, res) => {
  const d = await dealRow(pool, uuid(req.params.id));
  if (d.closed_at || !d.active || d.sale_status === "DELETED")
    throw new AppError(404, "공개된 타임딜을 찾을 수 없습니다.");
  res.json(ok(dealOutput(d)));
});
export const eventsRouter = Router();
eventsRouter.get("/", async (_req, res) => {
  const [rows] = await pool.query<RowDataPacket[]>(
    dealSelect + " WHERE" + publicWhere + " ORDER BY d.ends_at,d.id LIMIT 200"
  );
  res.json(
    ok(
      rows.map((r) => ({
        id: "deal-" + r.id,
        dealId: r.id,
        cafeId: String(r.cafe_id),
        title: r.cafe_name + " 타임딜",
        description:
          r.menu_name + " · " + r.price.toLocaleString("ko-KR") + "원",
        endsAt: new Date(r.ends_at).toISOString(),
      }))
    )
  );
});
export const ordersRouter = Router();
ordersRouter.use(requireAuth);
ordersRouter.post("/quote", async (req, res) => {
  const v = object(req.body);
  const source = orderSource(v);
  const quantity = integer(v.quantity, "수량", 1, 20);
  const couponId = couponIdOf(v.couponId);
  assertCouponAllowed(source, couponId);
  const d = await orderItem(pool, source, quantity);
  const discount = await couponDiscount(pool, couponId, res.locals.user.id, String(d.cafe_id), d.price * quantity);
  res.json(
    ok({
      dealId: source.dealId ?? null,
      quantity,
      unitPrice: d.price,
      subtotal: d.price * quantity,
      total: d.price * quantity - discount,
      discount,
      originalSubtotal: d.original_price * quantity,
      dealDiscount: (d.original_price - d.price) * quantity,
      couponDiscount: discount,
      paymentAvailable: paymentAvailable(),
    })
  );
});
ordersRouter.post("/", async (req, res) => {
  res.status(201).json(ok(await createOrder(res.locals.user.id, req.body)));
});
ordersRouter.get("/", async (_req, res) => {
  const [rows] = await pool.query<RowDataPacket[]>(
    orderSelect + " WHERE o.user_id=? ORDER BY o.created_at DESC LIMIT 100",
    [res.locals.user.id]
  );
  res.json(ok(rows.map(orderOutput)));
});
ordersRouter.get("/:id", async (req, res) =>
  res.json(ok(await getOrder(uuid(req.params.id), res.locals.user.id)))
);
ordersRouter.post("/:id/pay", async (req, res) => {
  const v = object(req.body);
  res.json(
    ok(
      await preparePayment(
        uuid(req.params.id),
        res.locals.user.id,
        requestKey(v.idempotencyKey, 120)
      )
    )
  );
});
ordersRouter.post("/:id/cancel", async (req, res) =>
  res.json(ok(await cancelOrder(uuid(req.params.id), res.locals.user.id)))
);
export const paymentCallbacksRouter = Router();
for (const action of ["approve", "cancel", "fail"] as const)
  paymentCallbacksRouter.get("/" + action, async (req, res) => {
    res.set({ "Cache-Control": "no-store", "Referrer-Policy": "no-referrer" });
    const orderId = uuid(req.query.orderId),
      state = text(req.query.state, "결제 복귀 정보", 100),
      pgToken =
        action === "approve"
          ? text(req.query.pg_token, "결제 인증 정보", 200)
          : undefined;
    try {
      await paymentCallback(orderId, state, action, pgToken);
    } catch (error) {
      // 일반 권한 오류나 프록시의 403과 실제 state 검증 실패를 구분한다.
      if (error instanceof InvalidPaymentCallbackStateError)
        res.set('X-Coffee-Payment-Callback-Result', 'invalid-state');
      throw error;
    }
    res.redirect(303, "coffeestation://payment-return?orderId=" + orderId);
  });
