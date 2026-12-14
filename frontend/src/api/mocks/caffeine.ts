import type { CaffeineDay, IntakeInput } from '../caffeine';
import { create } from 'zustand';
import { koreanLocalDateTime } from '../../screens/purchase/caffeineDraft';

type MockIntakes = {
  items: CaffeineDay['items'];
  orders: Record<string, CaffeineDay['items'][number]>;
  // 시연 중 지운 기록 ID. 예시 기록은 날짜마다 다시 만들어지므로 따로 기억한다.
  removed: string[];
  record: (key: string, items: IntakeInput[], orderId?: string) => void;
  removeOrder: (orderId: string) => void;
  remove: (id: string) => void;
};
export const useMockCaffeine = create<MockIntakes>(set => ({
  items: [],
  orders: {},
  removed: [],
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
  remove: id => set(previous => ({
    items: previous.items.filter(item => item.id !== id),
    orders: Object.fromEntries(Object.entries(previous.orders).filter(([, item]) => item.id !== id)),
    removed: previous.removed.includes(id) ? previous.removed : [...previous.removed, id],
  })),
}));

export const sampleCaffeineOrder = { orderId: 'sample-caffeine-order', menuName: '아이스 아메리카노', quantity: 2, cafeName: '카페 온도 OO점', perCupMg: 200 };
export const latteSizes = [{ label: '레귤러', short: 'R', caffeineMg: 75 }, { label: '라지', short: 'L', caffeineMg: 120 }];

// 월 달력, 날짜별 내역과 메뉴의 예상 섭취량이 같은 예시 기록을 사용한다.
const previousAmounts = [
  0, 420, 180, 210, 150, 260, 0, 0, 450, 200, 160, 230, 190, 0, 0, 380, 150,
  210, 140, 240, 0, 90, 410, 175, 150, 200, 160, 0, 225,
];

export function sampleCaffeineItems(
  date: string,
  removed = useMockCaffeine.getState().removed,
  today = koreanLocalDateTime().slice(0, 10),
): CaffeineDay['items'] {
  if (date > today) return [];
  if (date < today) {
    const index = Number(date.slice(8)) - 1;
    const amount = previousAmounts[index];
    const id = 'mock-calendar-' + date;
    if (!amount || removed.includes(id)) return [];
    return [{
      id,
      source: 'manual',
      menuName: index % 2 ? '아이스 아메리카노 L' : '카페라떼 R',
      consumedAt: date + 'T14:00:00+09:00',
      quantity: amount > 260 ? 2 : 1,
      totalCaffeineMg: amount,
    }];
  }
  const items: CaffeineDay['items'] = [
    { id: `sample-bottle-${date}`, source: 'manual', menuName: '병커피', quantity: 1, consumedAt: `${date}T08:20:00+09:00`, totalCaffeineMg: 150 },
    { id: `sample-latte-${date}`, source: 'naturalLanguage', menuName: '카페라떼 R', quantity: 1, consumedAt: `${date}T09:10:00+09:00`, totalCaffeineMg: 75 },
    { id: `sample-energy-${date}`, source: 'naturalLanguage', menuName: '에너지드링크', quantity: 1, consumedAt: `${date}T12:30:00+09:00`, totalCaffeineMg: null },
  ];
  return items.filter(item => !removed.includes(item.id));
}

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
