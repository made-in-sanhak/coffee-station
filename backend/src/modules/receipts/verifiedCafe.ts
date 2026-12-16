// 리뷰와 점주 통계가 동일한 방문 인증 기준을 사용합니다.
// 015를 다시 실행하면 상호명만으로 receipt_cafes 연결이 복원될 수 있습니다.
// 구매 시 매장을 거절하거나 다른 곳을 고른 기록(cafe_id NULL)은 계속 제외합니다.
// 구매 행이 없는 과거 인증은 기존 연결을 유지합니다.
export const verifiedReceiptFrom = `FROM receipts r
  JOIN receipt_cafes rc ON rc.receipt_id=r.receipt_id
    AND NOT EXISTS (
      SELECT 1 FROM user_purchases p
      WHERE p.user_id=r.user_id AND p.request_key=r.request_key
        AND NOT (p.cafe_id <=> rc.cafe_id)
    )`;
