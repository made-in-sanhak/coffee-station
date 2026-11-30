import { Router } from "express";
import { randomUUID, createHash } from "node:crypto";
import type { RowDataPacket, PoolConnection } from "mysql2/promise";
import { pool } from "../../config/db";
import { transaction } from "../../config/transaction";
import { AppError } from "../../common/AppError";
import { ok } from "../../common/response";
import { requireAuth } from "../../middlewares/requireAuth";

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
  if (
    v.source !== "manual" ||
    v.receiptId != null ||
    (v.verified != null && v.verified !== false)
  )
    throw new AppError(
      400,
      "직접 입력한 미인증 구매 기록만 저장할 수 있습니다."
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
    source: "manual" as const,
  };
}
const columns =
  "id, cafe_id cafeId, cafe_name cafeName, menu_name menuName, quantity, unit_price unitPrice, caffeine_mg caffeineMg, DATE_FORMAT(purchased_at,'%Y-%m-%dT%H:%i:%s.%f+09:00') purchasedAt";
function output(row: RowDataPacket) {
  return {
    ...row,
    cafeId: row.cafeId == null ? undefined : String(row.cafeId),
    total: row.quantity * row.unitPrice,
    verified: false,
    source: "manual",
  };
}
async function batchRows(conn: PoolConnection, userId: number, key: string) {
  const [rows] = await conn.query<RowDataPacket[]>(
    "SELECT " +
      columns +
      " FROM user_purchases WHERE user_id=? AND request_key=? AND deleted_at IS NULL ORDER BY purchased_at,id",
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
      " FROM user_purchases WHERE user_id=? AND deleted_at IS NULL AND purchased_at>=? AND purchased_at<? ORDER BY purchased_at,id",
    [res.locals.user.id, start, end]
  );
  res.json(ok(rows.map(output)));
});
router.post("/batch", async (req, res) => {
  const { items, idempotencyKey } = req.body ?? {};
  if (
    typeof idempotencyKey !== "string" ||
    !/^[A-Za-z0-9_-]{8,100}$/.test(idempotencyKey)
  )
    throw new AppError(400, "저장 요청 키를 확인해 주세요.");
  if (!Array.isArray(items) || items.length < 1 || items.length > 50)
    throw new AppError(400, "한 번에 1~50개의 기록을 저장할 수 있습니다.");
  const records = items.map(purchaseInput),
    userId = res.locals.user.id;
  const fingerprint = createHash("sha256")
    .update(JSON.stringify(records))
    .digest("hex");
  const saved = await transaction(async (conn) => {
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
    if (!existing.length)
      for (const r of records) {
        if (r.cafeId) {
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
            r.cafeId,
            r.cafeName,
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
      "SELECT COUNT(*) reviewCount FROM community_reviews WHERE author_id=?",
      [res.locals.user.id]
    );
    // Receipt verification/rewards require their own trusted pipeline; do not invent counters.
    res.json(ok({ reviewCount: Number(rows[0].reviewCount) }));
  }
);
export default router;
