import { randomBytes, timingSafeEqual } from "node:crypto";
import type { PoolConnection, RowDataPacket } from "mysql2/promise";
import { pool } from "../../config/db";
import { AppError } from "../../common/AppError";
import { notify } from '../notifications/service';
import {
  fingerprint,
  history,
  orderRow,
  orderOutput,
  paid,
  terminal,
  owned,
  nowSql,
} from "./model";
import {
  isMockTid,
  MOCK_TID_PREFIX,
  mockPaymentMode,
  mockPaymentReturnUrl,
  mockProviderOrder,
  paymentGateway,
  paymentSettings,
  verifyPayment,
  type PaymentOrder,
} from "./gateway";

async function atomic<T>(conn: PoolConnection, work: () => Promise<T>) {
  await conn.beginTransaction();
  try {
    const r = await work();
    await conn.commit();
    return r;
  } catch (e) {
    try {
      await conn.rollback();
    } catch {
      conn.destroy();
    }
    throw e;
  }
}
export async function withOrder<T>(
  orderId: string,
  work: (conn: PoolConnection) => Promise<T>
) {
  const conn = await pool.getConnection();
  let locked = false;
  try {
    const [r] = await conn.query<RowDataPacket[]>(
      "SELECT GET_LOCK(?,0) locked",
      ["commerce:" + orderId]
    );
    locked = !!r[0].locked;
    if (!locked)
      throw new AppError(
        409,
        "주문을 처리 중입니다. 잠시 후 다시 확인해 주세요."
      );
    return await work(conn);
  } finally {
    if (locked)
      await conn
        .query("SELECT RELEASE_LOCK(?)", ["commerce:" + orderId])
        .catch(() => {});
    conn.release();
  }
}
const providerInput = (r: RowDataPacket): PaymentOrder => ({
  id: r.id,
  userId: String(r.user_id),
  menuName: r.menu_name,
  quantity: r.quantity,
  total: r.total,
});
async function mark(conn: PoolConnection, id: string, state: string) {
  await conn.query(
    "UPDATE commerce_payments SET state=?,updated_at=? WHERE order_id=?",
    [state, new Date(), id]
  );
}
async function refunded(conn: PoolConnection, r: RowDataPacket) {
  await atomic(conn, async () => {
    const fresh = await orderRow(conn, r.id, true);
    await terminal(conn, fresh, "CANCELLED", "REFUND_CONFIRMED");
    await mark(conn, r.id, "REFUNDED");
  });
}
async function reconcile(conn: PoolConnection, r: RowDataPacket) {
  if (!r.tid) return r;
  // 모의 결제는 결제사 상태가 없으므로 DB 상태를 그대로 사용한다.
  if (isMockTid(r.tid)) return orderRow(conn, r.id);
  const result = await paymentGateway.lookup(r.tid);
  verifyPayment(result, providerInput(r), r.tid);
  if (result.status === "CANCEL_PAYMENT") {
    if (result.canceled_amount?.total !== r.total)
      throw new AppError(502, "환불 금액을 확인해야 합니다.");
    await refunded(conn, r);
  } else if (result.status === "SUCCESS_PAYMENT") {
    await atomic(conn, async () => {
      const fresh = await orderRow(conn, r.id, true);
      await paid(conn, fresh);
      if (fresh.payment_state !== "REFUNDING") await mark(conn, r.id, "PAID");
    });
  } else if (
    ["FAIL_AUTH_PASSWORD", "QUIT_PAYMENT", "FAIL_PAYMENT"].includes(
      result.status ?? ""
    )
  ) {
    await atomic(conn, async () => {
      const fresh = await orderRow(conn, r.id, true);
      if (fresh.status === "PENDING_PAYMENT")
        await terminal(conn, fresh, "FAILED", "PROVIDER_FAILED");
      await mark(conn, r.id, "FAILED");
    });
  }
  if (
    result.status !== "SUCCESS_PAYMENT" &&
    result.status !== "CANCEL_PAYMENT" &&
    ![
      "READY",
      "SEND_TMS",
      "OPEN_PAYMENT",
      "SELECT_METHOD",
      "ARS_WAITING",
      "AUTH_PASSWORD",
      "FAIL_AUTH_PASSWORD",
      "QUIT_PAYMENT",
      "FAIL_PAYMENT",
    ].includes(result.status ?? "")
  )
    throw new AppError(
      502,
      "결제 상태를 확인해야 합니다. 주문을 종료하지 않았습니다."
    );
  return orderRow(conn, r.id);
}
async function refund(conn: PoolConnection, r: RowDataPacket, ownerActor?: number) {
  if (r.payment_state === "REFUNDED" || r.status === "CANCELLED") return;
  if (!r.tid) throw new AppError(409, "결제 거래번호를 확인해야 합니다.");
  // 실제 환불을 시작하는 최초 전환과 같은 트랜잭션에만 요청 주체를 기록합니다.
  // 이미 진행 중인 고객/자동 환불의 주체를 점주 재요청으로 덮어쓰지 않습니다.
  await atomic(conn, async () => {
    const fresh = await orderRow(conn, r.id, true);
    if (fresh.payment_state === 'REFUNDING') return;
    await mark(conn, r.id, 'REFUNDING');
    if (ownerActor !== undefined && !fresh.owner_cancelled)
      await history(conn, r.id, fresh.status, 'OWNER_CANCEL_REQUESTED', ownerActor);
  });
  // A previous timeout may already have refunded this TID. Query before any retry.
  const checked = await reconcile(conn, {
    ...r,
    payment_state: "REFUNDING",
  } as RowDataPacket);
  if (checked.status === "CANCELLED") return;
  const response = isMockTid(r.tid)
    ? mockProviderOrder(providerInput(r), r.tid, "CANCEL_PAYMENT")
    : await paymentGateway.cancel(r.tid, r.total);
  verifyPayment(response, providerInput(r), r.tid);
  if (
    response.status !== "CANCEL_PAYMENT" ||
    response.canceled_amount?.total !== r.total
  )
    throw new AppError(502, "환불 결과를 다시 확인해야 합니다.");
  await refunded(conn, r);
}
async function closeUnpaid(
  conn: PoolConnection,
  r: RowDataPacket,
  reason: string,
  status: "CANCELLED" | "FAILED" = "CANCELLED",
  ownerActor?: number
) {
  await atomic(conn, async () => {
    const fresh = await orderRow(conn, r.id, true);
    if (fresh.status !== "PENDING_PAYMENT")
      throw new AppError(409, "주문 상태가 변경됐습니다.");
    if (ownerActor !== undefined && !fresh.owner_cancelled)
      await history(conn, r.id, fresh.status, 'OWNER_CANCEL_REQUESTED', ownerActor);
    await terminal(conn, fresh, status, reason);
    await mark(conn, r.id, "CLOSED");
  });
}
export async function maintainOrder(conn: PoolConnection, r: RowDataPacket) {
  const expiredPending =
    r.status === "PENDING_PAYMENT" &&
    new Date(r.expires_at).getTime() <= Date.now();
  if (
    ["APPROVING", "REFUNDING", "UNKNOWN"].includes(r.payment_state) &&
    r.tid
  ) {
    r = await reconcile(conn, r);
  }
  if (r.status === "PENDING_PAYMENT" && expiredPending) {
    if (r.tid) {
      r = await reconcile(conn, r);
      if (r.status === "PENDING_PAYMENT") {
        // An approval request can finish after a timeout while lookup still says
        // AUTH_PASSWORD. Keep the reservation and durable reconciliation state
        // until the provider reports a final result; late success is refunded.
        if (["APPROVING", "UNKNOWN"].includes(r.payment_state)) return r;
        await closeUnpaid(conn, r, "PAYMENT_EXPIRED", "FAILED");
        return orderRow(conn, r.id);
      }
    } else {
      await closeUnpaid(conn, r, "PAYMENT_EXPIRED", "FAILED");
      return orderRow(conn, r.id);
    }
  }
  if (
    r.status === "PAID" &&
    (expiredPending || new Date(r.accept_deadline).getTime() <= Date.now())
  )
    await refund(conn, r);
  else if (r.payment_state === "REFUNDING") await refund(conn, r);
  return orderRow(conn, r.id);
}
export async function getOrder(orderId: string, userId: number) {
  return withOrder(orderId, async (conn) => {
    const r = await orderRow(conn, orderId);
    if (Number(r.user_id) !== userId)
      throw new AppError(404, "주문을 찾을 수 없습니다.");
    return orderOutput(await maintainOrder(conn, r));
  });
}
export async function preparePayment(
  orderId: string,
  userId: number,
  key: string
) {
  return withOrder(orderId, async (conn) => {
    let r = await orderRow(conn, orderId);
    if (Number(r.user_id) !== userId)
      throw new AppError(404, "주문을 찾을 수 없습니다.");
    r = await maintainOrder(conn, r);
    if (r.status !== "PENDING_PAYMENT")
      throw new AppError(409, "결제할 수 없는 주문 상태입니다.");
    if (mockPaymentMode()) {
      // 결제사 준비가 실패해 거래번호가 없는 주문은 승인된 적이 없으므로 모의 결제로 이어간다.
      if (
        !(
          r.payment_state === "NONE" ||
          (!r.tid && ["PREPARING", "UNKNOWN"].includes(r.payment_state))
        )
      )
        throw new AppError(
          409,
          "이전 결제 요청 결과를 확인하고 있습니다. 주문 상태를 다시 확인해 주세요."
        );
      const url = mockPaymentReturnUrl(orderId);
      await atomic(conn, async () => {
        const fresh = await orderRow(conn, orderId, true);
        await paid(conn, fresh);
        await conn.query(
          "UPDATE commerce_payments SET state='PAID',request_key=?,tid=?,payment_url=?,updated_at=? WHERE order_id=?",
          [key, MOCK_TID_PREFIX + randomBytes(8).toString("hex"), url, new Date(), orderId]
        );
      });
      return { orderId, paymentUrl: url };
    }
    paymentSettings();
    if (r.payment_state === "READY") {
      if (r.payment_key !== key)
        throw new AppError(409, "기존 결제 요청으로 다시 확인해 주세요.");
      return { orderId, paymentUrl: r.payment_url };
    }
    if (r.payment_state !== "NONE")
      throw new AppError(
        409,
        "이전 결제 요청 결과를 확인하고 있습니다. 주문 상태를 다시 확인해 주세요."
      );
    const token = randomBytes(24).toString("hex");
    await conn.query(
      "UPDATE commerce_payments SET state='PREPARING',request_key=?,callback_hash=?,updated_at=? WHERE order_id=?",
      [key, fingerprint(token), new Date(), orderId]
    );
    try {
      const ready = await paymentGateway.ready(providerInput(r), token);
      await conn.query(
        "UPDATE commerce_payments SET state='READY',tid=?,payment_url=?,updated_at=? WHERE order_id=?",
        [ready.tid, ready.url, new Date(), orderId]
      );
      return { orderId, paymentUrl: ready.url };
    } catch (e) {
      await mark(conn, orderId, "UNKNOWN");
      throw e;
    }
  });
}
export class InvalidPaymentCallbackStateError extends AppError {
  constructor() { super(403, '유효하지 않은 결제 복귀 요청입니다.'); }
}

export async function paymentCallback(
  orderId: string,
  state: string,
  action: "approve" | "cancel" | "fail",
  pgToken?: string
) {
  return withOrder(orderId, async (conn) => {
    let r = await orderRow(conn, orderId);
    const expected = r.callback_hash;
    const digest = fingerprint(state);
    if (
      typeof expected !== "string" ||
      expected.length !== digest.length ||
      !timingSafeEqual(Buffer.from(expected), Buffer.from(digest))
    )
      throw new InvalidPaymentCallbackStateError();
    if (
      ["CANCELLED", "FAILED", "ACCEPTED", "READY", "PICKED_UP"].includes(
        r.status
      )
    )
      return orderOutput(r);
    r = await maintainOrder(conn, r);
    if (r.status !== "PENDING_PAYMENT") return orderOutput(r);
    if (action !== "approve") {
      if (["APPROVING", "UNKNOWN"].includes(r.payment_state) && r.tid) {
        r = await reconcile(conn, r);
        if (r.status !== "PENDING_PAYMENT") return orderOutput(r);
        throw new AppError(409, "결제 결과를 확인하고 있습니다.");
      }
      await closeUnpaid(
        conn,
        r,
        action === "cancel" ? "CUSTOMER_CANCELLED" : "AUTH_FAILED",
        action === "cancel" ? "CANCELLED" : "FAILED"
      );
      return orderOutput(await orderRow(conn, orderId));
    }
    if (!pgToken || !r.tid)
      throw new AppError(400, "결제 인증 정보를 확인해 주세요.");
    if (r.payment_state !== "READY")
      throw new AppError(409, "결제 승인 결과를 확인하고 있습니다.");
    await conn.query(
      "UPDATE commerce_payments SET state='APPROVING',pg_token=?,updated_at=? WHERE order_id=?",
      [pgToken, new Date(), orderId]
    );
    try {
      const approved = await paymentGateway.approve(
        providerInput(r),
        r.tid,
        pgToken
      );
      verifyPayment(approved, providerInput(r), r.tid);
      await atomic(conn, async () => {
        const fresh = await orderRow(conn, orderId, true);
        await paid(conn, fresh);
        await mark(conn, orderId, "PAID");
      });
    } catch (e) {
      // APPROVING remains durable: lookup will reconcile a lost approval response.
      throw e;
    }
    r = await orderRow(conn, orderId);
    if (new Date(r.expires_at).getTime() <= Date.now()) await refund(conn, r);
    return orderOutput(await orderRow(conn, orderId));
  });
}
export async function cancelOrder(
  orderId: string,
  userId: number,
  owner = false
) {
  return withOrder(orderId, async (conn) => {
    let r = await orderRow(conn, orderId);
    if (owner) await owned(conn, String(r.cafe_id), userId);
    else if (Number(r.user_id) !== userId)
      throw new AppError(404, "주문을 찾을 수 없습니다.");
    r = await maintainOrder(conn, r);
    if (r.status === "CANCELLED" || r.status === "FAILED")
      return orderOutput(r);
    if (r.status === "PENDING_PAYMENT") {
      if (r.tid) {
        r = await reconcile(conn, r);
        if (
          ["APPROVING", "UNKNOWN"].includes(r.payment_state) &&
          r.status === "PENDING_PAYMENT"
        )
          throw new AppError(409, "결제 승인 결과를 확인하고 있습니다.");
      }
      if (r.status === "PENDING_PAYMENT") {
        await closeUnpaid(conn, r, owner ? 'OWNER_CANCELLED' : 'USER_CANCELLED', 'CANCELLED', owner ? userId : undefined);
        return orderOutput(await orderRow(conn, orderId));
      }
    }
    if (r.status !== "PAID")
      throw new AppError(409, "매장이 수락한 주문은 취소할 수 없습니다.");
    await refund(conn, r, owner ? userId : undefined);
    return orderOutput(await orderRow(conn, orderId));
  });
}
export async function transitionOrder(
  orderId: string,
  userId: number,
  action: "accept" | "ready" | "complete"
) {
  return withOrder(orderId, async (conn) => {
    let r = await orderRow(conn, orderId);
    await owned(conn, String(r.cafe_id), userId);
    r = await maintainOrder(conn, r);
    if (r.payment_state === "REFUNDING")
      throw new AppError(409, "환불 결과를 확인 중입니다.");
    const [from, to] =
      action === "accept"
        ? ["PAID", "ACCEPTED"]
        : action === "ready"
        ? ["ACCEPTED", "READY"]
        : ["READY", "PICKED_UP"];
    if (r.status === to) return orderOutput(r);
    if (r.status !== from)
      throw new AppError(409, "현재 주문 상태에서 처리할 수 없습니다.");
    await atomic(conn, async () => {
      // Ownership changes and state changes are rechecked under DB locks.
      await owned(conn, String(r.cafe_id), userId, true);
      const fresh = await orderRow(conn, orderId, true);
      if (fresh.status !== from)
        throw new AppError(409, "주문 상태가 변경됐습니다.");
      await conn.query(
        "UPDATE commerce_orders SET status=?,updated_at=? WHERE id=?",
        [to, new Date(), orderId]
      );
      await history(conn, orderId, to, "OWNER_ACTION", userId);
      if (to === 'READY') await notify(conn, Number(fresh.user_id), 'ORDER_READY', orderId,
        '주문하신 음료가 준비됐어요', `${fresh.cafe_name}에서 픽업해 주세요. 픽업 번호: ${fresh.pickup_code}`);
    });
    return orderOutput(await orderRow(conn, orderId));
  });
}
export async function sweepOrders() {
  const [rows] = await pool.query<RowDataPacket[]>(
    "SELECT o.id FROM commerce_orders o JOIN commerce_payments p ON p.order_id=o.id WHERE (o.status='PENDING_PAYMENT' AND o.expires_at<=" +
      nowSql +
      ") OR (o.status='PAID' AND o.accept_deadline<=" +
      nowSql +
      ") OR p.state IN ('APPROVING','REFUNDING') ORDER BY o.updated_at LIMIT 50"
  );
  for (const row of rows)
    try {
      await withOrder(row.id, async (conn) => {
        await maintainOrder(conn, await orderRow(conn, row.id));
      });
    } catch (e) {
      if (!(e instanceof AppError)) console.error("Order maintenance failed");
    }
}
export function startOrderMaintenance() {
  let running = false;
  const timer = setInterval(() => {
    if (running) return;
    running = true;
    void sweepOrders()
      .catch(() => console.error("Order maintenance unavailable"))
      .finally(() => {
        running = false;
      });
  }, 15000);
  timer.unref();
  return () => clearInterval(timer);
}
