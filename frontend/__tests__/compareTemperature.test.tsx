import React from 'react';
import Renderer, { act } from 'react-test-renderer';
import CompareScreen from '../src/screens/cafe/CompareScreen';
import { DEFAULT_PREFERENCES } from '../src/app/domain';
import { usePersonalStore } from '../src/store/personalStore';
import {
  useExploreSession,
  DEFAULT_MAP_CENTER,
} from '../src/screens/map/exploreSession';
const mockUseResource = jest.fn();
jest.mock('../src/app/api', () => ({
  useResource: (path: string, query: unknown) => mockUseResource(path, query),
  // 사이즈 묶음마다 읽는 비교 요청도 조건 하나씩 같은 모의 함수로 기록합니다.
  useResources: (path: string, queries: unknown[]) => {
    const results = queries.map(query => mockUseResource(path, query));
    return {
      data: results.map(result => result?.data),
      loading: results.some(result => result?.loading),
      error: results.find(result => result?.error)?.error ?? null,
      reload: jest.fn(),
    };
  },
}));
jest.mock('react-native-safe-area-context', () => ({
  SafeAreaView: require('react-native').View,
}));
let tree: Renderer.ReactTestRenderer | undefined;
const request = () =>
  mockUseResource.mock.calls
    .filter(([path]) => path === '/api/menus/compare')
    .slice(-1)[0][1];
// 가격판 숫자와 '원'은 글꼴이 달라 나눠 그리므로, 읽기 이름(접근성 라벨)으로 평균 금액을 확인합니다.
const average = () =>
  tree!.root.findAll(n => n.props.testID === 'comparison-average')[0].props
    .accessibilityLabel;
async function mount(menu: string) {
  await act(async () => {
    tree = Renderer.create(
      <CompareScreen
        {...({
          navigation: { navigate: jest.fn(), goBack: jest.fn() },
          route: { params: { menu } },
        } as unknown as React.ComponentProps<typeof CompareScreen>)}
      />,
    );
  });
}
async function select(menu: string) {
  await act(() =>
    tree!.root
      .findAll(
        n =>
          n.props.testID === 'compare-menu' &&
          typeof n.props.onPress === 'function',
      )[0]
      .props.onPress(),
  );
  let option: Renderer.ReactTestInstance | null =
    tree!.root
      .findAll(n => n.props.children === menu)
      .find(n => n.parent?.props.accessibilityState !== undefined) ?? null;
  while (option && typeof option.props.onPress !== 'function')
    option = option.parent;
  await act(() => option!.props.onPress());
}
beforeEach(() => {
  mockUseResource
    .mockReset()
    .mockReturnValue({
      data: undefined,
      loading: false,
      error: null,
      reload: jest.fn(),
    });
  usePersonalStore.setState({
    preferences: {
      ...DEFAULT_PREFERENCES,
      temperatures: ['HOT'],
      sizes: ['Regular'],
    },
  });
  useExploreSession.setState({
    center: DEFAULT_MAP_CENTER,
    cafes: [
      {
        id: '1',
        name: '카페',
        address: '주소',
        latitude: 37.6,
        longitude: 126.8,
        menus: [
          {
            id: 'hot',
            cafeId: '1',
            name: '아메리카노',
            size: 'Regular',
            temperature: 'HOT',
            price: 2000,
            caffeineMg: null,
          },
          {
            id: 'ice',
            cafeId: '1',
            name: '아메리카노',
            size: 'Regular',
            temperature: 'ICE',
            price: 2500,
            caffeineMg: null,
          },
        ],
      },
    ],
  });
});
afterEach(async () => {
  await act(async () => {
    tree?.unmount();
  });
  tree = undefined;
});
test('HOT preference still requests ICE for an explicitly iced menu and displays the API price', async () => {
  mockUseResource.mockReturnValue({
    data: {
      items: [
        {
          cafeId: '1',
          cafeName: 'DB 카페',
          price: 2300,
          size: 'Regular',
          temperature: 'ICE',
        },
      ],
    },
    loading: false,
    error: null,
    reload: jest.fn(),
  });
  await mount('아이스 아메리카노');
  expect(request()).toMatchObject({
    menu: '아이스 아메리카노',
    temperature: 'ICE',
  });
  expect(average()).toBe('2,300원');
});
test('비교 조건에서 핫을 고르면 아이스 메뉴 이름이 목록과 요청에서 빠진다', async () => {
  const menuLabels = () => tree!.root
    .findAll(n => typeof n.props.onPress === 'function' && n.props.accessibilityState?.selected !== undefined)
    .flatMap(n => n.findAll(child => typeof child.props.children === 'string').map(child => child.props.children))
    .filter(label => label !== '아이스' && label !== '핫');
  const pressTemperature = async (label: string) => {
    const button = tree!.root.findAll(n => n.props.accessibilityLabel === label && typeof n.props.onPress === 'function')[0];
    await act(() => button.props.onPress());
  };
  await mount('아이스 아메리카노');
  await act(() => tree!.root.findAll(n => n.props.testID === 'compare-menu' && typeof n.props.onPress === 'function')[0]
    .props.onPress());
  expect(menuLabels()).toContain('아이스 아메리카노');

  await pressTemperature('핫');
  expect(menuLabels()).not.toContain('아이스 아메리카노');
  expect(menuLabels()).toEqual(expect.arrayContaining(['아메리카노', '카페라떼']));
  expect(request()).toMatchObject({ menu: '아메리카노', temperature: 'HOT' });

  await pressTemperature('아이스');
  expect(menuLabels()).toContain('아이스 아메리카노');
  expect(menuLabels()).not.toContain('아메리카노');
  expect(request()).toMatchObject({ menu: '아이스 아메리카노', temperature: 'ICE' });
});
test('changing the menu recomputes request and cached option temperatures without changing preferences', async () => {
  await mount('아메리카노');
  expect(request().temperature).toBe('HOT');
  expect(average()).toBe('2,000원');
  await select('아이스 아메리카노');
  expect(request()).toMatchObject({
    menu: '아이스 아메리카노',
    temperature: 'ICE',
  });
  expect(average()).toBe('2,500원');
  await select('카페라떼');
  expect(request()).toMatchObject({ menu: '카페라떼', temperature: 'HOT' });
  expect(usePersonalStore.getState().preferences.temperatures).toEqual(['HOT']);
});
