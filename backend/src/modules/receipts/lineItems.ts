// 합계/할인/포장 용품은 음료 구매 기록과 카페인 집계에 넣지 않습니다.
// '컵빙수'처럼 상품명에 컵이 들어가는 경우는 보존합니다.
export function isReceiptNonMenu(name: string) {
  const key = name.normalize('NFKC').replace(/[\s\p{P}\p{S}]/gu, '').toLowerCase();
  return /^(?:일회용컵|1회용컵|일회용컵보증금|컵보증금|컵홀더|빨대|캐리어|비닐봉투|쇼핑백|포장봉투|포장비|배달비|할인|쿠폰할인|멤버십할인|부가세|공급가액|합계|총합계|결제금액)$/.test(key);
}
