import React from 'react';
import Renderer, { act } from 'react-test-renderer';
import { Alert, View } from 'react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { api } from '../src/app/api';
import { native } from '../src/app/native';
import CommunityScreen from '../src/screens/community/CommunityScreen';
import MeetupDetailScreen from '../src/screens/community/MeetupDetailScreen';
import RecommendationResultScreen from '../src/screens/recommend/RecommendationResultScreen';
import { koreanLocalDateTime } from '../src/screens/purchase/caffeineDraft';
import { useSavedMeetup } from '../src/screens/community/useSavedMeetup';
import { useSessionStore } from '../src/store/sessionStore';

const mockResources: Record<string, unknown> = {};
const mockResourceErrors: Record<string, string> = {};
const mockReloads: Record<string, jest.Mock> = {};
const mockQueries: Array<[string, unknown]> = [];
jest.mock('../src/app/api', () => ({
  api: { post: jest.fn(), get: jest.fn(), delete: jest.fn() },
  useResource: (path: string, query?: unknown) => {
    mockQueries.push([path, query]);
    return {
      data: mockResources[path],
      loading: false,
      error: mockResourceErrors[path] ?? null,
      reload: mockReloads[path] ?? (mockReloads[path] = jest.fn()),
    };
  },
}));
jest.mock('../src/app/native', () => ({
  native: {
    secureGet: jest.fn(),
    secureSet: jest.fn(),
    secureRemove: jest.fn(),
  },
}));
jest.mock('react-native-safe-area-context', () => ({
  SafeAreaView: require('react-native').View,
}));
jest.mock('../src/utils/env', () => ({ env: { useMockApi: false } }));

const review = {
  id: 'review-1',
  cafeId: 'cafe-1',
  cafeName: '테스트 카페',
  authorNickname: '작성자',
  rating: 5,
  text: '창가가 조용합니다.',
  category: '리뷰',
  createdAt: '2026-11-04T00:00:00Z',
  likes: 3,
  liked: false,
  commentCount: 0,
  verified: false,
};

beforeEach(() => {
  jest.clearAllMocks();
  Object.keys(mockResources).forEach(key => delete mockResources[key]);
  Object.keys(mockReloads).forEach(key => delete mockReloads[key]);
  Object.keys(mockResourceErrors).forEach(key => delete mockResourceErrors[key]);
  mockQueries.length = 0;
  useSessionStore.setState({ accessToken: null, user: null });
});

const button = (tree: Renderer.ReactTestRenderer, label: string) =>
  tree.root.findAll(
    node =>
      node.props.accessibilityLabel === label &&
      typeof node.props.onPress === 'function',
  )[0];
const rendered = (tree: Renderer.ReactTestRenderer) =>
  JSON.stringify(tree.toJSON());

test('anonymous readers can view the feed but liking asks for login without writing', async () => {
  mockResources['/api/reviews'] = [review];
  const navigate = jest.fn();
  let tree: Renderer.ReactTestRenderer;
  const props = {
    navigation: { navigate },
    route: { params: {} },
  } as unknown as React.ComponentProps<typeof CommunityScreen>;
  await act(() => {
    tree = Renderer.create(<QueryClientProvider client={new QueryClient()}><CommunityScreen {...props} /></QueryClientProvider>);
  });
  expect(rendered(tree!)).toContain('창가가 조용합니다.');
  await act(async () =>
    button(tree!, '작성자님의 글 좋아요 3개').props.onPress(),
  );
  expect(navigate).toHaveBeenCalledWith('Login', {
    returnTo: { name: 'ReviewDetail', params: { reviewId: 'review-1' } },
  });
  expect(api.post).not.toHaveBeenCalled();
  await act(() => tree!.unmount());
});

test('a failed shared like leaves the server count unchanged and shows the error', async () => {
  mockResources['/api/reviews'] = [review];
  useSessionStore.setState({ accessToken: 'test-session' });
  jest
    .mocked(api.post)
    .mockRejectedValueOnce(new Error('서버에 연결하지 못했습니다.'));
  let tree: Renderer.ReactTestRenderer;
  const props = {
    navigation: { navigate: jest.fn() },
    route: { params: {} },
  } as unknown as React.ComponentProps<typeof CommunityScreen>;
  await act(() => {
    tree = Renderer.create(<QueryClientProvider client={new QueryClient()}><CommunityScreen {...props} /></QueryClientProvider>);
  });
  await act(async () =>
    button(tree!, '작성자님의 글 좋아요 3개').props.onPress(),
  );
  expect(button(tree!, '작성자님의 글 좋아요 3개')).toBeDefined();
  expect(rendered(tree!)).toContain('서버에 연결하지 못했습니다.');
  expect(api.post).toHaveBeenCalledWith('/api/reviews/review-1/like');
  await act(() => tree!.unmount());
});

test('a server-confirmed shared like updates the displayed count', async () => {
  mockResources['/api/reviews'] = [review];
  useSessionStore.setState({ accessToken: 'test-session' });
  jest
    .mocked(api.post)
    .mockResolvedValueOnce({ ...review, likes: 4, liked: true });
  let tree: Renderer.ReactTestRenderer;
  const props = {
    navigation: { navigate: jest.fn() },
    route: { params: {} },
  } as unknown as React.ComponentProps<typeof CommunityScreen>;
  await act(() => {
    tree = Renderer.create(<QueryClientProvider client={new QueryClient()}><CommunityScreen {...props} /></QueryClientProvider>);
  });
  await act(async () =>
    button(tree!, '작성자님의 글 좋아요 3개').props.onPress(),
  );
  expect(
    button(tree!, '작성자님의 글 좋아요 4개').props.accessibilityState.selected,
  ).toBe(true);
  await act(() => tree!.unmount());
});

const request = {
  budget: 5000,
  purposes: [],
  tastes: [],
  travelMode: 'walk',
  travelMinutes: 10,
  query: '',
};
const recommendationProps = {
  navigation: { navigate: jest.fn(), goBack: jest.fn() },
  route: { params: { request } },
} as unknown as React.ComponentProps<typeof RecommendationResultScreen>;

test('rules fallback is identified instead of reporting an AI success', async () => {
  jest.mocked(api.post).mockResolvedValueOnce({ mode: 'rules', items: [] });
  let tree: Renderer.ReactTestRenderer;
  await act(async () => {
    tree = Renderer.create(
      <RecommendationResultScreen {...recommendationProps} />,
    );
  });
  expect(rendered(tree!)).toContain('조건 기반 추천 결과');
  expect(rendered(tree!)).not.toContain('AI 추천 결과');
  expect(rendered(tree!)).toContain('조건에 맞는 카페가 없어요');
  await act(() => tree!.unmount());
});

test('recommendation failure offers retry and never invents cafe results', async () => {
  jest
    .mocked(api.post)
    .mockRejectedValueOnce(new Error('추천 서버가 연결되지 않았습니다.'));
  let tree: Renderer.ReactTestRenderer;
  await act(async () => {
    tree = Renderer.create(
      <RecommendationResultScreen {...recommendationProps} />,
    );
  });
  expect(rendered(tree!)).toContain('추천 서버가 연결되지 않았습니다.');
  expect(rendered(tree!)).not.toContain('AI 추천 결과');
  jest.mocked(api.post).mockResolvedValueOnce({ mode: 'rules', items: [] });
  await act(async () => button(tree!, '다시 시도').props.onPress());
  expect(api.post).toHaveBeenCalledTimes(2);
  expect(rendered(tree!)).toContain('조건 기반 추천 결과');
  await act(() => tree!.unmount());
});

const signIn = () => useSessionStore.setState({
  accessToken: 'test-session',
  user: { id: '1', nickname: '테스트', profileImageUrl: null, role: 'USER' },
});
const assessmentPath = '/api/caffeine/assessment';

test('a recommendation shows the caffeine warning and decaf option without a button until Korean midnight', async () => {
  jest.useFakeTimers();
  jest.setSystemTime(new Date('2026-11-30T23:59:59+09:00'));
  signIn();
  jest.mocked(api.post).mockResolvedValueOnce({ mode: 'rules', items: [{
    cafe: { id: '9007', name: '빽다방 행신역점' }, reasons: [],
    matchedMenu: { id: '102', name: '빽사이즈 아메리카노', price: 3000, caffeineMg: 200 },
  }] });
  mockResources[assessmentPath] = {
    date: '2026-11-30',
    knownCaffeineMg: 456, projectedCaffeineMg: 656, adultReferenceMg: 400, status: 'ABOVE_REFERENCE',
    unknownCount: 1, recommendationConditions: { tastes: ['DECAF'] },
  };
  const push = jest.fn();
  const props = { ...recommendationProps, navigation: { ...recommendationProps.navigation, push } };
  let tree!: Renderer.ReactTestRenderer;
  try {
    await act(async () => { tree = Renderer.create(<RecommendationResultScreen {...props} />); });
    // 버튼을 누르지 않아도 카드가 보이면 바로 조회한 값을 보여 준다.
    expect(button(tree, '예상 카페인 확인')).toBeUndefined();
    expect(mockQueries).toContainEqual([assessmentPath, { menuId: '102' }]);
    expect(rendered(tree)).toContain('예상 656mg, 기준 400mg');
    expect(rendered(tree)).toContain('함량 미확인 1건 제외');
    const fresh = { mode: 'rules', items: [{ cafe: { id: '13', name: '새 카페' }, reasons: [] }] };
    jest.mocked(api.post).mockResolvedValueOnce(fresh);
    await act(async () => button(tree, '디카페인으로 다시 찾기').props.onPress());
    expect(push).toHaveBeenCalledWith('RecommendationResult', {
      initialResult: fresh,
      request: { ...request, tastes: ['디카페인'], knownCaffeineOnly: true },
    });
    // 자정이 지나면 어제 응답은 숨기고 다시 조회한다.
    expect(mockReloads[assessmentPath]).not.toHaveBeenCalled();
    await act(() => { jest.advanceTimersByTime(1000); });
    expect(rendered(tree)).not.toMatch(/656mg|기준 400mg|디카페인으로 다시 찾기/);
    expect(mockReloads[assessmentPath]).toHaveBeenCalled();
  } finally {
    await act(() => tree?.unmount());
    jest.useRealTimers();
  }
});

test('예상 카페인을 기다리는 동안 작게 표시하고, 실패는 그 카드에만 알리며 다시 시도할 수 있다', async () => {
  signIn();
  const items = [{
    cafe: { id: '9007', name: '빽다방 행신역점' }, reasons: ['가격이 맞아요.'],
    matchedMenu: { id: '102', name: '아메리카노', price: 3000, caffeineMg: 185.81 },
  }];
  let tree!: Renderer.ReactTestRenderer;
  const props = { ...recommendationProps, route: { params: { request, initialResult: { mode: 'rules', items } } } } as unknown as typeof recommendationProps;
  await act(async () => { tree = Renderer.create(<RecommendationResultScreen {...props} />); });
  expect(rendered(tree)).toContain('카페인 185.81 mg');
  expect(rendered(tree)).toContain('예상 카페인을 확인하고 있어요');
  await act(() => tree.unmount());

  mockResourceErrors[assessmentPath] = '서버에 연결할 수 없어요.';
  await act(async () => { tree = Renderer.create(<RecommendationResultScreen {...props} />); });
  expect(rendered(tree)).toContain('카페인 185.81 mg');
  expect(rendered(tree)).toContain('예상 카페인을 불러오지 못했어요.');
  expect(rendered(tree)).toContain('빽다방 행신역점');
  expect(rendered(tree)).toContain('가격이 맞아요.');
  const retry = tree.root.findAll(node => node.props.label === '다시 시도' && typeof node.props.onPress === 'function')[0];
  await act(async () => retry.props.onPress());
  expect(mockReloads[assessmentPath]).toHaveBeenCalledTimes(1);
  await act(() => tree.unmount());

  // 다시 조회가 실패하면 이전 값이 남아 있어도 오래된 카드를 보이지 않고 실패와 다시 시도를 보여 준다.
  mockResources[assessmentPath] = {
    date: koreanLocalDateTime().slice(0, 10),
    knownCaffeineMg: 456, projectedCaffeineMg: 656, adultReferenceMg: 400, status: 'ABOVE_REFERENCE',
    unknownCount: 0, recommendationConditions: { tastes: ['DECAF'] },
  };
  await act(async () => { tree = Renderer.create(<RecommendationResultScreen {...props} />); });
  expect(rendered(tree)).toContain('예상 카페인을 불러오지 못했어요.');
  expect(rendered(tree)).not.toMatch(/656mg|기준 400mg|디카페인으로 다시 찾기/);
  expect(tree.root.findAll(node => node.props.label === '다시 시도' && typeof node.props.onPress === 'function').length).toBeGreaterThan(0);
  await act(() => tree.unmount());
});

test('비로그인 사용자에게도 카페인 정보의 네 상태를 보여 준다', async () => {
  const items = [
    { cafe: { id: '9007', name: '빽다방' }, reasons: [], matchedMenu: { id: '102', name: '아메리카노', price: 3000, caffeineMg: 197 } },
    { cafe: { id: '9008', name: '더벤티' }, reasons: [], matchedMenu: { id: '103', name: '레몬에이드', price: 4000, caffeineMg: null, caffeinePresent: false } },
    { cafe: { id: '9009', name: '투썸플레이스' }, reasons: [], matchedMenu: { id: '104', name: '카페라떼', price: 4500, caffeineMg: null, caffeinePresent: true } },
    { cafe: { id: '9010', name: '스타벅스' }, reasons: [], matchedMenu: { id: '105', name: '디카페인 콜드브루', price: 5000, caffeineMg: null } },
  ];
  const props = { ...recommendationProps, route: { params: { request, initialResult: { mode: 'rules', items } } } } as unknown as typeof recommendationProps;
  let tree!: Renderer.ReactTestRenderer;
  await act(async () => { tree = Renderer.create(<RecommendationResultScreen {...props} />); });
  expect(rendered(tree)).toContain('카페인 197 mg');
  expect(rendered(tree)).toContain('카페인 0 mg');
  expect(rendered(tree)).toContain('카페인 포함 · 함량 미확인');
  expect(rendered(tree)).toContain('카페인 정보 미확인');
  expect(mockQueries.some(([path]) => path === assessmentPath)).toBe(false);
  expect(rendered(tree)).not.toContain('예상 카페인');
  await act(() => tree.unmount());
});

test('모든 추천 카드는 같은 모양이고, 매장 정보나 추천 이유를 누르면 카페 상세로 간다', async () => {
  signIn();
  const items = ['11', '12', '13'].map((id, index) => ({
    cafe: { id, name: '카페 ' + id, tags: ['드라이브스루'] }, reasons: ['이유 ' + id],
    matchedMenu: { id: '10' + index, name: '아메리카노', price: 3000 + index, caffeineMg: 150 },
  }));
  mockResources[assessmentPath] = {
    date: koreanLocalDateTime().slice(0, 10), knownCaffeineMg: 0, projectedCaffeineMg: 150, adultReferenceMg: 400, status: 'BELOW_REFERENCE',
    unknownCount: 0, recommendationConditions: { tastes: ['DECAF'] },
  };
  const navigate = jest.fn();
  const props = {
    navigation: { ...recommendationProps.navigation, navigate },
    route: { params: { request, initialResult: { mode: 'rules', items } } },
  } as unknown as typeof recommendationProps;
  let tree!: Renderer.ReactTestRenderer;
  await act(async () => { tree = Renderer.create(<RecommendationResultScreen {...props} />); });
  // 첫 카드에만 있던 태그·'카페 보기'·'경유 길찾기'가 없다.
  expect(rendered(tree)).not.toMatch(/경유 길찾기|드라이브스루/);
  expect(tree.root.findAll(node => node.props.label === '카페 보기' || node.props.label === '경유 길찾기')).toHaveLength(0);
  const cards = items.map((item, index) => button(tree, (index + 1) + '위 ' + item.cafe.name + ' 카페 보기, 카페인 150 mg'));
  expect(cards.every(Boolean)).toBe(true);
  // 카드는 모두 같은 스타일이다(첫 카드만 크게 보이지 않는다).
  const cardStyles = cards.map(card => JSON.stringify(card.parent?.props.style));
  expect(new Set(cardStyles).size).toBe(1);
  // 추천 이유는 카드의 누르는 영역 안에 있고, 카페인 버튼은 그 밖에 있다.
  const reason = tree.root.findAll(node => node.props.children === '이유 11')[0];
  let inside = false;
  for (let node: Renderer.ReactTestInstance | null = reason; node; node = node.parent) if (node === cards[0]) inside = true;
  expect(inside).toBe(true);
  const decaf = tree.root.findAll(node => node.props.label === '디카페인으로 다시 찾기')[0];
  for (let node: Renderer.ReactTestInstance | null = decaf; node; node = node.parent) expect(node).not.toBe(cards[0]);
  await act(async () => cards[0].props.onPress());
  expect(navigate).toHaveBeenCalledWith('CafeDetail', { cafeId: '11', cafe: items[0].cafe });
  await act(async () => cards[2].props.onPress());
  expect(navigate).toHaveBeenLastCalledWith('CafeDetail', { cafeId: '13', cafe: items[2].cafe });
  await act(() => tree.unmount());
});

test('매장 특징 검색은 조건 배지와 정렬 안내에 특징을 보여 주고, 함량 확인 재검색에서도 특징을 유지한다', async () => {
  signIn();
  const featureRequest = { ...request, features: ['OUTLET', 'QUIET'] };
  const items = [{ cafe: { id: '14', name: '작업 카페' }, reasons: ['방문자 리뷰: “콘센트 있어서 작업하기 좋은 곳”'],
    matchedMenu: { id: '104', name: '아메리카노', price: 6000, caffeineMg: null } }];
  const push = jest.fn();
  const props = {
    navigation: { ...recommendationProps.navigation, push },
    route: { params: { request: featureRequest, initialResult: { mode: 'rules', items } } },
  } as unknown as typeof recommendationProps;
  let tree!: Renderer.ReactTestRenderer;
  await act(async () => { tree = Renderer.create(<RecommendationResultScreen {...props} />); });
  expect(rendered(tree)).toContain('"콘센트"');
  expect(rendered(tree)).toContain('"조용한"');
  expect(rendered(tree)).toContain('리뷰에서 요청한 매장 특징이 많이 확인된 곳을 먼저, 그다음 메뉴 가격순으로 정렬했어요.');
  jest.mocked(api.post).mockResolvedValueOnce({ mode: 'rules', items });
  await act(async () => tree.root.findAll(node => node.props.label === '함량 확인된 메뉴 보기' && typeof node.props.onPress === 'function')[0].props.onPress());
  expect(api.post).toHaveBeenCalledWith('/api/recommendations/search', { conditions: {
    maxPrice: 5000, purpose: null, tastes: [], features: ['OUTLET', 'QUIET'], knownCaffeineOnly: true,
  } });
  expect(push).toHaveBeenCalledWith('RecommendationResult', expect.objectContaining({
    request: expect.objectContaining({ features: ['OUTLET', 'QUIET'], knownCaffeineOnly: true }),
  }));
  await act(() => tree.unmount());
});

function SavedMeetupHarness() {
  const state = useSavedMeetup('meetup-1');
  return <View testID="saved-meetup-state" {...state} />;
}

test('saved meetup hydration cannot be overwritten and UI changes only after durable write', async () => {
  let load!: (value: string | null) => void;
  let acknowledge!: () => void;
  jest.mocked(native.secureGet).mockReturnValueOnce(
    new Promise(resolve => {
      load = resolve;
    }),
  );
  jest.mocked(native.secureSet).mockReturnValueOnce(
    new Promise(resolve => {
      acknowledge = resolve;
    }),
  );
  let tree: Renderer.ReactTestRenderer;
  await act(() => {
    tree = Renderer.create(<SavedMeetupHarness />);
  });
  const state = () =>
    tree!.root.findByProps({ testID: 'saved-meetup-state' }).props;
  await act(async () => state().toggle());
  expect(native.secureSet).not.toHaveBeenCalled();
  await act(async () => load('1'));
  expect(state().saved).toBe(true);
  let pending: Promise<void>;
  await act(() => {
    pending = state().toggle();
  });
  expect(state().saved).toBe(true);
  expect(native.secureSet).toHaveBeenCalledWith(
    'coffee.saved-meetup.meetup-1',
    '0',
  );
  await act(async () => {
    acknowledge();
    await pending;
  });
  expect(state().saved).toBe(false);
  await act(() => tree!.unmount());
});

test('failed meetup save keeps the loaded preference and exposes retryable error', async () => {
  jest.mocked(native.secureGet).mockResolvedValueOnce('1');
  jest
    .mocked(native.secureSet)
    .mockRejectedValueOnce(new Error('기록을 저장하지 못했습니다.'));
  let tree: Renderer.ReactTestRenderer;
  await act(async () => {
    tree = Renderer.create(<SavedMeetupHarness />);
  });
  const state = () =>
    tree!.root.findByProps({ testID: 'saved-meetup-state' }).props;
  await act(async () => state().toggle());
  expect(state().saved).toBe(true);
  expect(state().error).toBe('기록을 저장하지 못했습니다.');
  await act(() => tree!.unmount());
});

test('joined meetup conversation receives another members new message and stops polling after leaving', async () => {
  jest.useFakeTimers();
  useSessionStore.setState({ accessToken: 'test-session' });
  jest.mocked(native.secureGet).mockResolvedValue(null);
  mockResources['/api/meetups/meetup-1'] = {
    id: 'meetup-1',
    title: '함께 공부',
    description: '각자 집중해요.',
    placeName: '동네 카페',
    startsAt: '2027-01-02T14:00:00Z',
    capacity: 4,
    memberCount: 2,
    joined: true,
    category: '카공',
    hostNickname: '모임장',
    members: [],
  };
  const messagesPath = '/api/meetups/meetup-1/messages';
  mockResources[messagesPath] = [];
  const queryClient = new QueryClient();
  const props = {
    navigation: {
      navigate: jest.fn(),
      goBack: jest.fn(),
      isFocused: () => true,
    },
    route: { params: { meetupId: 'meetup-1' } },
  } as unknown as React.ComponentProps<typeof MeetupDetailScreen>;
  const content = () => (
    <QueryClientProvider client={queryClient}>
      <MeetupDetailScreen {...props} />
    </QueryClientProvider>
  );
  let tree: Renderer.ReactTestRenderer;
  try {
    await act(async () => {
      tree = Renderer.create(content());
    });
    expect(rendered(tree!)).not.toContain('곧 도착합니다.');
    mockReloads[messagesPath].mockImplementation(() => {
      mockResources[messagesPath] = [
        {
          id: 'message-2',
          authorNickname: '다른 참여자',
          text: '곧 도착합니다.',
          createdAt: new Date().toISOString(),
        },
      ];
      tree!.update(content());
    });
    await act(async () => jest.advanceTimersByTime(5000));
    expect(rendered(tree!)).toContain('곧 도착합니다.');
    const requests = mockReloads[messagesPath].mock.calls.length;
    await act(() => tree!.unmount());
    await act(async () => jest.advanceTimersByTime(10000));
    expect(mockReloads[messagesPath]).toHaveBeenCalledTimes(requests);
  } finally {
    await act(() => tree!?.unmount());
    queryClient.clear();
    jest.useRealTimers();
  }
});

test('meetup detail shows the end time and posting time only when the response has them', async () => {
  jest.mocked(native.secureGet).mockResolvedValue(null);
  const meetup = {
    id: 'meetup-1',
    title: '함께 공부',
    description: '각자 집중해요.',
    placeName: '동네 카페',
    startsAt: '2099-01-02T05:00:00Z',
    capacity: 4,
    memberCount: 2,
    joined: false,
    category: '카공',
    hostNickname: '모임장',
    members: [],
  };
  const props = {
    navigation: { navigate: jest.fn(), goBack: jest.fn(), isFocused: () => true },
    route: { params: { meetupId: 'meetup-1' } },
  } as unknown as React.ComponentProps<typeof MeetupDetailScreen>;
  const show = async () => {
    const queryClient = new QueryClient();
    let tree!: Renderer.ReactTestRenderer;
    await act(async () => {
      tree = Renderer.create(
        <QueryClientProvider client={queryClient}>
          <MeetupDetailScreen {...props} />
        </QueryClientProvider>,
      );
    });
    const text = rendered(tree);
    await act(() => tree.unmount());
    queryClient.clear();
    return text;
  };

  mockResources['/api/meetups/meetup-1'] = meetup;
  const plain = await show();
  expect(plain).toContain('모임 시간에 맞춰 도착해 주세요.');
  expect(plain).not.toContain('– ');
  expect(plain).not.toContain('분 전');

  mockResources['/api/meetups/meetup-1'] = {
    ...meetup,
    endsAt: '2099-01-02T08:00:00Z',
    note: '중간에 와도 괜찮아요',
    createdAt: new Date(Date.now() - 10 * 60000).toISOString(),
  };
  const detailed = await show();
  expect(detailed).toContain('– 17:00');
  expect(detailed).toContain('3시간 · 중간에 와도 괜찮아요');
  expect(detailed).toContain('10분 전');
});

test('the meetup host confirms cancellation before the server is changed', async () => {
  useSessionStore.setState({
    accessToken: 'test-session',
    user: {
      id: 'host-1',
      nickname: '모임장',
      profileImageUrl: null,
      role: 'USER',
    },
  });
  jest.mocked(native.secureGet).mockResolvedValue(null);
  jest.mocked(api.delete).mockResolvedValueOnce(null);
  mockResources['/api/meetups/meetup-1'] = {
    id: 'meetup-1',
    hostId: 'host-1',
    title: '함께 공부',
    description: '각자 집중해요.',
    placeName: '동네 카페',
    startsAt: '2027-01-02T14:00:00Z',
    capacity: 4,
    memberCount: 2,
    joined: true,
    category: '카공',
    hostNickname: '모임장',
    members: [],
  };
  mockResources['/api/meetups/meetup-1/messages'] = [];
  const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
  const queryClient = new QueryClient();
  const popTo = jest.fn();
  const props = {
    navigation: {
      navigate: jest.fn(),
      goBack: jest.fn(),
      popTo,
      isFocused: () => true,
    },
    route: { params: { meetupId: 'meetup-1' } },
  } as unknown as React.ComponentProps<typeof MeetupDetailScreen>;
  let tree: Renderer.ReactTestRenderer;
  try {
    await act(async () => {
      tree = Renderer.create(
        <QueryClientProvider client={queryClient}>
          <MeetupDetailScreen {...props} />
        </QueryClientProvider>,
      );
    });
    await act(async () => button(tree!, '모임 취소').props.onPress());
    expect(api.delete).not.toHaveBeenCalled();
    const confirm = alert.mock.calls[0][2]?.find(
      item => item.style === 'destructive',
    );
    expect(confirm).toBeDefined();
    await act(async () => {
      await confirm?.onPress?.();
    });
    expect(api.delete).toHaveBeenCalledWith('/api/meetups/meetup-1');
    expect(popTo).toHaveBeenCalledWith('Community', { tab: 'meetups' });
  } finally {
    await act(() => tree!?.unmount());
    queryClient.clear();
    alert.mockRestore();
  }
});
