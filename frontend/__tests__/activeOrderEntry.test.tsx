import React from 'react';
import Renderer, { act } from 'react-test-renderer';
import { Text } from 'react-native';
import type { Order, OrderStatus } from '../src/app/domain';
import { native } from '../src/app/native';
import { ActiveOrderEntry } from '../src/screens/order/ActiveOrderEntry';
import { useSessionStore } from '../src/store/sessionStore';

const mockReload = jest.fn();
let mockData: Record<string, unknown> = {};
jest.mock('../src/app/api', () => ({
  api: { get: jest.fn(), post: jest.fn() },
  useResource: (path: string, _query: unknown, enabled = true) => ({
    data: enabled ? mockData[path] : undefined,
    loading: false,
    error: null,
    reload: mockReload,
  }),
}));
jest.mock('../src/app/native', () => ({
  native: {
    secureGet: jest.fn(async () => null),
    secureSet: jest.fn(async () => undefined),
  },
}));

const order: Order = {
  id: 'order-1',
  dealId: 'deal-1',
  quantity: 1,
  unitPrice: 3000,
  subtotal: 3000,
  discount: 0,
  total: 3000,
  cafeId: 'cafe-1',
  cafeName: '행신 카페',
  menuName: '아이스 아메리카노',
  status: 'PENDING_PAYMENT',
  createdAt: '2026-12-15T01:00:00Z',
  pickupCode: 'A-7',
};
let onFocus: (() => void) | undefined;
const navigation = {
  navigate: jest.fn(),
  isFocused: () => true,
  addListener: jest.fn((event: string, callback: () => void) => {
    if (event === 'focus') onFocus = callback;
    return jest.fn();
  }),
};
const text = (tree: Renderer.ReactTestRenderer) =>
  tree.root.findAllByType(Text).map(node => node.props.children).flat().join(' ');

async function render() {
  let tree!: Renderer.ReactTestRenderer;
  await act(async () => {
    tree = Renderer.create(<ActiveOrderEntry navigation={navigation as never} />);
  });
  return tree;
}

beforeEach(() => {
  jest.clearAllMocks();
  onFocus = undefined;
  mockData = { '/api/orders/order-1': { ...order } };
  useSessionStore.setState({
    user: { id: 'buyer-1', nickname: '손님', role: 'USER', profileImageUrl: null },
  });
  jest.mocked(native.secureGet).mockResolvedValue('order-1');
});
afterEach(() => {
  useSessionStore.setState({ user: null, accessToken: null, refreshToken: null });
});

test.each([
  ['PENDING_PAYMENT', '결제 결과를 확인하고 있어요', 'PaymentPending'],
  ['PAID', '매장이 주문을 확인하고 있어요', 'OrderComplete'],
  ['ACCEPTED', '음료를 준비하고 있어요', 'OrderComplete'],
  ['READY', '픽업 준비가 끝났어요', 'OrderComplete'],
] as const)('%s 주문은 홈에서 다시 열 수 있다', async (status, label, screen) => {
  mockData['/api/orders/order-1'] = { ...order, status };
  const tree = await render();
  expect(native.secureGet).toHaveBeenCalledWith('coffee.last-order.buyer-1');
  expect(text(tree)).toContain(label);
  expect(text(tree)).toContain('행신 카페 · 아이스 아메리카노');
  await act(() => tree.root.findByProps({ testID: 'home-active-order' }).props.onPress());
  expect(navigation.navigate).toHaveBeenCalledWith(screen, { orderId: 'order-1' });
  await act(() => tree.unmount());
});

test.each(['CANCELLED', 'FAILED', 'PICKED_UP'] as OrderStatus[])(
  '끝난 주문(%s)은 홈에 보이지 않는다',
  async status => {
    mockData['/api/orders/order-1'] = { ...order, status };
    const tree = await render();
    expect(tree.toJSON()).toBeNull();
    await act(() => tree.unmount());
  },
);

test('저장된 주문이 없거나 다른 주문의 응답이면 보이지 않는다', async () => {
  jest.mocked(native.secureGet).mockResolvedValue(null);
  let tree = await render();
  expect(tree.toJSON()).toBeNull();
  await act(() => tree.unmount());
  jest.mocked(native.secureGet).mockResolvedValue('order-1');
  mockData['/api/orders/order-1'] = { ...order, id: 'other' };
  tree = await render();
  expect(tree.toJSON()).toBeNull();
  await act(() => tree.unmount());
});

test('홈에 다시 돌아오면 마지막 주문과 상태를 새로 읽는다', async () => {
  const tree = await render();
  expect(mockReload).not.toHaveBeenCalled();
  expect(native.secureGet).toHaveBeenCalledTimes(1);
  mockData['/api/orders/order-1'] = { ...order, status: 'READY' };
  await act(async () => {
    onFocus?.();
  });
  expect(native.secureGet).toHaveBeenCalledTimes(2);
  expect(mockReload).toHaveBeenCalledTimes(1);
  expect(text(tree)).toContain('픽업 준비가 끝났어요');
  await act(() => tree.unmount());
});

test('로그인하지 않은 사용자는 저장된 주문을 읽지 않는다', async () => {
  useSessionStore.setState({ user: null });
  const tree = await render();
  expect(native.secureGet).not.toHaveBeenCalled();
  expect(tree.toJSON()).toBeNull();
  await act(() => tree.unmount());
});
