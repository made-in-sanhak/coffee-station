import React from 'react';
import { BUSY_DELAY_MS } from '../src/components/common/useDelayedBusy';
import Renderer, { act } from 'react-test-renderer';
import { useSessionStore } from '../src/store/sessionStore';
import { ActionButton } from '../src/screens/recommend/RecommendationUi';
import RecommendationResultScreen from '../src/screens/recommend/RecommendationResultScreen';
import type { RecommendationRequest, RecommendationResult } from '../src/app/domain';
import { mockConfirmRecommendation, mockPrepareRecommendation } from '../src/api/mocks/recommendationChat';

const mockPost = jest.fn();
jest.mock('../src/app/api', () => ({
  api: { post: (...args: unknown[]) => mockPost(...args) },
}));
jest.mock('react-native-safe-area-context', () => ({
  SafeAreaView: require('react-native').View,
}));

const request: RecommendationRequest = {
  budget: 5000,
  purposes: ['드라이브스루'],
  tastes: ['디카페인'],
  travelMode: 'drive',
  travelMinutes: 10,
  latitude: 37.62,
  longitude: 126.83,
  query: '',
};
type Props = React.ComponentProps<typeof RecommendationResultScreen>;
let tree: Renderer.ReactTestRenderer | undefined;

async function render(params: Props['route']['params'] = { request }) {
  const navigation = {
    navigate: jest.fn(),
    push: jest.fn(),
    goBack: jest.fn(),
    popTo: jest.fn(),
    getState: () => ({
      routes: [{ name: 'Recommend' }, { name: 'RecommendationResult' }],
      index: 1,
    }),
  };
  const props = { navigation, route: { params } } as unknown as Props;
  await act(async () => {
    tree = Renderer.create(<RecommendationResultScreen {...props} />);
  });
  return navigation;
}
const action = (label: string) =>
  tree!.root.findAllByType(ActionButton).find(button => button.props.label === label)!.props.onPress;
beforeEach(() => mockPost.mockReset());
afterEach(async () => {
  await act(() => tree?.unmount());
  tree = undefined;
  useSessionStore.setState({ user: null });
  jest.useRealTimers();
});

test('AI 추천을 기다리는 동안 조건을 표시하고 취소로 돌아간다', async () => {
  jest.useFakeTimers();
  mockPost.mockReturnValue(new Promise<RecommendationResult>(() => {}));
  const navigation = await render();
  expect(JSON.stringify(tree!.toJSON())).toContain('조건에 맞는 카페를 고르고 있어요');
  expect(JSON.stringify(tree!.toJSON())).toContain('5천 원 이하');
  expect(tree!.root.findAllByType(ActionButton).some(button => button.props.label === '취소')).toBe(false);
  await act(() => { jest.advanceTimersByTime(BUSY_DELAY_MS); });
  await act(() => action('취소')());
  expect(navigation.goBack).toHaveBeenCalledTimes(1);
  expect(mockPost).toHaveBeenCalledWith('/api/recommendations/search', {
    conditions: {
      maxPrice: 5000, purpose: 'DRIVE_THRU', tastes: ['DECAF'],
      lat: 37.62, lng: 126.83, travelMode: 'drive', travelMinutes: 10,
    },
  });
});

test('추천 오류 화면의 다시 시도는 같은 확인 요청을 보낸다', async () => {
  mockPost.mockRejectedValueOnce(new Error('서버에서 확인하지 못했어요'));
  mockPost.mockReturnValueOnce(new Promise<RecommendationResult>(() => {}));
  await render({ request: { ...request, query: '디카페인으로 찾아 줘' }, proposalId: 'confirmed-proposal' });
  expect(JSON.stringify(tree!.toJSON())).toContain('추천을 불러오지 못했어요');
  await act(() => action('다시 시도')());
  expect(mockPost.mock.calls).toEqual([
    ['/api/recommendations/chat/confirm', { proposalId: 'confirmed-proposal', confirmed: true }],
    ['/api/recommendations/chat/confirm', { proposalId: 'confirmed-proposal', confirmed: true }],
  ]);
});

test('위치를 받지 못한 검색은 결과에 이동 시간 미적용을 안내한다', async () => {
  mockPost.mockResolvedValue({ mode: 'rules', items: [{
    cafe: { id: '11', name: '행신 카페', address: '행신로 1', latitude: 37.62, longitude: 126.83 },
    score: 0, reasons: [],
  }] });
  await render({ request: { ...request, latitude: undefined, longitude: undefined } });
  expect(mockPost).toHaveBeenCalledWith('/api/recommendations/search', {
    conditions: { maxPrice: 5000, purpose: 'DRIVE_THRU', tastes: ['DECAF'] },
  });
  const screen = JSON.stringify(tree!.toJSON());
  expect(screen).toContain('현재 위치를 확인하지 못해 이동 시간 조건을 적용하지 못했어요.');
  expect(screen).not.toContain('차로 10분');
});

test('빈 추천 결과는 뒤로 돌아가 기존 조건 화면에서 안내한다', async () => {
  mockPost.mockResolvedValue({ items: [], mode: 'rules' });
  const navigation = await render();
  expect(navigation.popTo).toHaveBeenCalledWith('Recommend', { emptyResult: true });
  expect(navigation.navigate).not.toHaveBeenCalled();
});

test('모의 자연어 확인은 같은 미리보기 세션에서만 결과에 연결된다', async () => {
  jest.useFakeTimers();
  const proposal = mockPrepareRecommendation({
    message: '5천 원 이하 디카페인',
    selectedConditions: { maxPrice: null, purpose: null, tastes: [] },
  }, 20);
  expect(proposal).toMatchObject({
    status: 'AWAITING_CONFIRMATION',
    conditions: { maxPrice: 5000, purpose: null, tastes: ['DECAF'] },
  });
  await expect(mockConfirmRecommendation(proposal.proposalId, 21)).rejects.toThrow('만료');
  const promised = mockConfirmRecommendation(proposal.proposalId, 20);
  await jest.advanceTimersByTimeAsync(1100);
  const result = await promised;
  expect(result.mode).toBe('rules');
  expect(result.items).toHaveLength(3);
  expect(result.items.every(item =>
    item.matchedMenu?.isDemo && item.matchedMenu.category === '디카페인' && item.matchedMenu.price <= 5000,
  )).toBe(true);
  expect(mockPost).not.toHaveBeenCalled();
});

test('빠른 응답에서는 로딩 장면이 하단 탭을 교체하지 않고 재조회 중에는 같은 결과를 남긴다', async () => {
  jest.useFakeTimers();
  const first = { mode: 'rules', items: [{
    cafe: { id: '11', name: '첫 카페', address: '행신로 1', latitude: 37.62, longitude: 126.83 },
    score: 0, reasons: [],
  }] };
  let finish!: (value: unknown) => void;
  mockPost.mockReturnValueOnce(new Promise(resolve => { finish = resolve; }));
  await render();
  const content = () => JSON.stringify(tree!.toJSON());
  const tab = () => tree!.root.findAllByProps({ testID: 'tab-content' })[0];
  const original = tab();
  expect(original).toBeDefined();
  expect(content()).toContain('추천 결과');
  expect(content()).not.toContain('이렇게 찾아볼게요');
  await act(async () => { finish(first); });
  expect(tab()).toBe(original);
  expect(content()).toContain('첫 카페');
  const refresh = () => tree!.root.findAllByProps({ accessibilityLabel: '추천 다시 받기' })[0];
  mockPost.mockReturnValueOnce(new Promise(resolve => { finish = resolve; }));
  await act(() => refresh().props.onPress());
  expect(refresh().props.disabled).toBe(true);
  expect(content()).toContain('첫 카페');
  await act(async () => { finish(first); });
  expect(mockPost).toHaveBeenCalledTimes(2);
  expect(refresh().props.disabled).toBe(false);
});

test('조건 화면에서 받은 결과는 첫 렌더링에 표시하고 다시 조회하지 않는다', async () => {
  const initialResult: RecommendationResult = { mode: 'rules', items: [{
    cafe: { id: '11', name: '행신 카페', address: '행신로 1', latitude: 37.62, longitude: 126.83 },
    score: 0, reasons: [],
  }] };
  await render({ request, initialResult });
  expect(mockPost).not.toHaveBeenCalled();
  expect(JSON.stringify(tree!.toJSON())).toContain('행신 카페');
  expect(tree!.root.findAllByProps({ accessibilityRole: 'progressbar' })).toHaveLength(0);
  mockPost.mockResolvedValueOnce(initialResult);
  await act(async () => tree!.root.findAllByProps({ accessibilityLabel: '추천 다시 받기' })[0].props.onPress());
  expect(mockPost).toHaveBeenCalledTimes(1);
});

test('함량 검색 오류 뒤에도 기존 카드를 유지하고 보조 검색이 성공할 때만 이동한다', async () => {
  useSessionStore.setState({ user: { id: '42', nickname: '테스트', profileImageUrl: null, role: 'USER' } });
  const initialResult: RecommendationResult = { mode: 'rules', items: [{
    cafe: { id: '11', name: '행신 카페', address: '행신로 1', latitude: 37.62, longitude: 126.83 },
    score: 0, reasons: [],
  }] };
  const navigation = await render({ request, initialResult });
  mockPost.mockRejectedValueOnce(new Error('조회 지연')).mockResolvedValueOnce(initialResult);
  await act(async () => action('함량 확인된 메뉴 보기')());
  expect(navigation.push).not.toHaveBeenCalled();
  expect(JSON.stringify(tree!.toJSON())).toContain('행신 카페');
  await act(async () => action('함량 확인된 메뉴 보기')());
  expect(navigation.push).toHaveBeenCalledWith('RecommendationResult', expect.objectContaining({
    request: expect.objectContaining({ knownCaffeineOnly: true }), initialResult,
  }));
});
