// 일반 주문의 견적·생성과 메뉴 조회에서 같은 조건을 사용한다.
export const regularOrderEligibleSql = `c.owner_id IS NOT NULL
  AND p.sale_status = 'ON_SALE' AND p.price > 0
  AND p.source = 'OWNER' AND p.owner_verified = 1`;
