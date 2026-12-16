import type { RowDataPacket } from "mysql2/promise";
import { pool } from "../../config/db";
import { dealSelect, dealOutput, nowSql, orderCafe } from "./model";
export async function commerceDashboard(cafeId: string) {
  const [deals] = await pool.query<RowDataPacket[]>(
    dealSelect + " WHERE d.cafe_id=? AND d.closed_at IS NULL ORDER BY d.created_at DESC LIMIT 200",
    [cafeId]
  );
  const [metrics] = await pool.query<RowDataPacket[]>(
    "SELECT COUNT(CASE WHEN DATE(o.paid_at)=DATE(" +
      nowSql +
      ") THEN 1 END) todayOrders, COALESCE(SUM(CASE WHEN DATE(o.paid_at)=DATE(" +
      nowSql +
      ") AND o.status IN ('PAID','ACCEPTED','READY','PICKED_UP') THEN o.total ELSE 0 END),0) todaySales, COUNT(CASE WHEN o.status='PAID' THEN 1 END) waitingOrders FROM commerce_orders o LEFT JOIN commerce_deals d ON d.id=o.deal_id WHERE " + orderCafe + "=?",
    [cafeId]
  );
  return {
    deals: deals.map(dealOutput),
    todayOrders: Number(metrics[0].todayOrders),
    todaySales: Number(metrics[0].todaySales),
    waitingOrders: Number(metrics[0].waitingOrders),
  };
}
