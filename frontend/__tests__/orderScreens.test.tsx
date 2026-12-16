import React from 'react';
import Renderer, { act } from 'react-test-renderer';
import { Linking, Modal, Text } from 'react-native';
import type { Cafe, Deal, Event, Order } from '../src/app/domain';
import { BUSY_DELAY_MS } from '../src/components/common/useDelayedBusy';
import PaymentPendingScreen from '../src/screens/order/PaymentPendingScreen';
import OrderCompleteScreen from '../src/screens/order/OrderCompleteScreen';
import PaymentFailureScreen from '../src/screens/order/PaymentFailureScreen';
import OrderHistoryScreen from '../src/screens/order/OrderHistoryScreen';
import OwnerScreen from '../src/screens/owner/OwnerScreen';
import OwnerMenusScreen from '../src/screens/owner/OwnerMenusScreen';
import { api } from '../src/app/api';
import { ApiError, getApiBaseUrl } from '../src/api/client';
import EventsScreen from '../src/screens/events/EventsScreen';
import { native } from '../src/app/native';
import OrderScreen from '../src/screens/order/OrderScreen';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useSessionStore } from '../src/store/sessionStore';
import { useAuthStore } from '../src/store/authStore';
import { mockPreviewResponse } from '../src/api/mocks/preview';
import { env } from '../src/utils/env';

const mockReload = jest.fn();
let mockData: Record<string, unknown> = {};
let mockError: string | null = null;
let mockLoadingDeal = false;
jest.mock('../src/app/api', () => ({
  api: { get: jest.fn(), post: jest.fn(), patch: jest.fn() },
  useResource: (path: string) => ({
    data: mockData[path],
    loading: mockLoadingDeal && path.startsWith('/api/deals/'),
    error: mockError,
    reload: mockReload,
  }),
}));
jest.mock('../src/app/native', () => ({
  native: {
    secureGet: jest.fn(async () => null),
    secureSet: jest.fn(async () => undefined),
  },
}));
jest.mock('react-native-safe-area-context', () => ({
  SafeAreaView: require('react-native').View,
}));

const order: Order = {
  id: 'order-1',
  dealId: 'deal-1',
  quantity: 1,
  unitPrice: 9200,
  subtotal: 9200,
  discount: 1000,
  total: 8200,
  cafeId: 'cafe-1',
  cafeName: '실제 카페',
  menuName: '브런치 세트',
  status: 'PENDING_PAYMENT',
  createdAt: '2026-11-04T01:00:00Z',
  pickupCode: 'A-1',
};
const navigation = {
  canGoBack: jest.fn(() => true),
  addListener: jest.fn(() => jest.fn()),
  navigate: jest.fn(),
  replace: jest.fn(),
  goBack: jest.fn(),
  popTo: jest.fn(),
  reset: jest.fn(),
};
function renderedText(tree: Renderer.ReactTestRenderer) {
  return tree.root
    .findAllByType(Text)
    .map(n => n.props.children)
    .flat(Infinity)
    .filter(v => typeof v === 'string')
    .join(' ');
}
beforeEach(() => {
  jest.useFakeTimers();
  mockData = { '/api/orders/order-1': { ...order } };
  mockError = null;
  mockLoadingDeal = false;
  jest.clearAllMocks();
  jest.spyOn(Linking, 'openURL').mockResolvedValue(undefined);
});
afterEach(() => {
  jest.useRealTimers();
  jest.restoreAllMocks();
});

test('결제 대기 화면이 결제창을 열고 실행 실패 후 같은 주소로 다시 열 수 있다', async () => {
  const paymentUrl = 'https://online-payment.kakaopay.com/pay/mobile/token';
  jest.mocked(Linking.openURL).mockRejectedValueOnce(new Error('실행 실패'));
  let tree!: Renderer.ReactTestRenderer;
  const props = { navigation, route: { params: { orderId: order.id, paymentUrl } } };
  await act(async () => {
    tree = Renderer.create(<PaymentPendingScreen {...(props as any)} />);
  });
  try {
    expect(Linking.openURL).toHaveBeenCalledWith(paymentUrl);
    expect(renderedText(tree)).toContain('카카오페이 결제창을 열지 못했습니다.');
    await act(async () => {
      await tree.root.findAll(node => node.props.label === '카카오톡 다시 열기' &&
        typeof node.props.onPress === 'function')[0].props.onPress();
    });
    expect(Linking.openURL).toHaveBeenCalledTimes(2);
    expect(navigation.replace).not.toHaveBeenCalled();
  } finally {
    await act(() => tree.unmount());
  }
});

test('결제 대기 화면은 화면이 보일 때 결제창을 한 번만 연다', async () => {
  let focused = false;
  let focus!: () => void;
  const nav = {
    ...navigation,
    isFocused: () => focused,
    addListener: jest.fn((_event: string, callback: () => void) => {
      focus = callback;
      return jest.fn();
    }),
  };
  const paymentUrl = 'https://online-payment.kakaopay.com/pay/mobile/token';
  let tree!: Renderer.ReactTestRenderer;
  await act(() => {
    tree = Renderer.create(<PaymentPendingScreen {...({
      navigation: nav, route: { params: { orderId: order.id, paymentUrl } },
    } as any)} />);
  });
  try {
    expect(Linking.openURL).not.toHaveBeenCalled();
    await act(() => { focused = true; focus(); focus(); });
    expect(Linking.openURL).toHaveBeenCalledTimes(1);
    expect(Linking.openURL).toHaveBeenCalledWith(paymentUrl);
  } finally {
    await act(() => tree.unmount());
  }
});

test('a provider return URL only reloads server status and never approves payment locally', async () => {
  let callback: ((event: { url: string }) => void) | undefined;
  jest
    .spyOn(Linking, 'addEventListener')
    .mockImplementation((_type, handler) => {
      callback = handler;
      return { remove: jest.fn() };
    });
  let tree: Renderer.ReactTestRenderer;
  const props = {
    navigation,
    route: {
      params: {
        orderId: 'order-1',
        paymentUrl: 'https://online-payment.kakaopay.com/pay/mobile/token',
      },
    },
  } as unknown as React.ComponentProps<typeof PaymentPendingScreen>;
  await act(() => {
    tree = Renderer.create(<PaymentPendingScreen {...props} />);
  });
  await act(() =>
    callback?.({
      url: 'coffeestation://payment-return?orderId=other&status=success',
    }),
  );
  expect(mockReload).not.toHaveBeenCalled();
  await act(() =>
    callback?.({
      url: 'coffeestation://payment-return?orderId=order-1&status=success',
    }),
  );
  expect(mockReload).toHaveBeenCalled();
  expect(navigation.replace).not.toHaveBeenCalled();
  mockData['/api/orders/order-1'] = { ...order, status: 'PAID' };
  await act(() => tree!.update(<PaymentPendingScreen {...props} />));
  expect(navigation.replace).toHaveBeenCalledWith('OrderComplete', {
    orderId: 'order-1',
  });
  await act(() => tree!.unmount());
});
test('시연 결제는 다른 화면을 덮지 않고 재진입 시 서버 확인 결과만 한 번 보여 준다', async () => {
  let focused = false;
  let onFocus: (() => void) | undefined;
  const unsubscribe = jest.fn();
  const props = {
    navigation: {
      ...navigation,
      isFocused: () => focused,
      addListener: (event: string, callback: () => void) => {
        if (event === 'focus') onFocus = callback;
        return unsubscribe;
      },
    },
    route: { params: { orderId: 'order-1', paymentUrl: 'coffeestation://payment-return?orderId=order-1&status=success' } },
  } as unknown as React.ComponentProps<typeof PaymentPendingScreen>;
  let tree!: Renderer.ReactTestRenderer;
  await act(() => { tree = Renderer.create(<PaymentPendingScreen {...props} />); });
  expect(renderedText(tree)).not.toMatch(/카카오톡|결제가 완료됐어요/);
  act(() => { jest.advanceTimersByTime(BUSY_DELAY_MS); });
  const retry = tree.root.findByProps({ label: '결제 상태 다시 확인' });
  act(() => retry.props.onPress());
  expect(mockReload).toHaveBeenCalledTimes(1);
  mockData['/api/orders/order-1'] = { ...order, id: 'different', status: 'PAID' };
  await act(() => tree.update(<PaymentPendingScreen {...props} />));
  expect(onFocus).toBeUndefined();
  expect(renderedText(tree)).toContain('주문번호가 일치하지 않아요');
  mockData['/api/orders/order-1'] = { ...order, status: 'PAID' };
  await act(() => tree.update(<PaymentPendingScreen {...props} />));
  expect(navigation.replace).not.toHaveBeenCalled();
  focused = true;
  act(() => { onFocus?.(); onFocus?.(); });
  expect(navigation.replace).toHaveBeenCalledTimes(1);
  expect(navigation.replace).toHaveBeenCalledWith('OrderComplete', { orderId: 'order-1' });
  await act(() => tree.unmount());
  expect(unsubscribe).toHaveBeenCalledTimes(1);
});
test.each([
  ['결제에서 돌아와 확인 중일 때', { orderId: 'order-1', paymentUrl: 'coffeestation://payment-return?orderId=order-1' }, null],
  ['주문 상태를 불러오지 못했을 때', { orderId: 'order-1' }, '주문을 불러오지 못했어요'],
  ['카카오톡 결제를 기다리는 동안', { orderId: 'order-1', paymentUrl: 'https://online-payment.kakaopay.com/pay/mobile/token' }, null],
] as const)('%s 나중에 확인하기는 주문을 취소하지 않고 메인으로 나간다', async (_name, params, error) => {
  if (error) {
    mockError = error;
    mockData = {};
  }
  const props = {
    navigation,
    route: { params },
  } as unknown as React.ComponentProps<typeof PaymentPendingScreen>;
  let tree!: Renderer.ReactTestRenderer;
  await act(() => { tree = Renderer.create(<PaymentPendingScreen {...props} />); });
  // 확인 중 로딩 표시가 나오기 전에도 나가기 버튼은 바로 보인다.
  const leave = tree.root.findByProps({ label: '나중에 확인하기' });
  await act(() => leave.props.onPress());
  expect(navigation.reset).toHaveBeenCalledTimes(1);
  expect(navigation.reset).toHaveBeenCalledWith({ index: 0, routes: [{ name: 'Home' }] });
  expect(api.post).not.toHaveBeenCalled();
  expect(navigation.replace).not.toHaveBeenCalled();
  await act(() => tree.unmount());
});
test('the completed screen withholds success and pickup code until the server confirms payment', async () => {
  let tree: Renderer.ReactTestRenderer;
  const props = {
    navigation,
    route: { params: { orderId: 'order-1' } },
  } as unknown as React.ComponentProps<typeof OrderCompleteScreen>;
  await act(() => {
    tree = Renderer.create(<OrderCompleteScreen {...props} />);
  });
  expect(renderedText(tree!)).not.toContain('결제가 완료됐어요');
  mockData['/api/orders/order-1'] = { ...order, id: 'another', status: 'PAID' };
  await act(() => tree!.update(<OrderCompleteScreen {...props} />));
  expect(renderedText(tree!)).toContain('주문번호가 일치하지 않아요');
  expect(tree!.root.findAll(node => node.props.accessibilityLabel === '픽업 번호 A-1')).toHaveLength(0);
  mockData['/api/orders/order-1'] = { ...order, status: 'PAID' };
  await act(() => tree!.update(<OrderCompleteScreen {...props} />));
  expect(renderedText(tree!)).toContain('결제가 완료됐어요');
  expect(tree!.root.findAll(node => node.props.accessibilityLabel === '픽업 번호 A-1').length).toBeGreaterThan(0);
  await act(() => tree!.unmount());
});
test('owner permission errors are shown without a fabricated dashboard', async () => {
  mockData = {};
  mockError = '점주 권한이 필요합니다. (403)';
  let tree: Renderer.ReactTestRenderer;
  const props = { navigation } as unknown as React.ComponentProps<
    typeof OwnerScreen
  >;
  await act(() => {
    tree = Renderer.create(<OwnerScreen {...props} />);
  });
  expect(renderedText(tree!)).toContain('점주 권한이 필요합니다. (403)');
  expect(renderedText(tree!)).not.toContain('1,284');
  await act(() => tree!.unmount());
});
test('고객 화면에서 주문 수락과 픽업 준비를 서버 상태에 맞춰 안내한다', async () => {
  const view = () => (
    <OrderCompleteScreen navigation={navigation as never} route={{ params: { orderId: order.id } } as never} />
  );
  mockData['/api/orders/order-1'] = { ...order, status: 'PAID' };
  let tree!: Renderer.ReactTestRenderer;
  await act(() => { tree = Renderer.create(view()); });
  try {
    expect(renderedText(tree)).toContain('이 화면에서 확인');
    mockData['/api/orders/order-1'] = { ...order, status: 'READY' };
    await act(() => tree.update(view()));
    expect(renderedText(tree)).toContain('픽업 준비를 마쳤어요');
    expect(renderedText(tree)).not.toContain('주문을 확인하고 있어요');
  } finally {
    await act(() => tree.unmount());
  }
});

test('an uncertain refund is shown as pending and cannot be submitted twice', async () => {
  mockData['/api/orders/order-1'] = {
    ...order,
    status: 'PAID',
    cancellationPending: true,
  };
  let tree: Renderer.ReactTestRenderer;
  const props = {
    navigation,
    route: { params: { orderId: 'order-1' } },
  } as unknown as React.ComponentProps<typeof OrderCompleteScreen>;
  await act(() => {
    tree = Renderer.create(<OrderCompleteScreen {...props} />);
  });
  expect(renderedText(tree!)).toContain('환불 처리 결과를 확인하고 있어요');
  const cancel = tree!.root.findAll(
    n => n.props.label === '주문 취소' && typeof n.props.onPress === 'function',
  )[0];
  expect(cancel.props.disabled).toBe(true);
  await act(() => tree!.unmount());
});

test('점주 취소가 확정된 경우에만 매장 취소 안내를 초록 영역에 표시한다', async () => {
  for (const pending of [true, false]) {
    mockData['/api/orders/order-1'] = { ...order, status: 'CANCELLED', cancellationSource: 'OWNER', cancellationPending: pending };
    let tree!: Renderer.ReactTestRenderer;
    await act(() => { tree = Renderer.create(<PaymentFailureScreen {...{ navigation, route: { params: { orderId: order.id } } } as any} />); });
    expect(renderedText(tree).includes('매장에서 주문을 취소하였습니다')).toBe(!pending);
    if (pending) expect(renderedText(tree)).toContain('환불 처리 결과를 확인하고 있어요.');
    await act(() => tree.unmount());
  }
});

test('픽업 화면에서 뒤로 나가고 서버 주문 내역에서 픽업 번호를 다시 연다', async () => {
  mockData['/api/orders/order-1'] = { ...order, status: 'READY' };
  let tree!: Renderer.ReactTestRenderer;
  await act(() => { tree = Renderer.create(<OrderCompleteScreen {...{ navigation, route: { params: { orderId: order.id } } } as any} />); });
  await act(() => tree.root.findAll(n => n.props.accessibilityLabel === '이전 화면' && n.props.onPress)[0].props.onPress());
  expect(navigation.goBack).toHaveBeenCalled();
  await act(() => tree.unmount());
  useSessionStore.setState({ user: { id: '1', nickname: '손님' } as any });
  mockData['/api/orders'] = [{ ...order, status: 'READY' }];
  await act(() => { tree = Renderer.create(<OrderHistoryScreen {...{ navigation } as any} />); });
  await act(() => tree.root.findAll(n => n.props.label === '주문·픽업 번호 보기' && n.props.onPress)[0].props.onPress());
  expect(navigation.navigate).toHaveBeenCalledWith('OrderComplete', { orderId: order.id });
  await act(() => tree.unmount());
});
test('실제 StackRouter에서 픽업 화면의 홈 복귀를 반복해도 기존 홈만 남는다', async () => {
  const { StackRouter, StackActions, CommonActions } = require('@react-navigation/routers');
  const options = { routeNames: ['Home','OrderHistory','OrderComplete'], routeParamList: {}, routeGetIdList: {} };
  const router = StackRouter({ initialRouteName: 'Home' });
  let state = router.getInitialState(options);
  const apply = (action: object) => { state = router.getStateForAction(state, action, options) ?? state; };
  const nav = { ...navigation,
    popTo: jest.fn((name: string) => apply(StackActions.popTo(name))),
    navigate: jest.fn((name: string) => apply(CommonActions.navigate(name))),
  };
  mockData['/api/orders/order-1'] = { ...order, status: 'READY' };
  for (let attempt = 0; attempt < 2; attempt++) {
    apply(StackActions.push('OrderHistory'));
    apply(StackActions.push('OrderComplete', { orderId: order.id }));
    let tree!: Renderer.ReactTestRenderer;
    await act(() => { tree = Renderer.create(<OrderCompleteScreen {...{ navigation: nav, route: { params: { orderId: order.id } } } as any} />); });
    await act(() => tree.root.findAll(n => n.props.label === '홈으로 돌아가기' && n.props.onPress)[0].props.onPress());
    expect(state.routes.map((route: {name: string}) => route.name)).toEqual(['Home']);
    expect(router.getStateForAction(state,CommonActions.goBack(),options)).toBeNull();
    await act(() => tree.unmount());
  }
  expect(nav.navigate).not.toHaveBeenCalled();
});

test('inline price edits send the revision and leave caffeine untouched', async () => {
  const menu = {
    id: 'menu-1',
    cafeId: 'cafe-1',
    name: '카페라떼',
    size: 'Regular',
    temperature: 'ICE',
    price: 2900,
    caffeineMg: 120,
    revision: "a".repeat(64),
    available: true,
  };
  mockData = {
    '/api/owner/dashboard': { cafes: [{ id: 'cafe-1' }] },
    '/api/cafes/cafe-1/menus': [menu],
    '/api/owner/deals': [],
  };
  jest.mocked(api.patch).mockResolvedValue({ ...menu, price: 3000 });
  let tree: Renderer.ReactTestRenderer;
  const props = {
    navigation,
    route: { params: { cafeId: 'cafe-1' } },
  } as unknown as React.ComponentProps<typeof OwnerMenusScreen>;
  await act(() => {
    tree = Renderer.create(<OwnerMenusScreen {...props} />);
  });
  const input = tree!.root.findAll(
    n =>
      n.props.accessibilityLabel === '카페라떼 가격' &&
      typeof n.props.onChangeText === 'function',
  )[0];
  await act(() => input.props.onChangeText('3000'));
  const save = tree!.root.findAll(
    n =>
      n.props.testID === 'owner-save-menu-changes' &&
      typeof n.props.onPress === 'function',
  )[0];
  await act(async () => save.props.onPress());
  expect(api.patch).toHaveBeenCalledWith(
    '/api/owner/menus/menu-1',
    { price: 3000, revision: menu.revision },
  );
  await act(() => tree!.unmount());
});
test('anonymous checkout has a working login action before private quote requests', async () => {
  useSessionStore.setState({ user: null, accessToken: null });
  mockData = {
    '/api/deals/deal-1': {
      id: 'deal-1',
      cafeId: 'cafe-1',
      cafeName: '카페',
      menuName: '커피',
      originalPrice: 3000,
      price: 2400,
      stock: 5,
      active: true,
      startsAt: new Date(Date.now() - 1000).toISOString(),
      endsAt: new Date(Date.now() + 60000).toISOString(),
    },
  };
  const props = {
    navigation,
    route: { params: { dealId: 'deal-1' } },
  } as unknown as React.ComponentProps<typeof OrderScreen>;
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  let tree: Renderer.ReactTestRenderer;
  await act(() => {
    tree = Renderer.create(
      <QueryClientProvider client={client}>
        <OrderScreen {...props} />
      </QueryClientProvider>,
    );
  });
  const login = tree!.root.findAll(
    n =>
      n.props.label === '로그인하고 주문하기' &&
      typeof n.props.onPress === 'function',
  );
  expect(login).toHaveLength(1);
  expect(api.post).not.toHaveBeenCalled();
  await act(() => login[0].props.onPress());
    expect(navigation.navigate).toHaveBeenCalledWith('Login', { returnTo: { name: 'Order', params: { dealId: 'deal-1' } } });
  await act(() => tree!.unmount());
  client.clear();
});
test('a preview login hides the login action but still cannot pay', async () => {
  useSessionStore.setState({ user: null, accessToken: null });
  useAuthStore.setState({ accessToken: 'mock-access-token' });
  mockData = {
    '/api/deals/deal-1': {
      id: 'deal-1',
      cafeId: 'cafe-1',
      cafeName: '카페',
      menuName: '커피',
      originalPrice: 3000,
      price: 2400,
      stock: 5,
      active: true,
      startsAt: new Date(Date.now() - 1000).toISOString(),
      endsAt: new Date(Date.now() + 60000).toISOString(),
    },
  };
  const props = {
    navigation,
    route: { params: { dealId: 'deal-1' } },
  } as unknown as React.ComponentProps<typeof OrderScreen>;
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  let tree: Renderer.ReactTestRenderer | undefined;
  try {
    await act(() => {
      tree = Renderer.create(
        <QueryClientProvider client={client}>
          <OrderScreen {...props} />
        </QueryClientProvider>,
      );
    });
    expect(
      tree!.root.findAll(n => n.props.label === '로그인하고 주문하기'),
    ).toHaveLength(0);
    const pay = tree!.root.findAll(
      n => n.props.testID === 'checkout-pay' && 'disabled' in n.props,
    )[0];
    expect(pay.props.disabled).toBe(true);
    expect(api.post).not.toHaveBeenCalled();
  } finally {
    await act(() => tree?.unmount());
    useAuthStore.setState({ accessToken: null });
    client.clear();
  }
});
test('an event popup requires a live server event and deal and closes when requested', async () => {
  const now = Date.now();
  const deal: Deal = {
    id: 'deal-1',
    cafeId: 'cafe-1',
    cafeName: '실제 카페',
    menuId: 'menu-1',
    menuName: '브런치 세트',
    price: 9200,
    originalPrice: 11500,
    stock: 2,
    startsAt: new Date(now - 60000).toISOString(),
    endsAt: new Date(now + 900000).toISOString(),
    active: true,
  };
  const event: Event = {
    id: 'event-1',
    title: '실제 이벤트',
    description: '매장 픽업 할인',
    dealId: 'deal-1',
  };
  mockData = { '/api/events': [], '/api/deals': [deal], '/api/cafes': [] };
  const props = { navigation } as unknown as React.ComponentProps<
    typeof EventsScreen
  >;
  let tree: Renderer.ReactTestRenderer;
  await act(async () => {
    tree = Renderer.create(<EventsScreen {...props} />);
    await Promise.resolve();
  });
  expect(tree!.root.findByType(Modal).props.visible).toBe(false);
  mockData['/api/events'] = [event];
  await act(() => tree!.update(<EventsScreen {...props} />));
  expect(tree!.root.findByType(Modal).props.visible).toBe(true);
  const close = tree!.root.findAll(
    n =>
      n.props.accessibilityLabel === '이벤트 팝업 닫기' &&
      typeof n.props.onPress === 'function',
  )[0];
  await act(() => close.props.onPress());
  expect(tree!.root.findByType(Modal).props.visible).toBe(false);
  await act(() => tree!.unmount());
  expect(native.secureGet).toHaveBeenCalled();
});


test('주문서는 같은 딜의 메뉴만 먼저 그리고 상세 응답 전에는 견적과 결제를 열지 않는다', async () => {
  const session = useSessionStore.getState();
  useSessionStore.setState({ user: { id: '1', nickname: '테스트', role: 'USER', profileImageUrl: null }, accessToken: 'fixture' });
  mockLoadingDeal = true;
  const preview: Deal = {
    id: 'd1', cafeId: 'cafe', cafeName: '테스트 매장', menuId: 'menu', menuName: '타임딜 라떼', size: 'Regular',
    temperature: 'HOT', originalPrice: 3000, price: 2200, stock: 2, active: true,
    startsAt: new Date(Date.now() - 1000).toISOString(), endsAt: new Date(Date.now() + 60000).toISOString(),
  };
  const client = new QueryClient();
  const screen = (dealId: string) => (
    <QueryClientProvider client={client}>
      <OrderScreen {...({ navigation, route: { params: { dealId, preview } } } as unknown as React.ComponentProps<typeof OrderScreen>)} />
    </QueryClientProvider>
  );
  let tree!: Renderer.ReactTestRenderer;
  try {
    await act(() => { tree = Renderer.create(screen('d1')); });
    const content = renderedText(tree);
    expect(content).toContain('타임딜 라떼');
    expect(content).not.toContain('재고가 부족');
    expect(content).not.toContain('−0');
    expect(content).toContain('타임딜에는 쿠폰을 쓸 수 없어요');
    expect(content).not.toMatch(/쿠폰 할인|적용됨/);
    expect(tree.root.findAllByProps({ accessibilityLabel: '쿠폰 선택' })).toHaveLength(0);
    expect(tree.root.findAllByProps({ testID: 'checkout-pay' })[0].props.disabled).toBe(true);
    expect(tree.root.findAllByProps({ accessibilityLabel: '수량 늘리기' })[0].props.disabled).toBe(true);
    expect(tree.root.findAllByProps({ accessibilityRole: 'checkbox' })[0].props.disabled).toBe(true);
    await act(() => tree.update(screen('other')));
    expect(renderedText(tree)).not.toContain('타임딜 라떼');
    expect(api.post).not.toHaveBeenCalled();
    mockLoadingDeal = false;
    mockError = '타임딜 확인 실패';
    await act(() => tree.update(screen('d1')));
    expect(renderedText(tree)).toContain('타임딜 확인 실패');
    expect(renderedText(tree)).not.toContain('타임딜 라떼');
    mockError = null;
    mockData['/api/deals/d1'] = preview;
    mockData['/api/coupons'] = [{ id: 'c1', status: 'ACTIVE', title: '영수증 인증 쿠폰' }];
    jest.mocked(api.post).mockResolvedValueOnce({ total: 2200, paymentAvailable: true });
    await act(() => tree.update(screen('d1')));
    expect(api.post).toHaveBeenCalledWith('/api/orders/quote', { dealId: 'd1', quantity: 1 });
    expect(jest.mocked(api.post).mock.calls[0][1]).not.toHaveProperty('couponId');
    expect(renderedText(tree)).not.toContain('영수증 인증 쿠폰');
    expect(tree.root.findAllByProps({ accessibilityLabel: '쿠폰 선택' })).toHaveLength(0);
  } finally {
    await act(() => tree?.unmount());
    client.clear();
    useSessionStore.setState(session);
  }
});

test.each([[true, false], [false, true]])('일반 주문서에 직접 진입해도 매장과 메뉴의 주문 가능 여부를 모두 확인한다 (%s, %s)', async (cafeCanOrder, menuCanOrder) => {
  const session = useSessionStore.getState();
  useSessionStore.setState({ user: { id: '1', nickname: '테스트', role: 'USER', profileImageUrl: null }, accessToken: 'fixture' });
  const cafe = mockPreviewResponse('GET', '/api/cafes/mock-owner-cafe-1')?.data as Cafe;
  mockData['/api/cafes/' + cafe.id] = { ...cafe, canOrder: cafeCanOrder, menus: cafe.menus!.map(menu => ({ ...menu, canOrder: menuCanOrder })) };
  const params = { cafeId: cafe.id, menuId: cafe.menus![0].id };
  const client = new QueryClient();
  let tree!: Renderer.ReactTestRenderer;
  try {
    await act(() => {
      tree = Renderer.create(<QueryClientProvider client={client}><OrderScreen {...({ navigation, route: { params } } as any)} /></QueryClientProvider>);
    });
    expect(renderedText(tree)).toContain('지금은 주문할 수 없는 메뉴예요.');
    expect(tree.root.findAllByProps({ accessibilityLabel: '수량 늘리기' })[0].props.disabled).toBe(true);
    expect(api.post).not.toHaveBeenCalled();
  } finally {
    await act(() => tree?.unmount());
    client.clear();
    useSessionStore.setState(session);
  }
});

test('모의 API의 일반 주문서는 기기에서 금액을 계산하고 결제를 잠근다', async () => {
  const originalMode = env.useMockApi;
  const auth = useAuthStore.getState();
  const session = useSessionStore.getState();
  env.useMockApi = true;
  useAuthStore.setState({ accessToken: 'mock-access-token' });
  useSessionStore.setState({ accessToken: null, user: null });
  const cafe = mockPreviewResponse('GET', '/api/cafes/mock-map-mega')?.data as Cafe;
  mockData['/api/cafes/' + cafe.id] = cafe;
  const menu = cafe.menus![0];
  const params = { cafeId: cafe.id, menuId: menu.id, quantity: 2 };
  const client = new QueryClient();
  let tree!: Renderer.ReactTestRenderer;
  try {
    await act(() => {
      tree = Renderer.create(<QueryClientProvider client={client}><OrderScreen {...({ navigation, route: { params } } as any)} /></QueryClientProvider>);
    });
    await act(async () => { await jest.runOnlyPendingTimersAsync(); });
    expect(renderedText(tree)).toContain('주문서 미리보기예요.');
    expect(tree.root.findAllByProps({ accessibilityLabel: '수량 늘리기' })[0].props.disabled).toBe(false);
    const pay = tree.root.findAllByProps({ testID: 'checkout-pay' })[0];
    expect(pay.props.label).toContain((menu.price * 2).toLocaleString('ko-KR'));
    expect(pay.props.disabled).toBe(true);
    expect(api.post).not.toHaveBeenCalled();
  } finally {
    await act(() => tree?.unmount());
    client.clear();
    env.useMockApi = originalMode;
    useAuthStore.setState(auth);
    useSessionStore.setState(session);
  }
});

test('재고가 0으로 확인된 타임딜만 목록에서 제외하고 새 견적을 요청하지 않는다', async () => {
  const session = useSessionStore.getState();
  useSessionStore.setState({ user: { id: '1', nickname: '테스트', role: 'USER', profileImageUrl: null }, accessToken: 'fixture' });
  const deal: Deal = {
    id: 'sold', cafeId: 'cafe', cafeName: '테스트 매장', menuId: 'menu', menuName: '아메리카노',
    originalPrice: 2000, price: 1200, stock: 1, active: true,
    startsAt: new Date(Date.now() - 1000).toISOString(), endsAt: new Date(Date.now() + 60000).toISOString(),
  };
  const client = new QueryClient();
  const list = ['coffee-api', getApiBaseUrl(), '1', '/api/deals', {}];
  const other = { ...deal, id: 'available' };
  client.setQueryData(list, [deal, other]);
  mockData['/api/deals/sold'] = { ...deal, stock: 0 };
  let tree!: Renderer.ReactTestRenderer;
  try {
    await act(() => {
      tree = Renderer.create(
        <QueryClientProvider client={client}>
          <OrderScreen navigation={navigation as never} route={{ params: { dealId: deal.id } } as never} />
        </QueryClientProvider>,
      );
    });
    expect(renderedText(tree)).toContain('품절');
    expect(client.getQueryData(list)).toEqual([other]);
    expect(api.post).not.toHaveBeenCalled();
    expect(tree.root.findAllByProps({ accessibilityLabel: '요청사항' })[0].props.editable).toBe(false);
    expect(tree.root.findAllByProps({ accessibilityRole: 'checkbox' })[0].props.disabled).toBe(true);
    expect(tree.root.findAllByProps({ testID: 'checkout-pay' })[0].props.disabled).toBe(true);
  } finally {
    await act(() => tree?.unmount());
    client.clear();
    useSessionStore.setState(session);
  }
});

test('2잔 견적 거절 후 1잔이 남으면 딜을 지우지 않고 수량을 줄여 다시 견적을 받는다', async () => {
  const session = useSessionStore.getState();
  useSessionStore.setState({ user: { id: '1', nickname: '테스트', role: 'USER', profileImageUrl: null }, accessToken: 'fixture' });
  const deal: Deal = {
    id: 'two', cafeId: 'cafe', cafeName: '테스트 매장', menuId: 'menu', menuName: '커피',
    originalPrice: 2000, price: 1200, stock: 2, active: true,
    startsAt: new Date(Date.now() - 1000).toISOString(), endsAt: new Date(Date.now() + 60000).toISOString(),
  };
  const client = new QueryClient();
  const list = ['coffee-api', getApiBaseUrl(), '1', '/api/deals', {}];
  client.setQueryData(list, [deal]);
  mockData['/api/deals/two'] = deal;
  const quote = { total: 1200, paymentAvailable: true };
  jest.mocked(api.post).mockResolvedValueOnce(quote)
    .mockRejectedValueOnce(new ApiError(409, '재고 부족')).mockResolvedValueOnce(quote);
  const screen = () => (
    <QueryClientProvider client={client}>
      <OrderScreen navigation={navigation as never} route={{ params: { dealId: 'two' } } as never} />
    </QueryClientProvider>
  );
  let tree!: Renderer.ReactTestRenderer;
  const step = (label: string) => tree.root.findAllByProps({ accessibilityLabel: label })[0].props;
  try {
    await act(async () => { tree = Renderer.create(screen()); });
    await act(async () => step('수량 늘리기').onPress());
    await act(async () => { await jest.advanceTimersByTimeAsync(1); });
    expect(mockReload).toHaveBeenCalledTimes(1);
    mockData['/api/deals/two'] = { ...deal, stock: 1 };
    await act(() => tree.update(screen()));
    expect(renderedText(tree)).toContain('남은 수량은 1개');
    expect(client.getQueryData(list)).toEqual([deal]);
    expect(step('수량 줄이기').disabled).toBe(false);
    await act(async () => step('수량 줄이기').onPress());
    expect(api.post).toHaveBeenCalledTimes(3);
    expect(api.post).toHaveBeenLastCalledWith('/api/orders/quote', { dealId: 'two', quantity: 1 });
  } finally {
    await act(() => tree?.unmount());
    client.clear();
    useSessionStore.setState(session);
  }
});

test('일반 메뉴 주문서는 선택한 메뉴와 수량으로 견적을 받는다', async () => {
  const session = useSessionStore.getState();
  useSessionStore.setState({ user: { id: '1', nickname: '테스트', role: 'USER', profileImageUrl: null }, accessToken: 'fixture' });
  mockData['/api/cafes/101'] = {
    name: '주문 매장', canOrder: true,
    menus: [{ id: '2', name: '일반 메뉴', temperature: 'HOT', size: 'Regular', price: 3000, canOrder: true }],
  };
  jest.mocked(api.post).mockResolvedValue({ dealId: null, unitPrice: 3000, total: 6000, paymentAvailable: true });
  const client = new QueryClient();
  let tree!: Renderer.ReactTestRenderer;
  try {
    await act(async () => {
      tree = Renderer.create(<QueryClientProvider client={client}>
        <OrderScreen navigation={navigation as never} route={{ params: { cafeId: '101', menuId: '2', quantity: 2 } } as never} />
      </QueryClientProvider>);
      await jest.advanceTimersByTimeAsync(1);
    });
    expect(api.post).toHaveBeenCalledWith('/api/orders/quote', { cafeId: '101', menuId: '2', quantity: 2 });
    expect(renderedText(tree)).toContain('일반 메뉴');
    expect(renderedText(tree)).not.toContain('타임딜');
  } finally {
    await act(() => tree?.unmount());
    client.clear();
    useSessionStore.setState(session);
  }
});
