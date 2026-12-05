import type { CaffeineDay, IntakeInput } from '../caffeine';
import { create } from 'zustand';

export const sampleCaffeineOrder = { orderId: 'sample-caffeine-order', menuName: '아이스 아메리카노', quantity: 2, perCupMg: 200 };
export const latteSizes = [{ label: '레귤러', caffeineMg: 75 }, { label: '라지', caffeineMg: 120 }];
export const sampleCaffeineItems = (date: string): CaffeineDay['items'] => [
  { id: 'sample-bottle', source: 'manual', menuName: '병커피', quantity: 1, consumedAt: `${date}T08:20:00+09:00`, totalCaffeineMg: 150 },
  { id: 'sample-latte', source: 'naturalLanguage', menuName: '카페라떼 R', quantity: 1, consumedAt: `${date}T09:10:00+09:00`, totalCaffeineMg: 75 },
  { id: 'sample-energy', source: 'naturalLanguage', menuName: '에너지드링크', quantity: 1, consumedAt: `${date}T12:30:00+09:00`, totalCaffeineMg: null },
];

export function previewCaffeineSample(input: string, date: string) {
  const items: IntakeInput[] = [];
  if (/라[떼테]/.test(input)) items.push({
    source: 'naturalLanguage', menuName: '카페라떼', quantity: 1, consumedAt: `${date}T09:10:00+09:00`,
  });
  if (/에너지/.test(input)) items.push({
    source: 'naturalLanguage', menuName: '에너지드링크', quantity: 1, consumedAt: `${date}T12:30:00+09:00`,
  });
  return { items, unresolved: items.length ? [] : ['시연 모드에서는 카페라떼와 에너지드링크를 말로 입력할 수 있어요. 다른 음료는 직접 입력해 주세요.'] };
}

export function summarizeCaffeineSample(date: string, items: CaffeineDay['items']): CaffeineDay {
  const knownCaffeineMg = items.reduce((sum, item) => sum + (item.totalCaffeineMg ?? 0), 0);
  const adultReferenceMg = 400;
  return {
    date, items, knownCaffeineMg, adultReferenceMg,
    remainingCaffeineMg: Math.max(0, adultReferenceMg - knownCaffeineMg),
    overReferenceMg: Math.max(0, knownCaffeineMg - adultReferenceMg),
    unknownCount: items.filter(item => item.totalCaffeineMg === null).length,
  };
}

type MockIntakes = {
  items: CaffeineDay['items'];
  orders: Record<string, CaffeineDay['items'][number]>;
  record: (key: string, items: IntakeInput[], orderId?: string) => void;
  removeOrder: (orderId: string) => void;
};
export const useMockCaffeine = create<MockIntakes>(set => ({
  items: [],
  orders: {},
  record: (key, inputs, orderId) => set(previous => {
    if (previous.items.some(item => item.id === `${key}-0`) || (orderId && previous.orders[orderId])) return previous;
    const added = inputs.map((input, index) => ({
      ...input,
      id: `${key}-${index}`,
      totalCaffeineMg: input.labelCaffeineMg == null ? null : input.labelCaffeineMg * input.quantity,
    }));
    return {
      items: [...previous.items, ...added],
      orders: orderId && added[0] ? { ...previous.orders, [orderId]: added[0] } : previous.orders,
    };
  }),
  removeOrder: orderId => set(previous => {
    const record = previous.orders[orderId];
    if (!record) return previous;
    const orders = { ...previous.orders };
    delete orders[orderId];
    return { orders, items: previous.items.filter(item => item.id !== record.id) };
  }),
}));
