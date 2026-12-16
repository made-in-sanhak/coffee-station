import { randomInt, randomUUID } from "node:crypto";
import { json, Router } from "express";
import type { PoolConnection, RowDataPacket } from "mysql2/promise";
import { pool } from "../../config/db";
import { transaction } from "../../config/transaction";
import { AppError } from "../../common/AppError";
import { ok } from "../../common/response";
import { requireAuth } from "../../middlewares/requireAuth";
import { id, integer, object } from "../community/validation";
import { caffeinePresence, menuCaffeineMgSql } from "../caffeine/menuCaffeine";
import { getCafe, getCafeMenus } from "../cafes/directory";
import {
  menuInput,
  menuRevision,
  optionCaffeine,
  nameKey,
  sizeKey,
  type MenuRow,
} from "./menuModel";
import { ownerStatistics } from "./statistics";

import { commerceDashboard } from '../commerce/dashboard';

type Db = typeof pool | PoolConnection;
async function owned(db: Db, cafeId: string, userId: number, lock = false) {
  const [rows] = await db.execute<RowDataPacket[]>(
    `SELECT cafe_id FROM cafes WHERE cafe_id=? AND owner_id=?${
      lock ? " FOR UPDATE" : ""
    }`,
    [cafeId, userId]
  );
  if (!rows.length)
    throw new AppError(403, "연결된 매장만 관리할 수 있습니다.");
}
const menuColumns = `CAST(p.price_id AS CHAR) id,CAST(p.cafe_id AS CHAR) cafeId,CAST(p.menu_id AS CHAR) menu_id,
  p.size,p.option_name,p.price,p.sale_status,p.source,m.standard_name,m.category,m.is_decaf,m.has_milk,
  m.caffeine_regular_mg,m.caffeine_large_mg,m.caffeine_source,CAST(m.brand_id AS CHAR) brand_id,
  ${menuCaffeineMgSql} AS caffeine_mg,n.caffeine_present`;
async function menuRow(db: Db, priceId: string, lock = false) {
  const [rows] = await db.execute<RowDataPacket[]>(
    `SELECT ${menuColumns} FROM menu_prices p JOIN menus m ON m.menu_id=p.menu_id
    LEFT JOIN menu_option_caffeine n ON n.price_id=p.price_id
    WHERE p.price_id=?${lock ? " FOR UPDATE" : ""}`,
    [priceId]
  );
  if (!rows.length) throw new AppError(404, "메뉴를 찾을 수 없습니다.");
  return rows[0];
}
async function audit(
  conn: PoolConnection,
  cafeId: string,
  priceId: string,
  userId: number,
  action: string,
  before: unknown,
  after: unknown
) {
  await conn.execute(
    `INSERT INTO owner_menu_changes(change_id,cafe_id,price_id,owner_id,action,before_value,after_value)
    VALUES(?,?,?,?,?,?,?)`,
    [
      randomUUID(),
      cafeId,
      priceId,
      userId,
      action,
      before == null ? null : JSON.stringify(before),
      after == null ? null : JSON.stringify(after),
    ]
  );
}
async function noDuplicate(
  conn: PoolConnection,
  cafeId: string,
  input: ReturnType<typeof menuInput>,
  except?: string
) {
  const [rows] = await conn.execute<RowDataPacket[]>(
    `SELECT CAST(p.price_id AS CHAR) id,m.standard_name,m.is_decaf,p.size,p.option_name
    FROM menu_prices p JOIN menus m ON m.menu_id=p.menu_id WHERE p.cafe_id=? AND p.sale_status<>'DELETED'`,
    [cafeId]
  );
  if (
    rows.some(
      (row) =>
        row.id !== except &&
        nameKey(
          String(row.standard_name).replace(/^(?:아이스\s+|디카페인\s*)+/, "")
        ) === nameKey(input.name) &&
        Boolean(Number(row.is_decaf)) === input.decaf &&
        sizeKey(String(row.size)) === sizeKey(input.size) &&
        (["HOT", "ICE"].includes(String(row.option_name).toUpperCase())
          ? String(row.option_name).toUpperCase()
          : "") === input.temperature
    )
  )
    throw new AppError(
      409,
      "같은 메뉴·사이즈·온도가 이미 있습니다. 기존 메뉴를 수정해 주세요."
    );
}
async function insertDefinition(
  conn: PoolConnection,
  input: ReturnType<typeof menuInput>,
  previous?: MenuRow
) {
  const menuId = String(randomInt(1, 2 ** 47 - 1));
  const large = sizeKey(input.size) === "large";
  const legacyCaffeine = Number.isInteger(input.caffeineMg) ? input.caffeineMg : null;
  await conn.execute(
    `INSERT INTO menus(menu_id,brand_id,standard_name,category,is_decaf,has_milk,
    caffeine_regular_mg,caffeine_large_mg,caffeine_source) VALUES(?,?,?,?,?,?,?,?,?)`,
    [
      menuId,
      previous?.brand_id == null ? null : String(previous.brand_id),
      input.name,
      input.category,
      input.decaf ? 1 : 0,
      previous ? Number(previous.has_milk) : 0,
      large ? (previous?.caffeine_regular_mg == null ? null : Number(previous.caffeine_regular_mg)) : legacyCaffeine,
      large ? legacyCaffeine : (previous?.caffeine_large_mg == null ? null : Number(previous.caffeine_large_mg)),
      "OWNER",
    ]
  );
  return menuId;
}

async function writeOptionCaffeine(conn: PoolConnection, priceId: string, { mg, present }: ReturnType<typeof optionCaffeine>) {
  await conn.execute(
    `INSERT INTO menu_option_caffeine(price_id,caffeine_mg,caffeine_present,serving_ml,source_url,verified_at)
     VALUES(?,?,?,NULL,NULL,CURRENT_DATE)
     ON DUPLICATE KEY UPDATE caffeine_mg=?,caffeine_present=?,serving_ml=NULL,source_url=NULL,verified_at=CURRENT_DATE`,
    [priceId, mg, present, mg, present]
  );
}

export async function priceRequests(
  cafeId: string,
  status = "OPEN",
  limit = 100,
  offset = 0
) {
  if (!["OPEN", "RESOLVED", "REJECTED"].includes(status))
    throw new AppError(400, "제보 상태를 확인해 주세요.");
  const [rows] = await pool.execute<RowDataPacket[]>(
    `SELECT r.id,CAST(r.cafe_id AS CHAR) cafeId,CAST(r.price_id AS CHAR) menuId,
    m.standard_name menuName,m.is_decaf,p.size,p.option_name temperature,p.price currentPrice,r.reported_price reportedPrice,r.note,r.status,
    UNIX_TIMESTAMP(r.created_at) createdAtEpoch,UNIX_TIMESTAMP(s.resolved_at) resolvedAtEpoch,s.decision
    FROM cafe_price_requests r JOIN menu_prices p ON p.price_id=r.price_id JOIN menus m ON m.menu_id=p.menu_id
    LEFT JOIN owner_price_request_resolutions s ON s.request_id=r.id
    WHERE r.cafe_id=? AND r.status=? ORDER BY r.created_at DESC,r.id DESC LIMIT ${limit} OFFSET ${offset}`,
    [cafeId, status]
  );
  const [count] = await pool.execute<RowDataPacket[]>(
    "SELECT COUNT(*) total FROM cafe_price_requests WHERE cafe_id=? AND status=?",
    [cafeId, status]
  );
  return {
    items: rows.map(
      ({ createdAtEpoch, resolvedAtEpoch, is_decaf, ...row }) => ({
        ...row,
        menuName:
          Number(is_decaf) && !String(row.menuName).includes("디카페인")
            ? "디카페인 " + row.menuName
            : row.menuName,
        createdAt: new Date(Number(createdAtEpoch) * 1000).toISOString(),
        resolvedAt:
          resolvedAtEpoch == null
            ? null
            : new Date(Number(resolvedAtEpoch) * 1000).toISOString(),
        currentPrice: Number(row.currentPrice),
        reportedPrice: Number(row.reportedPrice),
      })
    ),
    total: Number(count[0].total),
  };
}

export async function ownerDashboard(userId: number, selected?: unknown) {
  const [rows] = await pool.execute<RowDataPacket[]>(
    "SELECT CAST(cafe_id AS CHAR) id FROM cafes WHERE owner_id=? ORDER BY cafe_id",
    [userId]
  );
  const cafeId = selected === undefined ? rows[0]?.id : id(selected, "매장 ID");
  if (cafeId && !rows.some((row) => row.id === cafeId))
    throw new AppError(403, "연결된 매장만 조회할 수 있습니다.");
  const cafes = await Promise.all(rows.map((row) => getCafe(row.id)));
  const cafe = cafes.find((item) => item.id === cafeId);
  const [stats, requests] = cafeId
    ? await Promise.all([ownerStatistics(cafeId), priceRequests(cafeId)])
    : [null, { items: [], total: 0 }];
  return {
    cafes,
    selectedCafeId: cafeId,
    menus: cafe?.menus ?? [],
    deals: [],
    reviewCount: cafe?.reviewCount ?? 0,
    todaySales: 0,
    todayOrders: 0,
    waitingOrders: 0,
    ...(cafeId ? await commerceDashboard(cafeId) : {}),
    ...stats,
    priceRequests: requests.items,
    priceRequestCount: requests.total,
  };
}

const router = Router();
const body = json({ limit: "100kb" });
router.post("/cafes/:cafeId/menus", requireAuth, body, async (req, res) => {
  const cafeId = id(req.params.cafeId, "매장 ID");
  const values = object(req.body);
  const input = menuInput(values);
  const caffeine = optionCaffeine(values, input.caffeineMg);
  const priceId = String(randomInt(1, 2 ** 47 - 1));
  await transaction(async (conn) => {
    await owned(conn, cafeId, res.locals.user.id, true);
    await noDuplicate(conn, cafeId, input);
    const menuId = await insertDefinition(conn, input);
    await conn.execute(
      `INSERT INTO menu_prices(price_id,cafe_id,menu_id,size,option_name,price,sale_status,source,price_scope,owner_verified,is_new,verified_at)
      VALUES(?,?,?,?,?,?,?,'OWNER','STORE',1,1,CURRENT_DATE)`,
      [
        priceId,
        cafeId,
        menuId,
        input.size,
        input.temperature,
        input.price,
        input.available ? "ON_SALE" : "SOLD_OUT",
      ]
    );
    if (caffeine.mg !== null || caffeine.present !== null) await writeOptionCaffeine(conn, priceId, caffeine);
    await audit(
      conn,
      cafeId,
      priceId,
      res.locals.user.id,
      "CREATE",
      null,
      { ...input, caffeineMg: caffeine.mg, caffeinePresent: caffeine.present }
    );
  });
  res
    .status(201)
    .json(ok((await getCafeMenus(cafeId)).find((item) => item.id === priceId)));
});

router.patch("/menus/:priceId", requireAuth, body, async (req, res) => {
  const priceId = id(req.params.priceId, "메뉴 옵션 ID"),
    values = object(req.body);
  if (
    ![
      "name",
      "category",
      "size",
      "temperature",
      "price",
      "caffeineMg",
      "caffeinePresent",
      "available",
    ].some((key) => key in values)
  )
    throw new AppError(400, "변경할 메뉴 항목을 입력해 주세요.");
  const cafeId = String((await menuRow(pool, priceId)).cafeId);
  await transaction(async (conn) => {
    await owned(conn, cafeId, res.locals.user.id, true);
    const current = await menuRow(conn, priceId, true);
    if (current.sale_status === "DELETED")
      throw new AppError(404, "삭제된 메뉴입니다.");
    if (
      values.revision !== undefined &&
      values.revision !== menuRevision(current)
    )
      throw new AppError(
        409,
        "메뉴가 변경됐습니다. 다시 불러온 뒤 수정해 주세요."
      );
    const input = menuInput(values, current);
    const identityChanged =
      nameKey(input.name) !== nameKey(String(current.standard_name).replace(/^(?:아이스\s+|디카페인\s*)+/, "")) ||
      input.decaf !== Boolean(Number(current.is_decaf)) ||
      sizeKey(input.size) !== sizeKey(String(current.size).trim()) ||
      input.temperature !== String(current.option_name).trim().toUpperCase();
    const optionNutrition = optionCaffeine(values, input.caffeineMg, identityChanged ? undefined : current);
    if (identityChanged) {
      await noDuplicate(conn, cafeId, input, priceId);
      await conn.execute(
        `INSERT INTO owner_price_request_resolutions
        (request_id,owner_id,decision,previous_price,resolved_price)
        SELECT id,?,'INVALIDATE',?,? FROM cafe_price_requests
        WHERE cafe_id=? AND price_id=? AND status='OPEN'`,
        [res.locals.user.id, Number(current.price), Number(current.price), cafeId, priceId]
      );
      await conn.execute(
        "UPDATE cafe_price_requests SET status='REJECTED' WHERE cafe_id=? AND price_id=? AND status='OPEN'",
        [cafeId, priceId]
      );
    }
    const caffeine =
      sizeKey(input.size) === "large"
        ? current.caffeine_large_mg
        : current.caffeine_regular_mg;
    const definitionChanged =
      input.name !== current.standard_name ||
      input.category !== current.category ||
      input.decaf !== Boolean(Number(current.is_decaf)) ||
      input.caffeineMg !== (caffeine == null ? null : Number(caffeine));
    // A menu definition can be shared by many branches. Never edit it in place.
    const menuId = definitionChanged
      ? await insertDefinition(conn, input, current)
      : current.menu_id;
    await conn.execute(
      `UPDATE menu_prices SET menu_id=?,size=?,option_name=?,price=?,sale_status=?,source='OWNER',
      price_scope='STORE',owner_verified=1,verified_at=CURRENT_DATE,updated_at=CURRENT_TIMESTAMP WHERE price_id=? AND cafe_id=?`,
      [
        menuId,
        input.size,
        input.temperature,
        input.price,
        input.available ? "ON_SALE" : "SOLD_OUT",
        priceId,
        cafeId,
      ]
    );
    const previousPresence = caffeinePresence(current.caffeine_present);
    const previousMg = previousPresence === false ? null : current.caffeine_mg;
    if (identityChanged || optionNutrition.present !== previousPresence || optionNutrition.mg !== previousMg) {
      await writeOptionCaffeine(conn, priceId, optionNutrition);
    }
    await audit(
      conn,
      cafeId,
      priceId,
      res.locals.user.id,
      "UPDATE",
      current,
      { ...input, caffeineMg: optionNutrition.mg, caffeinePresent: optionNutrition.present }
    );
  });
  res.json(
    ok((await getCafeMenus(cafeId)).find((item) => item.id === priceId))
  );
});

router.delete("/menus/:priceId", requireAuth, async (req, res) => {
  const priceId = id(req.params.priceId, "메뉴 옵션 ID"),
    cafeId = String((await menuRow(pool, priceId)).cafeId);
  await transaction(async (conn) => {
    await owned(conn, cafeId, res.locals.user.id, true);
    const current = await menuRow(conn, priceId, true);
    if (current.sale_status === "DELETED") return;
    await conn.execute(
      "UPDATE menu_prices SET sale_status='DELETED',source='OWNER',price_scope='STORE',updated_at=CURRENT_TIMESTAMP WHERE price_id=?",
      [priceId]
    );
    await audit(
      conn,
      cafeId,
      priceId,
      res.locals.user.id,
      "DELETE",
      current,
      null
    );
  });
  res.json(ok({ id: priceId, deleted: true }));
});

async function selectedCafe(userId: number, value?: unknown) {
  if (value !== undefined) {
    const cafeId = id(value, "매장 ID");
    await owned(pool, cafeId, userId);
    return cafeId;
  }
  const [rows] = await pool.execute<RowDataPacket[]>(
    "SELECT CAST(cafe_id AS CHAR) id FROM cafes WHERE owner_id=? ORDER BY cafe_id LIMIT 1",
    [userId]
  );
  if (!rows.length) throw new AppError(403, "연결된 매장이 없습니다.");
  return String(rows[0].id);
}
router.get("/statistics", requireAuth, async (req, res) => {
  const cafeId = await selectedCafe(res.locals.user.id, req.query.cafeId);
  res.json(ok(await ownerStatistics(cafeId, req.query.from, req.query.to)));
});
router.get("/price-requests", requireAuth, async (req, res) => {
  const cafeId = await selectedCafe(res.locals.user.id, req.query.cafeId);
  const pagination = (
    value: unknown,
    fallback: number,
    name: string,
    min: number,
    max: number
  ) => {
    if (value === undefined) return fallback;
    if (typeof value !== "string" || !/^\d+$/.test(value))
      throw new AppError(400, `${name}를 확인해 주세요.`);
    return integer(Number(value), name, min, max);
  };
  const limit = pagination(req.query.limit, 50, "조회 개수", 1, 100);
  const offset = pagination(req.query.offset, 0, "조회 위치", 0, 100000);
  if (req.query.status !== undefined && typeof req.query.status !== "string")
    throw new AppError(400, "제보 상태를 확인해 주세요.");
  res.json(
    ok(
      await priceRequests(
        cafeId,
        req.query.status as string | undefined,
        limit,
        offset
      )
    )
  );
});

router.post(
  "/price-requests/:requestId/resolve",
  requireAuth,
  body,
  async (req, res) => {
    const requestId = req.params.requestId;
    if (
      typeof requestId !== "string" ||
      !/^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(requestId)
    )
      throw new AppError(400, "가격 제보 ID를 확인해 주세요.");
    const values = object(req.body ?? {}),
      decision = values.decision;
    if (!["ACCEPT", "REJECT"].includes(decision as string))
      throw new AppError(400, "승인 또는 거절을 선택해 주세요.");
    if (decision === "ACCEPT" || values.expectedPrice !== undefined)
      integer(values.expectedPrice, "확인한 현재 가격", 0, 1000000);
    const [lookup] = await pool.execute<RowDataPacket[]>(
      "SELECT CAST(cafe_id AS CHAR) cafeId FROM cafe_price_requests WHERE id=?",
      [requestId]
    );
    if (!lookup.length)
      throw new AppError(404, "가격 제보를 찾을 수 없습니다.");
    const cafeId = String(lookup[0].cafeId);
    const result = await transaction(async (conn) => {
      await owned(conn, cafeId, res.locals.user.id, true);
      const [requests] = await conn.execute<RowDataPacket[]>(
        "SELECT *,CAST(price_id AS CHAR) priceId FROM cafe_price_requests WHERE id=? FOR UPDATE",
        [requestId]
      );
      const request = requests[0],
        current = await menuRow(conn, request.priceId, true);
      if (request.status !== "OPEN") {
        const [previous] = await conn.execute<RowDataPacket[]>(
          "SELECT owner_id,decision FROM owner_price_request_resolutions WHERE request_id=?",
          [requestId]
        );
        if (
          Number(previous[0]?.owner_id) !== res.locals.user.id ||
          previous[0]?.decision !== decision
        )
          throw new AppError(409, "이미 처리된 가격 제보입니다.");
        return {
          id: requestId,
          status: request.status,
          decision,
          price: Number(current.price),
        };
      }
      if (decision !== "REJECT" && current.sale_status === "DELETED")
        throw new AppError(409, "삭제된 메뉴의 제보는 승인할 수 없습니다.");
      if (
        values.expectedPrice !== undefined &&
        values.expectedPrice !== Number(current.price)
      )
        throw new AppError(
          409,
          "현재 가격이 변경됐습니다. 새로 조회한 뒤 처리해 주세요."
        );
      const price =
        decision === "ACCEPT"
          ? Number(request.reported_price)
          : Number(current.price);
      if (decision !== "REJECT") {
        await conn.execute(
          `UPDATE menu_prices SET price=?,source='OWNER',price_scope='STORE',owner_verified=1,
        verified_at=CURRENT_DATE,updated_at=CURRENT_TIMESTAMP WHERE price_id=?`,
          [price, request.priceId]
        );
        await audit(
          conn,
          cafeId,
          request.priceId,
          res.locals.user.id,
          "PRICE_REQUEST",
          current,
          { price, requestId, decision }
        );
      }
      const status = decision === "REJECT" ? "REJECTED" : "RESOLVED";
      await conn.execute("UPDATE cafe_price_requests SET status=? WHERE id=?", [
        status,
        requestId,
      ]);
      await conn.execute(
        `INSERT INTO owner_price_request_resolutions(request_id,owner_id,decision,previous_price,resolved_price)
      VALUES(?,?,?,?,?)`,
        [requestId, res.locals.user.id, decision, Number(current.price), price]
      );
      return { id: requestId, status, decision, price };
    });
    res.json(ok(result));
  }
);
export default router;
