import React from 'react';
import Renderer, { act } from 'react-test-renderer';
import { Text } from 'react-native';
import OwnerMenusScreen from '../src/screens/owner/OwnerMenusScreen';
import { api } from '../src/app/api';
let mockDeals: any[] = [];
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
        : p.endsWith('/menus')
        ? [mockMenu]
        : undefined,
    error: null,
    loading: false,
    reload: mockReload,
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
beforeEach(() => {
  jest.clearAllMocks();
  mockDeals = [];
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
    expect(field(tree, '시작 시간 (한국 시간)').props.value).toBe(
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
  jest.mocked(api.delete).mockResolvedValue({} as any);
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
        n.findAllByType(Text).some(t => t.props.children === '수정'),
    )[0];
  try {
    await act(() => open().props.onPress());
    expect(button(tree, '이벤트 종료')).toBeDefined();
    await act(async () => button(tree, '이벤트 저장').props.onPress());
    expect(api.patch).toHaveBeenCalledWith(
      '/api/owner/deals/deal-one',
      expect.objectContaining({ revision: 7, menuId: '1' }),
    );
    await act(() => open().props.onPress());
    await act(async () => button(tree, '이벤트 종료').props.onPress());
    expect(api.delete).toHaveBeenCalledWith('/api/owner/deals/deal-one');
  } finally {
    await act(() => tree.unmount());
  }
});
