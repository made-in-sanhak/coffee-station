import { pool } from "../../config/db";
import { transaction } from "../../config/transaction";
import { AppError } from "../../common/AppError";
import type { RowDataPacket } from "mysql2/promise";
import { createQuota } from "../recommendations/quota";
import { MysqlQuotaStore } from "../recommendations/mysqlQuota";

const reserveUser = createQuota(new MysqlQuotaStore(pool), {
  perMinute: 10,
  perDay: 50,
  concurrent: 1,
  leaseMs: 20_000,
});

// 호출 전 월 예산을 소비한다. 실패·시간 초과도 과금될 수 있어 복원하지 않는다.
export async function reserveOcrAttempts(
  month: string,
  limit: number,
  count: number
) {
  if (
    !/^\d{4}-\d{2}$/.test(month) ||
    !Number.isInteger(limit) ||
    limit < 1 ||
    limit > 100 ||
    !Number.isInteger(count) ||
    count < 1 ||
    count > 5
  )
    throw new AppError(503, "OCR 예산 설정을 확인해 주세요.");
  try {
    await transaction(async (conn) => {
      const [[clock]] = await conn.query<RowDataPacket[]>(
        "SELECT DATE_FORMAT(UTC_TIMESTAMP() + INTERVAL 9 HOUR, '%Y-%m') month"
      );
      if (clock.month !== month)
        throw new AppError(503, "OCR 예산 월이 현재 한국 시간과 다릅니다.");
      // 중복 키도 배타 잠금으로 직렬화한다. INSERT IGNORE의 공유 잠금 승격 교착을 피한다.
      await conn.execute(
        "INSERT INTO ocr_monthly_budget(budget_month,call_limit) VALUES(?,?) ON DUPLICATE KEY UPDATE budget_month=budget_month",
        [month, limit]
      );
      const [[row]] = await conn.query<RowDataPacket[]>(
        "SELECT call_limit,attempted FROM ocr_monthly_budget WHERE budget_month=? FOR UPDATE",
        [month]
      );
      if (Number(row.call_limit) !== limit)
        throw new AppError(503, "서버 간 OCR 예산 설정이 다릅니다.");
      if (Number(row.attempted) + count > limit)
        throw new AppError(429, "이번 달 OCR 한도를 모두 사용했어요.");
      await conn.execute(
        "UPDATE ocr_monthly_budget SET attempted=attempted+? WHERE budget_month=?",
        [count, month]
      );
    });
  } catch (error) {
    if (error instanceof AppError) throw error;
    throw new AppError(503, "OCR 공유 예산을 확인할 수 없습니다.");
  }
}

export function reserveOcrUser(userId: string) {
  if (!/^[1-9]\d{0,15}$/.test(userId))
    throw new AppError(401, "인증된 OCR 사용자가 필요합니다.");
  return reserveUser(`ocr:${userId}`);
}
