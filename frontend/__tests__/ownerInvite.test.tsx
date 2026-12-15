import React from 'react';
import Renderer, { act } from 'react-test-renderer';
import { Text, TextInput } from 'react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import {
  applyInviteCodeInput,
  emptyInviteCode,
  inviteErrorMessage,
  parseOwnerInviteUrl,
} from '../src/screens/owner/invite/inviteCode';
import {
  MOCK_OWNER_INVITE_CODE,
  mockAcceptOwnerInvite,
  mockOwnerLinkStatus,
  mockVerifyOwnerInvite,
  resetMockOwnerInvite,
} from '../src/api/mocks/ownerInvite';
import { useOwnerInviteStore } from '../src/store/ownerInviteStore';
import { useSessionStore } from '../src/store/sessionStore';
import { getApiBaseUrl } from '../src/api/client';
import OwnerInviteScreen from '../src/screens/owner/invite/OwnerInviteScreen';
import OwnerStoreConfirmScreen from '../src/screens/owner/invite/OwnerStoreConfirmScreen';
import OwnerLoginScreen from '../src/screens/owner/invite/OwnerLoginScreen';
import OwnerDemoScreen from '../src/screens/owner/OwnerDemoScreen';
import LoginScreen from '../src/screens/auth/LoginScreen';
import { env } from '../src/utils/env';

const mockVerify = jest.fn();
const mockAccept = jest.fn();
const mockStatus = jest.fn();
const mockDevelopmentLogin = jest.fn();
const mockCanUseDevelopmentOwner = jest.fn();
jest.mock('../src/api/endpoints/developmentOwner', () => ({
  canUseDevelopmentOwner: () => mockCanUseDevelopmentOwner(),
  loginDevelopmentOwner: (code: string) => mockDevelopmentLogin(code),
}));
jest.mock('../src/api/endpoints/ownerInvite', () => ({
  verifyOwnerInvite: (code: string) => mockVerify(code),
  acceptOwnerInvite: (code: string) => mockAccept(code),
  getOwnerLinkStatus: () => mockStatus(),
}));
jest.mock('../src/utils/env', () => ({
  env: { useMockApi: true, kakaoRestApiKey: 'test-key' },
}));
jest.mock('react-native-safe-area-context', () => ({
  SafeAreaView: require('react-native').View,
}));
jest.mock('@react-navigation/native-stack', () => ({
  createNativeStackNavigator: () => ({
    Navigator: ({ children }: { children: React.ReactNode }) => {
      const React = require('react');
      const screens = React.Children.toArray(children);
      const Home = screens[0].props.component;
      return <Home navigation={{ navigate: jest.fn() }} route={{}} />;
    },
    Screen: () => null,
  }),
}));

const cafe = { id: 'c1', name: '메가MGC커피 OO역점', address: '서울 중구 세종대로 110' };
const nav = () => ({
  navigate: jest.fn(),
  replace: jest.fn(),
  reset: jest.fn(),
  goBack: jest.fn(),
  canGoBack: () => true,
});
const route = <T,>(name: string, params: T) => ({ key: name, name, params });
const pressable = (tree: Renderer.ReactTestRenderer, testID: string) =>
  tree.root.findAll(node => node.props.testID === testID && typeof node.props.onPress === 'function')[0];
const digitInputs = (tree: Renderer.ReactTestRenderer) =>
  Array.from({ length: 6 }, (_, index) =>
    tree.root.findAll(
      node => node.props.testID === `owner-invite-digit-${index}` && node.props.onChangeText,
    )[0],
  );
const hasText = (tree: Renderer.ReactTestRenderer, text: string) =>
  tree.root.findAllByType(Text).some(node => node.props.children === text);
// 숫자만 다른 글꼴로 감싼 문장(예: '남은 시도 4회')은 안쪽 글자를 이어 붙여 확인합니다.
const textOf = (node: Renderer.ReactTestInstance): string =>
  node.children.map(child => (typeof child === 'string' ? child : textOf(child))).join('');
const hasJoinedText = (tree: Renderer.ReactTestRenderer, text: string) =>
  tree.root.findAllByType(Text).some(node => textOf(node) === text);

beforeEach(() => {
  env.useMockApi = true;
  env.kakaoRestApiKey = 'test-key';
  mockVerify.mockReset();
  mockAccept.mockReset();
  mockStatus.mockReset().mockResolvedValue({ linked: false, cafe: null, menuCount: 0 });
  mockDevelopmentLogin.mockReset();
  mockCanUseDevelopmentOwner.mockReset().mockReturnValue(true);
  useOwnerInviteStore.setState({ pendingCode: null });
});

test('code input uppercases, moves to the next box, replaces a filled box and accepts a pasted code', () => {
  let state = applyInviteCodeInput(emptyInviteCode(), 0, 'k');
  expect(state).toEqual({ digits: ['K', '', '', '', '', ''], focusIndex: 1 });
  state = applyInviteCodeInput(state.digits, 0, 'K7');
  expect(state).toEqual({ digits: ['7', '', '', '', '', ''], focusIndex: 1 });
  state = applyInviteCodeInput(emptyInviteCode(), 2, ' k7-2m q8 ');
  expect(state).toEqual({ digits: ['K', '7', '2', 'M', 'Q', '8'], focusIndex: 5 });
  state = applyInviteCodeInput(state.digits, 3, '');
  expect(state.digits).toEqual(['K', '7', '2', '', 'Q', '8']);
  expect(applyInviteCodeInput(emptyInviteCode(), 1, '!').digits).toEqual(emptyInviteCode());
});

test('deep links only yield complete six character codes', () => {
  expect(parseOwnerInviteUrl('coffeestation://owner/invite?code=K72MQ8')).toBe('K72MQ8');
  expect(parseOwnerInviteUrl('coffeestation://owner/invite?ref=x&code=k72mq8')).toBe('K72MQ8');
  expect(parseOwnerInviteUrl('coffeestation://owner/invite?code=K72')).toBeNull();
  expect(parseOwnerInviteUrl('coffeestation://payment-return?code=K72MQ8')).toBeNull();
  expect(parseOwnerInviteUrl(null)).toBeNull();
});

test('error text shows the server message first, otherwise the remaining attempts', () => {
  expect(inviteErrorMessage({ remainingAttempts: 4 })).toBe('코드가 맞지 않아요. 다시 확인해 주세요 (남은 시도 4회)');
  expect(inviteErrorMessage({ remainingAttempts: 0, message: '만료된 코드예요' })).toBe('만료된 코드예요');
});

test('mock api counts attempts and links the owner only with the right code', () => {
  resetMockOwnerInvite();
  expect(mockVerifyOwnerInvite('AAAAAA')).toMatchObject({ valid: false, remainingAttempts: 4 });
  expect(mockVerifyOwnerInvite(MOCK_OWNER_INVITE_CODE)).toMatchObject({ valid: true, remainingAttempts: 4 });
  expect(mockOwnerLinkStatus().linked).toBe(false);
  expect(() => mockAcceptOwnerInvite('AAAAAA')).toThrow();
  mockAcceptOwnerInvite(MOCK_OWNER_INVITE_CODE);
  expect(mockOwnerLinkStatus()).toMatchObject({ linked: true, menuCount: 0 });
  resetMockOwnerInvite();
});

test('confirm stays disabled until six characters, a wrong code shows the error and a right code opens store confirm', async () => {
  const navigation = nav();
  let tree!: Renderer.ReactTestRenderer;
  await act(() => {
    tree = Renderer.create(
      <OwnerInviteScreen {...({ navigation, route: route('OwnerInvite', undefined) } as any)} />,
    );
  });
  expect(pressable(tree, 'owner-invite-submit').props.disabled).toBe(true);
  expect(hasText(tree, '영문 대문자와 숫자 6자리')).toBe(true);
  await act(() => digitInputs(tree)[0].props.onChangeText('k72mq9'));
  expect(digitInputs(tree).map(input => input.props.value).join('')).toBe('K72MQ9');
  expect(pressable(tree, 'owner-invite-submit').props.disabled).toBe(false);

  mockVerify.mockResolvedValueOnce({ valid: false, cafe: null, remainingAttempts: 4 });
  await act(async () => {
    await pressable(tree, 'owner-invite-submit').props.onPress();
  });
  expect(mockVerify).toHaveBeenCalledWith('K72MQ9');
  expect(hasText(tree, '코드가 맞지 않아요. 다시 확인해 주세요')).toBe(true);
  expect(hasJoinedText(tree, '남은 시도 4회')).toBe(true);
  expect(pressable(tree, 'owner-invite-submit').props.label).toBe('다시 입력하기');
  expect(digitInputs(tree)[0].props.style).toEqual(expect.arrayContaining([expect.objectContaining({ borderWidth: 2 })]));

  await act(() => digitInputs(tree)[5].props.onChangeText('8'));
  expect(tree.root.findAll(node => node.props.testID === 'owner-invite-error')).toHaveLength(0);
  mockVerify.mockResolvedValueOnce({ valid: true, cafe, remainingAttempts: 4 });
  await act(async () => {
    await pressable(tree, 'owner-invite-submit').props.onPress();
  });
  expect(navigation.navigate).toHaveBeenCalledWith('OwnerStoreConfirm', { code: 'K72MQ8', cafe });
  await act(() => tree.unmount());
});

test('a deep link code is filled in and an already linked owner goes straight to the owner center', async () => {
  useOwnerInviteStore.setState({ pendingCode: 'K72MQ8' });
  const navigation = nav();
  let tree!: Renderer.ReactTestRenderer;
  await act(() => {
    tree = Renderer.create(
      <OwnerInviteScreen {...({ navigation, route: route('OwnerInvite', undefined) } as any)} />,
    );
  });
  expect(digitInputs(tree).map(input => input.props.value).join('')).toBe('K72MQ8');
  expect(useOwnerInviteStore.getState().pendingCode).toBeNull();
  expect(navigation.replace).not.toHaveBeenCalled();
  await act(() => tree.unmount());

  mockStatus.mockResolvedValue({ linked: true, cafe, menuCount: 3 });
  await act(() => {
    tree = Renderer.create(
      <OwnerInviteScreen {...({ navigation, route: route('OwnerInvite', { code: 'AB12CD' }) } as any)} />,
    );
  });
  expect(navigation.replace).toHaveBeenCalledWith('Owner');
  await act(() => tree.unmount());

  mockStatus.mockResolvedValue({ linked: true, cafe, menuCount: 0 });
  await act(() => {
    tree = Renderer.create(
      <OwnerInviteScreen {...({ navigation, route: route('OwnerInvite', undefined) } as any)} />,
    );
  });
  expect(navigation.replace).toHaveBeenLastCalledWith('OwnerMenuOnboarding', { cafe });
  await act(() => tree.unmount());
});

test('store confirm links the account and resets to the owner center, or goes back for another store', async () => {
  useSessionStore.setState({ user: { id: '1', nickname: '사장님', profileImageUrl: null, role: 'USER' } } as any);
  const navigation = nav();
  let tree!: Renderer.ReactTestRenderer;
  await act(() => {
    tree = Renderer.create(
      <OwnerStoreConfirmScreen {...({ navigation, route: route('OwnerStoreConfirm', { code: 'K72MQ8', cafe }) } as any)} />,
    );
  });
  expect(hasText(tree, '카카오 · 사장님')).toBe(true);
  expect(hasText(tree, '코드 확인됨')).toBe(true);
  await act(() => pressable(tree, 'owner-store-reject').props.onPress());
  expect(navigation.goBack).toHaveBeenCalled();
  mockAccept.mockResolvedValueOnce({ cafe, menuCount: 0 });
  await act(async () => {
    await pressable(tree, 'owner-store-confirm').props.onPress();
  });
  expect(mockAccept).toHaveBeenCalledWith('K72MQ8');
  expect(navigation.reset).not.toHaveBeenCalled();
  expect(hasText(tree, '점주 인증이 끝났어요')).toBe(true);
  await act(() => pressable(tree, 'owner-store-complete').props.onPress());
  expect(navigation.reset).toHaveBeenLastCalledWith({
    index: 1,
    routes: [{ name: 'Map' }, { name: 'OwnerMenuOnboarding', params: { cafe } }],
  });
  mockAccept.mockResolvedValueOnce({ cafe, menuCount: 5 });
  await act(() => tree.unmount());
  await act(() => { tree = Renderer.create(<OwnerStoreConfirmScreen {...({ navigation, route: route('OwnerStoreConfirm', { code: 'K72MQ8', cafe }) } as any)} />); });
  await act(async () => {
    await pressable(tree, 'owner-store-confirm').props.onPress();
  });
  await act(() => pressable(tree, 'owner-store-complete').props.onPress());
  expect(navigation.reset).toHaveBeenLastCalledWith({ index: 1, routes: [{ name: 'Map' }, { name: 'Owner' }] });
  await act(() => tree.unmount());
});

test('developer code creates a real session and returns to the invite flow without Kakao or a photo', async () => {
  const { useAuthStore } = require('../src/store/authStore');
  const navigation = nav();
  const session = { accessToken: 'service-jwt', refreshToken: 'service-refresh', user: { id: 123, nickname: '개발용 점주', profileImageUrl: null } };
  mockDevelopmentLogin.mockResolvedValue(session);
  let tree!: Renderer.ReactTestRenderer;
  await act(() => { tree = Renderer.create(<OwnerLoginScreen {...({ navigation, route: route('OwnerLogin', undefined) } as any)} />); });
  expect(pressable(tree, 'owner-dev-login').props.disabled).toBe(true);
  await act(() => tree.root.findAll(node => node.props.testID === 'owner-dev-code' && node.props.onChangeText)[0].props.onChangeText('devown'));
  await act(async () => { await pressable(tree, 'owner-dev-login').props.onPress(); });
  expect(mockDevelopmentLogin).toHaveBeenCalledWith('DEVOWN');
  expect(useAuthStore.getState().accessToken).toBe('service-jwt');
  expect(useAuthStore.getState().loginReturn).toEqual({ name: 'OwnerInvite', params: { code: 'DEVOWN' } });
  expect(navigation.navigate).not.toHaveBeenCalledWith('KakaoLogin', expect.anything());
  await act(() => tree.unmount());
  useAuthStore.getState().logout();
});

test('login links to the owner login, which returns to the invite screen after kakao login', async () => {
  mockCanUseDevelopmentOwner.mockReturnValue(false);
  const navigation = nav();
  let tree!: Renderer.ReactTestRenderer;
  await act(() => {
    tree = Renderer.create(<LoginScreen {...({ navigation, route: route('Login', undefined) } as any)} />);
  });
  await act(() => pressable(tree, 'login-owner').props.onPress());
  expect(navigation.navigate).toHaveBeenCalledWith('OwnerLogin');
  await act(() => tree.unmount());

  useOwnerInviteStore.setState({ pendingCode: 'K72MQ8' });
  await act(() => {
    tree = Renderer.create(<OwnerLoginScreen {...({ navigation, route: route('OwnerLogin', undefined) } as any)} />);
  });
  expect(hasText(tree, '점주 센터')).toBe(true);
  expect(tree.root.findAllByType(TextInput)).toHaveLength(0);
  await act(() => pressable(tree, 'owner-login-kakao').props.onPress());
  expect(navigation.navigate).toHaveBeenLastCalledWith('KakaoLogin', {
    returnTo: { name: 'OwnerInvite', params: { code: 'K72MQ8' } },
  });
  await act(() => pressable(tree, 'owner-login-user').props.onPress());
  expect(navigation.goBack).toHaveBeenCalled();
  await act(() => tree.unmount());
});

test('초대 링크로 로그인하다 취소·실패해도 재시도에 코드를 유지하고 새 링크가 오면 교체한다', async () => {
  useOwnerInviteStore.setState({ pendingCode: 'K72MQ8' });
  const navigation = nav();
  let tree!: Renderer.ReactTestRenderer;
  await act(() => {
    tree = Renderer.create(<OwnerLoginScreen {...({
      navigation, route: route('OwnerLogin', undefined),
    } as any)} />);
  });
  try {
    for (let attempt = 0; attempt < 3; attempt++) {
      await act(() => pressable(tree, 'owner-login-kakao').props.onPress());
      expect(navigation.navigate).toHaveBeenLastCalledWith('KakaoLogin', {
        returnTo: { name: 'OwnerInvite', params: { code: 'K72MQ8' } },
      });
      expect(useOwnerInviteStore.getState().pendingCode).toBeNull();
      // 카카오 화면에서 뒤로 가면 기존 점주 로그인 화면이 다시 보입니다.
      navigation.goBack();
    }
    useOwnerInviteStore.setState({ pendingCode: 'AB1234' });
    await act(() => pressable(tree, 'owner-login-kakao').props.onPress());
    expect(navigation.navigate).toHaveBeenLastCalledWith('KakaoLogin', {
      returnTo: { name: 'OwnerInvite', params: { code: 'AB1234' } },
    });
    await act(() => pressable(tree, 'owner-login-kakao').props.onPress());
    expect(navigation.navigate).toHaveBeenLastCalledWith('KakaoLogin', {
      returnTo: { name: 'OwnerInvite', params: { code: 'AB1234' } },
    });
  } finally {
    await act(() => tree.unmount());
  }
});

test('user and owner can start server Kakao login without a bundled key', async () => {
  env.useMockApi = false;
  env.kakaoRestApiKey = '';
  const navigation = nav();
  let tree!: Renderer.ReactTestRenderer;
  await act(() => {
    tree = Renderer.create(<LoginScreen {...({ navigation, route: route('Login', undefined) } as any)} />);
  });
  const kakaoButton = tree.root.findAll(node =>
    typeof node.props.onPress === 'function' &&
    node.findAllByType(Text).some(label => label.props.children === '카카오로 시작하기'),
  )[0];
  await act(() => kakaoButton.props.onPress());
  expect(navigation.navigate).toHaveBeenCalledWith('KakaoLogin');
  await act(() => tree.unmount());

  await act(() => {
    tree = Renderer.create(<OwnerLoginScreen {...({ navigation, route: route('OwnerLogin', undefined) } as any)} />);
  });
  await act(() => pressable(tree, 'owner-login-kakao').props.onPress());
  expect(navigation.navigate).toHaveBeenLastCalledWith('KakaoLogin', {
    returnTo: { name: 'OwnerInvite', params: undefined },
  });
  await act(() => tree.unmount());
});

test('the production owner login collects the invite only on the screen after Kakao', async () => {
  env.useMockApi = false;
  mockCanUseDevelopmentOwner.mockReturnValue(false);
  const navigation = nav();
  let tree!: Renderer.ReactTestRenderer;
  try {
    await act(() => {
      tree = Renderer.create(<OwnerLoginScreen {...({ navigation, route: route('OwnerLogin', undefined) } as any)} />);
    });
    expect(tree.root.findAllByType(TextInput)).toHaveLength(0);
    await act(() => pressable(tree, 'owner-login-kakao').props.onPress());
    expect(navigation.navigate).toHaveBeenCalledWith('KakaoLogin', {
      returnTo: { name: 'OwnerInvite', params: undefined },
    });
    expect(mockVerify).not.toHaveBeenCalled();
    expect(mockDevelopmentLogin).not.toHaveBeenCalled();

    await act(() => {
      tree.update(<OwnerInviteScreen {...({ navigation, route: route('OwnerInvite', undefined) } as any)} />);
    });
    await act(() => digitInputs(tree)[0].props.onChangeText(' k7-2m q8 '));
    expect(digitInputs(tree).map(input => input.props.value).join('')).toBe('K72MQ8');
  } finally {
    await act(() => tree?.unmount());
  }
});

test('DEVOWN opens only the registered demonstration cafe without an authentication or invite request', async () => {
  env.useMockApi = false;
  mockCanUseDevelopmentOwner.mockReturnValue(false);
  const { useAuthStore } = require('../src/store/authStore');
  const previousAuth = useAuthStore.getState();
  const navigation = nav();
  const props = { navigation, route: route('OwnerLogin', { demo: true }) };
  let tree!: Renderer.ReactTestRenderer;
  const queryClient = new QueryClient({ defaultOptions: { queries: { gcTime: Infinity } } });
  let respond!: (response: Response) => void;
  const fetchSpy = jest.spyOn(globalThis, 'fetch').mockImplementation(
    () => new Promise(resolve => { respond = resolve; }),
  );
  try {
    await act(() => { tree = Renderer.create(<OwnerLoginScreen {...(props as any)} />); });
    expect(pressable(tree, 'owner-demo-confirm').props.disabled).toBe(true);
    await act(() => tree.root.findByType(TextInput).props.onChangeText('devown'));
    await act(() => pressable(tree, 'owner-demo-confirm').props.onPress());
    expect(navigation.navigate.mock.calls).toEqual([['OwnerDemo']]);
    expect(useAuthStore.getState()).toBe(previousAuth);
    expect(fetchSpy).not.toHaveBeenCalled();

    await act(() => {
      tree.update(
        <QueryClientProvider client={queryClient}>
          <OwnerDemoScreen {...({ navigation, route: route('OwnerDemo', undefined) } as any)} />
        </QueryClientProvider>,
      );
    });
    expect(fetchSpy).toHaveBeenCalledTimes(1);
    const [url, options] = fetchSpy.mock.calls[0];
    expect(url).toBe(`${getApiBaseUrl()}/api/cafes/990101`);
    expect(new Headers(options?.headers).has('Authorization')).toBe(false);

    await act(async () => {
      respond(new Response(JSON.stringify({ success: true, data: {
        id: '990101', name: 'Made_In_Sanhak', address: '행신역 앞 · 최종 발표 시연용 · 실제 매장 아님',
        menus: [{ id: '1', cafeId: '990101', name: '시연 아메리카노', price: 3000 },
          { id: '2', cafeId: '9003', name: '다른 매장 메뉴', price: 4000 }],
      } })));
    });
    await act(async () => { await new Promise<void>(resolve => setTimeout(resolve, 0)); });
    await act(async () => { await new Promise<void>(resolve => setTimeout(resolve, 0)); });
    expect(hasText(tree, 'Made_In_Sanhak')).toBe(true);
    expect(hasText(tree, '메뉴·가격 수정')).toBe(true);
    expect(hasJoinedText(tree, '메뉴 1개')).toBe(true);
    expect(hasText(tree, '메뉴판 OCR 시연')).toBe(true);
    expect(useAuthStore.getState()).toBe(previousAuth);
    expect(mockDevelopmentLogin).not.toHaveBeenCalled();
    expect(mockVerify).not.toHaveBeenCalled();
    expect(mockAccept).not.toHaveBeenCalled();
  } finally {
    await act(() => tree?.unmount());
    queryClient.clear();
    fetchSpy.mockRestore();
  }
});
