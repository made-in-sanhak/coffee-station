import React from 'react';
import Renderer, { act } from 'react-test-renderer';
import { Text } from 'react-native';
import OwnerOrdersScreen from '../src/screens/owner/OwnerOrdersScreen';
import PaymentFailureScreen from '../src/screens/order/PaymentFailureScreen';
import { api } from '../src/app/api';
import { useSessionStore } from '../src/store/sessionStore';
let mockData: Record<string, unknown> = {};
const mockReload = jest.fn();
jest.mock('../src/app/api', () => ({
  api: { get: jest.fn(), post: jest.fn() },
  useResource: (p: string) => ({
    data: mockData[p],
    error: null,
    loading: false,
    reload: mockReload,
  }),
}));
jest.mock('../src/app/native', () => ({
  native: { randomHex: jest.fn(async () => 'retry-key'), secureSet: jest.fn() },
}));
jest.mock('react-native-safe-area-context', () => ({
  SafeAreaView: require('react-native').View,
}));
const nav = {
  navigate: jest.fn(),
  replace: jest.fn(),
  goBack: jest.fn(),
  popTo: jest.fn(),
};
const order = {
  id: 'one',
  dealId: 'deal',
  cafeId: 'cafe',
  cafeName: '카페',
  menuName: '커피',
  quantity: 1,
  total: 3000,
  status: 'PENDING_PAYMENT',
  createdAt: new Date().toISOString(),
};
const button = (tree: Renderer.ReactTestRenderer, label: string) =>
  tree.root.findAll(
    n => (n.props.label === label || n.props.accessibilityLabel === label || n.props.testID === label) &&
      typeof n.props.onPress === 'function',
  )[0];
beforeEach(() => {
  jest.clearAllMocks();
  mockData = {};
  useSessionStore.setState({
    user: { id: '1', nickname: '회원', role: 'USER', profileImageUrl: null },
    accessToken: 'token',
  });
});

test('a confirmed cancellation without a payment timestamp does not assume no charge occurred', async () => {
  mockData['/api/orders/one'] = { ...order, status: 'CANCELLED' };
  let tree!: Renderer.ReactTestRenderer;
  await act(() => {
    tree = Renderer.create(<PaymentFailureScreen navigation={nav as any}
      route={{ params: { orderId: 'one' } } as any} />);
  });
  try {
    const text = tree.root.findAllByType(Text).map(node => node.props.children).flat(Infinity).join(' ');
    expect(text).toContain('취소가 확인됐어요');
    expect(text).not.toContain('돈은 빠져나가지 않았어요');
  } finally {
    await act(() => tree.unmount());
  }
});

test('lost payment responses keep the original checkout payment key on retries', async () => {
  mockData['/api/orders/one'] = order;
  jest.mocked(api.get).mockResolvedValue(order);
  jest.mocked(api.post).mockRejectedValue(new Error('response lost'));
  let tree!: Renderer.ReactTestRenderer;
  await act(() => {
    tree = Renderer.create(
      <PaymentFailureScreen
        navigation={nav as any}
        route={
          {
            params: { orderId: 'one', paymentRequestKey: 'checkout-key' },
          } as any
        }
      />,
    );
  });
  try {
    expect(tree.root.findAllByType(Text)
      .map(node => node.props.children).flat(Infinity).join(' '))
      .not.toContain('돈은 빠져나가지 않았어요');
    await act(async () =>
      button(tree, 'payment-retry').props.onPress(),
    );
    await act(async () =>
      button(tree, 'payment-retry').props.onPress(),
    );
    expect(api.post).toHaveBeenCalledTimes(2);
    for (const call of jest.mocked(api.post).mock.calls) {
      expect(call).toEqual([
        '/api/orders/one/pay',
        { idempotencyKey: 'checkout-key-payment' },
      ]);
    }
  } finally {
    await act(() => tree.unmount());
  }
});
test('new owner orders exclude accepted orders and the making tab shows only accepted orders', async () => {
  mockData['/api/owner/orders'] = [
    { ...order, id: 'paid', menuName: '신규 커피', status: 'PAID' },
    { ...order, id: 'accepted', menuName: '제조 커피', status: 'ACCEPTED' },
  ];
  let tree!: Renderer.ReactTestRenderer;
  await act(() => {
    tree = Renderer.create(
      <OwnerOrdersScreen
        navigation={nav as any}
        route={{ params: { cafeId: 'cafe' } } as any}
      />,
    );
  });
  const text = () =>
    tree.root
      .findAllByType(Text)
      .map(n => n.props.children)
      .flat(Infinity)
      .join(' ');
  try {
    expect(text()).toContain('신규 커피');
    expect(text()).not.toContain('제조 커피');
    expect(text()).not.toContain('undefined건');
    await act(() => button(tree, '제조 중 1').props.onPress());
    expect(text()).toContain('제조 커피');
    expect(text()).not.toContain('신규 커피');
  } finally {
    await act(() => tree.unmount());
  }
});
test.each(['FAILED', 'CANCELLED'])(
  'a %s payment returns to checkout to review price and consent without creating an order',
  async status => {
    mockData['/api/orders/one'] = order;
    jest.mocked(api.get).mockResolvedValue({ ...order, status });
    let tree!: Renderer.ReactTestRenderer;
    await act(() => {
      tree = Renderer.create(
        <PaymentFailureScreen
          navigation={nav as any}
          route={{ params: { orderId: 'one' } } as any}
        />,
      );
    });
    try {
      await act(async () =>
        button(tree, 'payment-retry').props.onPress(),
      );
      expect(nav.replace).toHaveBeenCalledWith('Order', { dealId: 'deal' });
      expect(api.post).not.toHaveBeenCalled();
    } finally {
      await act(() => tree.unmount());
    }
  },
);
test('expired pending payment never opens or creates another payment', async () => {
  mockData['/api/orders/one'] = order;
  jest
    .mocked(api.get)
    .mockResolvedValue({ ...order, createdAt: '2024-01-01T00:00:00Z' });
  let tree!: Renderer.ReactTestRenderer;
  await act(() => {
    tree = Renderer.create(
      <PaymentFailureScreen
        navigation={nav as any}
        route={{ params: { orderId: 'one' } } as any}
      />,
    );
  });
  try {
    await act(async () =>
      button(tree, 'payment-retry').props.onPress(),
    );
    expect(api.post).not.toHaveBeenCalled();
    expect(nav.replace).not.toHaveBeenCalled();
    expect(JSON.stringify(tree.toJSON())).toContain(
      '결제 인증 시간이 지났습니다.',
    );
  } finally {
    await act(() => tree.unmount());
  }
});
test('rapid retry taps check the existing order only once and route an already paid order to completion', async () => {
  mockData['/api/orders/one'] = order;
  let resolve!: (v: any) => void;
  jest.mocked(api.get).mockReturnValue(
    new Promise(r => {
      resolve = r;
    }),
  );
  let tree!: Renderer.ReactTestRenderer;
  await act(() => {
    tree = Renderer.create(
      <PaymentFailureScreen
        navigation={nav as any}
        route={{ params: { orderId: 'one' } } as any}
      />,
    );
  });
  try {
    await act(() => {
      button(tree, 'payment-retry').props.onPress();
      button(tree, 'payment-retry').props.onPress();
    });
    expect(api.get).toHaveBeenCalledTimes(1);
    await act(async () => resolve({ ...order, status: 'PAID' }));
    expect(nav.replace).toHaveBeenCalledWith('OrderComplete', {
      orderId: 'one',
    });
    expect(api.post).not.toHaveBeenCalled();
  } finally {
    await act(() => tree.unmount());
  }
});

test('returning to checkout cancels the held pending order before opening a new order form', async () => {
  mockData['/api/orders/one'] = order;
  jest.mocked(api.get).mockResolvedValue(order);
  jest.mocked(api.post).mockResolvedValue({ ...order, status: 'CANCELLED' });
  let tree!: Renderer.ReactTestRenderer;
  await act(() => {
    tree = Renderer.create(
      <PaymentFailureScreen
        navigation={nav as any}
        route={{ params: { orderId: 'one' } } as any}
      />,
    );
  });
  try {
    await act(async () => button(tree, '주문서로 돌아가기').props.onPress());
    expect(api.post).toHaveBeenCalledWith('/api/orders/one/cancel');
    expect(nav.replace).toHaveBeenCalledWith('Order', { dealId: 'deal' });
  } finally {
    await act(() => tree.unmount());
  }
});

test('cancelled owner orders appear in cancellation history with refund status and cannot be marked complete', async () => {
  mockData['/api/owner/orders'] = [
    { ...order, status: 'CANCELLED', paidAt: new Date().toISOString() },
  ];
  let tree!: Renderer.ReactTestRenderer;
  await act(() => {
    tree = Renderer.create(
      <OwnerOrdersScreen
        navigation={nav as any}
        route={{ params: { cafeId: 'cafe' } } as any}
      />,
    );
  });
  try {
    await act(() => button(tree, '취소').props.onPress());
    const text = tree.root
      .findAllByType(Text)
      .map(n => n.props.children)
      .flat(Infinity)
      .join(' ');
    expect(text).toContain('취소됨');
    expect(text).toContain('환불 완료');
    expect(button(tree, '픽업 완료')).toBeUndefined();
  } finally {
    await act(() => tree.unmount());
  }
});
