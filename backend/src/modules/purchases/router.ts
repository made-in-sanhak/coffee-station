import { Router } from "express";
import { randomUUID, createHash } from "node:crypto";
import type { RowDataPacket, PoolConnection } from "mysql2/promise";
import { pool } from "../../config/db";
import { transaction } from "../../config/transaction";
import { storeCandidateAllowed } from "../receipts/storeProof";
import { AppError } from "../../common/AppError";
import { ok } from "../../common/response";
import { requireAuth } from "../../middlewares/requireAuth";
import {
  confirmReceipt,
  lockRewardUser,
  receiptIdOf,
  receiptReward,
} from "../coupons/rewards";

export function purchaseMonth(value: unknown) {
  if (
    typeof value !== "string" ||
    !/^\d{4}-(0[1-9]|1[0-2])$/.test(value) ||
    +value.slice(0, 4) < 2000 ||
    +value.slice(0, 4) > 9998
  )
    throw new AppError(400, "조회할 월은 YYYY-MM 형식이어야 합니다.");
  const start = new Date(value + "-01T00:00:00+09:00");
  const end = new Date(
    Date.UTC(+value.slice(0, 4), +value.slice(5, 7), 1) - 9 * 3600000
  );
  return { start, end };
}
function label(value: unknown, name: string) {
  if (typeof value !== "string" || !value.trim() || value.trim().length > 100)
    throw new AppError(400, name + "을 100자 이내로 입력해 주세요.");
  return value.trim();
}
function integer(value: unknown, name: string, min: number, max: number) {
  if (
    typeof value !== "number" ||
    !Number.isSafeInteger(value) ||
    value < min ||
    value > max
  )
    throw new AppError(400, name + " 값을 확인해 주세요.");
  return value;
}
export function purchaseInput(value: unknown) {
  if (!value || typeof value !== "object" || Array.isArray(value))
    throw new AppError(400, "구매 기록을 확인해 주세요.");
  const v = value as Record<string, unknown>;
  // 직접 입력(manual)이거나, 서버 OCR이 남긴 영수증 id를 가진 기록(ocr)만 받습니다.
  // 인증 여부는 앱이 보낸 verified가 아니라 서버가 영수증 행으로 판단합니다.
  const ocr = v.source === "ocr" && v.receiptId != null;
  if (
    (!ocr && (v.source !== "manual" || v.receiptId != null)) ||
    (v.verified != null && v.verified !== false)
  )
    throw new AppError(
      400,
      "직접 입력했거나 영수증으로 읽은 구매 기록만 저장할 수 있습니다."
    );
  if (
    typeof v.purchasedAt !== "string" ||
    !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?(?:Z|[+-]\d{2}:\d{2})$/.test(
      v.purchasedAt
    ) ||
    !Number.isFinite(Date.parse(v.purchasedAt))
  )
    throw new AppError(400, "시간대를 포함한 구매 일시를 입력해 주세요.");
  const parts = v.purchasedAt.slice(0, 10).split("-").map(Number);
  const day = new Date(Date.UTC(parts[0], parts[1] - 1, parts[2]));
  if (
    day.getUTCFullYear() !== parts[0] ||
    day.getUTCMonth() + 1 !== parts[1] ||
    day.getUTCDate() !== parts[2]
  )
    throw new AppError(400, "존재하지 않는 구매 날짜입니다.");
  const date = new Date(v.purchasedAt);
  if (
    date.getUTCFullYear() < 2000 ||
    date.getUTCFullYear() > 9998 ||
    date.getTime() > Date.now() + 60000
  )
    throw new AppError(400, "구매 일시를 확인해 주세요.");
  let cafeId: string | null = null;
  if (v.cafeId != null) {
    if (typeof v.cafeId !== "string" || !/^[1-9]\d{0,17}$/.test(v.cafeId))
      throw new AppError(400, "매장 번호를 확인해 주세요.");
    cafeId = v.cafeId;
  }
  return {
    cafeId,
    cafeName: label(v.cafeName, "매장명"),
    menuName: label(v.menuName, "메뉴명"),
    quantity: integer(v.quantity, "수량", 1, 100),
    unitPrice: integer(v.unitPrice, "가격", 0, 10000000),
    caffeineMg:
      v.caffeineMg == null ? null : integer(v.caffeineMg, "카페인", 0, 10000),
    purchasedAt: date.toISOString(),
    source: ocr ? ("ocr" as const) : ("manual" as const),
    receiptId: ocr ? receiptIdOf(v.receiptId) : null,
  };
}
// 인증된 영수증(receipts.status='CONFIRMED')과 같은 저장 요청으로 만든 기록만 verified입니다.
const columns =
  "p.id, p.cafe_id cafeId, p.cafe_name cafeName, p.menu_name menuName, p.quantity, p.unit_price unitPrice, p.caffeine_mg caffeineMg, DATE_FORMAT(p.purchased_at,'%Y-%m-%dT%H:%i:%s.%f+09:00') purchasedAt, r.receipt_id receiptId";
const from =
  " FROM user_purchases p LEFT JOIN receipts r ON r.user_id=p.user_id AND r.request_key=p.request_key AND r.status='CONFIRMED'";
function output(row: RowDataPacket) {
  const { receiptId, ...rest } = row;
  return {
    ...rest,
    cafeId: row.cafeId == null ? undefined : String(row.cafeId),
    total: row.quantity * row.unitPrice,
    verified: receiptId != null,
    source: receiptId != null ? "ocr" : "manual",
    ...(receiptId != null ? { receiptId } : {}),
  };
}
async function batchRows(conn: PoolConnection, userId: number, key: string) {
  const [rows] = await conn.query<RowDataPacket[]>(
    "SELECT " +
      columns +
      from +
      " WHERE p.user_id=? AND p.request_key=? AND p.deleted_at IS NULL ORDER BY p.purchased_at,p.id",
    [userId, key]
  );
  return rows.map(output);
}
const router = Router();
router.use(requireAuth);
router.get("/", async (req, res) => {
  const { start, end } = purchaseMonth(req.query.month);
  const [rows] = await pool.query<RowDataPacket[]>(
    "SELECT " +
      columns +
      from +
      " WHERE p.user_id=? AND p.deleted_at IS NULL AND p.purchased_at>=? AND p.purchased_at<? ORDER BY p.purchased_at,p.id",
    [res.locals.user.id, start, end]
  );
  res.json(ok(rows.map(output)));
});
function receiptCafeIdOf(value: unknown, hasReceipt: boolean): string | null | undefined {
  if (value === undefined) return undefined;
  if (!hasReceipt) throw new AppError(400, "영수증 인증 기록에만 방문 매장을 확인할 수 있습니다.");
  if (value === null) return null;
  if (typeof value !== "string" || !/^[1-9]\d{0,17}$/.test(value))
    throw new AppError(400, "방문 매장을 확인해 주세요.");
  return value;
}
router.post("/batch", async (req, res) => {
  const { items, idempotencyKey, receiptCafeId: rawReceiptCafeId, receiptCafeProof } = req.body ?? {};
  if (
    typeof idempotencyKey !== "string" ||
    !/^[A-Za-z0-9_-]{8,100}$/.test(idempotencyKey)
  )
    throw new AppError(400, "저장 요청 키를 확인해 주세요.");
  if (!Array.isArray(items) || items.length < 1 || items.length > 50)
    throw new AppError(400, "한 번에 1~50개의 기록을 저장할 수 있습니다.");
  const records = items.map(purchaseInput),
    userId = res.locals.user.id;
  const receiptIds = new Set(records.map((r) => r.receiptId));
  if (receiptIds.size > 1)
    throw new AppError(400, "한 번에 영수증 한 장의 기록만 저장할 수 있습니다.");
  const receiptId = records[0].receiptId;
  // 영수증 인증 때 사용자가 확인한 방문 매장입니다. 문자열은 스캔 때 서버가 서명한 후보 매장 ID,
  // null은 '인증 매장 없음'(후보 밖 매장은 개인 기록에만 남김)이며, 생략하면(이전 앱) 스캔 때 서버가 찾은 매장을 그대로 씁니다.
  const receiptCafeId = receiptCafeIdOf(rawReceiptCafeId, !!receiptId);
  // 후보 밖 매장을 인증 매장으로 올리면 다른 매장의 리뷰 자격·점주 집계를 얻을 수 있어 서버에서 막습니다.
  if (receiptCafeId && !storeCandidateAllowed(receiptId!, receiptCafeProof, receiptCafeId))
    throw new AppError(400, "영수증에서 찾은 매장 후보 중에서만 방문 매장을 확인할 수 있습니다.");
  const fingerprint = createHash("sha256")
    .update(JSON.stringify(receiptCafeId === undefined ? records : { records, receiptCafeId }))
    .digest("hex");
  const saved = await transaction(async (conn) => {
    // 영수증 인증이 있으면 회원 잠금을 가장 먼저 잡습니다(rewards.ts lockRewardUser 설명 참고).
    if (receiptId) await lockRewardUser(conn, userId);
    await conn.query(
      "INSERT IGNORE INTO purchase_batches(user_id,request_key,fingerprint) VALUES(?,?,?)",
      [userId, idempotencyKey, fingerprint]
    );
    const [batches] = await conn.query<RowDataPacket[]>(
      "SELECT fingerprint FROM purchase_batches WHERE user_id=? AND request_key=? FOR UPDATE",
      [userId, idempotencyKey]
    );
    if (batches[0].fingerprint !== fingerprint)
      throw new AppError(409, "이미 다른 내용으로 사용한 저장 요청입니다.");
    const [existing] = await conn.query<RowDataPacket[]>(
      "SELECT id FROM user_purchases WHERE user_id=? AND request_key=? LIMIT 1",
      [userId, idempotencyKey]
    );
    // 응답 유실 후 재시도는 매장 연결과 보상을 다시 처리하지 않습니다.
    if (existing.length) return batchRows(conn, userId, idempotencyKey);
    let receiptStoreId: string | null = null;
    let receiptStoreName: string | undefined;
    if (receiptId) {
      if (receiptCafeId) {
        const [cafes] = await conn.query<RowDataPacket[]>(
          "SELECT name FROM cafes WHERE cafe_id=?", [receiptCafeId]);
        if (!cafes.length) throw new AppError(400, "존재하지 않는 매장입니다.");
        receiptStoreName = cafes[0].name;
      }
      await confirmReceipt(conn, userId, receiptId, idempotencyKey);
      const [matchedCafes] = await conn.query<RowDataPacket[]>(
        `SELECT CAST(rc.cafe_id AS CHAR) cafeId,c.name cafeName FROM receipt_cafes rc
         JOIN cafes c ON c.cafe_id=rc.cafe_id WHERE rc.receipt_id=?`, [receiptId]);
      const matched = matchedCafes[0];
      // 리뷰·점주 집계에는 스캔 때 서버가 찾은 매장, 또는 서버가 서명한 후보 중 사용자가 고른 매장만 씁니다(위에서 서명 확인).
      // 매장을 거부하면(null) 인증 연결을 해제하고 개인 기록에만 이름을 남깁니다.
      if (receiptCafeId && receiptCafeId !== matched?.cafeId) {
        await conn.query("DELETE FROM receipt_cafes WHERE receipt_id=?", [receiptId]);
        await conn.query("INSERT INTO receipt_cafes(receipt_id,cafe_id) VALUES(?,?)", [receiptId, receiptCafeId]);
        receiptStoreId = receiptCafeId;
      } else if (matched && receiptCafeId === null) {
        await conn.query("DELETE FROM receipt_cafes WHERE receipt_id=?", [receiptId]);
      } else if (matched) {
        receiptStoreId = matched.cafeId;
        receiptStoreName = matched.cafeName;
      }
    }
    for (const r of records) {
      if (!receiptId && r.cafeId) {
        const [cafes] = await conn.query<RowDataPacket[]>(
          "SELECT cafe_id FROM cafes WHERE cafe_id=?",
          [r.cafeId]
        );
        if (!cafes.length)
          throw new AppError(400, "존재하지 않는 매장입니다.");
      }
      await conn.query(
        "INSERT INTO user_purchases(id,user_id,request_key,cafe_id,cafe_name,menu_name,quantity,unit_price,caffeine_mg,purchased_at) VALUES(?,?,?,?,?,?,?,?,?,?)",
        [
          randomUUID(),
          userId,
          idempotencyKey,
          receiptId ? receiptStoreId : r.cafeId,
          receiptStoreName ?? r.cafeName,
          r.menuName,
          r.quantity,
          r.unitPrice,
          r.caffeineMg,
          new Date(r.purchasedAt),
        ]
      );
    }
    return batchRows(conn, userId, idempotencyKey);
  });
  res.json(ok(saved));
});
router.delete("/:id", async (req, res) => {
  if (
    typeof req.params.id !== "string" ||
    !/^[a-f0-9-]{36}$/.test(req.params.id)
  )
    throw new AppError(404, "구매 기록을 찾을 수 없습니다.");
  const found = await transaction(async (conn) => {
    const [rows] = await conn.query<RowDataPacket[]>(
      "SELECT id FROM user_purchases WHERE id=? AND user_id=? FOR UPDATE",
      [req.params.id, res.locals.user.id]
    );
    if (!rows.length) return false;
    await conn.query(
      "UPDATE user_purchases SET deleted_at=COALESCE(deleted_at,NOW(3)) WHERE id=? AND user_id=?",
      [req.params.id, res.locals.user.id]
    );
    return true;
  });
  if (!found) throw new AppError(404, "구매 기록을 찾을 수 없습니다.");
  res.json(ok({ deleted: true }));
});
export const purchaseStatisticsRouter = Router();
purchaseStatisticsRouter.get(
  "/me/statistics",
  requireAuth,
  async (_req, res) => {
    const [rows] = await pool.query<RowDataPacket[]>(
      "SELECT COUNT(*) reviewCount FROM community_reviews WHERE author_id=? AND deleted_at IS NULL",
      [res.locals.user.id]
    );
    // 진행도는 서버 OCR로 인증(CONFIRMED)된 영수증 수로만 계산합니다.
    const receiptRewardStatus = await receiptReward(res.locals.user.id);
    res.json(
      ok({
        reviewCount: Number(rows[0].reviewCount),
        stamps: receiptRewardStatus.total,
        receiptReward: receiptRewardStatus,
      })
    );
  }
);
export default router;
