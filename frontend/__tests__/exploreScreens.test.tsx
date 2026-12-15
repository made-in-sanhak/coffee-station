import React from 'react';
import { BUSY_DELAY_MS } from '../src/components/common/useDelayedBusy';
import Renderer, { act } from 'react-test-renderer';
import { Keyboard, Linking, Modal, ScrollView, StyleSheet, Text, TextInput } from 'react-native';
import HomeScreen from '../src/screens/home/HomeScreen';
import MapScreen from '../src/screens/map/MapScreen';
import { sheetStops, sheetTarget } from '../src/screens/map/useMapSheet';
import PlaceSearchScreen from '../src/screens/map/PlaceSearchScreen';
import LocationPermissionScreen from '../src/screens/onboarding/LocationPermissionScreen';
import CafeDetailScreen from '../src/screens/cafe/CafeDetailScreen';
import CompareScreen from '../src/screens/cafe/CompareScreen';
import { DEFAULT_PREFERENCES } from '../src/app/domain';
import { usePersonalStore } from '../src/store/personalStore';
import { mapParkPreferences } from '../src/integration/parkPreferences';
import { useKakaoSettingsStore } from '../src/store/kakaoSettingsStore';
import {
  DEFAULT_MAP_CENTER,
  useExploreSession,
} from '../src/screens/map/exploreSession';

const mockResources: Record<string, unknown> = {};
const mockSecureSet = jest.fn().mockResolvedValue(undefined);
const mockRequestLocation = jest.fn();
const mockGetLocation = jest.fn().mockRejectedValue(new Error('권한 없음'));
const mockRecognizeSpeech = jest.fn();
const mockResourceQuery = jest.fn();
const mockPriceReload = jest.fn();
const mockSizeReload = jest.fn();
const mockPriceState = { loading: false, error: null as string | null, errorStatus: null as number | null };
const mockDetailState = { loading: false, menuError: null as string | null };
const mockSizeState = { error: null as string | null };
let mockMapFocused = true;
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useIsFocused: () => mockMapFocused,
}));
jest.mock('../src/app/api', () => ({
  useResource: (path: string, query?: unknown, enabled?: boolean) => {
    mockResourceQuery(path, query, enabled);
    return {
      data: mockResources[path],
      loading: false,
      error: null,
      reload: () => {},
      ...(path === '/api/cafes' && query ? { ...mockPriceState, reload: mockPriceReload } : {}),
      ...(path === '/api/cafes/7' ? { loading: mockDetailState.loading } : {}),
      ...(path === '/api/cafes/7/menus' ? { error: mockDetailState.menuError } : {}),
      ...(path === '/api/cafes/options' ? { ...mockSizeState, reload: mockSizeReload } : {}),
    };
  },
  // 가격 비교는 사이즈 묶음에 속한 사이즈마다 같은 경로를 읽습니다. 조건 하나하나를 useResource 처럼 기록합니다.
  useResources: (path: string, queries: unknown[], enabled?: boolean) => {
    queries.forEach(query => mockResourceQuery(path, query, enabled));
    return {
      data: queries.map(() => mockResources[path]),
      ...mockPriceState,
      reload: mockPriceReload,
    };
  },
}));
jest.mock('../src/app/native', () => ({
  native: {
    secureSet: (...args: unknown[]) => mockSecureSet(...args),
    getLocation: () => mockGetLocation(),
    requestLocation: () => mockRequestLocation(),
    recognizeSpeech: () => mockRecognizeSpeech(),
  },
}));
jest.mock('react-native-safe-area-context', () => ({
  SafeAreaView: require('react-native').View,
}));
jest.mock('react-native-webview', () => {
  const renderer = require('react');
  const { View } = require('react-native');
  return {
    WebView: renderer.forwardRef(function MockWebView(
      props: Record<string, unknown>,
      ref: unknown,
    ) {
      renderer.useImperativeHandle(ref, () => ({ injectJavaScript: () => {} }));
      return renderer.createElement(View, props);
    }),
  };
});

const navigation = () => ({
  navigate: jest.fn(),
  goBack: jest.fn(),
  popTo: jest.fn(),
  canGoBack: () => true,
});
const byId = (tree: Renderer.ReactTestRenderer, id: string) =>
  tree.root.findAll(
    node =>
      node.props.testID === id && typeof node.props.onPress === 'function',
  )[0];
const byLabel = (tree: Renderer.ReactTestRenderer, label: string) =>
  tree.root.findAll(
    node =>
      (node.props.label === label || node.props.accessibilityLabel === label) &&
      typeof node.props.onPress === 'function',
  )[0];
const props = <T,>(nav: ReturnType<typeof navigation>, params?: unknown) =>
  ({ navigation: nav, route: { params } } as unknown as T);

beforeEach(() => {
  jest.useFakeTimers();
  mockMapFocused = true;
  mockSecureSet.mockReset().mockResolvedValue(undefined);
  mockRequestLocation.mockReset();
  mockRecognizeSpeech.mockReset();
  mockResourceQuery.mockClear();
  mockGetLocation.mockClear();
  mockPriceReload.mockClear();
  mockSizeReload.mockClear();
  mockPriceState.loading = false;
  mockDetailState.loading = false;
  mockDetailState.menuError = null;
  mockPriceState.error = mockSizeState.error = null;
  mockPriceState.errorStatus = null;
  Object.keys(mockResources).forEach(key => delete mockResources[key]);
  usePersonalStore.setState({
    preferences: {
      ...DEFAULT_PREFERENCES,
      menus: ['아이스 아메리카노'],
      sizes: ['Large'],
    },
    hydrated: true,
    onboarded: false,
    purchases: [],
    favoriteIds: [],
  });
  useKakaoSettingsStore.getState().loadSettings({ kakaoMapJsKey: 'map-only' });
  useExploreSession.setState({
    center: DEFAULT_MAP_CENTER,
    cafes: [],
    placeName: '',
    pin: null,
    command: null,
  });
});
afterEach(() => jest.useRealTimers());

// 네이티브에서 지도 영역이 처음 배치되는 시점을 재현한다.
async function layoutMap(tree: Renderer.ReactTestRenderer) {
  await act(() => tree.root.findAllByProps({ testID: 'original-map-screen' })[0].props.onLayout({
    nativeEvent: { layout: { width: 390, height: 660 } },
  }));
}

test('지도 첫 진입은 이미 허용한 기기 위치를 사용하고 권한 창을 띄우지 않는다', async () => {
  const coordinate = { latitude: 37.401, longitude: 126.81 };
  mockGetLocation.mockResolvedValueOnce(coordinate);
  const mapProps = props<React.ComponentProps<typeof MapScreen>>(navigation());
  let tree!: Renderer.ReactTestRenderer;
  await act(async () => { tree = Renderer.create(<MapScreen {...mapProps} />); });
  try {
    expect(useExploreSession.getState().center).toEqual(coordinate);
    expect(useExploreSession.getState().command).toMatchObject({ currentLocation: true });
    expect(mockRequestLocation).not.toHaveBeenCalled();
  } finally {
    await act(() => tree.unmount());
  }
});

test('첫 위치 응답이 늦어도 이미 시작한 행신역 검색을 되돌리지 않는다', async () => {
  let resolve!: (position: { latitude: number; longitude: number }) => void;
  mockGetLocation.mockReturnValueOnce(new Promise(done => { resolve = done; }));
  const mapProps = props<React.ComponentProps<typeof MapScreen>>(navigation());
  let tree!: Renderer.ReactTestRenderer;
  await act(() => { tree = Renderer.create(<MapScreen {...mapProps} />); });
  try {
    await act(() => useExploreSession.getState().search('행신역'));
    await act(async () => resolve({ latitude: 37.401, longitude: 126.81 }));
    expect(useExploreSession.getState().command).toMatchObject({ type: 'search', query: '행신역' });
  } finally {
    await act(() => tree.unmount());
  }
});

test('지도 오류와 재시도는 검색창과 매장 목록 사이의 보이는 영역에 둔다', async () => {
  const mapProps = props<React.ComponentProps<typeof MapScreen>>(navigation());
  let tree!: Renderer.ReactTestRenderer;
  await act(() => { tree = Renderer.create(<MapScreen {...mapProps} />); });
  const element = (testID: string) => tree.root.findAllByProps({ testID })[0];
  const layout = (y: number, height: number) => ({ nativeEvent: { layout: { y, height } } });
  try {
    expect(element('map-top-controls')).toBeDefined();
    expect(tree.root.findAll(node => typeof node.props.source?.html === 'string')).toHaveLength(0);
    await layoutMap(tree);
    const document = tree.root.findAll(node => typeof node.props.source?.html === 'string')[0];
    await act(() => element('map-top-controls').props.onLayout(layout(8, 108)));
    await act(() => element('map-list-dock').props.onLayout(layout(305, 355)));
    expect(StyleSheet.flatten(element('map-loading').props.style)).toMatchObject({ top: 116, bottom: 355 });
    await act(() => document.props.onError());
    expect(byId(tree, 'map-retry')).toBeDefined();
    const bounds = () => StyleSheet.flatten(element('map-fallback').props.style);
    expect(bounds()).toMatchObject({ top: 116, bottom: 355 });
    await act(() => element('map-list-dock').props.onLayout(layout(565, 95)));
    expect(bounds()).toMatchObject({ top: 116, bottom: 95 });
    await act(() => byId(tree, 'map-retry').props.onPress());
    expect(element('map-loading')).toBeDefined();
    expect(element('map-fallback')).toBeUndefined();
  } finally {
    await act(() => tree.unmount());
  }
});

test('점주 센터 아래 열린 지도는 돌아온 뒤 로딩을 시작하고 준비된 지도는 유지한다', async () => {
  mockMapFocused = false;
  const mapProps = props<React.ComponentProps<typeof MapScreen>>(navigation());
  let tree!: Renderer.ReactTestRenderer;
  await act(() => { tree = Renderer.create(<MapScreen {...mapProps} />); });
  await layoutMap(tree);
  const document = () => tree.root.findAll(node => typeof node.props.source?.html === 'string')[0];
  try {
    await act(() => jest.advanceTimersByTime(16000));
    expect(byId(tree, 'map-retry')).toBeUndefined();
    expect(document()).toBeUndefined();

    mockMapFocused = true;
    await act(() => tree.update(<MapScreen {...mapProps} />));
    const loadedDocument = document();
    expect(loadedDocument).toBeDefined();
    await act(() => loadedDocument.props.onMessage({ nativeEvent: { data: '{"type":"ready"}' } }));

    mockMapFocused = false;
    await act(() => tree.update(<MapScreen {...mapProps} />));
    expect(document()).toBe(loadedDocument);
  } finally {
    await act(() => tree.unmount());
  }
});

test('지도와 비교 조건에서 지원되는 항목만 선택할 수 있고 온도 선택기는 없다', async () => {
  let tree!: Renderer.ReactTestRenderer;
  await act(() => {
    tree = Renderer.create(<MapScreen {...props<React.ComponentProps<typeof MapScreen>>(navigation())} />);
  });
  try {
    expect(mockResourceQuery).toHaveBeenCalledWith('/api/cafes',
      expect.objectContaining({ menu: '아메리카노', temperature: 'ICE' }), true);
    expect(byLabel(tree, '핫')).toBeUndefined();
    expect(byLabel(tree, '아이스')).toBeUndefined();
    await act(() => byLabel(tree, '조건').props.onPress());
    await act(() => byLabel(tree, '바닐라라떼').props.onPress());
    expect(mockResourceQuery).toHaveBeenCalledWith('/api/cafes',
      { ...DEFAULT_MAP_CENTER, radius: 1000 }, true);
    for (const label of ['영업 중', '드라이브스루']) {
      const option = tree.root.findAll(node => node.props.accessibilityLabel === label && node.props.accessibilityRole === 'button')[0];
      expect(option.props.accessibilityState.disabled).toBe(true);
      expect(option.props.onPress).toBeUndefined();
    }
    expect(byLabel(tree, '핫')).toBeUndefined();
    expect(byLabel(tree, '아이스')).toBeUndefined();
    expect(byLabel(tree, '다른 메뉴')).toBeUndefined();
    await act(() => byLabel(tree, '카페라떼').props.onPress());
    expect(mockResourceQuery).toHaveBeenLastCalledWith('/api/cafes',
      expect.objectContaining({ menu: '카페라떼', temperature: 'ICE' }), true);
  } finally {
    await act(() => tree.unmount());
  }
});

test.each([
  [['알 수 없는 메뉴', '카페라떼'], '카페라떼'],
  [['예전 메뉴'], '아메리카노'],
  [['아이스 아메리카노'], '아메리카노'],
] as const)('구버전 취향 %j으로도 요청을 생략하지 않고 지원 메뉴와 온도로 조회한다', async (menus, expected) => {
  usePersonalStore.setState({
    preferences: { ...DEFAULT_PREFERENCES, menus: [...menus], temperatures: ['HOT'] },
  });
  let tree!: Renderer.ReactTestRenderer;
  await act(() => {
    tree = Renderer.create(<MapScreen {...props<React.ComponentProps<typeof MapScreen>>(navigation())} />);
  });
  try {
    expect(mockResourceQuery).toHaveBeenCalledWith('/api/cafes',
      expect.objectContaining({ menu: expected, temperature: 'HOT' }), true);
    await act(() => byId(tree, 'menu-filter-AMERICANO').props.onPress());
    const ui = JSON.stringify(tree.toJSON());
    expect(ui).not.toMatch(/준비 중|JavaScript 키/);
    expect(byLabel(tree, '지도 설정')).toBeUndefined();
    expect(ui).toContain('카페라떼');
    expect(usePersonalStore.getState().preferences.menus).toEqual(menus);
  } finally {
    await act(() => tree.unmount());
  }
});

test('선호 메뉴를 먼저 표시하고 상단에서 바꿀 때 같은 온도의 판매 옵션만 지도에 남긴다', async () => {
  const menus = ['바닐라라떼', '콜드브루', '디카페인 아메리카노'];
  usePersonalStore.setState({ preferences: { ...DEFAULT_PREFERENCES, menus, temperatures: ['ICE'] } });
  const offers = [
    ['바닐라 라떼', 'ICE', true], ['콜드브루', 'HOT', true], ['콜드 브루', 'ICE', true],
    ['콜드브루', 'ICE', false], ['아메리카노', 'ICE', true], ['디카페인 아메리카노', 'ICE', true],
    ['바닐라빈라떼', 'ICE', true], ['콜드브루 라떼', 'ICE', true],
  ];
  mockResources['/api/cafes'] = offers.map(([name, temperature, available], i) => ({
    id: String(i), name: '매장 ' + i, latitude: 37.61, longitude: 126.83, tags: [], distance: 50,
    menus: [{ id: String(i), name, size: 'Regular', temperature, available, price: 2000 + i * 100 }],
  }));
  let tree!: Renderer.ReactTestRenderer;
  await act(() => { tree = Renderer.create(<MapScreen {...props<React.ComponentProps<typeof MapScreen>>(navigation())} />); });
  try {
    const ids = () => useExploreSession.getState().cafes.map(cafe => cafe.id);
    expect(byLabel(tree, '지도 메뉴 바닐라라떼')).toBeDefined();
    expect(ids()).toEqual(['0']);
    await act(() => byLabel(tree, '선호 메뉴 콜드브루').props.onPress());
    expect(ids()).toEqual(['2']);
    await act(() => byLabel(tree, '선호 메뉴 디카페인 아메리카노').props.onPress());
    expect(ids()).toEqual(['5']);
    expect(mockResourceQuery.mock.calls.some(([path, q, enabled]) =>
      path === '/api/cafes' && enabled && menus.includes(q?.menu))).toBe(false);
  } finally { await act(() => tree.unmount()); }
});

test('지도 옵션에서 추가 메뉴 지원을 알리면 매장 전체 목록을 받지 않고 해당 메뉴 가격과 DT를 쓴다', async () => {
  usePersonalStore.setState({ preferences: { ...DEFAULT_PREFERENCES, menus: ['바닐라라떼'], temperatures: ['ICE'] } });
  mockResources['/api/cafes/options'] = { sizes: ['Regular'], menus: ['바닐라라떼'] };
  mockResources['/api/cafes'] = [{ ...cachedCafe, tags: ['DT'], menus: [{ ...cachedCafe.menus[0], name: '바닐라라떼' }] }];
  let tree!: Renderer.ReactTestRenderer;
  await act(() => { tree = Renderer.create(<MapScreen {...props<React.ComponentProps<typeof MapScreen>>(navigation())} />); });
  try {
    await act(() => byLabel(tree, '조건').props.onPress());
    await act(() => byLabel(tree, '드라이브스루').props.onPress());
    expect(byLabel(tree, '카페 1곳 보기')).toBeDefined();
    expect(mockResourceQuery).toHaveBeenCalledWith('/api/cafes',
      expect.objectContaining({ menu: '바닐라라떼', temperature: 'ICE' }), true);
    expect(mockResourceQuery).not.toHaveBeenCalledWith('/api/cafes', { ...DEFAULT_MAP_CENTER, radius: 1000 }, true);
  } finally { await act(() => tree.unmount()); }
});

test('드라이브스루는 매장 목록에 등록된 곳만 걸러 내고 해제하면 처음 가격 조회로 복귀한다', async () => {
  mockResources['/api/cafes'] = [
    { ...cachedCafe, tags: ['DT'] },
    { ...cachedCafe, id: '20', name: '시설 미확인 카페', tags: [] },
  ];
  let tree!: Renderer.ReactTestRenderer;
  await act(() => { tree = Renderer.create(<MapScreen {...props<React.ComponentProps<typeof MapScreen>>(navigation())} />); });
  try {
    await act(() => byLabel(tree, '조건').props.onPress());
    expect(byLabel(tree, '카페 2곳 보기')).toBeDefined();
    await act(() => byLabel(tree, '드라이브스루').props.onPress());
    expect(byLabel(tree, '카페 1곳 보기')).toBeDefined();
    await act(() => byLabel(tree, '드라이브스루').props.onPress());
    expect(byLabel(tree, '카페 2곳 보기')).toBeDefined();
  } finally { await act(() => tree.unmount()); }
});

test('지도 위치 버튼에서 권한이 거절되면 위치 권한 안내를 연다', async () => {
  mockRequestLocation.mockRejectedValueOnce(Object.assign(new Error('위치 권한이 필요합니다.'), { code: 'E_PERMISSION' }));
  const nav = navigation();
  let tree!: Renderer.ReactTestRenderer;
  await act(() => {
    tree = Renderer.create(<MapScreen {...props<React.ComponentProps<typeof MapScreen>>(nav)} />);
  });
  try {
    await act(async () => { await byId(tree, 'map-location').props.onPress(); });
    expect(nav.navigate).not.toHaveBeenCalled();
    await act(() => byLabel(tree, '현재 위치 권한 안내').props.onPress());
    expect(nav.navigate).toHaveBeenCalledWith('LocationPermission');
    expect(useExploreSession.getState().center).toEqual(DEFAULT_MAP_CENTER);
  } finally {
    await act(() => tree.unmount());
  }
});

test('카카오 장소 검색의 부가 정보와 기기 위치의 정확도는 매장 조회에 섞이지 않는다', async () => {
  const point = { latitude: 37.61231, longitude: 126.8345 };
  const session = useExploreSession.getState();
  session.search('행신역');
  const commandId = useExploreSession.getState().command?.id;
  const place = { ...point, id: '42', name: '행신역', address: '행신', phone: '000', placeUrl: 'about:blank', distance: 123 };
  const mapProps = props<React.ComponentProps<typeof MapScreen>>(navigation());
  let tree!: Renderer.ReactTestRenderer;
  await act(() => { tree = Renderer.create(<MapScreen {...mapProps} />); });
  await layoutMap(tree);
  const map = tree.root.findAll(node => typeof node.props.source?.html === 'string')[0];
  const send = (data: unknown) => map.props.onMessage({ nativeEvent: { data: JSON.stringify(data) } });
  try {
    await act(() => send({ type: 'ready' }));
    await act(() => send({ type: 'placeSearch', commandId, place }));
    expect(useExploreSession.getState()).toMatchObject({ placeName: '행신역' });
    expect(useExploreSession.getState().center).toEqual(point);
    expect(useExploreSession.getState().command).toBeNull();
    const queries = mockResourceQuery.mock.calls.filter(([path]) => path === '/api/cafes');
    expect(queries[queries.length - 1][1]).toEqual({
      ...point, radius: 1000, menu: '아메리카노', temperature: 'ICE', sort: 'price',
    });
    const gps = { ...point, accuracy: 5, altitude: 30 };
    await act(() => session.recenter(gps, true));
    expect(useExploreSession.getState().center).toEqual(point);
    expect(useExploreSession.getState().command).toEqual(expect.objectContaining({ type: 'center', coordinate: point }));
  } finally {
    await act(() => tree.unmount());
  }
});

test('새 검색 이후 늦은 검색 결과를 버리고 실패한 검색은 재진입 때 반복하지 않는다', async () => {
  const session = useExploreSession.getState();
  session.search('이전 장소');
  const previous = useExploreSession.getState().command?.id;
  const mapProps = props<React.ComponentProps<typeof MapScreen>>(navigation());
  let tree!: Renderer.ReactTestRenderer;
  await act(() => { tree = Renderer.create(<MapScreen {...mapProps} />); });
  await layoutMap(tree);
  const map = tree.root.findAll(node => typeof node.props.source?.html === 'string')[0];
  const send = (data: unknown) => map.props.onMessage({ nativeEvent: { data: JSON.stringify(data) } });
  try {
    await act(() => send({ type: 'ready' }));
    await act(() => session.search('ㅁㅁ'));
    const commandId = useExploreSession.getState().command?.id;
    await act(() => send({ type: 'placeSearch', commandId: previous, place: {
      id: '2', name: '늦은 결과', address: '', latitude: 37, longitude: 127,
    } }));
    expect(useExploreSession.getState().center).toEqual(DEFAULT_MAP_CENTER);
    await act(() => send({ type: 'searchError', commandId, message: '검색한 장소를 찾지 못했습니다.' }));
    expect(useExploreSession.getState().command).toBeNull();
    expect(useExploreSession.getState().placeName).toBe('');
    expect(JSON.stringify(tree.toJSON())).toContain('검색한 장소를 찾지 못했습니다.');
  } finally {
    await act(() => tree.unmount());
  }
});

test('map shows only DB cafes with a matching price, excluding duplicate SDK places and unpriced DB cafes', async () => {
  mockResources['/api/cafes'] = [
    {id:'9001',name:'SDK가 조회한 카페',address:'행신',latitude:37.5,longitude:127,
      menus:[{id:'9028',cafeId:'9001',name:'아메리카노',size:'기본',temperature:'ICE',price:1800,caffeineMg:null,available:true}]},
    {id:'9002',name:'가격 없는 DB 매장',address:'행신',latitude:37.5,longitude:127,menus:[]},
    {id:'9003',name:'HOT 전용 매장',address:'행신',latitude:37.5,longitude:127,
      menus:[{id:'9030',cafeId:'9003',name:'아메리카노',size:'기본',temperature:'HOT',price:1500,caffeineMg:null,available:true}]},
  ];
  const nav = navigation();
  let tree: Renderer.ReactTestRenderer;
  await act(() => {
    tree = Renderer.create(
      <MapScreen {...props<React.ComponentProps<typeof MapScreen>>(nav)} />,
    );
  });
  await layoutMap(tree!);
  const document = tree!.root.findAll(
    node => typeof node.props.source?.html === 'string',
  )[0];
  await act(() => {
    document.props.onMessage({ nativeEvent: { data: '{"type":"ready"}' } });
    document.props.onMessage({
      nativeEvent: {
        data: JSON.stringify({
          type: 'places',
          places: [
            {
              id: '42',
              name: 'SDK가 조회한 카페',
              address: '조회한 주소',
              latitude: 37.5,
              longitude: 127,
              distance: 150,
            },
          ],
        }),
      },
    });
  });
  expect(useKakaoSettingsStore.getState().settings.kakaoNativeAppKey).toBe('');
  expect(
    tree!.root.findAll(node => node.props.children === '가격 미등록').length,
  ).toBe(0);
  expect(byId(tree!, 'cafe-42')).toBeUndefined();
  expect(byId(tree!, 'cafe-9002')).toBeUndefined();
  expect(byId(tree!, 'cafe-9003')).toBeUndefined();
  expect(JSON.stringify(tree!.toJSON())).toContain('1,800');
  expect(useExploreSession.getState().cafes.map(cafe=>cafe.id)).not.toContain('42');
  await act(() => byId(tree!, 'cafe-9001').props.onPress());
  expect(nav.navigate).not.toHaveBeenCalled();
  await act(() => byLabel(tree!, 'SDK가 조회한 카페 상세 보기').props.onPress());
  expect(nav.navigate).toHaveBeenCalledWith(
    'CafeDetail',
    expect.objectContaining({
      cafeId: '9001',
      cafe: expect.objectContaining({
        name: 'SDK가 조회한 카페',
        latitude: 37.5,
      }),
    }),
  );
  await act(() => byLabel(tree!, '조건').props.onPress());
  await act(() => byLabel(tree!, '3천원 이하').props.onPress());
  await act(() => byLabel(tree!, '카페 1곳 보기').props.onPress());
  expect(byId(tree!, 'cafe-9001')).toBeDefined();
  await act(() => tree!.unmount());
});

test('지도 목록과 매장 상세에 시연 가격·가격 출처 표시를 하지 않는다', async () => {
  const demoMenu = { id: 'demo-offer', cafeId: '9101', name: '아메리카노', size: '기본', temperature: 'ICE',
    price: 1800, caffeineMg: null, available: true, source: 'DEMO', isDemo: true, priceScope: 'STORE' };
  const demoCafe = { id: '9101', name: '행신 테스트 카페', address: '행신', latitude: 37.5, longitude: 127, menus: [demoMenu] };
  mockResources['/api/cafes'] = [
    demoCafe,
    { id: '9102', name: '브랜드 가격 카페', address: '행신', latitude: 37.5, longitude: 127,
      menus: [{ ...demoMenu, id: 'brand-offer', cafeId: '9102', price: 2100, source: 'OWNER', isDemo: false,
        priceScope: 'BRAND' }] },
  ];
  const nav = navigation();
  let tree!: Renderer.ReactTestRenderer;
  await act(() => { tree = Renderer.create(<MapScreen {...props<React.ComponentProps<typeof MapScreen>>(nav)} />); });
  try {
    expect(byId(tree, 'cafe-9101')).toBeDefined();
    const mapText = JSON.stringify(tree.toJSON());
    expect(mapText).toContain('1,800');
    expect(mapText).not.toContain('시연');
    expect(mapText).not.toContain('점주 확인');
    expect(mapText).toContain('브랜드 기준 가격');

    mockResources['/api/cafes/9101'] = demoCafe;
    mockResources['/api/cafes/9101/menus'] = [demoMenu];
    await act(() => tree.update(
      <CafeDetailScreen {...props<React.ComponentProps<typeof CafeDetailScreen>>(nav, { cafeId: '9101', cafe: demoCafe })} />,
    ));
    const detailText = JSON.stringify(tree.toJSON());
    expect(detailText).not.toContain('시연 가격 · 확인일 미확인');
    expect(detailText).toContain('1,800');
    expect(detailText).not.toContain('가격 출처');
    expect(detailText).not.toContain('시연');
    expect(detailText).not.toContain('점주 확인');
  } finally {
    await act(() => tree.unmount());
  }
});

test('nearby stores remain individual price markers and can be selected directly', async () => {
  mockResources['/api/cafes']=['9006','9007'].map((id,index)=>({
    id,name:index?'빽다방 행신역점':'우지커피 행신역점',address:'충경로 52',latitude:37.6152,longitude:126.8353,
    menus:[{id:`offer-${id}`,cafeId:id,name:'아메리카노',size:'기본',temperature:'ICE',price:2000,caffeineMg:null,isDemo:true}],
  }));
  let tree!:Renderer.ReactTestRenderer;
  await act(()=>{tree=Renderer.create(<MapScreen {...props<React.ComponentProps<typeof MapScreen>>(navigation())} />);});
  try {
    await layoutMap(tree);
    const document=tree.root.findAll(node=>typeof node.props.source?.html==='string')[0];
    await act(()=>{
      document.props.onMessage({nativeEvent:{data:'{"type":"ready"}'}});
      document.props.onMessage({nativeEvent:{data:'{"type":"markerPress","id":"9007"}'}});
    });
    expect(tree.root.findAll(node=>node.props.testID==='marker-group-modal')).toHaveLength(0);
    expect(byId(tree,'cafe-9006')).toBeDefined();
    expect(byId(tree,'cafe-9007')).toBeDefined();
  } finally {await act(()=>tree.unmount());}
});

test('place submission sends a search command to the existing Map instead of adding another Map', async () => {
  const nav = navigation();
  let tree: Renderer.ReactTestRenderer;
  await act(() => {
    tree = Renderer.create(
      <PlaceSearchScreen
        {...props<React.ComponentProps<typeof PlaceSearchScreen>>(nav)}
      />,
    );
  });
  await act(() =>
    tree!.root.findByType(TextInput).props.onChangeText('행신역'),
  );
  await act(() => tree!.root.findByType(TextInput).props.onSubmitEditing());
  expect(useExploreSession.getState().command).toMatchObject({
    type: 'search',
    query: '행신역',
  });
  expect(nav.popTo).toHaveBeenCalledWith('Map');
  expect(nav.navigate).not.toHaveBeenCalled();
  await act(() => tree!.unmount());
});

test('the nearby list can be folded and reopened while the existing map stays mounted', async () => {
  jest.useFakeTimers();
  mockResources['/api/cafes'] = [
    {
      id: 'nearby-cafe',
      name: '주변 카페',
      latitude: 37.5,
      longitude: 127,
      menus: [
    {
      id: 'nearby-americano',
      name: '아이스 아메리카노',
      size: 'Large',
      temperature: 'ICE',
      price: 3000,
    },
  ],
},
  ];
  let tree!: Renderer.ReactTestRenderer;
  await act(() => {
    tree = Renderer.create(
      <MapScreen
        {...props<React.ComponentProps<typeof MapScreen>>(navigation())}
      />,
    );
  });
  await layoutMap(tree);
  const mapDocument = () =>
    tree.root.findAll(node => typeof node.props.source?.html === 'string')[0];
  const originalMap = mapDocument();
  expect(originalMap).toBeDefined();
  const toggle = () => byId(tree, 'map-sheet-toggle');
  expect(byId(tree, 'cafe-nearby-cafe')).toBeDefined();

  await act(() => toggle().props.onPress());
  expect(toggle().props.accessibilityState.expanded).toBe(false);
  // 접히는 동안 내용이 먼저 사라지면 흰 판이 보인다. 완료 후에만 목록을 빼야 한다.
  expect(byId(tree, 'cafe-nearby-cafe')).toBeDefined();
  await act(() => { jest.advanceTimersByTime(500); });
  expect(byId(tree, 'cafe-nearby-cafe')).toBeUndefined();
  expect(mapDocument()).toBe(originalMap);

  await act(() => toggle().props.onPress());
  expect(toggle().props.accessibilityState.expanded).toBe(true);
  expect(byId(tree, 'cafe-nearby-cafe')).toBeDefined();
  await act(() => tree.unmount());
});

test('the searched map has one location control and can retry after permission is denied', async () => {
  const denied = '위치 권한을 허용하지 않았습니다.';
  const coordinate = { latitude: 37.6123, longitude: 126.8345 };
  mockRequestLocation.mockRejectedValueOnce(new Error(denied));
  mockRequestLocation.mockResolvedValueOnce(coordinate);
  useExploreSession.setState({ placeName: '행신역' });
  const nav = navigation();
  let tree!: Renderer.ReactTestRenderer;
  await act(() => {
    tree = Renderer.create(
      <MapScreen {...props<React.ComponentProps<typeof MapScreen>>(nav)} />,
    );
  });
  const locationControls = tree.root.findAll(
    node =>
      typeof node.props.onPress === 'function' &&
      ['내 위치로 지도 이동', '현재 위치 권한 안내'].includes(
        node.props.accessibilityLabel,
      ),
    { deep: false },
  );
  expect(locationControls).toHaveLength(1);

  await act(async () => {
    await byId(tree, 'map-location').props.onPress();
  });
  expect(JSON.stringify(tree.toJSON())).toContain(denied);
  await act(async () => {
    await byId(tree, 'map-location').props.onPress();
  });
  expect(useExploreSession.getState().command).toMatchObject({
    type: 'center',
    coordinate,
    currentLocation: true,
  });
  expect(mockRequestLocation).toHaveBeenCalledTimes(2);
  expect(nav.navigate).not.toHaveBeenCalled();
  await act(() => tree.unmount());
});

test('location permission uses the device result to move the existing map', async () => {
  mockRequestLocation.mockResolvedValueOnce({
    latitude: 37.6123,
    longitude: 126.8345,
  });
  const nav = navigation();
  let tree: Renderer.ReactTestRenderer;
  await act(() => {
    tree = Renderer.create(
      <LocationPermissionScreen
        {...props<React.ComponentProps<typeof LocationPermissionScreen>>(nav)}
      />,
    );
  });
  await act(async () => {
    await byLabel(tree!, '위치 권한 허용하기').props.onPress();
  });
  expect(useExploreSession.getState().command).toMatchObject({
    type: 'center',
    coordinate: { latitude: 37.6123, longitude: 126.8345 },
    currentLocation: true,
  });
  expect(nav.popTo).toHaveBeenCalledWith('Map');
  await act(() => tree!.unmount());
});

test('voice search uses the recognized device text as the existing map command', async () => {
  mockRecognizeSpeech.mockResolvedValueOnce('행신역');
  const nav = navigation();
  let tree: Renderer.ReactTestRenderer;
  await act(() => {
    tree = Renderer.create(
      <MapScreen {...props<React.ComponentProps<typeof MapScreen>>(nav)} />,
    );
  });
  const microphone = tree!.root.findAll(
    node =>
      node.props.accessibilityLabel === '음성으로 장소 검색' &&
      typeof node.props.onPress === 'function',
  )[0];
  await act(async () => {
    await microphone.props.onPress();
  });
  expect(useExploreSession.getState().command).toMatchObject({
    type: 'search',
    query: '행신역',
  });
  expect(nav.navigate).not.toHaveBeenCalled();
  await act(() => tree!.unmount());
});

test('a cafe with no registered menus never shows the Figma sample prices and can open real directions', async () => {
  const cafe = {
    id: '42',
    name: 'SDK가 조회한 카페',
    address: '조회한 주소',
    latitude: 37.5,
    longitude: 127,
  };
  const openUrl = jest
    .spyOn(Linking, 'openURL')
    .mockResolvedValueOnce(undefined);
  const nav = navigation();
  let tree: Renderer.ReactTestRenderer;
  try {
    await act(() => {
      tree = Renderer.create(
        <CafeDetailScreen
          {...props<React.ComponentProps<typeof CafeDetailScreen>>(nav, {
            cafeId: cafe.id,
            cafe,
          })}
        />,
      );
    });
    expect(
      tree!.root.findAll(
        node => node.props.children === '등록된 메뉴 가격이 없습니다.',
      ).length,
    ).toBeGreaterThan(0);
    expect(JSON.stringify(tree!.toJSON())).not.toContain('2,000원');
    await act(async () => {
      await byLabel(tree!, '경유 길찾기').props.onPress();
    });
    expect(openUrl).toHaveBeenCalledWith(
      `https://map.kakao.com/link/to/${encodeURIComponent(cafe.name)},37.5,127`,
    );
    await act(() => byLabel(tree!, '휴게소에서 보기').props.onPress());
    expect(nav.navigate).toHaveBeenCalledWith('Community', { cafeId: '42', cafeName: cafe.name, tab: 'reviews' });
  } finally {
    await act(() => tree!.unmount());
    openUrl.mockRestore();
  }
});

test('comparison computes its average from returned prices instead of the design example', async () => {
  mockResources['/api/menus/compare'] = {
    menuName: '아메리카노',
    average: 3500,
    min: 2200,
    max: 4800,
    items: [
      {
        cafeId: '1',
        cafeName: '확인된 카페 1',
        price: 2200,
        size: 'Large',
        temperature: 'ICE',
        distance: 100,
      },
      {
        cafeId: '2',
        cafeName: '확인된 카페 2',
        price: 4800,
        size: 'Large',
        temperature: 'ICE',
        distance: 200,
      },
    ],
  };
  const nav = navigation();
  let tree: Renderer.ReactTestRenderer;
  await act(() => {
    tree = Renderer.create(
      <CompareScreen
        {...props<React.ComponentProps<typeof CompareScreen>>(nav, {
          menu: '아메리카노',
        })}
      />,
    );
  });
  const average = tree!.root.findAll(
    node => node.props.testID === 'comparison-average',
  )[0];
  expect(average.props.accessibilityLabel).toBe('3,500원');
  expect(JSON.stringify(tree!.toJSON())).toContain('3,500');
  expect(JSON.stringify(tree!.toJSON())).not.toContain('2,871원');
  await act(() => tree!.unmount());
});

test('카라멜 마키아또는 기존 취향 표기와 매장의 두 표기를 같은 조건으로 비교한다', async () => {
  const option = { menu: '카라멜 마끼아또', size: 'Large', temperature: 'ICE' };
  let tree!: Renderer.ReactTestRenderer;
  await act(() => {
    tree = Renderer.create(<CompareScreen {...props<React.ComponentProps<typeof CompareScreen>>(navigation(), option)} />);
  });
  try {
    const requests = mockResourceQuery.mock.calls.filter(([path, , enabled]) => path === '/api/menus/compare' && enabled);
    expect(new Set(requests.map(([, q]) => q.menu))).toEqual(new Set(['카라멜 마키아또', '카라멜 마끼아또']));
    expect(requests.every(([, q]) => q.temperature === 'ICE')).toBe(true);
  } finally { await act(() => tree.unmount()); }
});

test('가격 비교에서 매장을 열면 선택한 메뉴 옵션과 반경의 평균을 상세에도 표시한다', async () => {
  const center = { latitude: 37.612, longitude: 126.834 };
  const option = { menu: '카페라떼', size: '기본', temperature: 'HOT' };
  const cafe = { id: '1', name: '비교 대상 카페', address: '주소', ...center };
  const menu = {
    id: 'hot-regular',
    cafeId: cafe.id,
    name: '카페 라떼',
    size: 'Regular',
    temperature: option.temperature,
    price: 1800,
    caffeineMg: null,
  };
  useExploreSession.setState({
    center,
    cafes: [{
      ...cafe,
      id: '3',
      name: '지도에 남은 카페',
      menus: [{ ...menu, id: 'cached', cafeId: '3', price: 4500 }],
    }],
  });
  mockResources['/api/cafes/1'] = cafe;
  mockResources['/api/cafes/1/menus'] = [
    { ...menu, id: 'default', name: '아메리카노', temperature: 'ICE', price: 1500 },
    menu,
  ];
  mockResources['/api/menus/compare'] = {
    menuName: option.menu,
    average: 2800,
    min: 1800,
    max: 4500,
    items: [
      { cafeId: cafe.id, cafeName: cafe.name, price: 1800, distance: 0 },
      { cafeId: '2', cafeName: '두 번째 카페', price: 2100, distance: 200 },
      { cafeId: '3', cafeName: '지도에 남은 카페', price: 4500, distance: 900 },
    ].map(item => ({ ...item, size: option.size, temperature: option.temperature })),
  };
  const nav = navigation();
  let tree!: Renderer.ReactTestRenderer;
  try {
    await act(() => {
      tree = Renderer.create(
        <CompareScreen {...props<React.ComponentProps<typeof CompareScreen>>(nav, option)} />,
      );
    });
    const average = tree.root.findAll(node => node.props.testID === 'comparison-average')[0];
    expect(average.props.accessibilityLabel).toBe('2,800원');
    const compareQuery = { ...option, ...center, radius: 1000, sort: 'price' };
    expect(mockResourceQuery.mock.calls.find(([path]) => path === '/api/menus/compare')?.[1])
      .toEqual(compareQuery);
    await act(() => byLabel(tree, '비교 대상 카페 1,800원 상세').props.onPress());
    expect(nav.navigate.mock.calls[0]?.[0]).toBe('CafeDetail');
    const detailParams = nav.navigate.mock.calls[0]?.[1];
    mockResourceQuery.mockClear();

    await act(() => {
      tree.update(<CafeDetailScreen {...props<React.ComponentProps<typeof CafeDetailScreen>>(nav, detailParams)} />);
    });
    const detailText = tree.root.findAllByType(Text)
      .map(node => React.Children.toArray(node.props.children).join(''));
    expect(detailText).toContain('주변 평균(2,800원)보다 1,000원 싸요');
    expect(mockResourceQuery).toHaveBeenCalledWith('/api/menus/compare', compareQuery, true);
  } finally {
    await act(() => tree.unmount());
  }
});

test('comparison sorts API cafes by their current ratings without a map cache', async () => {
  mockResources['/api/menus/compare'] = {
    menuName: '아메리카노',
    average: 3000,
    min: 2000,
    max: 4000,
    items: [
      {
        cafeId: 'lower-rated',
        cafeName: '낮은 평점 카페',
        price: 2000,
        size: 'Large',
        temperature: 'ICE',
        distance: 100,
        rating: 3.2,
      },
      {
        cafeId: 'higher-rated',
        cafeName: '높은 평점 카페',
        price: 4000,
        size: 'Large',
        temperature: 'ICE',
        distance: 200,
        rating: 4.8,
      },
    ],
  };
  const nav = navigation();
  let tree: Renderer.ReactTestRenderer;
  try {
    await act(() => {
      tree = Renderer.create(
        <CompareScreen
          {...props<React.ComponentProps<typeof CompareScreen>>(nav, {
            menu: '아메리카노',
          })}
        />,
      );
    });
    await act(() => byLabel(tree!, '매장별 가격 정렬').props.onPress());
    await act(() => byLabel(tree!, '평점순').props.onPress());
    const cafeLabels = [
      ...new Set(
        tree!.root
          .findAll(node => node.props.accessibilityLabel?.endsWith(' 상세'))
          .map(node => node.props.accessibilityLabel),
      ),
    ];
    expect(cafeLabels).toEqual([
      '높은 평점 카페 4,000원 상세',
      '낮은 평점 카페 2,000원 상세',
    ]);
  } finally {
    await act(() => tree!.unmount());
  }
});

test('카페 상세는 검색용 일부 메뉴를 잠깐 표시하거나 전체 메뉴를 중복 조회하지 않는다', async () => {
  const menu = { id: '33', cafeId: '7', name: '아메리카노', price: 2100, size: '기본', temperature: 'ICE' };
  const cafe = { id: '7', name: '행신역 카페', address: '행신동', latitude: 37.6, longitude: 126.8, menus: [menu] };
  const screenProps = props<React.ComponentProps<typeof CafeDetailScreen>>(navigation(), { cafeId: '7', cafe });
  const content = () => JSON.stringify(tree.toJSON());
  let tree!: Renderer.ReactTestRenderer;
  mockDetailState.loading = true;
  try {
    await act(() => { tree = Renderer.create(<CafeDetailScreen {...screenProps} />); });
    expect(content()).toContain('행신역 카페');
    expect(byId(tree, 'cafe-menu-categories')).toBeUndefined();
    expect(byLabel(tree, '주문하기').props.disabled).toBe(true);
    expect(tree.root.findAllByProps({ accessibilityRole: 'progressbar' }).length).toBeGreaterThan(0);
    await act(() => { jest.advanceTimersByTime(BUSY_DELAY_MS); });
    expect(content()).toContain('메뉴와 가격을 확인하고 있어요.');
    mockDetailState.loading = false;
    mockResources['/api/cafes/7'] = { ...cafe, menus: [menu, { ...menu, id: '34', name: '카페라떼' }] };
    await act(() => tree.update(<CafeDetailScreen {...screenProps} />));
    expect(content()).toContain('카페라떼');
    expect(byId(tree, 'cafe-menu-categories')).toBeDefined();
    expect(byLabel(tree, '주문하기').props.disabled).toBe(false);
    expect(mockResourceQuery).not.toHaveBeenCalledWith('/api/cafes/7/menus', undefined, true);
    // 구형 응답에서 메뉴만 빠지면 메뉴 조회를 허용하되, 실패해도 리뷰 등은 가리지 않는다.
    mockResources['/api/cafes/7'] = { ...cafe, menus: undefined };
    mockDetailState.menuError = '메뉴 조회 실패';
    await act(() => tree.update(<CafeDetailScreen {...screenProps} />));
    expect(mockResourceQuery).toHaveBeenCalledWith('/api/cafes/7/menus', undefined, true);
    expect(content()).toContain('현재 메뉴와 가격을 불러오지 못했어요.');
    expect(byLabel(tree, '휴게소에서 보기')).toBeDefined();
    expect(byLabel(tree, '주문하기').props.disabled).toBe(true);
  } finally {
    await act(() => tree?.unmount());
  }
});

test('cafe details retain the explored distance after fresh server data arrives', async () => {
  const cafe = {
    id: '42',
    name: '지도에서 본 카페',
    address: '지도 주소',
    latitude: 37.5,
    longitude: 127,
    distance: 180,
  };
  const nav = navigation();
  const screenProps = props<React.ComponentProps<typeof CafeDetailScreen>>(
    nav,
    { cafeId: cafe.id, cafe },
  );
  let tree: Renderer.ReactTestRenderer;
  try {
    await act(() => {
      tree = Renderer.create(<CafeDetailScreen {...screenProps} />);
    });
    expect(JSON.stringify(tree!.toJSON())).toContain('180m');
    mockResources['/api/cafes/42'] = {
      id: '42',
      name: '갱신된 카페명',
      address: '갱신된 주소',
      latitude: 37.5,
      longitude: 127,
      rating: 4.6,
      reviewCount: 12,
      tags: [],
      verified: true,
      favorite: false,
      menus: [],
    };
    await act(() => tree!.update(<CafeDetailScreen {...screenProps} />));
    const rendered = JSON.stringify(tree!.toJSON());
    expect(rendered).toContain('갱신된 카페명');
    expect(rendered).toContain('180m');
  } finally {
    await act(() => tree!.unmount());
  }
});


test('completed preferences apply the saved size and refresh map prices when the size changes', async () => {
  usePersonalStore.setState({ onboarded: true });
  mockResources['/api/cafes'] = [{ id: '9010', name: '크기별 카페', address: '행신', latitude: 37.5, longitude: 127, menus: [
    { id: 'large', cafeId: '9010', name: '아메리카노', size: 'Large', temperature: 'ICE', price: 3500, caffeineMg: null, available: true },
    { id: 'regular', cafeId: '9010', name: '아메리카노', size: 'Regular', temperature: 'ICE', price: 2500, caffeineMg: null, available: true },
  ] }];
  let tree!: Renderer.ReactTestRenderer;
  await act(() => { tree = Renderer.create(<MapScreen {...props<React.ComponentProps<typeof MapScreen>>(navigation())} />); });
  try {
    expect(JSON.stringify(tree.toJSON())).toContain('3,500');
    await act(() => usePersonalStore.setState({ preferences: { ...DEFAULT_PREFERENCES, menus: ['아이스 아메리카노'], sizes: ['Regular'] } }));
    expect(JSON.stringify(tree.toJSON())).toContain('2,500');
    await act(() => byLabel(tree, '조건').props.onPress());
    await act(() => byLabel(tree, '라지').props.onPress());
    await act(() => byLabel(tree, '카페 1곳 보기').props.onPress());
    await act(() => usePersonalStore.setState({ preferences: JSON.parse(JSON.stringify(usePersonalStore.getState().preferences)) }));
    expect(JSON.stringify(tree.toJSON())).toContain('3,500');
  } finally { await act(() => tree.unmount()); }
});

test('지도와 가격 비교의 사이즈 칩은 비슷한 크기끼리 묶이고, 묶음에 속한 매장 가격을 모두 보여 준다', async () => {
  const offer = (cafeId: string, size: string, price: number) => ({
    id: `${cafeId}-${size}`, cafeId, name: '아메리카노', size, temperature: 'ICE', price, caffeineMg: null, available: true,
  });
  mockResources['/api/cafes'] = [
    { id: 'mega', name: '기본 사이즈 카페', address: '행신', latitude: 37.5, longitude: 127,
      menus: [offer('mega', '기본', 2000), offer('mega', '왕메가', 4000)] },
    { id: 'star', name: '톨 사이즈 카페', address: '행신', latitude: 37.5, longitude: 127,
      menus: [offer('star', 'Short', 4800), offer('star', 'Tall', 4700), offer('star', 'Grande', 5300), offer('star', 'Venti', 6100)] },
    { id: 'venti', name: '라지 사이즈 카페', address: '행신', latitude: 37.5, longitude: 127,
      menus: [offer('venti', 'Large', 2500), offer('venti', 'Jumbo', 3500)] },
  ];
  mockResources['/api/cafes/options'] = ['Grande', 'Jumbo', 'Large', 'Regular', 'Short', 'Tall', 'Venti', '기본', '왕메가'];
  const nav = navigation();
  let tree!: Renderer.ReactTestRenderer;
  await act(() => { tree = Renderer.create(<MapScreen {...props<React.ComponentProps<typeof MapScreen>>(nav)} />); });
  try {
    await act(() => byLabel(tree, '조건').props.onPress());
    const sizeChips = () => ['레귤러', '라지', '점보', '기본', 'Tall', 'Short', 'Grande', 'Venti', 'Jumbo', '왕메가']
      .filter(label => byLabel(tree, label));
    expect(sizeChips()).toEqual(['레귤러', '라지', '점보', 'Short']);

    await act(() => byLabel(tree, '레귤러').props.onPress());
    await act(() => byLabel(tree, '카페 2곳 보기').props.onPress());
    expect(byId(tree, 'cafe-mega')).toBeDefined();
    expect(byId(tree, 'cafe-star')).toBeDefined();
    expect(byId(tree, 'cafe-venti')).toBeUndefined();
    const mapText = JSON.stringify(tree.toJSON());
    expect(mapText).toContain('4,700');
    expect(mapText).not.toContain('4,800');
    // 서버에는 지금처럼 사이즈 없이 묻고, 묶음은 앱에서 고릅니다.
    const mapQuery = mockResourceQuery.mock.calls.filter(([path]) => path === '/api/cafes').slice(-1)[0][1];
    expect(mapQuery).not.toHaveProperty('size');

    await act(() => byLabel(tree, '조건').props.onPress());
    await act(() => byLabel(tree, '점보').props.onPress());
    await act(() => byLabel(tree, '카페 3곳 보기').props.onPress());
    expect(JSON.stringify(tree.toJSON())).toEqual(expect.stringContaining('3,500'));

    await act(() => byLabel(tree, '조건').props.onPress());
    await act(() => byLabel(tree, '레귤러').props.onPress());
    await act(() => byLabel(tree, '카페 2곳 보기').props.onPress());
    mockResourceQuery.mockClear();
    await act(() => byId(tree, 'map-compare').props.onPress());
    const compareParams = nav.navigate.mock.calls.find(([name]) => name === 'Compare')?.[1];
    expect(compareParams).toMatchObject({ size: 'Regular', temperature: 'ICE' });
    useExploreSession.setState({ cafes: mockResources['/api/cafes'] as never });
    await act(() => tree.update(<CompareScreen {...props<React.ComponentProps<typeof CompareScreen>>(nav, compareParams)} />));
    const compareSizes = mockResourceQuery.mock.calls
      .filter(([path]) => path === '/api/menus/compare')
      .map(([, query]) => (query as { size: string }).size);
    // 숏은 레귤러 묶음이 아니므로 묻지 않고, 지도 캐시가 아니라 묶음의 고정 표기를 묻습니다.
    expect(new Set(compareSizes)).toEqual(new Set(['Regular', 'Tall', 'Medium', '10oz']));
    await act(() => byId(tree, 'compare-menu').props.onPress());
    expect(sizeChips()).toEqual(['레귤러', '라지', '점보', 'Short']);
  } finally {
    await act(() => tree.unmount());
  }
});

test('사이즈 칩은 사이즈 선택 시트를 열고, 고른 사이즈를 표시한 뒤 바로 닫는다', async () => {
  const offer = (cafeId: string, size: string, price: number) => ({
    id: `${cafeId}-${size}`, cafeId, name: '아메리카노', size, temperature: 'ICE', price, caffeineMg: null, available: true,
  });
  mockResources['/api/cafes'] = [
    { id: 'mega', name: '기본 사이즈 카페', address: '행신', latitude: 37.5, longitude: 127,
      menus: [offer('mega', '기본', 2000), offer('mega', '왕메가', 4000)] },
    { id: 'star', name: '톨 사이즈 카페', address: '행신', latitude: 37.5, longitude: 127,
      menus: [offer('star', 'Short', 4800), offer('star', 'Tall', 4700), offer('star', 'Grande', 5300), offer('star', 'Venti', 6100)] },
    { id: 'venti', name: '라지 사이즈 카페', address: '행신', latitude: 37.5, longitude: 127,
      menus: [offer('venti', 'Large', 2500), offer('venti', 'Jumbo', 3500)] },
  ];
  mockResources['/api/cafes/options'] = ['Grande', 'Jumbo', 'Large', 'Regular', 'Short', 'Tall', 'Venti', '기본', '왕메가'];
  let tree!: Renderer.ReactTestRenderer;
  await act(() => { tree = Renderer.create(<MapScreen {...props<React.ComponentProps<typeof MapScreen>>(navigation())} />); });
  try {
    const content = () => tree.root.findAllByType(Text).map(node => node.props.children).flat().join('|');
    const sheetOpen = () => tree.root.findAllByType(Modal)[0].props.visible;
    // 선택 후에는 지도 칩 글자도 같은 이름이 되므로 시트의 행(선택 상태가 있는 버튼)만 찾는다.
    const row = (label: string) => tree.root.findAll(node =>
      node.props.accessibilityLabel === label && node.props.accessibilityState && typeof node.props.onPress === 'function')[0];
    const rows = () => ['레귤러', '라지', '점보', 'Short'].map(row);
    expect(sheetOpen()).toBe(false);
    await act(() => byLabel(tree, '사이즈 선택').props.onPress());
    expect(sheetOpen()).toBe(true);
    expect(content()).toContain('사이즈 선택');
    // 사이즈 칩은 비교 조건 창이 아니라 사이즈 목록만 연다.
    expect(content()).not.toContain('비교 조건');
    expect(content()).not.toMatch(/카페 \d+곳 보기/);
    expect(rows().every(Boolean)).toBe(true);
    expect(rows().map(item => item.props.accessibilityState.selected)).toEqual([false, false, false, false]);
    expect(row('전체 사이즈').props.accessibilityState.selected).toBe(true);
    expect(StyleSheet.flatten(tree.root.findAll(node => node.type === ScrollView && node.props.style).map(node => node.props.style)
      .find(style => StyleSheet.flatten(style).flexShrink === 1))).toEqual({ flexGrow: 0, flexShrink: 1 });

    await act(() => row('레귤러').props.onPress());
    expect(sheetOpen()).toBe(false);
    expect(byLabel(tree, '사이즈 레귤러')).toBeDefined();
    expect(byId(tree, 'cafe-mega')).toBeDefined();
    expect(byId(tree, 'cafe-star')).toBeDefined();
    expect(byId(tree, 'cafe-venti')).toBeUndefined();

    await act(() => byLabel(tree, '사이즈 레귤러').props.onPress());
    expect(rows().map(item => item.props.accessibilityState.selected)).toEqual([true, false, false, false]);
    await act(() => row('점보').props.onPress());
    expect(sheetOpen()).toBe(false);
    expect(byLabel(tree, '사이즈 점보')).toBeDefined();
    expect(JSON.stringify(tree.toJSON())).toContain('3,500');

    // 맨 위의 '전체 사이즈'로 사이즈 선택 전 상태로 돌아간다.
    await act(() => byLabel(tree, '사이즈 점보').props.onPress());
    expect(row('전체 사이즈').props.accessibilityState.selected).toBe(false);
    mockResourceQuery.mockClear();
    await act(() => row('전체 사이즈').props.onPress());
    expect(sheetOpen()).toBe(false);
    // 지도 조회에는 size 파라미터가 없고, 칩 라벨은 '사이즈'로 돌아온다.
    const mapQueries = mockResourceQuery.mock.calls.filter(([path, query]) => path === '/api/cafes' && query);
    expect(mapQueries.length).toBeGreaterThan(0);
    for (const [, query] of mapQueries) expect(query).not.toHaveProperty('size');
    const sizeChip = byLabel(tree, '사이즈 선택');
    expect(sizeChip.props.label).toBe('사이즈');
    expect(byLabel(tree, '사이즈 점보')).toBeUndefined();
    for (const id of ['cafe-mega', 'cafe-star', 'cafe-venti']) expect(byId(tree, id)).toBeDefined();
    await act(() => byLabel(tree, '사이즈 선택').props.onPress());
    expect(row('전체 사이즈').props.accessibilityState.selected).toBe(true);
    expect(rows().map(item => item.props.accessibilityState.selected)).toEqual([false, false, false, false]);
  } finally {
    await act(() => tree.unmount());
  }
});

test('사이즈 선택 시트는 목록을 불러오지 못하면 다시 불러오기를, 없으면 안내를 보여 준다', async () => {
  const map = () => <MapScreen {...props<React.ComponentProps<typeof MapScreen>>(navigation())} />;
  mockResources['/api/cafes'] = [];
  mockSizeState.error = '사이즈 오류';
  let tree!: Renderer.ReactTestRenderer;
  await act(() => { tree = Renderer.create(map()); });
  try {
    const content = () => tree.root.findAllByType(Text).map(node => node.props.children).flat().join('|');
    await act(() => byLabel(tree, '사이즈 선택').props.onPress());
    expect(content()).toContain('사이즈 목록을 불러오지 못했어요.');
    await act(() => byLabel(tree, '사이즈 다시 불러오기').props.onPress());
    expect(mockSizeReload).toHaveBeenCalledTimes(1);
    mockSizeState.error = null;
    mockResources['/api/cafes/options'] = [];
    await act(() => tree.update(map()));
    expect(content()).toContain('등록된 사이즈가 없어요.');
    expect(byLabel(tree, '사이즈 다시 불러오기')).toBeUndefined();
  } finally {
    await act(() => tree.unmount());
  }
});

test('skipping preferences keeps Regular and Large stores visible without a size filter', async () => {
  const preferences = mapParkPreferences(null);
  usePersonalStore.setState({ preferences, onboarded: true });
  expect(preferences.sizes).toEqual([]);
  mockResources['/api/cafes'] = ['Regular', 'Large'].map((size, index) => ({
    id: String(index), name: `${size} 전용 카페`, address: '행신', latitude: 37.5, longitude: 127,
    menus: [{ id: size, cafeId: String(index), name: '아메리카노', size, temperature: 'ICE',
      price: 2000 + index * 500, caffeineMg: null, available: true }],
  }));
  let tree!: Renderer.ReactTestRenderer;
  await act(() => { tree = Renderer.create(<MapScreen {...props<React.ComponentProps<typeof MapScreen>>(navigation())} />); });
  try {
    const rendered = JSON.stringify(tree.toJSON());
    expect(rendered).toContain('Regular 전용 카페');
    expect(rendered).toContain('Large 전용 카페');
  } finally { await act(() => tree.unmount()); }
});

test.each([false, true])('홈 가격 재조회가 실패하면 빈 지역 또는 이전 시세로 표시하지 않는다 (캐시 %s)', async cached => {
  const nav = navigation();
  mockResources['/api/cafes'] = cached ? [cachedCafe] : undefined;
  mockPriceState.error = '잠시 후 다시 시도해 주세요.';
  const home = <HomeScreen {...props<React.ComponentProps<typeof HomeScreen>>(nav)} />;
  let tree!: Renderer.ReactTestRenderer;
  await act(() => { tree = Renderer.create(home); });
  try {
    const screen = JSON.stringify(tree.toJSON());
    expect(screen).toContain('주변 가격을 불러오지 못했어요');
    expect(screen).not.toMatch(/비교할 가격이 아직 없어요|시연 커피점/);
    await act(() => byLabel(tree, '주변 가격 다시 불러오기').props.onPress());
    expect(mockPriceReload).toHaveBeenCalledTimes(1);
    mockPriceState.error = null;
    mockResources['/api/cafes'] = [];
    await act(() => tree.update(<HomeScreen {...props<React.ComponentProps<typeof HomeScreen>>(nav)} />));
    expect(JSON.stringify(tree.toJSON())).toContain('주변에 비교할 가격이 아직 없어요');
  } finally {
    await act(() => tree.unmount());
  }
});

const cachedCafe = {
  id: '7', name: '시연 커피점', address: '행신', latitude: 37.612, longitude: 126.834, distance: 185,
  menus: [{ id: '73', cafeId: '7', name: '아메리카노', size: 'Regular', temperature: 'ICE', price: 2000, caffeineMg: null }],
};

test('지도 가격이 늦거나 실패한 동안 매장 수와 이전 가격을 단정하지 않고 조건 창에서 다시 읽는다', async () => {
  const map = () => <MapScreen {...props<React.ComponentProps<typeof MapScreen>>(navigation())} />;
  mockPriceState.loading = true;
  let tree!: Renderer.ReactTestRenderer;
  await act(() => { tree = Renderer.create(map()); });
  try {
    const content = () => tree.root.findAllByType(Text).map(node => node.props.children).flat().join('');
    expect(content()).not.toContain('매장 가격을 불러오고 있어요');
    expect(tree.root.findAllByProps({ accessibilityRole: 'progressbar' }).length).toBeGreaterThan(0);
    await act(() => jest.advanceTimersByTime(BUSY_DELAY_MS));
    expect(content()).toContain('매장 가격을 불러오고 있어요');
    expect(content()).not.toContain('주변 카페 0곳');
    mockPriceState.loading = false;
    mockResources['/api/cafes'] = [cachedCafe];
    await act(() => tree.update(map()));
    expect(content()).toContain('주변 카페 1곳');
    expect(useExploreSession.getState().cafes).toHaveLength(1);
    mockPriceState.error = '일시적 장애';
    mockSizeState.error = '사이즈 오류';
    await act(() => tree.update(map()));
    expect(content()).not.toMatch(/주변 카페 [01]곳|시연 커피점|가격 정보가 없어요/);
    expect(useExploreSession.getState().cafes).toHaveLength(0);
    await act(() => byLabel(tree, '조건').props.onPress());
    expect(content()).not.toMatch(/카페 [01]곳 보기|사이즈를 불러오고 있어요/);
    await act(() => byLabel(tree, '사이즈 다시 불러오기').props.onPress());
    expect(mockSizeReload).toHaveBeenCalledTimes(1);
    expect(mockPriceReload).not.toHaveBeenCalled();
    await act(() => byLabel(tree, '가격 다시 불러오기').props.onPress());
    expect(mockPriceReload).toHaveBeenCalledTimes(1);
    mockResources['/api/cafes'] = [];
    mockResources['/api/cafes/options'] = [];
    mockPriceState.error = mockSizeState.error = null;
    await act(() => tree.update(map()));
    expect(content()).toContain('등록된 사이즈가 없어요');
    expect(content()).toContain('카페 0곳 보기');
    await act(() => byLabel(tree, '카페 0곳 보기').props.onPress());
    expect(content()).toContain('주변 카페 0곳');
    expect(content()).toContain('가격 정보가 없어요');
  } finally {
    await act(() => tree.unmount());
  }
});

test('지도 요청이 422로 거절되면 같은 요청의 재시도 대신 조건 변경을 안내한다', async () => {
  mockPriceState.error = '메뉴·온도·사이즈·정렬을 확인하세요.';
  mockPriceState.errorStatus = 422;
  let tree!: Renderer.ReactTestRenderer;
  await act(() => {
    tree = Renderer.create(<MapScreen {...props<React.ComponentProps<typeof MapScreen>>(navigation())} />);
  });
  try {
    expect(byLabel(tree, '매장 가격 새로고침')).toBeUndefined();
    await act(() => byLabel(tree, '지도 조회 조건 변경').props.onPress());
    expect(byLabel(tree, '카페라떼')).toBeDefined();
    expect(mockPriceReload).not.toHaveBeenCalled();
  } finally {
    await act(() => tree.unmount());
  }
});

test('가격 비교 실패와 가격 미등록을 구분하고 실패한 비교는 하나의 버튼으로 다시 읽는다', async () => {
  mockPriceState.error = '일시적 장애';
  const render = () => <CompareScreen {...props<React.ComponentProps<typeof CompareScreen>>(
    navigation(), {menu: '아메리카노', size: 'Regular', temperature: 'ICE'},
  )} />;
  let tree!: Renderer.ReactTestRenderer;
  await act(() => { tree = Renderer.create(render()); });
  try {
    const content = () => JSON.stringify(tree.toJSON());
    expect(content()).not.toMatch(/아직 비교할 메뉴 가격이 없습니다|다시 시도|내 주변/);
    await act(() => byLabel(tree, '다시 불러오기').props.onPress());
    expect(mockPriceReload).toHaveBeenCalledTimes(1);
    await act(() => useExploreSession.getState().setCafes([cachedCafe]));
    expect(content()).toContain('지도에서 받은 가격');
    expect(content()).toContain('시연 커피점');
  } finally {
    await act(() => tree.unmount());
  }
});

test('시트의 세 높이는 지도 안에 있고 가까운 높이와 손을 뗄 때의 속도로 정한다', () => {
  const normal = sheetStops(680, 112, 60);
  expect(sheetStops(680, 112, 56.000030517578125)).toEqual(sheetStops(680, 112, 56));
  expect(normal).toEqual([118, 374, 560]);
  expect(sheetTarget(normal, 368, 0)).toBe(1);
  expect(sheetTarget(normal, 368, -1.4)).toBe(2);
  expect(sheetTarget(normal, 368, 1.4)).toBe(0);
  const small = sheetStops(280, 108, 90);
  expect(small[0]).toBeLessThanOrEqual(small[1]);
  expect(small[1]).toBeLessThanOrEqual(small[2]);
  expect(small[2]).toBeLessThanOrEqual(280 - 108);
});

test('가격·거리 정렬은 서버 조회 조건을 유지하고 지도를 움직인 경우에만 직전 영역을 구분한다', async () => {
  mockResources['/api/cafes'] = [cachedCafe, {
    ...cachedCafe, id: '8', name: '다음 카페', distance: 20,
    menus: [{ ...cachedCafe.menus[0], id: '8', cafeId: '8', price: 3000 }],
  }];
  const mapProps = props<React.ComponentProps<typeof MapScreen>>(navigation());
  let tree!: Renderer.ReactTestRenderer;
  await act(() => { tree = Renderer.create(<MapScreen {...mapProps} />); });
  await layoutMap(tree);
  const document = tree.root.findAll(node => typeof node.props.source?.html === 'string')[0];
  const send = (data: unknown) => document.props.onMessage({ nativeEvent: { data: JSON.stringify(data) } });
  const content = () => tree.root.findAllByType(Text).map(node => node.props.children).flat().join('');
  const queries = () => mockResourceQuery.mock.calls
    .filter(([path, , enabled]) => path === '/api/cafes' && enabled !== false)
    .map(([, q]) => JSON.stringify(q));
  try {
    await act(() => send({ type: 'ready' }));
    expect(content().indexOf('시연 커피점')).toBeLessThan(content().indexOf('다음 카페'));
    await act(() => byLabel(tree, '카페 정렬 방식 선택').props.onPress());
    await act(() => byLabel(tree, '거리순').props.onPress());
    expect(new Set(queries()).size).toBe(1);
    expect(content().indexOf('시연 커피점')).toBeGreaterThan(content().indexOf('다음 카페'));
    mockPriceState.loading = true;
    await act(() => send({ type: 'idle', latitude: 37.60, longitude: 126.81 }));
    expect(content()).toContain('이전 영역');
    expect(byId(tree, 'cafe-7')).toBeDefined();
    expect(useExploreSession.getState().cafes).toEqual([]);
    mockPriceState.loading = false;
    mockPriceState.error = '조회 실패';
    await act(() => tree.update(<MapScreen {...mapProps} />));
    expect(content()).not.toContain('이전 영역');
    expect(byId(tree, 'cafe-7')).toBeUndefined();
  } finally {
    await act(() => tree.unmount());
  }
});

test('키보드가 닫힐 때 중복 입력이 있어도 검색은 한 번만 실행한다', async () => {
  const visible = jest.spyOn(Keyboard, 'isVisible').mockReturnValue(true);
  const listener = jest.spyOn(Keyboard, 'addListener');
  const nav = navigation();
  let tree!: Renderer.ReactTestRenderer;
  try {
    await act(() => { tree = Renderer.create(
      <PlaceSearchScreen {...props<React.ComponentProps<typeof PlaceSearchScreen>>(nav)} />,
    ); });
    const input = tree.root.findByType(TextInput);
    await act(() => input.props.onChangeText('  행신역 '));
    await act(() => { input.props.onSubmitEditing(); input.props.onSubmitEditing(); });
    expect(nav.popTo).not.toHaveBeenCalled();
    const hidden = listener.mock.calls.find(([event]) => event === 'keyboardDidHide')![1];
    await act(() => { hidden({} as never); jest.advanceTimersByTime(500); });
    expect(nav.popTo).toHaveBeenCalledTimes(1);
    expect(useExploreSession.getState().command).toMatchObject({ type: 'search', query: '행신역' });
  } finally {
    await act(() => tree.unmount());
    listener.mockRestore();
    visible.mockRestore();
  }
});
