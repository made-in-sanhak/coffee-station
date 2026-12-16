import React from 'react';
import Renderer, { act } from 'react-test-renderer';
import { Alert, Image, Text } from 'react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { api, useResource } from '../src/app/api';
import { native } from '../src/app/native';
import { useConfigStore } from '../src/store/configStore';
import { useSessionStore } from '../src/store/sessionStore';
import ReviewWriteScreen from '../src/screens/community/ReviewWriteScreen';
import ReviewDetailScreen from '../src/screens/community/ReviewDetailScreen';
import MeetupCreateScreen from '../src/screens/community/MeetupCreateScreen';
import CommunityScreen from '../src/screens/community/CommunityScreen';
import { env } from '../src/utils/env';

const mockResources: Record<string, unknown> = {};
jest.mock('../src/app/api', () => ({
  api: { post: jest.fn(), get: jest.fn(), patch: jest.fn(), delete: jest.fn() },
  useResource: jest.fn((path: string) => ({
    data: mockResources[path], loading: false, error: null, reload: jest.fn(),
    updateData: (update: (value: unknown) => unknown) => { mockResources[path] = update(mockResources[path]); },
  })),
}));
jest.mock('../src/app/native', () => ({ native: { secureGet: jest.fn(), secureSet: jest.fn(), pickImage: jest.fn(), requestLocation: jest.fn() } }));
jest.mock('react-native-safe-area-context', () => ({ SafeAreaView: require('react-native').View }));
const cafe = { id: 'cafe-1', name: '선택한 카페', address: '서울 마포구', latitude: 37.55, longitude: 126.92 };
const photo = { uri: 'file:///selected.jpg', type: 'image/jpeg', name: 'selected.jpg', base64: '/9j/2Q==' };
const review = { id: 'review-1', cafeId: cafe.id, cafeName: cafe.name, authorNickname: '작성자', rating: 5, text: '경험한 커피 맛', category: '리뷰', createdAt: '2026-11-04T00:00:00Z', likes: 0, liked: false, commentCount: 0, verified: false, imageUrls: ['/api/review-images/11111111-1111-4111-8111-111111111111'] };
// 영수증으로 인증한 매장 목록(GET /api/reviews/eligible-cafes). 영수증은 최근 결제순입니다.
const eligibleCafe = {
  cafeId: cafe.id, cafeName: cafe.name, address: cafe.address, reviewedToday: false,
  receipts: [
    { receiptId: 'receipt-2', purchasedAt: '2026-12-16T03:00:00Z', total: 3500 },
    { receiptId: 'receipt-1', purchasedAt: '2026-12-15T00:00:00Z', total: 3000 },
  ],
};
const otherCafe = {
  cafeId: 'cafe-2', cafeName: '빽다방 행신역점', address: '경기도 고양시 덕양구 충경로 52', reviewedToday: false,
  receipts: [{ receiptId: 'receipt-9', purchasedAt: '2026-12-14T03:00:00Z', total: 2000 }],
};
const clients: QueryClient[] = [];
const initialMockMode = env.useMockApi;
beforeEach(() => {
  jest.clearAllMocks();
  Object.keys(mockResources).forEach(key => delete mockResources[key]);
  useConfigStore.setState({ backendUrl: 'https://coffee.example' });
  useSessionStore.setState({ accessToken: 'session', user: null });
});
afterEach(() => { clients.forEach(client => client.clear()); clients.length = 0; env.useMockApi = initialMockMode; });
function button(tree: Renderer.ReactTestRenderer, label: string) {
  return tree.root.findAll(node => node.props.accessibilityLabel === label && typeof node.props.onPress === 'function')[0];
}
async function mount(Screen: React.ComponentType<any>, params = {}) {
  const client = new QueryClient(); clients.push(client);
  const navigation = { navigate: jest.fn(), replace: jest.fn(), isFocused: () => true, goBack: jest.fn(), addListener: jest.fn(() => jest.fn()) };
  let tree!: Renderer.ReactTestRenderer;
  await act(async () => { tree = Renderer.create(<QueryClientProvider client={client}><Screen route={{ params }} navigation={navigation} /></QueryClientProvider>); });
  return { tree, navigation };
}

test('review creation chooses native photos, removes previews and uploads actual bytes with the review', async () => {
  mockResources['/api/reviews/eligible-cafes'] = [eligibleCafe];
  jest.mocked(api.get).mockResolvedValue([eligibleCafe]);
  jest.mocked(native.pickImage).mockResolvedValue(photo);
  jest.mocked(api.post).mockResolvedValue(review);
  const { tree, navigation } = await mount(ReviewWriteScreen, { cafeId: cafe.id, receiptId: 'receipt-1' });
  await act(async () => button(tree, '사진 선택').props.onPress());
  expect(native.pickImage).toHaveBeenCalledWith(false);
  expect(tree.root.findAllByType(Image).some(node => node.props.source?.uri === photo.uri)).toBe(true);
  await act(async () => button(tree, '리뷰 사진 1 삭제').props.onPress());
  expect(tree.root.findAllByType(Image).some(node => node.props.source?.uri === photo.uri)).toBe(false);
  await act(async () => button(tree, '사진 촬영').props.onPress());
  expect(native.pickImage).toHaveBeenLastCalledWith(true);
  const input = tree.root.findAll(node => node.props.multiline && typeof node.props.onChangeText === 'function')[0];
  await act(() => input.props.onChangeText('직접 마신 커피 후기'));
  for (const score of [1, 5, 3]) {
    await act(() => button(tree, '별점 ' + score + '점').props.onPress());
    expect(button(tree, '별점 ' + score + '점').props.accessibilityState).toMatchObject({ selected: true, checked: true });
    expect(button(tree, '별점 2점').props.accessibilityState.checked).toBe(false);
    expect(input.props.value).toBe('직접 마신 커피 후기');
  }
  await act(async () => button(tree, '리뷰 등록').props.onPress());
  expect(api.post).toHaveBeenCalledWith('/api/reviews', expect.objectContaining({ cafeId: cafe.id, receiptId: 'receipt-1', rating: 3, text: '직접 마신 커피 후기', images: [{ type: photo.type, base64: photo.base64 }] }));
  expect(navigation.replace).toHaveBeenCalledWith('ReviewDetail', { reviewId: review.id });
  await act(() => tree.unmount());
});

test('cancelled picking keeps the draft and invalid photo types expose a meaningful error', async () => {
  mockResources['/api/reviews/eligible-cafes'] = [eligibleCafe];
  jest.mocked(native.pickImage).mockRejectedValueOnce({ code: 'E_CANCELLED' }).mockResolvedValueOnce({ ...photo, type: 'image/svg+xml' });
  const { tree } = await mount(ReviewWriteScreen);
  await act(async () => button(tree, '사진 선택').props.onPress());
  expect(JSON.stringify(tree.toJSON())).not.toContain('요청을 완료하지 못했습니다.');
  await act(async () => button(tree, '사진 선택').props.onPress());
  expect(JSON.stringify(tree.toJSON())).toContain('JPEG 또는 PNG');
  expect(api.post).not.toHaveBeenCalled();
  await act(() => tree.unmount());
});

test('휴게소 본인 리뷰 더보기에서 수정 화면을 열고 확인 후 삭제한다', async () => {
  const own = { ...review, mine: true };
  mockResources['/api/reviews'] = [own, { ...review, id: 'other', mine: false }];
  const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
  const { tree, navigation } = await mount(CommunityScreen);
  try {
    await act(() => button(tree, '내 리뷰 더보기').props.onPress());
    alert.mock.lastCall?.[2]?.find(item => item.text === '리뷰 수정')?.onPress?.();
    expect(navigation.navigate).toHaveBeenCalledWith('ReviewWrite', { edit: own });
    await act(() => button(tree, '내 리뷰 더보기').props.onPress());
    alert.mock.lastCall?.[2]?.find(item => item.text === '리뷰 삭제')?.onPress?.();
    expect(api.delete).not.toHaveBeenCalled();
    await act(async () => alert.mock.lastCall?.[2]?.find(item => item.text === '삭제')?.onPress?.());
    expect(api.delete).toHaveBeenCalledWith('/api/reviews/review-1');
    expect(mockResources['/api/reviews']).toEqual([{ ...review, id: 'other', mine: false }]);
  } finally {
    alert.mockRestore();
    await act(() => tree.unmount());
  }
});

test('리뷰 수정은 기존 글을 불러오고 본문과 별점·분류만 저장한다', async () => {
  jest.mocked(api.patch).mockResolvedValue({ ...review, text: '고친 리뷰' });
  const { tree, navigation } = await mount(ReviewWriteScreen, { edit: { ...review, mine: true } });
  try {
    const input = tree.root.findAll(node => node.props.multiline && typeof node.props.onChangeText === 'function')[0];
    expect(input.props.value).toBe(review.text);
    expect(button(tree, '변경사항 저장').props.disabled).toBe(false);
    await act(() => input.props.onChangeText('고친 리뷰'));
    await act(async () => button(tree, '변경사항 저장').props.onPress());
    expect(api.patch).toHaveBeenCalledWith('/api/reviews/review-1', { rating: 5, text: '고친 리뷰', category: '리뷰' });
    expect(navigation.goBack).toHaveBeenCalled();
  } finally {
    await act(() => tree.unmount());
  }
});

test('리뷰 쓰기는 인증한 매장만 보여 주고 전체 매장을 검색하지 않으며, 고른 매장의 최근 영수증으로 등록한다', async () => {
  mockResources['/api/reviews/eligible-cafes'] = [eligibleCafe, otherCafe];
  jest.mocked(api.get).mockResolvedValue([eligibleCafe, otherCafe]);
  jest.mocked(api.post).mockResolvedValue(review);
  const { tree, navigation } = await mount(ReviewWriteScreen);
  try {
    const paths = jest.mocked(useResource).mock.calls.map(call => call[0]);
    expect(paths).toContain('/api/reviews/eligible-cafes');
    expect(paths.some(path => path.startsWith('/api/cafes'))).toBe(false);
    expect(tree.root.findAll(node => node.props.label === '카페 찾기')).toHaveLength(0);
    expect(tree.root.findAll(node => node.props.accessibilityLabel === '영수증 인증하기')).toHaveLength(0);
    const json = () => JSON.stringify(tree.toJSON());
    expect(json()).toContain('영수증으로 인증한 매장을 선택해 주세요');
    // 인증 매장이 둘이면 자동으로 고르지 않습니다.
    expect(button(tree, '리뷰 등록').props.disabled).toBe(true);
    await act(() => button(tree, `${otherCafe.cafeName} 선택`).props.onPress());
    expect(json()).toContain('12월 14일 방문 · 영수증 인증');
    await act(() => button(tree, `${cafe.name} 선택`).props.onPress());
    expect(json()).toContain('12월 16일 방문 · 영수증 인증');
    expect(button(tree, '리뷰 등록').props.disabled).toBe(false);
    await act(() => tree.root.findAll(n => n.props.label === '커피 이야기' && n.props.onChangeText)[0].props.onChangeText('직접 마신 후기'));
    await act(async () => button(tree, '리뷰 등록').props.onPress());
    expect(api.get).toHaveBeenCalledWith('/api/reviews/eligible-cafes');
    expect(api.post).toHaveBeenCalledWith('/api/reviews', expect.objectContaining({ cafeId: cafe.id, receiptId: 'receipt-2' }));
    expect(navigation.replace).toHaveBeenCalledWith('ReviewDetail', { reviewId: review.id });
  } finally {
    await act(() => tree.unmount());
  }
});

test('인증 매장이 하나뿐이면 자동으로 선택하고, 화면에 다시 들어오면 목록을 새로 불러온다', async () => {
  mockResources['/api/reviews/eligible-cafes'] = [eligibleCafe];
  const { tree, navigation } = await mount(ReviewWriteScreen);
  expect(JSON.stringify(tree.toJSON())).toContain('12월 16일 방문 · 영수증 인증');
  expect(button(tree, '리뷰 등록').props.disabled).toBe(false);
  expect(navigation.addListener).toHaveBeenCalledWith('focus', expect.any(Function));
  await act(() => tree.unmount());
});

test('도장을 받은 영수증의 방문 지점을 확인하면 그 영수증으로 리뷰를 등록한다', async () => {
  const path = '/api/reviews/eligible-cafes';
  const receipt = eligibleCafe.receipts[1];
  const candidate = { cafeId: cafe.id, name: cafe.name, address: cafe.address };
  mockResources[path] = { cafes: [], unlinked: [
    { ...receipt, storeName: cafe.name, candidates: [candidate], receiptCafeProof: 'signed' },
  ] };
  const { tree, navigation } = await mount(ReviewWriteScreen);
  try {
    expect(JSON.stringify(tree.toJSON())).toContain('영수증 도장은 적립됐어요');
    expect(button(tree, '리뷰 등록')).toBeUndefined();
    jest.mocked(api.post).mockImplementationOnce(async () => {
      mockResources[path] = { cafes: [eligibleCafe], unlinked: [] };
      return { cafeId: cafe.id, receiptId: receipt.receiptId };
    });
    await act(async () => button(tree, `${cafe.name} 방문 확인`).props.onPress());
    expect(api.post).toHaveBeenCalledWith('/api/reviews/confirm-visit', {
      receiptId: receipt.receiptId, cafeId: cafe.id, receiptCafeProof: 'signed',
    });
    expect(JSON.stringify(tree.toJSON())).toContain('12월 15일 방문 · 영수증 인증');
    jest.mocked(api.get).mockResolvedValue([eligibleCafe]);
    jest.mocked(api.post).mockResolvedValue(review);
    await act(() => tree.root.findAll(n => n.props.label === '커피 이야기' && n.props.onChangeText)[0].props.onChangeText('맛있어요'));
    await act(async () => button(tree, '리뷰 등록').props.onPress());
    expect(api.post).toHaveBeenLastCalledWith('/api/reviews', expect.objectContaining({ receiptId: receipt.receiptId, cafeId: cafe.id }));
    expect(navigation.replace).toHaveBeenCalledWith('ReviewDetail', { reviewId: review.id });
  } finally { await act(() => tree.unmount()); }
});

test('지점 근거가 없는 영수증은 기존 사진으로 다시 확인하고 새 구매를 만들지 않는다', async () => {
  const receipt = { ...eligibleCafe.receipts[0], storeName: '카페', candidates: [] };
  mockResources['/api/reviews/eligible-cafes'] = { cafes: [], unlinked: [receipt] };
  jest.mocked(native.pickImage).mockResolvedValue(photo);
  jest.mocked(api.post).mockResolvedValueOnce({ receiptCafeProof: 'signed', candidates: [
    { cafeId: cafe.id, name: cafe.name, address: cafe.address },
  ] });
  const { tree } = await mount(ReviewWriteScreen, { receiptId: receipt.receiptId });
  try {
    await act(async () => button(tree, '기존 영수증 사진 선택').props.onPress());
    expect(api.post).toHaveBeenCalledTimes(1);
    expect(api.post).toHaveBeenCalledWith('/api/receipts/scan', {
      type: photo.type, base64: photo.base64, reviewReceiptId: receipt.receiptId,
    });
    expect(button(tree, `${cafe.name} 방문 확인`)).toBeDefined();
  } finally { await act(() => tree.unmount()); }
});

test('미사용 영수증과 확인할 방문 기록이 모두 없을 때만 빈 화면을 보여 준다', async () => {
  mockResources['/api/reviews/eligible-cafes'] = [];
  const { tree, navigation } = await mount(ReviewWriteScreen, { cafeId: 'cafe-9' });
  const json = JSON.stringify(tree.toJSON());
  expect(json).toContain('리뷰에 쓸 수 있는 영수증이 없어요.');
  expect(tree.root.findAll(node => node.props.label === '커피 이야기')).toHaveLength(0);
  expect(button(tree, '리뷰 등록')).toBeUndefined();
  await act(() => button(tree, '내 정보로 가기').props.onPress());
  expect(navigation.navigate).toHaveBeenCalledWith('Calendar');
  expect(api.post).not.toHaveBeenCalled();
  await act(() => tree.unmount());
});

test('넘겨받은 매장이 인증 목록에 없으면 선택한 것처럼 보이지 않고 안내한다', async () => {
  mockResources['/api/reviews/eligible-cafes'] = [eligibleCafe];
  const { tree } = await mount(ReviewWriteScreen, { cafeId: 'cafe-9' });
  const json = JSON.stringify(tree.toJSON());
  expect(json).toContain('이 매장에 사용할 수 있는 영수증이 없어요.');
  expect(json).not.toContain('방문 · 영수증 인증');
  expect(button(tree, '리뷰 등록').props.disabled).toBe(true);
  await act(() => tree.unmount());
});

test('넘겨받은 영수증이 이미 쓰였으면 같은 매장의 다른 미사용 영수증으로 등록한다', async () => {
  mockResources['/api/reviews/eligible-cafes'] = [eligibleCafe, otherCafe];
  jest.mocked(api.get).mockResolvedValue([eligibleCafe, otherCafe]);
  jest.mocked(api.post).mockResolvedValue(review);
  const { tree } = await mount(ReviewWriteScreen, { cafeId: cafe.id, receiptId: 'used-receipt' });
  expect(JSON.stringify(tree.toJSON())).toContain('12월 16일 방문 · 영수증 인증');
  await act(() => tree.root.findAll(n => n.props.label === '커피 이야기' && n.props.onChangeText)[0].props.onChangeText('직접 마신 후기'));
  await act(async () => button(tree, '리뷰 등록').props.onPress());
  expect(api.post).toHaveBeenCalledWith('/api/reviews', expect.objectContaining({ cafeId: cafe.id, receiptId: 'receipt-2' }));
  await act(() => tree.unmount());
});

test('오늘 이미 리뷰를 쓴 매장은 목록에 보이지만 고를 수 없다', async () => {
  mockResources['/api/reviews/eligible-cafes'] = [{ ...eligibleCafe, reviewedToday: true }, otherCafe];
  const { tree } = await mount(ReviewWriteScreen, { cafeId: cafe.id });
  expect(JSON.stringify(tree.toJSON())).toContain('오늘 이미 리뷰를 썼어요');
  const option = button(tree, `${cafe.name} 선택`);
  expect(option.props.disabled).toBe(true);
  expect(option.props.accessibilityState).toMatchObject({ disabled: true, selected: false });
  expect(button(tree, '리뷰 등록').props.disabled).toBe(true);
  await act(() => tree.unmount());
});

test('로그인하지 않았으면 인증 매장을 조회하지 않고 로그인 안내를 보여 준다', async () => {
  env.useMockApi = false;
  useSessionStore.setState({ accessToken: null, user: null });
  const { tree } = await mount(ReviewWriteScreen, { cafeId: cafe.id });
  const call = jest.mocked(useResource).mock.calls.find(item => item[0] === '/api/reviews/eligible-cafes');
  expect(call?.[2]).toBe(false);
  expect(JSON.stringify(tree.toJSON())).toContain('로그인하면 영수증으로 인증한 매장의 리뷰를 쓸 수 있어요.');
  expect(button(tree, '로그인하고 리뷰 쓰기')).toBeDefined();
  expect(tree.root.findAll(node => node.props.label === '커피 이야기')).toHaveLength(0);
  await act(() => tree.unmount());
});

test('당일 작성 제한과 다른 기기에서 이미 사용한 영수증을 제출 전에 다시 확인한다', async () => {
  mockResources['/api/reviews/eligible-cafes'] = [eligibleCafe];
  jest.mocked(api.get).mockResolvedValueOnce([{ ...eligibleCafe, reviewedToday: true }])
    .mockResolvedValueOnce([{ ...eligibleCafe, receipts: eligibleCafe.receipts.slice(1) }]);
  const { tree } = await mount(ReviewWriteScreen, { cafeId: cafe.id, receiptId: 'receipt-2' });
  await act(() => tree.root.findAll(n => n.props.label === '커피 이야기' && n.props.onChangeText)[0].props.onChangeText('직접 마신 후기'));
  await act(async () => button(tree, '리뷰 등록').props.onPress());
  expect(JSON.stringify(tree.toJSON())).toContain('하루에 한 매장당 한 번');
  await act(async () => button(tree, '리뷰 등록').props.onPress());
  expect(JSON.stringify(tree.toJSON())).toContain('이미 리뷰에 사용한 영수증이에요');
  expect(api.post).not.toHaveBeenCalled();
  await act(() => tree.unmount());
});

test('review detail resolves public photo paths against the configured backend', async () => {
  mockResources['/api/reviews/review-1'] = review;
  mockResources['/api/reviews/review-1/comments'] = [];
  const { tree } = await mount(ReviewDetailScreen, { reviewId: review.id });
  expect(tree.root.findAllByType(Image).some(node => node.props.source?.uri === `https://coffee.example${review.imageUrls[0]}`)).toBe(true);
  await act(() => tree.unmount());
});

test('좋아요 뒤 등록한 댓글이 보이면 상세 재조회 전에도 목록과 개수가 일치한다', async () => {
  mockResources['/api/reviews/review-1'] = review;
  mockResources['/api/reviews/review-1/comments'] = [];
  jest.mocked(api.post).mockResolvedValueOnce({ ...review, likes: 1, liked: true })
    .mockResolvedValueOnce({ id: '1', text: '같이 가요', authorNickname: '작성자', createdAt: review.createdAt });
  const { tree } = await mount(ReviewDetailScreen, { reviewId: review.id });
  await act(async () => button(tree, '좋아요 0').props.onPress());
  const field = tree.root.findAll(node => node.props.label === '댓글' && !!node.props.onChangeText)[0];
  act(() => field.props.onChangeText('같이 가요'));
  await act(async () => button(tree, '댓글 등록').props.onPress());
  expect(button(tree, '좋아요 1')).toBeDefined();
  const texts = tree.root.findAllByType(Text).map(node => React.Children.toArray(node.props.children).join(''));
  expect(texts).toEqual(expect.arrayContaining(['댓글 1개', '같이 가요']));
  act(() => tree.unmount());
});

test('meetup creation searches real cafes and saves the selected cafe identity and address', async () => {
  mockResources['/api/cafes'] = [cafe];
  jest.mocked(api.post).mockResolvedValue({ id: 'meetup-1' });
  const { tree } = await mount(MeetupCreateScreen);
  await act(async () => button(tree, '선택한 카페 선택').props.onPress());
  const fields = tree.root.findAll(node => typeof node.props.onChangeText === 'function' && node.props.label);
  await act(() => {
    fields.find(node => node.props.label === '모임 제목')!.props.onChangeText('함께 공부해요');
    fields.find(node => node.props.label === '모임 소개')!.props.onChangeText('함께 공부할 분');
    fields.find(node => node.props.label === '날짜')!.props.onChangeText('2099-01-01');
  });
  await act(async () => button(tree, '모임 만들기').props.onPress());
  expect(api.post).toHaveBeenCalledWith('/api/meetups', expect.objectContaining({ cafeId: cafe.id, placeName: cafe.name, address: cafe.address }));
  await act(() => tree.unmount());
});

test('owner cafe review entry forces cafe-specific reviews even if a previous meetup tab was requested', async () => {
  mockResources['/api/reviews'] = [];
  const { tree } = await mount(CommunityScreen, { tab: 'meetups', cafeId: cafe.id, cafeName: cafe.name });
  expect(useResource).toHaveBeenCalledWith('/api/reviews', expect.objectContaining({ cafeId: cafe.id }), true);
  expect(useResource).toHaveBeenCalledWith('/api/meetups', expect.anything(), false);
  expect(JSON.stringify(tree.toJSON())).toContain(cafe.name);
  await act(() => tree.unmount());
});

test('nearby meetup filtering requests location only on demand and passes a real 1km radius', async () => {
  jest.mocked(native.requestLocation).mockResolvedValue({ latitude: 37.55, longitude: 126.92 });
  const { tree } = await mount(CommunityScreen, { tab: 'meetups' });
  expect(native.requestLocation).not.toHaveBeenCalled();
  await act(async () => button(tree, '내 주변 1km').props.onPress());
  expect(useResource).toHaveBeenCalledWith('/api/meetups', expect.objectContaining({ latitude: 37.55, longitude: 126.92, radius: 1000 }), true);
  await act(async () => button(tree, '내 주변 1km').props.onPress());
  expect(useResource).toHaveBeenLastCalledWith('/api/meetups', expect.objectContaining({ radius: undefined }), true);
  await act(() => tree.unmount());
});

test('preview review and meetup actions open their forms without reopening login', async () => {
  env.useMockApi = true;
  useSessionStore.setState({ accessToken: null, user: null });
  for (const [tab, label, name] of [
    ['reviews', '리뷰 쓰기', 'ReviewWrite'],
    ['meetups', '모임 만들기', 'MeetupCreate'],
  ]) {
    const { tree, navigation } = await mount(CommunityScreen, { tab });
    await act(() => button(tree, label).props.onPress());
    expect(navigation.navigate).toHaveBeenCalledWith({ name, params: undefined });
    expect(api.post).not.toHaveBeenCalled();
    await act(() => tree.unmount());
  }
});

test('preview meetup can be edited and explains why it cannot be posted', async () => {
  env.useMockApi = true;
  useSessionStore.setState({ accessToken: null, user: null });
  const { tree, navigation } = await mount(MeetupCreateScreen);
  const title = tree.root.findAll(node =>
    node.props.label === '모임 제목' && typeof node.props.onChangeText === 'function',
  )[0];
  await act(() => title.props.onChangeText('함께 커피 마셔요'));
  expect(JSON.stringify(tree.toJSON())).toContain('함께 커피 마셔요');
  expect(JSON.stringify(tree.toJSON())).toContain('게시하려면 서비스에 연결해야 해요.');
  const submit = button(tree, '모임 만들기');
  expect(submit.props.accessibilityState.disabled).toBe(true);
  expect(navigation.navigate).not.toHaveBeenCalled();
  expect(api.post).not.toHaveBeenCalled();
  await act(() => tree.unmount());
});

test('service login starts only on submission and retains the meetup destination', async () => {
  env.useMockApi = false;
  useSessionStore.setState({ accessToken: null, user: null });
  const { tree, navigation } = await mount(CommunityScreen, { tab: 'meetups' });
  await act(() => button(tree, '모임 만들기').props.onPress());
  expect(navigation.navigate).toHaveBeenCalledWith({ name: 'MeetupCreate', params: undefined });
  await act(() => tree.unmount());

  const composer = await mount(MeetupCreateScreen);
  await act(() => button(composer.tree, '로그인하고 모임 만들기').props.onPress());
  expect(composer.navigation.navigate).toHaveBeenCalledWith('Login', {
    returnTo: { name: 'MeetupCreate', params: undefined },
  });
  expect(api.post).not.toHaveBeenCalled();
  await act(() => composer.tree.unmount());
});

test('일반 휴게소는 두 목록을 함께 읽고 이야기를 다시 그리지 않고 모임과 전환한다', async () => {
  mockResources['/api/reviews'] = [review];
  mockResources['/api/meetups'] = [];
  const { tree } = await mount(CommunityScreen);
  try {
    expect(useResource).toHaveBeenCalledWith('/api/reviews', expect.anything(), true);
    expect(useResource).toHaveBeenCalledWith('/api/meetups', expect.anything(), true);
    const list = tree.root.findAllByProps({ testID: 'community-reviews' })[0];
    await act(() => button(tree, '모임').props.onPress());
    expect(button(tree, '모임').props.accessibilityState.selected).toBe(true);
    expect(tree.root.findAllByProps({ testID: 'community-reviews' })[0]).toBe(list);
    expect(JSON.stringify(tree.toJSON())).toContain('조건에 맞는 모임이 없습니다');
    expect(JSON.stringify(tree.toJSON())).not.toContain('다시 시도');
    await act(() => button(tree, '이야기').props.onPress());
    expect(button(tree, '이야기').props.accessibilityState.selected).toBe(true);
    expect(native.requestLocation).not.toHaveBeenCalled();
  } finally {
    await act(() => tree.unmount());
  }
});
