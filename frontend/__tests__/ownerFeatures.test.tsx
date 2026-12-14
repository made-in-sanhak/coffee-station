import React from 'react';
import { BUSY_DELAY_MS } from '../src/components/common/useDelayedBusy';
import Renderer, { act } from 'react-test-renderer';
import { Modal, Text } from 'react-native';
import OwnerScreen from '../src/screens/owner/OwnerScreen';
import OwnerMenusScreen from '../src/screens/owner/OwnerMenusScreen';
import { api } from '../src/app/api';
const mockReload = jest.fn(),
  mockResource = jest.fn();
let mockMenusLoading = false;
const mockCafes = [
  {
    id: 'cafe-a',
    name: '첫 매장',
    address: '서울',
    latitude: 37,
    longitude: 127,
  },
  {
    id: 'cafe-b',
    name: '둘째 매장',
    address: '고양',
    latitude: 37,
    longitude: 127,
  },
];
const mockRequest = {
  id: 'request-1',
  cafeId: 'cafe-a',
  menuId: 'menu-a',
  menuName: '카페라떼',
  currentPrice: 3000,
  reportedPrice: 3300,
  note: '메뉴판',
  status: 'OPEN',
  createdAt: '2026-11-07T03:00:00Z',
};
const mockDashboard = (id: string) => ({
  cafes: mockCafes,
  selectedCafeId: id,
  todaySales: 4000,
  todayOrders: 2,
  waitingOrders: 1,
  reviewCount: id === 'cafe-a' ? 4 : 8,
  menus: [
    {
      id: 'menu-a',
      cafeId: 'cafe-a',
      name: '카페라떼',
      price: 3000,
      size: 'Regular',
      temperature: 'ICE',
      available: true,
    },
  ],
  deals: [],
  detailViews: id === 'cafe-a' ? 1284 : 20,
  directions: 86,
  verifiedReceipts: id === 'cafe-a' ? 142 : undefined,
  detailViewsChange: 12,
  directionsChange: null,
  verifiedReceiptsChange: id === 'cafe-a' ? -5 : undefined,
  weeklyViews: [
    { date: '2026-11-06', count: 3 },
    { date: '2026-11-07', count: id === 'cafe-a' ? 5 : 23 },
  ],
  priceRequests: id === 'cafe-a' ? [mockRequest] : [],
});
jest.mock('../src/app/api', () => ({
  api: { post: jest.fn(), patch: jest.fn() },
  useResource: (path: string, query?: any) => {
    mockResource(path, query);
    if (path === '/api/owner/dashboard')
      return {
        data: mockDashboard(query?.cafeId ?? 'cafe-a'),
        loading: false,
        error: null,
        reload: mockReload,
      };
    if (path.includes('/menus') && mockMenusLoading)
      return { data: undefined, loading: true, error: null, reload: mockReload };
    return {
      data: path.includes('/menus') ? mockDashboard('cafe-a').menus : [],
      loading: false,
      error: null,
      reload: mockReload,
    };
  },
}));
jest.mock('react-native-safe-area-context', () => ({
  SafeAreaView: require('react-native').View,
}));
const navigation = {
  navigate: jest.fn(),
  goBack: jest.fn(),
  addListener: jest.fn(() => jest.fn()),
};
function action(tree: Renderer.ReactTestRenderer, label: string) {
  return tree.root.findAll(
    node =>
      node.props.accessibilityLabel === label &&
      typeof node.props.onPress === 'function',
  )[0];
}
function button(tree: Renderer.ReactTestRenderer, label: string) {
  return tree.root.findAll(
    node =>
      node.props.label === label && typeof node.props.onPress === 'function',
  )[0];
}
function text(tree: Renderer.ReactTestRenderer) {
  return tree.root
    .findAllByType(Text)
    .map(node => node.props.children)
    .flat(Infinity)
    .join(' ');
}
beforeEach(() => {
  jest.clearAllMocks();
  mockMenusLoading = false;
});

test('owner menu counts appear only after the menus load', async () => {
  const screen = (
    <OwnerMenusScreen
      navigation={navigation as never}
      route={{ params: { cafeId: 'cafe-a' } } as never}
    />
  );
  mockMenusLoading = true;
  jest.useFakeTimers();
  let tree!: Renderer.ReactTestRenderer;
  try {
    await act(() => { tree = Renderer.create(screen); });
    expect(text(tree)).not.toContain('메뉴를 불러오는 중');
    expect(text(tree)).not.toMatch(/전체\s+0/);
    act(() => { jest.advanceTimersByTime(BUSY_DELAY_MS); });
    expect(text(tree)).toContain('메뉴를 불러오는 중');
    expect(text(tree)).not.toMatch(/전체\s+0/);
    mockMenusLoading = false;
    await act(() => tree.update(React.cloneElement(screen)));
    expect(text(tree)).not.toContain('메뉴를 불러오는 중');
    expect(text(tree)).toMatch(/전체\s+1/);
  } finally {
    await act(() => tree?.unmount());
    jest.useRealTimers();
  }
});

test('owner dashboard displays recorded metrics and daily chart instead of permanent placeholders', async () => {
  let tree: Renderer.ReactTestRenderer;
  await act(() => {
    tree = Renderer.create(
      <OwnerScreen navigation={navigation as never} route={{} as never} />,
    );
  });
  expect(text(tree!)).toContain('1,284');
  expect(text(tree!)).toContain('142');
  expect(text(tree!)).toMatch(/\b20\s+10\s+0\b/);
  expect(text(tree!)).not.toContain('집계 대기');
  expect(
    tree!.root.findAll(
      node => node.props.accessibilityLabel === '2026-11-07 매장 페이지 조회 5회',
    ).length,
  ).toBeGreaterThan(0);
  await act(() => tree!.unmount());
});
test('selected owner cafe controls dashboard query, reviews destination and event editor destination', async () => {
  let tree: Renderer.ReactTestRenderer;
  await act(() => {
    tree = Renderer.create(
      <OwnerScreen navigation={navigation as never} route={{} as never} />,
    );
  });
  await act(() => action(tree!, '관리 매장 선택').props.onPress());
  await act(() => button(tree!, '둘째 매장').props.onPress());
  expect(mockResource).toHaveBeenLastCalledWith('/api/owner/dashboard', {
    cafeId: 'cafe-b',
  });
  expect(text(tree!)).toContain('매장별 인증 수는 제공되지 않아요');
  expect(text(tree!)).not.toContain('142');
  expect(text(tree!)).toMatch(/\b40\s+20\s+0\b/);
  expect(action(tree!, '가격 확인 요청 보기')).toBeUndefined();
  const review = tree!.root.findAll(
    node =>
      node.props.title === '리뷰 관리' &&
      typeof node.props.onPress === 'function',
  )[0];
  await act(() => review.props.onPress());
  expect(navigation.navigate).toHaveBeenCalledWith('Community', {
    tab: 'reviews',
    cafeId: 'cafe-b',
    cafeName: '둘째 매장',
  });
  const event = tree!.root.findAll(
    node =>
      node.props.title === '이벤트 등록' &&
      typeof node.props.onPress === 'function',
  )[0];
  await act(() => event.props.onPress());
  expect(navigation.navigate).toHaveBeenCalledWith('OwnerMenus', {
    cafeId: 'cafe-b',
    mode: 'event',
  });
  await act(() => tree!.unmount());
});
test('owner can inspect a price request and explicitly accept its reported price', async () => {
  (api.post as jest.Mock).mockResolvedValue({
    ...mockRequest,
    status: 'RESOLVED',
  });
  let tree: Renderer.ReactTestRenderer;
  await act(() => {
    tree = Renderer.create(
      <OwnerScreen navigation={navigation as never} route={{} as never} />,
    );
  });
  await act(() => action(tree!, '가격 확인 요청 보기').props.onPress());
  expect(text(tree!)).toContain('3,300원');
  expect(text(tree!)).toContain('메뉴판');
  await act(async () => button(tree!, '제보 가격 승인').props.onPress());
  expect(api.post).toHaveBeenCalledWith(
    '/api/owner/price-requests/request-1/resolve',
    { decision: 'ACCEPT', expectedPrice: 3000 },
  );
  expect(mockReload).toHaveBeenCalled();
  await act(() => tree!.unmount());
});

test('owner can reject a price request without accepting its price', async () => {
  (api.post as jest.Mock).mockResolvedValue({ status: 'REJECTED' });
  let tree!: Renderer.ReactTestRenderer;
  await act(() => {
    tree = Renderer.create(
      <OwnerScreen navigation={navigation as never} route={{} as never} />,
    );
  });
  await act(() => action(tree, '가격 확인 요청 보기').props.onPress());
  await act(async () => button(tree, '제보 거절').props.onPress());
  expect(api.post).toHaveBeenCalledWith(
    '/api/owner/price-requests/request-1/resolve',
    { decision: 'REJECT', expectedPrice: 3000 },
  );
  await act(() => tree.unmount());
});
test('event registration entry opens current deal editor directly after menus load', async () => {
  let tree: Renderer.ReactTestRenderer;
  await act(() => {
    tree = Renderer.create(
      <OwnerMenusScreen
        navigation={navigation as never}
        route={{ params: { cafeId: 'cafe-a', mode: 'event' } } as never}
      />,
    );
  });
  expect(
    tree!.root
      .findAllByType(Modal)
      .some(
        node =>
          node.props.visible && text(tree!).includes('타임딜 · 재고 관리'),
      ),
  ).toBe(true);
  await act(() => tree!.unmount());
});
