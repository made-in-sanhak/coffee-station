import React from 'react';
import Renderer, { act } from 'react-test-renderer';
import { Modal, Text, TextInput } from 'react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import OwnerLoginScreen from '../src/screens/owner/invite/OwnerLoginScreen';
import OwnerScreen from '../src/screens/owner/OwnerScreen';
import TimeDealPromotion from '../src/screens/events/TimeDealPromotion';
import { usePromotionPreferences } from '../src/screens/events/promotionPreferences';
import { selectPromotion } from '../src/screens/events/promotionModel';
import { apiFetch } from '../src/api/client';
import { resetMockPreview } from '../src/api/mocks/preview';
import { useAuthStore } from '../src/store/authStore';
import type { Deal, Event, OwnerDashboard } from '../src/app/domain';

jest.mock('../src/utils/env', () => ({
  env: { useMockApi: true, kakaoRestApiKey: 'test-key', kakaoRedirectUri: 'http://localhost:8080/auth/kakao/callback' },
}));
jest.mock('../src/app/native', () => ({
  native: {
    secureGet: jest.fn(async () => null),
    secureSet: jest.fn(async () => undefined),
  },
}));
jest.mock('react-native-safe-area-context', () => ({
  SafeAreaView: require('react-native').View,
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));

const transport = globalThis.fetch;
const fetchSpy = jest.fn(async (_input?: unknown, _options?: RequestInit): Promise<Response> => {
  throw new TypeError('network');
});
beforeEach(() => {
  globalThis.fetch = fetchSpy as unknown as typeof fetch;
  fetchSpy.mockClear();
  resetMockPreview();
  useAuthStore.getState().logout();
});
afterAll(() => { globalThis.fetch = transport; });

const mockSession = () => useAuthStore.getState().setSession({
  accessToken: 'mock-access-token',
  refreshToken: 'mock-refresh-token',
  user: { id: 1, nickname: '테스트 사용자', profileImageUrl: null },
});
const texts = (tree: Renderer.ReactTestRenderer) =>
  tree.root.findAllByType(Text).map(node => [node.props.children].flat().join('')).join('\n');
const flush = async () => { await act(async () => { await new Promise<void>(resolve => setTimeout(resolve, 0)); }); };
function withQuery(element: React.ReactElement) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } });
  return <QueryClientProvider client={client}>{element}</QueryClientProvider>;
}

test('개발용 점주 코드는 모의 모드에서도 로컬 서버에서 세션을 받은 뒤 매장 연결로 이어진다', async () => {
  const session = {
    accessToken: 'service-access-token', refreshToken: 'service-refresh-token',
    user: { id: 2, nickname: '개발용 점주', profileImageUrl: null },
  };
  fetchSpy.mockResolvedValueOnce(new Response(JSON.stringify({ success: true, data: session })));
  const navigation = { navigate: jest.fn(), canGoBack: () => true, goBack: jest.fn(), replace: jest.fn() };
  let tree!: Renderer.ReactTestRenderer;
  await act(async () => { tree = Renderer.create(<OwnerLoginScreen navigation={navigation as any} route={{} as any} />); });
  const input = tree.root.findAllByType(TextInput).find(node => node.props.testID === 'owner-dev-code')!;
  expect(input.props.value).toBe('');
  await act(() => input.props.onChangeText('devown'));
  await act(async () => { await tree.root.findByProps({ testID: 'owner-dev-login' }).props.onPress(); });
  const state = useAuthStore.getState();
  expect(state.accessToken).toBe(session.accessToken);
  expect(state.takeLoginReturn()).toEqual({ name: 'OwnerInvite', params: { code: 'DEVOWN' } });
  expect(fetchSpy).toHaveBeenCalledWith('http://10.0.2.2:8080/auth/dev/owner', expect.objectContaining({
    method: 'POST', body: '{"code":"DEVOWN"}',
  }));
  await act(() => tree.unmount());
});

test('모의 점주 세션의 점주 홈은 모의 매장으로 오류 없이 뜬다', async () => {
  useAuthStore.getState().setSession({
    accessToken: 'mock-owner-access-token', refreshToken: 'mock-owner-refresh-token',
    user: { id: 2, nickname: '개발용 점주', profileImageUrl: null },
  });
  const navigation = { navigate: jest.fn(), addListener: jest.fn(() => () => undefined), goBack: jest.fn() };
  let tree!: Renderer.ReactTestRenderer;
  await act(async () => { tree = Renderer.create(withQuery(<OwnerScreen navigation={navigation as any} route={{} as any} />)); });
  await flush();
  expect(texts(tree)).toContain('커피 주유소 시범점');
  expect(fetchSpy).not.toHaveBeenCalled();
  tree.unmount();
});

test('모의 데이터는 미리보기 세션에만 쓰고 쓰기·실제 세션은 지금처럼 둔다', async () => {
  mockSession();
  const dashboard = await apiFetch<OwnerDashboard>('/api/owner/dashboard?cafeId=x');
  expect(dashboard.cafes[0].name).toBe('커피 주유소 시범점');
  const events = await apiFetch<Event[]>('/api/events');
  const deals = await apiFetch<Deal[]>('/api/deals');
  const now = Date.now();
  const { deal } = selectPromotion(events, deals, now);
  expect(deal?.active).toBe(true);
  expect(deal?.stock).toBeGreaterThan(0);
  const left = Date.parse(deal!.endsAt) - now;
  expect(left).toBeGreaterThan(110 * 60 * 1000);
  expect(left).toBeLessThanOrEqual(120 * 60 * 1000);
  expect(fetchSpy).not.toHaveBeenCalled();
  // 결제와 주문은 흉내 내지 않습니다.
  await expect(apiFetch('/api/orders', { method: 'POST', body: '{}' })).rejects.toThrow('화면 미리보기 상태');
  expect(fetchSpy).not.toHaveBeenCalled();
  useAuthStore.getState().setSession({
    accessToken: 'service-access-token', refreshToken: 'service-refresh-token',
    user: { id: 3, nickname: '실제 사용자', profileImageUrl: null },
  });
  await expect(apiFetch('/api/events')).rejects.toThrow('서버에 연결하지 못했습니다');
  expect(fetchSpy).toHaveBeenCalledTimes(1);
});

test('모의 로그인 뒤 타임딜 팝업(15-A)이 저절로 뜨고 닫으면 카운트다운 띠(15-B)가 남는다', async () => {
  mockSession();
  usePromotionPreferences.setState({ ready: false, hiddenDay: null } as any);
  const navigation = { navigate: jest.fn(), isFocused: () => true, addListener: jest.fn(() => () => undefined) };
  let tree!: Renderer.ReactTestRenderer;
  await act(async () => { tree = Renderer.create(withQuery(<TimeDealPromotion navigation={navigation} />)); });
  await flush();
  expect(tree.root.findByType(Modal).props.visible).toBe(true);
  expect(texts(tree)).toContain('카페라떼');
  await act(async () => { tree.root.findByProps({ accessibilityLabel: '이벤트 팝업 닫기' }).props.onPress(); });
  expect(tree.root.findByType(Modal).props.visible).toBe(false);
  const bar = tree.root.findByProps({ accessibilityLabel: '타임딜 주문' });
  expect(texts(tree)).toContain('카페라떼 20% 할인 중');
  // remainingTime은 '분:초'로 보여 주므로 약 2시간이면 120분 안팎입니다.
  expect(texts(tree)).toMatch(/\b1[12]\d:\d\d\b/);
  await act(async () => { bar.props.onPress(); });
  expect(navigation.navigate).toHaveBeenCalledWith('Order', { dealId: 'mock-deal-1', preview: expect.objectContaining({ id: 'mock-deal-1' }) });
  // 거리 표시용 매장 목록(/api/cafes)만 기존처럼 서버에 묻고, 실패해도 팝업과 띠는 뜹니다.
  expect(fetchSpy.mock.calls.every(([url]) => String(url).endsWith('/api/cafes'))).toBe(true);
  tree.unmount();
});
