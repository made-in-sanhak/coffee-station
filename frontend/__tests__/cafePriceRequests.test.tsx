import React from 'react';
import Renderer, { act } from 'react-test-renderer';
import { Linking, Text } from 'react-native';
import CafeDetailScreen from '../src/screens/cafe/CafeDetailScreen';
import { api } from '../src/app/api';
import { useSessionStore } from '../src/store/sessionStore';

const mockCafe = {
  id: 'c',
  name: '등록 카페',
  address: '주소',
  latitude: 37,
  longitude: 127,
};
const mockMenu = {
  id: 'm',
  revision: 'a'.repeat(64),
  cafeId: 'c',
  name: '아메리카노',
  size: 'Regular',
  temperature: 'ICE',
  price: 2000,
  caffeineMg: 150,
};
jest.mock('../src/app/api', () => ({
  api: { post: jest.fn() },
  useResource: (path: string) => ({
    data:
      path === '/api/cafes/c'
        ? mockCafe
        : path.endsWith('/menus')
        ? [mockMenu]
        : [],
    loading: false,
    error: null,
    reload: jest.fn(),
  }),
  // 가격 비교는 사이즈 묶음마다 같은 경로를 읽습니다. 이 테스트의 다른 경로처럼 빈 목록을 줍니다.
  useResources: (path: string, queries: unknown[]) => ({
    data: queries.map(() => []),
    loading: false,
    error: null,
    reload: jest.fn(),
  }),
}));
jest.mock('../src/app/native', () => ({
  native: { randomHex: jest.fn(async () => 'unique-interaction') },
}));
jest.mock('react-native-safe-area-context', () => ({
  SafeAreaView: require('react-native').View,
}));
const navigation = {
  navigate: jest.fn(),
  canGoBack: () => true,
  goBack: jest.fn(),
};
const props = { navigation, route: { params: { cafeId: 'c' } } } as any;
const action = (tree: Renderer.ReactTestRenderer, label: string) =>
  tree.root.findAll(
    n =>
      n.props.accessibilityLabel === label &&
      typeof n.props.onPress === 'function',
  )[0];
beforeEach(() => {
  jest.clearAllMocks();
  (api.post as jest.Mock).mockResolvedValue({ id: 'request', status: 'OPEN' });
  useSessionStore.setState({ accessToken: 'session' });
});
test('detail entry and successfully opened directions record real interactions only once', async () => {
  jest.spyOn(Linking, 'openURL').mockResolvedValue(undefined);
  let tree: Renderer.ReactTestRenderer;
  await act(async () => {
    tree = Renderer.create(<CafeDetailScreen {...props} />);
  });
  expect(api.post).toHaveBeenCalledWith('/api/cafes/c/interactions', {
    type: 'DETAIL_VIEW',
    interactionKey: 'unique-interaction',
  });
  await act(() => tree!.update(<CafeDetailScreen {...props} />));
  expect(
    (api.post as jest.Mock).mock.calls.filter(
      c => c[1]?.type === 'DETAIL_VIEW',
    ),
  ).toHaveLength(1);
  await act(async () => {
    await action(tree!, '경유 길찾기').props.onPress();
  });
  expect(api.post).toHaveBeenCalledWith('/api/cafes/c/interactions', {
    type: 'DIRECTIONS',
    interactionKey: 'unique-interaction',
  });
  await act(() => tree!.unmount());
  jest.restoreAllMocks();
});
// 사용자 화면에는 가격 확인 요청이 없다. 점주 화면의 요청 목록과 서버 API는 그대로다.
test.each([
  ['회원', 'session'],
  ['비로그인 사용자', null],
])('%s의 카페 상세에는 가격 확인 요청 버튼과 입력 창이 없다', async (_who, accessToken) => {
  useSessionStore.setState({ accessToken });
  let tree: Renderer.ReactTestRenderer;
  await act(async () => {
    tree = Renderer.create(<CafeDetailScreen {...props} />);
  });
  expect(action(tree!, '가격 확인 요청')).toBeUndefined();
  expect(tree!.root.findAllByProps({ accessibilityLabel: '확인한 메뉴 가격' })).toHaveLength(0);
  expect(
    tree!.root
      .findAllByType(Text)
      .map(n => n.props.children)
      .flat(Infinity)
      .join(' '),
  ).not.toContain('가격 확인 요청');
  expect(
    (api.post as jest.Mock).mock.calls.some(c =>
      c[0].endsWith('price-requests'),
    ),
  ).toBe(false);
  // 길찾기는 상세 화면 하단의 '경유 길찾기'로 계속 쓴다.
  expect(action(tree!, '경유 길찾기')).toBeDefined();
  await act(() => tree!.unmount());
});
