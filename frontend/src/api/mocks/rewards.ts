import { create } from 'zustand';
import type {
  Coupon,
  Purchase,
  PurchaseInput,
  ReceiptDraft,
} from '../../app/domain';

export const mockReceiptId = 'mock-receipt-redesign';
export const mockVerifiedProgress = 2;

const seoulDay = (date: Date) =>
  new Date(date.getTime() + 9 * 3600000).toISOString().slice(0, 10);
const isoseoul = (date: Date, time: string) =>
  new Date(`${seoulDay(date)}T${time}:00+09:00`).toISOString();

// 촬영 예시, 썸네일과 확인 양식이 같은 결제 일시를 사용한다.
export const sampleReceiptTime = (date = new Date()) =>
  `${seoulDay(date)} 08:42:17`;

export function mockReceiptDraft(imageUri?: string): ReceiptDraft {
  return {
    id: mockReceiptId,
    sample: true,
    imageUri,
    storeName: '메가MGC커피 OO역점',
    purchasedAt: new Date(sampleReceiptTime().replace(' ', 'T') + '+09:00').toISOString(),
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
    seoulDay(new Date(now + days * 86400000));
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
  const { purchased, issuedAt } = useMockRewards.getState();
  if (purchased.length) {
    coupons.push({
      ...coupons[0],
      id: 'mock-coupon-new-receipt',
      code: '48210937552014',
      // 서버와 같이 발급일을 1일째로 센다.
      expiresAt: seoulDay(new Date((issuedAt ?? now) + 29 * 86400000)),
    });
  }
  return coupons;
}

type RewardPreviewState = {
  purchased: Purchase[];
  issuedAt: number | null;
  saveReceipt: (items: PurchaseInput[]) => void;
};

export const useMockRewards = create<RewardPreviewState>(set => ({
  purchased: [],
  issuedAt: null,
  saveReceipt: items =>
    set(previous => ({
      issuedAt: previous.purchased.length ? previous.issuedAt : Date.now(),
      purchased: items.map((item, index) => ({
        ...item,
        total: item.quantity * item.unitPrice,
        verified: false,
        id: `mock-receipt-purchase-${index}`,
      })),
    })),
}));
