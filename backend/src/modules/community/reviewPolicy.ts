import type { RowDataPacket } from 'mysql2';
import { pool } from '../../config/db';

// TIMESTAMP 경계는 DB 세션 시간대에 관계없이 한국 자정의 epoch로 계산합니다.
// 리뷰 작성 제한과 리뷰 가능 매장 목록이 같은 경계를 쓰도록 공유합니다.
const KOREAN_TODAY_START_EPOCH = 'FLOOR((UNIX_TIMESTAMP()+32400)/86400)*86400-32400';
export const reviewedTodaySql = (column: string) =>
  `${column}>=FROM_UNIXTIME(${KOREAN_TODAY_START_EPOCH})
    AND ${column}<FROM_UNIXTIME(${KOREAN_TODAY_START_EPOCH}+86400)`;

// 작성 시에는 매장 행 잠금을 잡은 연결에서 호출해 동시 작성도 하루 한 번으로 제한합니다.
// 삭제한 리뷰도 당일 작성 횟수에 포함합니다.
export async function reviewedToday(db: Pick<typeof pool, 'execute'>, userId: string, cafeId: string) {
  const [rows] = await db.execute<RowDataPacket[]>(`SELECT 1 FROM community_reviews
    WHERE author_id=? AND cafe_id=?
    AND ${reviewedTodaySql('created_at')}
    LIMIT 1`, [userId, cafeId]);
  return rows.length > 0;
}
export const DAILY_REVIEW_MESSAGE = '리뷰는 하루에 한 매장당 한 번만 작성할 수 있어요.';
