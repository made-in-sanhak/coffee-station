import type { RowDataPacket } from "mysql2/promise";
import { pool } from "../../config/db";
import { AppError } from "../../common/AppError";
import { verifiedReceiptFrom } from "../receipts/verifiedCafe";

const DAY = 86400000,
  KST = 9 * 3600000;
const dateOf = (time: number) =>
  new Date(time + KST).toISOString().slice(0, 10);
export function statisticsPeriod(from: unknown, to: unknown, now = Date.now()) {
  const end = to ?? dateOf(now);
  const validate = (value: unknown) => {
    if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value))
      throw new AppError(400, "기간은 YYYY-MM-DD로 입력해 주세요.");
    const time = Date.parse(value + "T00:00:00+09:00");
    if (!Number.isFinite(time) || dateOf(time) !== value)
      throw new AppError(400, "유효한 날짜를 입력해 주세요.");
    return time;
  };
  const endStart = validate(end),
    start = from === undefined ? endStart - 6 * DAY : validate(from);
  const days = (endStart - start) / DAY + 1;
  if (days < 1 || days > 92 || endStart > validate(dateOf(now)))
    throw new AppError(
      400,
      "미래 날짜를 제외한 최대 92일의 기간을 선택해 주세요."
    );
  return {
    from: dateOf(start),
    to: dateOf(endStart),
    start,
    end: Math.min(endStart + DAY, now),
    days,
    previousStart: start - days * DAY,
    previousFrom: dateOf(start - days * DAY),
    previousTo: dateOf(start - DAY),
  };
}
export function percentageChange(
  current: number,
  previous: number
): number | null {
  return previous === 0
    ? current === 0
      ? 0
      : null
    : Math.round(((current - previous) / previous) * 1000) / 10;
}
export async function ownerStatistics(
  cafeId: string,
  from?: unknown,
  to?: unknown,
  now = Date.now()
) {
  const period = statisticsPeriod(from, to, now);
  // FROM_UNIXTIME respects the session zone; UNIX_TIMESTAMP on TIMESTAMP is an
  // absolute instant. Grouping via epoch arithmetic keeps KST independent of it.
  const [rows] = await pool.execute<RowDataPacket[]>(
    `SELECT interaction_type type,
    DATE_FORMAT(TIMESTAMPADD(SECOND,UNIX_TIMESTAMP(created_at)+32400,CAST('1970-01-01 00:00:00' AS DATETIME)),'%Y-%m-%d') day,
    COUNT(*) count FROM cafe_interactions WHERE cafe_id=?
    AND created_at>=FROM_UNIXTIME(?) AND created_at<FROM_UNIXTIME(?)
    GROUP BY interaction_type,day`,
    [cafeId, period.previousStart / 1000, period.end / 1000]
  );
  const series = Array.from({ length: period.days }, (_, i) => ({
    date: dateOf(period.start + i * DAY),
    count: 0,
    directions: 0,
  }));
  let views = 0,
    directions = 0,
    previousViews = 0,
    previousDirections = 0;
  for (const row of rows) {
    const count = Number(row.count),
      current = row.day >= period.from;
    if (row.type === "DETAIL_VIEW") {
      if (current) views += count;
      else previousViews += count;
    }
    if (row.type === "DIRECTIONS") {
      if (current) directions += count;
      else previousDirections += count;
    }
    const day = series.find((item) => item.date === row.day);
    if (day && row.type === "DETAIL_VIEW") day.count += count;
    if (day && row.type === "DIRECTIONS") day.directions += count;
  }
  return {
    cafeId,
    ...(await receiptStatistics(cafeId, period)),
    period: { from: period.from, to: period.to, timeZone: "Asia/Seoul" },
    previousPeriod: { from: period.previousFrom, to: period.previousTo },
    detailViews: views,
    directions,
    detailViewsChange: percentageChange(views, previousViews),
    directionsChange: percentageChange(directions, previousDirections),
    weeklyViews: series.map(({ date, count }) => ({ date, count })),
    dailyDirections: series.map(({ date, directions: count }) => ({
      date,
      count,
    })),
  };
}

async function receiptStatistics(cafeId: string, period: ReturnType<typeof statisticsPeriod>) {
  const [rows] = await pool.execute<RowDataPacket[]>(`SELECT
    DATE_FORMAT(r.confirmed_at,'%Y-%m-%d') day,COUNT(*) count ${verifiedReceiptFrom}
    WHERE rc.cafe_id=? AND r.status='CONFIRMED' AND r.confirmed_at>=? AND r.confirmed_at<?
    GROUP BY day`, [cafeId, new Date(period.previousStart), new Date(period.end)]);
  const current = rows.filter(r => r.day >= period.from);
  const total = current.reduce((n, r) => n + Number(r.count), 0);
  const previous = rows.filter(r => r.day < period.from).reduce((n, r) => n + Number(r.count), 0);
  return { verifiedReceipts: total, verifiedReceiptsChange: percentageChange(total, previous),
    dailyVerifiedReceipts: Array.from({ length: period.days }, (_, i) => {
      const date = dateOf(period.start + i * DAY);
      return { date, count: Number(current.find(r => r.day === date)?.count ?? 0) };
    }) };
}
