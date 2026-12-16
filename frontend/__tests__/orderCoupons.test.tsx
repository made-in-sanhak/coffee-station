import React from 'react';
import Renderer, { act } from 'react-test-renderer';
import { Text } from 'react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import OrderScreen from '../src/screens/order/OrderScreen';
import { couponUnavailableReason } from '../src/screens/order/orderFlow';
import { useSessionStore } from '../src/store/sessionStore';
import type { Coupon } from '../src/app/domain';

const mockCoupons: Coupon[] = [];
jest.mock('../src/app/native', () => ({
  native: {
    randomHex: jest.fn(async () => 'coupon-order-key'),
    secureSet: jest.fn(async () => undefined),
  },
}));
jest.mock('react-native-safe-area-context', () => ({
  SafeAreaView: require('react-native').View,
}));
jest.mock('../src/app/api', () => ({
  api: { post: jest.fn() },
  useResource: (path: string, _query: unknown, enabled = true) => ({
    data: !enabled ? undefined
      : path === '/api/cafes/101'
        ? { id: '101', name: '주문 매장', menus: [{ id: '2', name: '아메리카노', temperature: 'HOT', size: 'Regular', price: 3000 }] }
        : path === '/api/coupons' ? mockCoupons : undefined,
    loading: false,
    error: null,
    reload: jest.fn(),
  }),
}));

const future = '2099-01-01T00:00:00.000Z';
const coupon = (patch: Partial<Coupon> & { id: string; title: string }): Coupon => ({
  type: 'FIXED', value: 1000, minSpend: 0, expiresAt: future, status: 'ACTIVE', ...patch,
});

function text(tree: Renderer.ReactTestRenderer) {
  return tree.root.findAllByType(Text).map(n => n.props.children).flat(Infinity)
    .filter(v => typeof v === 'string').join(' ');
}
const option = (tree: Renderer.ReactTestRenderer, label: string) =>
  tree.root.findAll(n => n.props.accessibilityRole === 'radio' && n.props.accessibilityLabel === label &&
    typeof n.props.onPress === 'function')[0];

test('쿠폰은 상태·매장·최소 금액이 맞을 때만 고를 수 있다', () => {
  const now = Date.parse('2026-12-16T00:00:00Z');
  const base = coupon({ id: '1', title: '쿠폰' });
  expect(couponUnavailableReason(base, '101', 3000, now)).toBeNull();
  expect(couponUnavailableReason({ ...base, reserved: true }, '101', 3000, now)).toBe('다른 주문에 적용 중');
  expect(couponUnavailableReason({ ...base, cafeId: '102' }, '101', 3000, now)).toBe('이 매장에서는 쓸 수 없어요');
  expect(couponUnavailableReason({ ...base, minSpend: 5000 }, '101', 3000, now)).toBe('5,000원 이상 주문 시');
  expect(couponUnavailableReason({ ...base, type: 'FREE_ITEM' }, '101', 3000, now)).toBe('매장에서만 쓸 수 있어요');
  expect(couponUnavailableReason({ ...base, expiresAt: '2026-12-15T00:00:00Z' }, '101', 3000, now)).toBe('사용할 수 없는 쿠폰');
  expect(couponUnavailableReason({ ...base, status: 'USED' }, '101', 3000, now)).toBe('사용할 수 없는 쿠폰');
});

test('일반 주문서에서 쿠폰을 골라 견적과 주문에 같은 쿠폰을 보낸다', async () => {
  const { api } = require('../src/app/api');
  const session = useSessionStore.getState();
  useSessionStore.setState({
    user: { id: '7', nickname: '회원', profileImageUrl: null, role: 'USER' },
    accessToken: 'token',
  });
  mockCoupons.splice(0, mockCoupons.length,
    coupon({ id: '11', title: '영수증 인증 쿠폰' }),
    coupon({ id: '12', title: '결제 중인 쿠폰', reserved: true }),
    coupon({ id: '13', title: '다른 매장 쿠폰', cafeId: '999' }),
  );
  api.post.mockImplementation(async (path: string, body: { couponId?: string }) => {
    if (path === '/api/orders/quote')
      return body.couponId
        ? { dealId: null, unitPrice: 3000, total: 2000, couponDiscount: 1000, couponId: body.couponId, paymentAvailable: true }
        : { dealId: null, unitPrice: 3000, total: 3000, paymentAvailable: true };
    if (path === '/api/orders') return { id: 'order-9' };
    throw new Error('결제창은 이 테스트에서 열지 않아요.');
  });
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const navigation = { navigate: jest.fn(), replace: jest.fn() };
  let tree!: Renderer.ReactTestRenderer;
  await act(async () => {
    tree = Renderer.create(
      <QueryClientProvider client={client}>
        <OrderScreen navigation={navigation as never}
          route={{ params: { cafeId: '101', menuId: '2', quantity: 1 } } as never} />
      </QueryClientProvider>,
    );
    await new Promise<void>(r => setTimeout(r, 30));
  });
  try {
    expect(api.post).toHaveBeenLastCalledWith('/api/orders/quote', { cafeId: '101', menuId: '2', quantity: 1 });
    expect(option(tree, '쿠폰 사용 안 함').props.accessibilityState.checked).toBe(true);
    expect(option(tree, '결제 중인 쿠폰').props.disabled).toBe(true);
    expect(option(tree, '다른 매장 쿠폰').props.disabled).toBe(true);
    expect(text(tree)).toContain('다른 주문에 적용 중');

    await act(async () => {
      option(tree, '영수증 인증 쿠폰').props.onPress();
      await new Promise<void>(r => setTimeout(r, 30));
    });
    expect(api.post).toHaveBeenLastCalledWith('/api/orders/quote', { cafeId: '101', menuId: '2', quantity: 1, couponId: '11' });
    expect(option(tree, '영수증 인증 쿠폰').props.accessibilityState.checked).toBe(true);
    expect(text(tree)).toContain('쿠폰 할인');

    await act(() => tree.root.findAll(
      n => n.props.testID === 'checkout-consent-details' && typeof n.props.onPress === 'function',
    )[0].props.onPress());
    const check = (label: string) =>
      tree.root.findAll(n => n.props.label === label && typeof n.props.onPress === 'function')[0];
    await act(() => {
      check('주문 내용을 확인했으며 결제에 동의합니다 (필수)').props.onPress();
      check('개인정보 제3자 제공 동의 — 주문 매장 (필수)').props.onPress();
    });
    await act(async () => {
      await tree.root.findAll(n => n.props.testID === 'checkout-pay' && typeof n.props.onPress === 'function')[0]
        .props.onPress();
      await new Promise<void>(r => setTimeout(r, 30));
    });
    const create = api.post.mock.calls.find((call: unknown[]) => call[0] === '/api/orders');
    expect(create[1]).toMatchObject({ cafeId: '101', menuId: '2', quantity: 1, expectedTotal: 2000, couponId: '11' });
  } finally {
    await act(() => tree.unmount());
    client.clear();
    api.post.mockReset();
    useSessionStore.setState(session);
  }
});

test('쿠폰 최소 금액을 넘지 못하면 고를 수 없고 견적에도 보내지 않는다', async () => {
  const { api } = require('../src/app/api');
  const session = useSessionStore.getState();
  useSessionStore.setState({
    user: { id: '7', nickname: '회원', profileImageUrl: null, role: 'USER' },
    accessToken: 'token',
  });
  mockCoupons.splice(0, mockCoupons.length, coupon({ id: '21', title: '큰 주문 쿠폰', minSpend: 5000 }));
  api.post.mockResolvedValue({ dealId: null, unitPrice: 3000, total: 3000, paymentAvailable: true });
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  let tree!: Renderer.ReactTestRenderer;
  await act(async () => {
    tree = Renderer.create(
      <QueryClientProvider client={client}>
        <OrderScreen navigation={{ navigate: jest.fn(), replace: jest.fn() } as never}
          route={{ params: { cafeId: '101', menuId: '2', quantity: 1 } } as never} />
      </QueryClientProvider>,
    );
    await new Promise<void>(r => setTimeout(r, 30));
  });
  try {
    expect(option(tree, '큰 주문 쿠폰').props.disabled).toBe(true);
    await act(async () => {
      option(tree, '큰 주문 쿠폰').props.onPress();
      await new Promise<void>(r => setTimeout(r, 30));
    });
    expect(api.post.mock.calls.every((call: [string, object]) => !('couponId' in call[1]))).toBe(true);
    expect(text(tree)).toContain('5,000원 이상 주문 시');
  } finally {
    await act(() => tree.unmount());
    client.clear();
    api.post.mockReset();
    useSessionStore.setState(session);
  }
});
