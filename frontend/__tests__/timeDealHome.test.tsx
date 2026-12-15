import React from 'react';
import Renderer, { act } from 'react-test-renderer';
import { AppState, Modal, ScrollView, Text, TextInput } from 'react-native';
import EventsScreen from '../src/screens/events/EventsScreen';
import HomeScreen from '../src/screens/home/HomeScreen';
import { native } from '../src/app/native';
import TimeDealPromotion from '../src/screens/events/TimeDealPromotion';
import { usePromotionPreferences } from '../src/screens/events/promotionPreferences';
import { useSessionStore } from '../src/store/sessionStore';
import type { Deal } from '../src/app/domain';

let mockData: Record<string, unknown> = {};
const mockReloadNotifications = jest.fn();
jest.mock('../src/app/api', () => ({
  useResource: (path: string) => ({
    data: mockData[path],
    loading: false,
    error: null,
    reload: path === '/api/notifications' ? mockReloadNotifications : jest.fn(),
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
jest.mock(
  '../src/components/map/KakaoMapView',
  () => require('react-native').View,
);
const nav = { navigate: jest.fn(), goBack: jest.fn(), popTo: jest.fn() };
const now = new Date('2026-11-07T05:00:00Z');
const deal: Deal = {
  id: 'active',
  cafeId: 'cafe',
  cafeName: '등록 매장',
  menuId: 'menu',
  menuName: '라떼 세트',
  originalPrice: 10000,
  price: 8000,
  stock: 5,
  startsAt: '2026-11-07T04:59:00Z',
  endsAt: '2026-11-07T05:14:00Z',
  active: true,
};
const props = { navigation: nav, route: {} } as any;
const text = (tree: Renderer.ReactTestRenderer) =>
  tree.root
    .findAllByType(Text)
    .map(n => n.props.children)
    .flat(Infinity)
    .join(' ');
beforeEach(() => {
  usePromotionPreferences.setState({
    hiddenDay: null,
    ready: false,
    hydrating: false,
  });
  jest.useFakeTimers().setSystemTime(now);
  jest.clearAllMocks();
  (native.secureGet as jest.Mock).mockResolvedValue(null);
  mockData = {
    '/api/events': [
      { id: 'bad', title: '기간 전', description: '', dealId: 'missing' },
      {
        id: 'good',
        title: '등록 타임딜',
        description: '주문 할인',
        dealId: deal.id,
      },
      {
        id: 'other',
        title: '원두 행사',
        description: '새 원두',
        cafeId: 'another',
      },
    ],
    '/api/deals': [deal],
    '/api/cafes': [],
  };
});
afterEach(() => jest.useRealTimers());
test('an unusable first event does not hide the next live deal and the order bar stays outside scrolling content', async () => {
  let tree: Renderer.ReactTestRenderer;
  await act(async () => {
    tree = Renderer.create(<EventsScreen {...props} />);
  });
  expect(tree!.root.findByType(Modal).props.visible).toBe(true);
  const bar = tree!.root.findAll(
    n =>
      n.props.accessibilityLabel === '타임딜 주문' &&
      typeof n.props.onPress === 'function',
  )[0];
  expect(bar).toBeDefined();
  let ancestor = bar.parent;
  while (ancestor) {
    expect(ancestor.type).not.toBe(ScrollView);
    ancestor = ancestor.parent;
  }
  await act(() => bar.props.onPress());
  expect(nav.navigate).toHaveBeenCalledWith('Order', { dealId: deal.id, preview: deal });
  expect(text(tree!)).toContain('영수증 3번 인증');
  await act(() => tree!.unmount());
});
test('the Home screen offers a live deal and suppression closes only the popup', async () => {
  let tree: Renderer.ReactTestRenderer;
  await act(async () => {
    tree = Renderer.create(<HomeScreen {...props} />);
  });
  const popup = () =>
    tree!.root.findAllByType(Modal).find(m => m.props.animationType === 'fade');
  expect(popup()?.props.visible).toBe(true);
  const hide = tree!.root.findAll(
    n =>
      typeof n.props.onPress === 'function' &&
      n
        .findAllByType(Text)
        .some(t => t.props.children === '오늘 하루 보지 않기'),
  );
  await act(async () => hide.at(-1)!.props.onPress());
  expect(native.secureSet).toHaveBeenCalled();
  expect(popup()?.props.visible).toBe(false);
  expect(
    tree!.root.findAll(n => n.props.accessibilityLabel === '타임딜 주문')
      .length,
  ).toBeGreaterThan(0);
  await act(() => jest.advanceTimersByTime(15 * 60 * 1000));
  expect(
    tree!.root.findAll(n => n.props.accessibilityLabel === '타임딜 주문'),
  ).toHaveLength(0);
  await act(() => tree!.unmount());
});
test('event search filters actual event titles and descriptions', async () => {
  let tree: Renderer.ReactTestRenderer;
  await act(async () => {
    tree = Renderer.create(<EventsScreen {...props} />);
  });
  const input = tree!.root
    .findAllByType(TextInput)
    .find(n => n.props.accessibilityLabel === '이벤트 검색');
  expect(input).toBeDefined();
  await act(() => input!.props.onChangeText('원두'));
  expect(text(tree!)).toContain('원두 행사');
  expect(text(tree!)).not.toContain('기간 전');
  await act(() => tree!.unmount());
});

test('today suppression propagates to both mounted promotion surfaces', async () => {
  let first: Renderer.ReactTestRenderer, second: Renderer.ReactTestRenderer;
  await act(async () => {
    first = Renderer.create(<TimeDealPromotion navigation={nav} />);
    second = Renderer.create(<TimeDealPromotion navigation={nav} />);
  });
  expect(first!.root.findByType(Modal).props.visible).toBe(true);
  expect(second!.root.findByType(Modal).props.visible).toBe(true);
  const hide = second!.root
    .findAll(
      n =>
        typeof n.props.onPress === 'function' &&
        n
          .findAllByType(Text)
          .some(t => t.props.children === '오늘 하루 보지 않기'),
    )
    .at(-1)!;
  await act(async () => {
    await hide.props.onPress();
  });
  expect(first!.root.findByType(Modal).props.visible).toBe(false);
  expect(second!.root.findByType(Modal).props.visible).toBe(false);
  await act(() => {
    first!.unmount();
    second!.unmount();
  });
});
test('menu names in linked deals are searchable even with a generic event title', async () => {
  let tree: Renderer.ReactTestRenderer;
  await act(async () => {
    tree = Renderer.create(<EventsScreen {...props} />);
  });
  const input = tree!.root
    .findAllByType(TextInput)
    .find(n => n.props.accessibilityLabel === '이벤트 검색')!;
  await act(() => input.props.onChangeText('라떼'));
  expect(text(tree!)).toContain('등록 타임딜');
  expect(text(tree!)).not.toContain('원두 행사');
  await act(() => tree!.unmount());
});

test('expired or malformed ordinary events are not offered as active events', async () => {
  mockData['/api/events'] = [
    {
      id: 'expired',
      title: '종료 행사',
      description: '기간 만료',
      endsAt: '2026-11-07T04:00:00Z',
    },
    {
      id: 'invalid',
      title: '잘못된 기간 행사',
      description: '기간 오류',
      endsAt: 'invalid',
    },
  ];
  let tree!: Renderer.ReactTestRenderer;
  await act(async () => {
    tree = Renderer.create(<EventsScreen {...props} />);
  });
  expect(text(tree)).not.toContain('종료 행사');
  expect(text(tree)).not.toContain('잘못된 기간 행사');
  expect(text(tree)).toContain('진행 중인 이벤트가 없습니다.');
  await act(() => tree.unmount());
});
test('a stale countdown tap after expiry cannot open checkout before the next timer tick', async () => {
  let tree!: Renderer.ReactTestRenderer;
  await act(async () => {
    tree = Renderer.create(<TimeDealPromotion navigation={nav} />);
  });
  const press = tree.root.findAll(
    n =>
      n.props.accessibilityLabel === '타임딜 주문' &&
      typeof n.props.onPress === 'function',
  )[0];
  jest.setSystemTime(new Date('2026-11-07T05:14:00Z'));
  await act(() => press.props.onPress());
  expect(nav.navigate).not.toHaveBeenCalled();
  expect(tree.root.findByType(Modal).props.visible).toBe(false);
  await act(() => tree.unmount());
});


test('홈의 종은 현재 사용자의 읽지 않은 알림만 세고 0개면 숫자를 숨긴다', async () => {
  const before = useSessionStore.getState();
  let tree!: Renderer.ReactTestRenderer;
  try {
    useSessionStore.setState({ user: { id: '77', nickname: '테스트', profileImageUrl: null, role: 'USER' } });
    mockData['/api/notifications'] = { items: [], unreadCount: 2 };
    await act(async () => { tree = Renderer.create(<HomeScreen {...props} />); });
    const count = () => tree.root.findAllByProps({ testID: 'home-unread-count' })[0]?.props.children;
    expect(count()).toBe(2);
    mockData['/api/notifications'] = { items: [], unreadCount: 0 };
    await act(() => tree.update(<HomeScreen {...props} />));
    expect(count()).toBeUndefined();
    mockData['/api/notifications'] = { items: [], unreadCount: 2 };
    await act(() => useSessionStore.setState({ user: null }));
    expect(count()).toBeUndefined();
  } finally {
    await act(() => tree?.unmount());
    useSessionStore.setState(before);
  }
});

test('홈에 돌아오거나 홈에서 앱이 활성화되면 알림 배지를 다시 조회한다', async () => {
  const before = useSessionStore.getState();
  const appState = jest.spyOn(AppState, 'addEventListener');
  const focusListeners = new Set<() => void>();
  const unsubscribe = jest.fn();
  const navigation = {
    ...nav,
    isFocused: jest.fn(() => true),
    addListener: jest.fn((event: string, callback: () => void) => {
      if (event === 'focus') focusListeners.add(callback);
      return () => { focusListeners.delete(callback); unsubscribe(); };
    }),
  };
  let tree!: Renderer.ReactTestRenderer;
  try {
    useSessionStore.setState({ user: { id: '77', nickname: '테스트', profileImageUrl: null, role: 'USER' } });
    await act(async () => {
      tree = Renderer.create(<HomeScreen {...props} navigation={navigation} />);
    });
    await act(() => focusListeners.forEach(callback => callback()));
    expect(mockReloadNotifications).toHaveBeenCalledTimes(1);
    await act(() => appState.mock.calls.forEach(([, callback]) => callback('active')));
    expect(mockReloadNotifications).toHaveBeenCalledTimes(2);
    navigation.isFocused.mockReturnValue(false);
    await act(() => appState.mock.calls.forEach(([, callback]) => callback('active')));
    expect(mockReloadNotifications).toHaveBeenCalledTimes(2);
  } finally {
    await act(() => tree?.unmount());
    appState.mockRestore();
    useSessionStore.setState(before);
  }
});
