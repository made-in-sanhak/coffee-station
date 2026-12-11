import { create } from 'zustand';
import type {
  Coupon,
  Purchase,
  PurchaseInput,
  ReceiptDraft,
} from '../../app/domain';

export const mockReceiptId = 'mock-receipt-redesign';
export const mockVerifiedProgress = 2;

const isoseoul = (date: Date, time: string) => {
  const day = new Date(date.getTime() + 9 * 3600000).toISOString().slice(0, 10);
  return new Date(`${day}T${time}:00+09:00`).toISOString();
};

export function mockReceiptDraft(imageUri?: string): ReceiptDraft {
  return {
    id: mockReceiptId,
    sample: true,
    imageUri,
    storeName: '메가MGC커피 OO역점',
    purchasedAt: isoseoul(new Date(), '08:42'),
    total: 4900,
    verified: false,
    items: [
      {
        menuName: '아이스 아메리카노 L',
        quantity: 1,
        unitPrice: 2000,
        caffeineMg: 200,
      },
      { menuName: '카페라떼 R', quantity: 1, unitPrice: 2900, caffeineMg: 75 },
    ],
  };
}

export function mockRewardsPurchases(now = new Date()): Purchase[] {
  const samples = [
    {
      cafeId: 'mock-map-mega',
      cafeName: '메가MGC커피',
      menuName: '아이스 아메리카노 L',
      time: '08:42',
      unitPrice: 2000,
      caffeineMg: 200,
    },
    {
      cafeId: 'mock-map-compose',
      cafeName: '컴포즈커피',
      menuName: '카페라떼 R',
      time: '14:10',
      unitPrice: 2500,
      caffeineMg: 75,
    },
  ];
  const today = Number(
    new Date(now.getTime() + 9 * 3600000).toISOString().slice(8, 10),
  );
  return Array.from({ length: Math.min(today, 10) }, (_, daysAgo) => {
    const date = new Date(now.getTime() - daysAgo * 86400000);
    return samples
      .filter((_, index) => daysAgo === 0 || (daysAgo + index) % 3 !== 0)
      .map(({ time, ...item }, index) => ({
        ...item,
        id: `mock-purchase-${daysAgo}-${index}`,
        quantity: 1,
        purchasedAt: isoseoul(date, time),
        total: item.unitPrice,
        verified: false,
        source: 'manual' as const,
      }));
  }).flat();
}

export function mockRewardsCoupons(now = Date.now()): Coupon[] {
  const expiry = (days: number) =>
    new Date(now + days * 86400000).toISOString().slice(0, 10);
  const coupons: Coupon[] = [
    {
      id: 'mock-coupon-receipt',
      title: '영수증 인증 쿠폰',
      type: 'FIXED',
      value: 1000,
      minSpend: 0,
      expiresAt: expiry(25),
      status: 'ACTIVE',
      code: '48210937552013',
    },
    {
      id: 'mock-coupon-latte',
      title: '단호박 라떼 출시 할인',
      type: 'PERCENT',
      value: 20,
      minSpend: 0,
      expiresAt: expiry(18),
      status: 'ACTIVE',
      cafeName: '메가MGC커피 OO역점',
      code: 'DEMO-0020',
    },
  ];
  if (useMockRewards.getState().purchased.length) {
    coupons.push({
      ...coupons[0],
      id: 'mock-coupon-new-receipt',
      code: '48210937552014',
      expiresAt: expiry(30),
    });
  }
  return coupons;
}

export type MockCalendarIntake = {
  id: string;
  menuName: string;
  consumedAt: string;
  quantity: number;
  totalCaffeineMg: number | null;
};

export function mockCalendarIntakes(
  year: number,
  month: number,
): MockCalendarIntake[] {
  const amounts = [
    0, 420, 180, 210, 150, 260, 0, 0, 450, 200, 160, 230, 190, 0, 0, 380, 150,
    210, 140, 240, 0, 90, 410, 175, 150, 200, 160, 0, 225,
  ];
  const today = new Date(Date.now() + 9 * 3600000).toISOString().slice(0, 10);
  const monthKey = `${year}-${String(month + 1).padStart(2, '0')}`;
  return amounts.flatMap((quantity, index) => {
    const id = `${monthKey}-${String(index + 1).padStart(2, '0')}`;
    if (!quantity || id > today) return [];
    return [
      {
        id,
        menuName: index % 2 ? '아이스 아메리카노 L' : '카페라떼 R',
        consumedAt: new Date(id + 'T14:00:00+09:00').toISOString(),
        quantity: quantity > 260 ? 2 : 1,
        totalCaffeineMg: quantity,
      },
    ];
  });
}

type RewardPreviewState = {
  purchased: Purchase[];
  saveReceipt: (items: PurchaseInput[]) => void;
};

export const useMockRewards = create<RewardPreviewState>(set => ({
  purchased: [],
  saveReceipt: items =>
    set(() => ({
      purchased: items.map((item, index) => ({
        ...item,
        total: item.quantity * item.unitPrice,
        verified: false,
        id: `mock-receipt-purchase-${index}`,
      })),
    })),
}));
