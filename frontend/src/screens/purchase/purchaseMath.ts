export interface PurchaseSummaryInput {
  purchasedAt: string;
  totalAmount: number;
  totalCups: number;
}

export function localDateKey(date: Date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(
    2,
    '0',
  )}-${String(date.getDate()).padStart(2, '0')}`;
}

export function purchaseDateKey(value: string) {
  return koreanDateKey(new Date(value));
}

export function koreanDateKey(date: Date) {
  return new Date(date.getTime() + 9 * 3600_000).toISOString().slice(0, 10);
}

export function monthCells(year: number, month: number): Array<number | null> {
  const firstDay = new Date(year, month, 1).getDay();
  const days = new Date(year, month + 1, 0).getDate();
  const cells: Array<number | null> = [
    ...Array(firstDay).fill(null),
    ...Array.from({ length: days }, (_, index) => index + 1),
  ];
  while (cells.length % 7 !== 0) cells.push(null);
  return cells;
}

export function moveMonth(year: number, month: number, direction: number) {
  const next = new Date(year, month + direction, 1);
  return { year: next.getFullYear(), month: next.getMonth() };
}

export function recordsOnDate<T extends { purchasedAt: string }>(
  records: T[],
  key: string,
): T[] {
  return records
    .filter(record => purchaseDateKey(record.purchasedAt) === key)
    .sort((a, b) => a.purchasedAt.localeCompare(b.purchasedAt));
}

export function summarizePurchases(
  records: PurchaseSummaryInput[],
  year: number,
  month: number,
) {
  const prefix = `${year}-${String(month + 1).padStart(2, '0')}`;
  const selected = records.filter(record =>
    purchaseDateKey(record.purchasedAt).startsWith(prefix),
  );
  return {
    totalAmount: selected.reduce((sum, record) => sum + record.totalAmount, 0),
    totalCups: selected.reduce((sum, record) => sum + record.totalCups, 0),
    purchaseCount: selected.length,
  };
}

// 한 잔 평균 = 지출 ÷ 잔 수 (반올림). 구매가 없으면 null.
export function averagePerCup(totalAmount: number, totalCups: number) {
  return totalCups > 0 ? Math.round(totalAmount / totalCups) : null;
}

// 서버 규칙(backend/src/modules/coupons/rewards.ts)과 같은 값이에요.
export const RECEIPTS_PER_COUPON = 3;
export const RECEIPT_COUPON_VALUE = 1000;
export interface ReceiptRewardStatistics {
  stamps?: number;
  receiptReward?: { total: number; progress: number; target: number };
}
// 다음 쿠폰까지 모은 영수증 수(0~2). 통계가 없으면 undefined.
export function receiptCouponProgress(statistics?: ReceiptRewardStatistics) {
  const value = statistics?.receiptReward?.progress ?? statistics?.stamps;
  return typeof value === 'number' && Number.isFinite(value)
    ? Math.max(0, Math.floor(value)) % RECEIPTS_PER_COUPON
    : undefined;
}

// 실서버 시각은 한국 날짜로 표시하고, 날짜만 주어진 값은 그대로 둔다.
export function couponDateKey(value: string) {
  return value.includes('T') ? koreanDateKey(new Date(value)) : value;
}

export function couponDaysLeft(expiresAt: string, now = new Date()) {
  return (Date.parse(couponDateKey(expiresAt)) - Date.parse(koreanDateKey(now))) / 86400000;
}

export type CouponStatus = 'available' | 'used' | 'expired';
export function couponStatus(
  coupon: { usedAt?: string | null; expiresAt: string; status?: string },
  now = new Date(),
): CouponStatus {
  if (coupon.usedAt || coupon.status?.toLowerCase() === 'used') return 'used';
  if (coupon.status?.toLowerCase() === 'expired') return 'expired';
  // 시각이 있으면 UTC 날짜나 단말의 날짜와 따로 비교하지 않는다.
  if (coupon.expiresAt.includes('T')) {
    return Date.parse(coupon.expiresAt) > now.getTime() ? 'available' : 'expired';
  }
  return coupon.expiresAt < koreanDateKey(now) ? 'expired' : 'available';
}

export function purchaseSourceLabel(record: {
  source: string;
  verified: boolean;
}) {
  if (record.source === 'order') return '앱 주문';
  if (record.verified) return '인증된 영수증 기록';
  return record.source === 'ocr'
    ? '영수증 인식 기록 · 미인증'
    : '직접 입력한 기록';
}
