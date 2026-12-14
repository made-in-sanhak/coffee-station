import {
  averagePerCup,
  receiptCouponProgress,
  monthCells,
  moveMonth,
  summarizePurchases,
  recordsOnDate,
  couponStatus,
  couponDateKey,
  couponDaysLeft,
  purchaseSourceLabel,
  purchaseDateKey,
} from './purchaseMath';

test('purchase month and day use Korea time at the UTC month boundary', () => {
  const record = { purchasedAt: '2026-02-28T15:15:00Z', totalAmount: 3000, totalCups: 1 };
  expect(purchaseDateKey(record.purchasedAt)).toBe('2026-03-01');
  expect(summarizePurchases([record], 2026, 2).totalAmount).toBe(3000);
  expect(summarizePurchases([record], 2026, 1).totalAmount).toBe(0);
});

test('calendar starts on Sunday and handles leap years and year boundaries', () => {
  expect(monthCells(2026, 9).slice(0, 5)).toEqual([null, null, null, null, 1]);
  expect(monthCells(2024, 1).filter(Boolean)).toHaveLength(29);
  expect(moveMonth(2026, 11, 1)).toEqual({ year: 2027, month: 0 });
  expect(moveMonth(2026, 0, -1)).toEqual({ year: 2025, month: 11 });
});

test('timestamp expiry is enforced within its calendar day', () => {
  expect(
    couponStatus(
      { expiresAt: '2026-10-05T08:00:00Z' },
      new Date('2026-10-05T09:00:00Z'),
    ),
  ).toBe('expired');
  expect(
    couponStatus(
      { expiresAt: '2026-10-05T10:00:00Z' },
      new Date('2026-10-05T09:00:00Z'),
    ),
  ).toBe('available');
});

test('confirmed app orders retain their actual source label', () => {
  expect(purchaseSourceLabel({ source: 'order', verified: true })).toBe(
    '앱 주문',
  );
  expect(purchaseSourceLabel({ source: 'manual', verified: false })).toBe(
    '직접 입력한 기록',
  );
});

test('month totals exclude other months', () => {
  const records = [
    { purchasedAt: '2026-10-13T08:42:00', totalAmount: 2000, totalCups: 1 },
    { purchasedAt: '2026-10-13T14:10:00', totalAmount: 2500, totalCups: 1 },
    { purchasedAt: '2026-10-14T10:00:00', totalAmount: 4000, totalCups: 2 },
    { purchasedAt: '2026-11-01T08:42:00', totalAmount: 10000, totalCups: 3 },
  ];
  expect(summarizePurchases(records, 2026, 9)).toEqual({
    totalAmount: 8500,
    totalCups: 4,
    purchaseCount: 3,
  });
  expect(recordsOnDate(records, '2026-10-13')).toHaveLength(2);
  expect(summarizePurchases([], 2026, 9)).toEqual({
    totalAmount: 0,
    totalCups: 0,
    purchaseCount: 0,
  });
});

test('average per cup rounds the month spend and is empty without purchases', () => {
  expect(averagePerCup(48300, 17)).toBe(2841);
  expect(averagePerCup(0, 0)).toBeNull();
});

test('receipt coupon progress prefers the reward progress and wraps every three receipts', () => {
  expect(receiptCouponProgress({ stamps: 5 })).toBe(2);
  expect(
    receiptCouponProgress({ stamps: 5, receiptReward: { total: 3, progress: 1, target: 3 } }),
  ).toBe(1);
  expect(receiptCouponProgress(undefined)).toBeUndefined();
  expect(receiptCouponProgress({})).toBeUndefined();
});

test('used coupon stays used past its expiry and expiry day stays available', () => {
  expect(
    couponStatus(
      { usedAt: '2026-10-01', expiresAt: '2026-10-02' },
      new Date('2026-10-05T00:00:00'),
    ),
  ).toBe('used');
  expect(
    couponStatus({ expiresAt: '2026-10-05' }, new Date('2026-10-05T12:00:00')),
  ).toBe('available');
  expect(
    couponStatus({ expiresAt: '2026-10-04' }, new Date('2026-10-05T12:00:00')),
  ).toBe('expired');
});

test('한국 시간 자정 이후 사용·만료 일자를 UTC 전날로 잘라 표시하지 않는다', () => {
  expect(couponDateKey('2026-12-13T15:01:00.000Z')).toBe('2026-12-14');
  expect(couponDateKey('2026-12-14')).toBe('2026-12-14');
});

test('쿠폰은 만료 시각 직전까지 사용 가능하고 해당 시각부터 만료된다', () => {
  const coupon = { expiresAt: '2026-12-13T16:00:00.000Z' };
  expect(couponStatus(coupon, new Date('2026-12-14T00:59:59+09:00'))).toBe('available');
  expect(couponStatus(coupon, new Date('2026-12-14T01:00:00+09:00'))).toBe('expired');
  expect(couponStatus({ expiresAt: '2026-12-13' }, new Date('2026-12-13T15:00:00Z'))).toBe('expired');
});

test('할인권 남은 날은 UTC 자정이나 남은 시간 올림과 무관하게 한국 날짜로 센다', () => {
  const today = new Date('2026-12-14T00:01:00+09:00');
  expect(couponDaysLeft('2027-01-01', today)).toBe(18);
  expect(couponDaysLeft('2026-12-14T14:59:59Z', today)).toBe(0);
  expect(couponDaysLeft('2026-12-14T15:01:00Z', today)).toBe(1);
  expect(couponDaysLeft('2026-12-13', today)).toBe(-1);
});
