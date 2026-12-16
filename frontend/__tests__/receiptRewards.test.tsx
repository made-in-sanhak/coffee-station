import React from 'react';
import Renderer, { act } from 'react-test-renderer';
import { Text } from 'react-native';
import {
  defaultScheduler,
  notifyManager,
  QueryClient,
  QueryClientProvider,
} from '@tanstack/react-query';
import { api } from '../src/app/api';
import { mockReceiptDraft, mockRewardsCoupons, useMockRewards } from '../src/api/mocks/rewards';
import { useAuthStore } from '../src/store/authStore';
import { env } from '../src/utils/env';
import HomeScreen from '../src/screens/home/HomeScreen';
import CaffeineScreen from '../src/screens/purchase/CaffeineScreen';
import CalendarScreen from '../src/screens/purchase/CalendarScreen';
import ReceiptScreen from '../src/screens/receipt/ReceiptScreen';
import ReceiptReviewScreen from '../src/screens/receipt/ReceiptReviewScreen';
import CouponsScreen from '../src/screens/coupon/CouponsScreen';

jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useIsFocused: () => true,
}));
jest.mock('react-native-safe-area-context', () => ({
  SafeAreaView: require('react-native').View,
}));
jest.mock('../src/screens/events/TimeDealPromotion', () => () => null);

const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
const statistics = '/api/users/me/statistics';
const coupons = '/api/coupons';
const coupon = {
  id: '14', title: '영수증 인증 쿠폰', type: 'FIXED', value: 1000,
  minSpend: 0, expiresAt: '2099-12-31T14:59:59.000Z', code: '1234', status: 'ACTIVE',
};
const navigation = { navigate: jest.fn(), goBack: jest.fn(), addListener: jest.fn(() => jest.fn()) } as never;
const props = { navigation, route: {} as never };
const draft = { ...mockReceiptDraft(), id: 'scan', sample: false, scanned: true };
const mockMode = env.useMockApi;
let tree: Renderer.ReactTestRenderer;
const text = (screen: React.ElementType) => tree.root.findByType(screen)
  .findAllByType(Text).flatMap(node => node.props.children).join(' ');

function setSession(preview = false) {
  env.useMockApi = preview;
  useAuthStore.getState().setSession({
    accessToken: preview ? 'mock-access-token' : 'test-session',
    refreshToken: 'test-refresh',
    user: { id: 42, nickname: '화면 확인', profileImageUrl: null },
  });
}

async function render(preview = false) {
  setSession(preview);
  await act(async () => {
    tree = Renderer.create(
      <QueryClientProvider client={client}>
        <HomeScreen {...props} />
        <CalendarScreen {...props} />
        <ReceiptScreen {...props} />
        <ReceiptReviewScreen navigation={navigation} route={{ params: { draft: preview ? mockReceiptDraft() : draft } } as never} />
        <CouponsScreen {...props} />
      </QueryClientProvider>,
    );
  });
}

beforeEach(() => {
  notifyManager.setScheduler(callback => Promise.resolve().then(callback));
});
afterEach(async () => {
  await act(() => tree?.unmount());
  client.clear();
  notifyManager.setScheduler(defaultScheduler);
  useAuthStore.getState().logout();
  useMockRewards.setState({ purchased: [], issuedAt: null });
  env.useMockApi = mockMode;
  jest.useRealTimers();
  jest.restoreAllMocks();
});

test('통계와 쿠폰 목록이 각각 실패했다가 복구되면 다섯 화면에서 확인된 정보만 보여 준다', async () => {
  let failure = '';
  let hasCoupon = true;
  const get = jest.spyOn(api, 'get').mockImplementation(async path => {
    if (path === failure) throw new Error('조회 실패');
    if (path === statistics) return { receiptReward: { progress: 0, total: Number(hasCoupon), target: 1 } };
    if (path === coupons) return hasCoupon ? [coupon] : [];
    return [];
  });
  await render();
  expect(get.mock.calls.filter(([path]) => path === statistics)).toHaveLength(1);
  expect(get.mock.calls.filter(([path]) => path === coupons)).toHaveLength(1);
  expect(text(HomeScreen)).toContain('영수증 한 장이면');
  expect(text(ReceiptScreen)).toContain('영수증 한 장 인증하면 쿠폰 발급');
  expect(text(ReceiptReviewScreen)).toContain('저장 후 인증되면');
  expect(text(CouponsScreen)).toContain('사용 가능 1');
  expect(text(CalendarScreen)).toContain('쿠폰 1장 사용 가능');

  failure = statistics;
  await act(async () => { await client.invalidateQueries(); });
  expect(text(HomeScreen)).not.toContain('영수증 한 장이면');
  expect(text(ReceiptReviewScreen)).toContain('저장 후 인증되면');
  expect(text(ReceiptScreen)).toContain('쿠폰함 보기');
  expect(text(CalendarScreen)).not.toContain('영수증 한 장 더');
  expect(text(CouponsScreen)).toContain('영수증 인증 내역');
  expect(text(CouponsScreen)).toContain('사용 가능 1');

  failure = coupons;
  await act(async () => { await client.invalidateQueries(); });
  expect(text(ReceiptScreen)).toContain('영수증 한 장 인증하면 쿠폰 발급');
  expect(text(HomeScreen)).not.toContain('쿠폰 1장');
  expect(text(CalendarScreen)).toContain('사용 가능 쿠폰 확인 필요');
  expect(text(CouponsScreen)).not.toMatch(/사용 가능 [01]|영수증 인증 쿠폰|쿠폰이 없어요/);
  expect(text(CouponsScreen)).toContain('조회 실패');
  expect(tree.root.findAllByProps({ testID: 'coupon-redeem-14' })).toHaveLength(0);

  failure = '';
  hasCoupon = false;
  await act(async () => { await client.invalidateQueries(); });
  expect(text(CouponsScreen)).toContain('사용 가능 0');
  expect(text(CouponsScreen)).toContain('사용 가능한 쿠폰이 없어요');
  expect(text(HomeScreen)).toContain('쿠폰 0장');
  expect(text(HomeScreen)).not.toContain('벌써 0장');
  expect(text(ReceiptScreen)).toContain('영수증 한 장 인증하면 쿠폰 발급');
  expect(text(CalendarScreen)).toContain('쿠폰 0장 사용 가능');
});

test('미리보기 영수증을 한 번 저장하면 홈에도 쿠폰이 한 장 늘어난다', async () => {
  jest.useFakeTimers().setSystemTime(new Date('2026-12-13T15:01:00Z'));
  const get = jest.spyOn(api, 'get').mockResolvedValue([]);
  await render(true);
  expect(text(ReceiptScreen)).toContain('2026-12-14 08:42:17');
  expect(mockReceiptDraft().purchasedAt).toBe('2026-12-13T23:42:17.000Z');
  expect(text(ReceiptReviewScreen)).toContain('예시를 저장하면');
  expect(text(HomeScreen)).toContain('쿠폰 2장');
  expect(text(HomeScreen)).toContain('영수증 한 장이면');
  await act(() => useMockRewards.getState().saveReceipt([{
    cafeName: '테스트', menuName: '라떼', purchasedAt: '2026-12-14T03:30:00Z',
    unitPrice: 2000, quantity: 1, source: 'manual', caffeineMg: null,
  }]));
  expect(text(HomeScreen)).toContain('쿠폰 3장');
  expect(text(ReceiptReviewScreen)).not.toContain('예시를 저장하면');
  expect(text(ReceiptReviewScreen)).toContain('쿠폰은 한 번만');
  // 발급일(12/14)을 포함한 한국 날짜 기준 30일. 오전과 오후의 결과가 같다.
  for (const hour of ['00', '15']) {
    const at = Date.parse(`2026-12-14T${hour}:01:00+09:00`);
    const issued = mockRewardsCoupons(at).find(item => item.id === 'mock-coupon-new-receipt');
    expect(issued?.expiresAt).toBe('2027-01-12');
    expect(mockRewardsCoupons(at)[0].expiresAt).toBe('2027-01-08');
  }
  const tomorrow = Date.parse('2026-12-15T08:00:00+09:00');
  expect(mockRewardsCoupons(tomorrow).find(item => item.id === 'mock-coupon-new-receipt')?.expiresAt)
    .toBe('2027-01-12');
  expect(text(HomeScreen)).not.toContain('벌써 0장');
  expect(text(CouponsScreen)).toContain('사용 가능 3');
  expect(text(ReceiptScreen)).toContain('영수증 한 장 인증하면 쿠폰 발급');
  expect(get.mock.calls.some(([path]) => path === statistics || path === coupons)).toBe(false);
});

test('쿠폰함을 열어 두면 만료 시점에 바코드와 세 화면의 보유 수가 함께 바뀐다', async () => {
  jest.useFakeTimers().setSystemTime(new Date('2026-12-14T23:59:56+09:00'));
  const get = jest.spyOn(api, 'get').mockImplementation(async path => {
    if (path === coupons) return [{ ...coupon, type: 'PERCENT', value: 20, expiresAt: '2026-12-14T14:59:59Z' }];
    if (path === statistics) return { stamps: 2 };
    return [];
  });
  await render();
  expect(text(CouponsScreen)).toContain('오늘 만료');
  expect(text(HomeScreen)).toContain('쿠폰 1장');
  await act(() => { jest.advanceTimersByTime(2999); });
  expect(text(CouponsScreen)).toContain('사용 가능 1');
  await act(() => { jest.advanceTimersByTime(1); });
  expect(text(CouponsScreen)).toContain('사용 가능 0');
  expect(text(HomeScreen)).toContain('쿠폰 0장');
  expect(text(CalendarScreen)).toContain('쿠폰 0장 사용 가능');
  expect(tree.root.findAllByProps({ testID: 'coupon-redeem-14' })).toHaveLength(0);
  expect(get.mock.calls.filter(([path]) => path === coupons)).toHaveLength(1);
});

test('일별 기록 갱신에 실패하면 이전 잔여량과 삭제 버튼을 숨기고 재시도 후 복구한다', async () => {
  setSession();
  let total = 200;
  const get = jest.spyOn(api, 'get').mockImplementation(async path => {
    if (path !== '/api/caffeine/daily') return [];
    if (total < 0) throw new Error('섭취 기록을 불러오지 못했어요.');
    return {
      knownCaffeineMg: total, adultReferenceMg: 400,
      remainingCaffeineMg: 400 - total, overReferenceMg: 0, unknownCount: 0,
      items: [{ id: '7', source: 'manual', menuName: '아메리카노', quantity: 1,
        consumedAt: '2026-12-14T14:00:00+09:00', totalCaffeineMg: total }],
    };
  });
  const buttons = (label: string) => tree.root.findAll(
    node => node.props.accessibilityLabel === label && typeof node.props.onPress === 'function',
  );
  await act(async () => {
    tree = Renderer.create(
      <QueryClientProvider client={client}><CaffeineScreen {...props} /></QueryClientProvider>,
    );
  });
  expect(text(CaffeineScreen)).toMatch(/200\s*mg/);
  expect(buttons('아메리카노 기록 지우기').length).toBeGreaterThan(0);
  total = -1;
  await act(async () => { await client.invalidateQueries(); });
  expect(text(CaffeineScreen)).toContain('섭취 기록을 불러오지 못했어요.');
  expect(text(CaffeineScreen)).not.toMatch(/200\s*mg/);
  expect(buttons('아메리카노 기록 지우기')).toHaveLength(0);
  total = 150;
  await act(async () => { buttons('다시 시도')[0].props.onPress(); });
  expect(get.mock.calls.filter(([path]) => path === '/api/caffeine/daily')).toHaveLength(3);
  expect(text(CaffeineScreen)).toMatch(/250\s*mg/);
  expect(buttons('아메리카노 기록 지우기').length).toBeGreaterThan(0);
});
