import React from 'react';
import Renderer, { act } from 'react-test-renderer';
import { Text } from 'react-native';
import OwnerMenusScreen from '../src/screens/owner/OwnerMenusScreen';
import { api } from '../src/app/api';
let mockDeals: any[] = [];
let mockMenusLoading = false;
const mockReload = jest.fn();
const mockMenu = {
  id: '1',
  cafeId: '101',
  name: '커피',
  size: 'Regular',
  temperature: 'ICE',
  price: 3000,
  available: true,
};
jest.mock('../src/app/api', () => ({
  api: { get: jest.fn(), post: jest.fn(), patch: jest.fn(), delete: jest.fn() },
  useResource: (p: string) => ({
    data:
      p === '/api/owner/dashboard'
        ? { cafes: [{ id: '101', name: '내 매장' }], deals: [] }
        : p === '/api/owner/deals'
        ? mockDeals
        : p.endsWith('/menus') && !mockMenusLoading
        ? [
            mockMenu,
            { ...mockMenu, id: '2', name: '라떼', price: 2400, temperature: 'HOT' },
            { ...mockMenu, id: '3', name: '품절 메뉴', available: false },
          ]
        : undefined,
    error: null,
    loading: p.endsWith('/menus') && mockMenusLoading,
    reload: mockReload,
    updateData: (update: (deals: typeof mockDeals) => typeof mockDeals) => {
      if (p === '/api/owner/deals') mockDeals = update(mockDeals);
    },
  }),
}));
jest.mock('../src/app/native', () => ({
  native: { randomHex: jest.fn(async () => 'stable-event-request-key') },
}));
jest.mock('react-native-safe-area-context', () => ({
  SafeAreaView: require('react-native').View,
}));
const nav = { navigate: jest.fn(), addListener: jest.fn(() => jest.fn()) };
const button = (tree: Renderer.ReactTestRenderer, label: string) =>
  tree.root.findAll(
    n => n.props.label === label && typeof n.props.onPress === 'function',
  )[0];
const field = (tree: Renderer.ReactTestRenderer, label: string) =>
  tree.root.findAll(
    n => n.props.label === label && typeof n.props.onChangeText === 'function',
  )[0];
const action = (tree: Renderer.ReactTestRenderer, label: string) =>
  tree.root.findAll(n => n.props.accessibilityLabel === label && typeof n.props.onPress === 'function')[0];
beforeEach(() => {
  jest.clearAllMocks();
  mockDeals = [];
  mockMenusLoading = false;
  jest.useFakeTimers().setSystemTime(new Date('2026-11-30T10:00:00Z'));
});
afterEach(() => jest.useRealTimers());
test('event editor saves Korean input as UTC, scopes menu options, and ignores rapid duplicate save taps', async () => {
  jest.mocked(api.post).mockResolvedValue({} as any);
  let tree!: Renderer.ReactTestRenderer;
  await act(() => {
    tree = Renderer.create(
      <OwnerMenusScreen
        navigation={nav as any}
        route={{ params: { cafeId: '101', mode: 'event' } } as any}
      />,
    );
  });
  try {
    expect(action(tree, '시작 시간 (한국 시간)').props.accessibilityValue.text).toBe(
      '2026-11-30 19:00',
    );
    await act(() => {
      field(tree, '판매 가격 (원)').props.onChangeText('2500');
      field(tree, '남은 재고').props.onChangeText('2');
    });
    await act(async () => {
      button(tree, '이벤트 저장').props.onPress();
      button(tree, '이벤트 저장').props.onPress();
    });
    expect(api.post).toHaveBeenCalledTimes(1);
    expect(api.post).toHaveBeenCalledWith(
      '/api/owner/deals',
      expect.objectContaining({
        cafeId: '101',
        menuId: '1',
        price: 2500,
        stock: 2,
        startsAt: '2026-11-30T10:00:00.000Z',
        endsAt: '2026-11-30T10:15:00.000Z',
        idempotencyKey: 'stable-event-request-key',
      }),
    );
  } finally {
    await act(() => tree.unmount());
  }
});
test('editing a deal sends its revision and allows closing it without modifying held orders', async () => {
  mockDeals = [
    {
      id: 'deal-one',
      menuId: '1',
      menuName: '커피',
      cafeId: '101',
      price: 2500,
      stock: 4,
      active: true,
      startsAt: '2026-11-30T09:00:00Z',
      endsAt: '2026-11-30T11:00:00Z',
      revision: 7,
    },
  ];
  jest.mocked(api.patch).mockResolvedValue({} as any);
  jest.mocked(api.delete)
    .mockRejectedValueOnce(new Error('종료 요청에 실패했습니다.'))
    .mockResolvedValueOnce({} as any);
  let tree!: Renderer.ReactTestRenderer;
  await act(() => {
    tree = Renderer.create(
      <OwnerMenusScreen
        navigation={nav as any}
        route={{ params: { cafeId: '101' } } as any}
      />,
    );
  });
  const open = () =>
    tree.root.findAll(
      n =>
        typeof n.props.onPress === 'function' &&
        n.props.accessibilityLabel === '이벤트 수정',
    )[0];
  try {
    await act(() => open().props.onPress());
    expect(button(tree, '이벤트 종료')).toBeDefined();
    expect(action(tree, '대상 메뉴')).toBeUndefined();
    await act(async () => button(tree, '이벤트 저장').props.onPress());
    expect(api.patch).toHaveBeenCalledWith(
      '/api/owner/deals/deal-one',
      expect.objectContaining({ revision: 7, menuId: '1' }),
    );
    await act(() => open().props.onPress());
    await act(async () => button(tree, '이벤트 종료').props.onPress());
    expect(button(tree, '이벤트 종료')).toBeDefined();
    expect(open()).toBeDefined();
    await act(async () => button(tree, '이벤트 종료').props.onPress());
    expect(api.delete).toHaveBeenCalledWith('/api/owner/deals/deal-one');
    expect(open()).toBeUndefined();
    expect(action(tree, '이벤트 등록')).toBeDefined();
  } finally {
    await act(() => tree.unmount());
  }
});

test('판매 중인 옵션과 시작 시각을 바꾸면 정가와 자정을 넘기는 종료 시각이 함께 바뀐다', async () => {
  let tree!: Renderer.ReactTestRenderer;
  await act(() => {
    tree = Renderer.create(<OwnerMenusScreen navigation={nav as never}
      route={{ params: { cafeId: '101', mode: 'event' } } as never} />);
  });
  try {
    await act(() => action(tree, '대상 메뉴').props.onPress());
    expect(action(tree, '아이스 품절 메뉴 · 레귤러, 정가 3,000원')).toBeUndefined();
    await act(() => action(tree, '핫 라떼 · 레귤러, 정가 2,400원').props.onPress());
    expect(field(tree, '판매 가격 (원)').props.value).toBe('2400');
    await act(() => action(tree, '시작 시간 (한국 시간)').props.onPress());
    const pick = (time: string) => tree.root.findAllByType(Text).find(
      node => typeof node.props.onPress === 'function' && node.props.children.join('') === time,
    )!.props.onPress();
    await act(() => { pick('23시'); pick('55분'); });
    await act(() => button(tree, '선택 완료').props.onPress());
    expect(action(tree, '종료 시간 (한국 시간)').props.accessibilityValue.text).toBe('2026-12-01 00:10');
    await act(() => action(tree, '종료 시간 (한국 시간)').props.onPress());
    await act(() => pick('27분'));
    await act(() => button(tree, '취소').props.onPress());
    await act(async () => button(tree, '이벤트 저장').props.onPress());
    expect(api.post).toHaveBeenCalledWith('/api/owner/deals', expect.objectContaining({
      menuId: '2', price: 2400, startsAt: '2026-11-30T14:55:00.000Z', endsAt: '2026-11-30T15:10:00.000Z',
    }));
  } finally {
    await act(() => tree.unmount());
  }
});

test('메뉴를 기다릴 때도 이벤트 입력창이 열리고 닫은 뒤 늦은 응답이 와도 다시 열리지 않는다', async () => {
  mockMenusLoading = true;
  const screen = () => <OwnerMenusScreen navigation={nav as never}
    route={{ params: { cafeId: '101', mode: 'event' } } as never} />;
  let tree!: Renderer.ReactTestRenderer;
  await act(() => { tree = Renderer.create(screen()); });
  try {
    expect(button(tree, '이벤트 저장').props.disabled).toBe(true);
    await act(() => button(tree, '닫기').props.onPress());
    mockMenusLoading = false;
    await act(() => tree.update(screen()));
    expect(button(tree, '이벤트 저장')).toBeUndefined();
    expect(action(tree, '커피 상세 수정')).toBeDefined();
  } finally {
    await act(() => tree.unmount());
  }
});

test('점주 메뉴의 한글 온도 선택을 기존 서버 옵션으로 저장한다', async () => {
  let tree!: Renderer.ReactTestRenderer;
  await act(() => {
    tree = Renderer.create(<OwnerMenusScreen navigation={nav as never}
      route={{ params: { cafeId: '101' } } as never} />);
  });
  try {
    await act(() => action(tree, '커피 상세 수정').props.onPress());
    expect(action(tree, '온도 아이스').props.accessibilityState.checked).toBe(true);
    await act(() => action(tree, '온도 핫').props.onPress());
    await act(async () => button(tree, '메뉴 저장').props.onPress());
    expect(api.patch).toHaveBeenCalledWith('/api/owner/menus/1', expect.objectContaining({
      temperature: 'HOT', size: 'Regular', name: '커피',
    }));
  } finally {
    await act(() => tree.unmount());
  }
});
