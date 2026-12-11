import React from 'react';
import Renderer, { act } from 'react-test-renderer';
import { Text } from 'react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import OrderScreen from '../src/screens/order/OrderScreen';
import { useSessionStore } from '../src/store/sessionStore';

jest.mock('../src/app/native', () => ({
  native: {
    randomHex: jest.fn(async () => 'request-key'),
    secureSet: jest.fn(async () => undefined),
  },
}));

jest.mock('react-native-safe-area-context', () => ({
  SafeAreaView: require('react-native').View,
}));
jest.mock('../src/app/api', () => ({
  api: { post: jest.fn() },
  useResource: (path: string) => ({
    data:
      path === '/api/deals/deal'
        ? {
            id: 'deal',
            cafeId: 'cafe',
            cafeName: '카페',
            menuName: '커피',
            price: 2400,
            originalPrice: 3000,
            stock: 100,
            active: true,
            startsAt: '2020-01-01T00:00:00.000Z',
            endsAt: '2099-01-01T00:00:00.000Z',
          }
        : undefined,
    loading: false,
    error: null,
    reload: jest.fn(),
  }),
}));

test('checkout stops increasing quantity at the server limit even when the deal has more stock', async () => {
  jest.useFakeTimers();
  useSessionStore.setState({ user: null, accessToken: null });
  const client = new QueryClient();
  let tree!: Renderer.ReactTestRenderer;
  const props = {
    route: { params: { dealId: 'deal' } },
    navigation: { navigate: jest.fn(), replace: jest.fn(), goBack: jest.fn() },
  } as unknown as React.ComponentProps<typeof OrderScreen>;
  await act(() => {
    tree = Renderer.create(
      <QueryClientProvider client={client}>
        <OrderScreen {...props} />
      </QueryClientProvider>,
    );
  });
  try {
    const increase = () =>
      tree.root.findAll(
        node =>
          node.props.accessibilityLabel === '수량 늘리기' &&
          typeof node.props.onPress === 'function',
      )[0];
    for (let i = 0; i < 25; i++) await act(() => increase().props.onPress());
    expect(increase().props.disabled).toBe(true);
    expect(
      tree.root.findAllByType(Text).some(node => node.props.children === 20),
    ).toBe(true);
  } finally {
    await act(() => tree.unmount());
    client.clear();
    jest.useRealTimers();
  }
});

test('a failed quote refresh cannot authorize payment using a cached amount', async () => {
  const { api } = require('../src/app/api');
  const { useConfigStore } = require('../src/store/configStore');
  useConfigStore.setState({ backendUrl: 'http://127.0.0.1:8080' });
  useSessionStore.setState({
    user: { id: '1', nickname: '회원', profileImageUrl: null, role: 'USER' },
    accessToken: 'token',
  });
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  client.setQueryData(
    ['order-quote', 'http://127.0.0.1:8080', '1', 'deal', 1, undefined],
    {
      total: 2400,
      originalSubtotal: 3000,
      dealDiscount: 600,
      couponDiscount: 0,
    },
  );
  api.post.mockRejectedValue(new Error('금액 조회 실패'));
  let tree!: Renderer.ReactTestRenderer;
  await act(async () => {
    tree = Renderer.create(
      <QueryClientProvider client={client}>
        <OrderScreen
          route={{ params: { dealId: 'deal' } } as any}
          navigation={{ navigate: jest.fn(), replace: jest.fn() } as any}
        />
      </QueryClientProvider>,
    );
    await new Promise<void>(resolve => setTimeout(resolve, 30));
  });
  try {
  await act(() => tree.root.findAll(
    n => n.props.testID === 'checkout-consent-details' && typeof n.props.onPress === 'function',
  )[0].props.onPress());
    const check = (label: string) =>
      tree.root.findAll(
        n => n.props.label === label && typeof n.props.onPress === 'function',
      )[0];
    await act(() => {
      check('주문 내용을 확인했으며 결제에 동의합니다 (필수)').props.onPress();
      check('개인정보 제3자 제공 동의 — 카페 (필수)').props.onPress();
    });
    const pay = tree.root.findAll(
      n =>
        n.props.testID === 'checkout-pay' &&
        typeof n.props.onPress === 'function',
    )[0];
    expect(pay.props.disabled).toBe(true);
    await act(() => pay.props.onPress());
    expect(
      api.post.mock.calls.every(
        (call: unknown[]) => call[0] === '/api/orders/quote',
      ),
    ).toBe(true);
    expect(JSON.stringify(tree.toJSON())).toContain('금액 조회 실패');
  } finally {
    await act(() => tree.unmount());
    client.clear();
    api.post.mockReset();
  }
});

test('a rejected stale price refreshes the quote and requires both consents again', async () => {
  const { api } = require('../src/app/api');
  const { ApiError } = require('../src/api/client');
  const { native } = require('../src/app/native');
  useSessionStore.setState({
    user: {
      id: 'quote-buyer',
      nickname: '회원',
      profileImageUrl: null,
      role: 'USER',
    },
    accessToken: 'token',
  });
  let price = 2500,
    creates = 0;
  native.randomHex
    .mockResolvedValueOnce('quote-old-key')
    .mockResolvedValueOnce('quote-new-key');
  api.post.mockImplementation(async (path: string) => {
    if (path === '/api/orders/quote')
      return { total: price, paymentAvailable: true };
    if (path === '/api/orders') {
      if (++creates === 1) {
        price = 2900;
        throw new ApiError(
          409,
          '결제 금액이 변경됐습니다. 새 금액을 확인하고 다시 동의해 주세요.',
        );
      }
      return { id: 'new-order' };
    }
    throw new Error('provider not contacted by this test');
  });
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  const navigation = { navigate: jest.fn(), replace: jest.fn() };
  let tree!: Renderer.ReactTestRenderer;
  await act(async () => {
    tree = Renderer.create(
      <QueryClientProvider client={client}>
        <OrderScreen
          navigation={navigation as any}
          route={{ params: { dealId: 'deal' } } as any}
        />
      </QueryClientProvider>,
    );
    await new Promise<void>(r => setTimeout(r, 30));
  });
  const check = (label: string) =>
    tree.root.findAll(
      n => n.props.label === label && typeof n.props.onPress === 'function',
    )[0];
  const agree = () => {
    check('주문 내용을 확인했으며 결제에 동의합니다 (필수)').props.onPress();
    check('개인정보 제3자 제공 동의 — 카페 (필수)').props.onPress();
  };
  const pay = () =>
    tree.root.findAll(
      n =>
        n.props.testID === 'checkout-pay' &&
        typeof n.props.onPress === 'function',
    )[0];
  try {
  await act(() => tree.root.findAll(
    n => n.props.testID === 'checkout-consent-details' && typeof n.props.onPress === 'function',
  )[0].props.onPress());
    await act(() => agree());
    await act(async () => {
      await pay().props.onPress();
      await new Promise<void>(r => setTimeout(r, 30));
    });
    expect(creates).toBe(1);
    expect(
      check('주문 내용을 확인했으며 결제에 동의합니다 (필수)').props.checked,
    ).toBe(false);
    expect(check('개인정보 제3자 제공 동의 — 카페 (필수)').props.checked).toBe(
      false,
    );
    expect(pay().props.disabled).toBe(true);
    expect(pay().props.label).toContain('2,900');
    expect(navigation.replace).not.toHaveBeenCalled();
    await act(() => agree());
    await act(async () => pay().props.onPress());
    const created = api.post.mock.calls.filter(
      (call: any[]) => call[0] === '/api/orders',
    );
    expect(created[0][1]).toMatchObject({
      expectedTotal: 2500,
      idempotencyKey: 'quote-old-key',
    });
    expect(created[1][1]).toMatchObject({
      expectedTotal: 2900,
      idempotencyKey: 'quote-new-key',
    });
  } finally {
    await act(() => tree.unmount());
    client.clear();
    api.post.mockReset();
  }
});

test('uncertain create responses freeze the original checkout and displayed quote until the same order is recovered', async () => {
  const { api } = require('../src/app/api');
  const { native } = require('../src/app/native');
  const { useConfigStore } = require('../src/store/configStore');
  useConfigStore.setState({ backendUrl: 'http://127.0.0.1:8080' });
  useSessionStore.setState({
    user: {
      id: 'recovery-buyer',
      nickname: '회원',
      profileImageUrl: null,
      role: 'USER',
    },
    accessToken: 'token',
  });
  native.randomHex.mockReset().mockResolvedValue('recovery-key');
  api.post.mockReset();
  let rejectCreate!: (error: Error) => void;
  let creates = 0;
  api.post.mockImplementation(async (path: string) => {
    if (path === '/api/orders/quote')
      return {
        dealId: 'deal',
        quantity: 1,
        total: 2500,
        unitPrice: 2500,
        originalSubtotal: 3000,
        dealDiscount: 500,
        couponDiscount: 0,
        paymentAvailable: true,
      };
    if (path === '/api/orders') {
      if (++creates === 1)
        return new Promise((_resolve, reject) => {
          rejectCreate = reject;
        });
      return { id: 'original-order', quantity: 1, total: 2500 };
    }
    throw new Error('stop before opening provider');
  });
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  const navigation = { navigate: jest.fn(), replace: jest.fn() };
  let tree!: Renderer.ReactTestRenderer;
  await act(async () => {
    tree = Renderer.create(
      <QueryClientProvider client={client}>
        <OrderScreen
          navigation={navigation as any}
          route={{ params: { dealId: 'deal' } } as any}
        />
      </QueryClientProvider>,
    );
    await new Promise<void>(r => setTimeout(r, 30));
  });
  const button = (label: string) =>
    tree.root.findAll(
      n => n.props.label === label && typeof n.props.onPress === 'function',
    )[0];
  const increase = () =>
    tree.root.findAll(
      n =>
        n.props.accessibilityLabel === '수량 늘리기' &&
        typeof n.props.onPress === 'function',
    )[0];
  const note = () =>
    tree.root.findAll(
      n =>
        n.props.accessibilityLabel === '요청사항' &&
        typeof n.props.onChangeText === 'function',
    )[0];
  const pay = () =>
    tree.root.findAll(
      n =>
        n.props.testID === 'checkout-pay' &&
        typeof n.props.onPress === 'function',
    )[0];
  try {
  await act(() => tree.root.findAll(
    n => n.props.testID === 'checkout-consent-details' && typeof n.props.onPress === 'function',
  )[0].props.onPress());
    await act(() => {
      note().props.onChangeText('얼음 적게');
      button('20분 후').props.onPress();
      button('주문 내용을 확인했으며 결제에 동의합니다 (필수)').props.onPress();
      button('개인정보 제3자 제공 동의 — 카페 (필수)').props.onPress();
    });
    await act(async () => {
      pay().props.onPress();
      await Promise.resolve();
    });
    expect(increase().props.disabled).toBe(true);
    expect(note().props.editable).toBe(false);
    expect(button('30분 후').props.disabled).toBe(true);
    await act(async () => {
      rejectCreate(new Error('create response lost'));
      await Promise.resolve();
    });
    expect(increase().props.disabled).toBe(true);
    expect(pay().props.label).toContain('2,500');
    expect(pay().props.label).toContain('기존 주문');
    expect(JSON.stringify(tree.toJSON())).toContain('중복 주문을 막기 위해');
    await act(() => {
      increase().props.onPress();
      note().props.onChangeText('바뀐 요청');
      button('30분 후').props.onPress();
    });
    await act(() => {
      client.setQueryData(
        [
          'order-quote',
          'http://127.0.0.1:8080',
          'recovery-buyer',
          'deal',
          1,
          undefined,
        ],
        { total: 5000, unitPrice: 5000, paymentAvailable: true },
      );
    });
    expect(pay().props.label).toContain('2,500');
    expect(pay().props.label).not.toContain('5,000');
    expect(pay().props.disabled).toBe(false);
    const quoteCalls = api.post.mock.calls.filter(
      (call: any[]) => call[0] === '/api/orders/quote',
    );
    expect(quoteCalls).toHaveLength(1);
    await act(async () => pay().props.onPress());
    const requests = api.post.mock.calls.filter(
      (call: any[]) => call[0] === '/api/orders',
    );
    expect(requests).toHaveLength(2);
    expect(requests[0][1]).toMatchObject({
      quantity: 1,
      expectedTotal: 2500,
      pickupMinutes: 20,
      requestNote: '얼음 적게',
      idempotencyKey: 'recovery-key',
    });
    expect(requests[1][1]).toEqual(requests[0][1]);
    expect(api.post).toHaveBeenCalledWith('/api/orders/original-order/pay', {
      idempotencyKey: 'recovery-key-payment',
    });
  } finally {
    await act(() => tree.unmount());
    client.clear();
    api.post.mockReset();
  }
});
