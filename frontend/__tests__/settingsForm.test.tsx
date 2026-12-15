import React from 'react';
import Renderer, { act } from 'react-test-renderer';
import { Alert, TextInput } from 'react-native';
import { apiFetch, API_BASE_URL, getApiBaseUrl } from '../src/api/client';
import { native } from '../src/app/native';
import { useAuthStore } from '../src/store/authStore';
import { useConfigStore } from '../src/store/configStore';
import { useKakaoSettingsStore } from '../src/store/kakaoSettingsStore';
import { useSessionStore } from '../src/store/sessionStore';
import { env } from '../src/utils/env';
import LoginScreen from '../src/screens/auth/LoginScreen';
import SettingsScreen from '../src/screens/settings/SettingsScreen';

jest.mock('../src/api/client', () => ({
  ...jest.requireActual('../src/api/client'),
  apiFetch: jest.fn(),
}));
jest.mock('react-native-safe-area-context', () => ({
  SafeAreaView: require('react-native').View,
}));

const savedSettings = {
  kakaoNativeAppKey: 'stored-native-key',
  kakaoRestApiKey: 'stored-rest-key',
  kakaoMapJsKey: 'stored-map-key',
  kakaoRedirectUri: 'https://example.com/callback',
};
const serverUrl = 'https://service.example';
const runtime = globalThis as typeof globalThis & { __DEV__: boolean };
const initialDevelopment = runtime.__DEV__;
let tree: Renderer.ReactTestRenderer;

const renderSettings = async () => {
  const navigate = jest.fn();
  const props = {
    navigation: { navigate, goBack: jest.fn() },
  } as unknown as React.ComponentProps<typeof SettingsScreen>;
  await act(() => {
    tree = Renderer.create(<SettingsScreen {...props} />);
  });
  return navigate;
};
const button = (label: string) =>
  tree.root.findAll(
    node =>
      node.props.label === label && typeof node.props.onPress === 'function',
  )[0];

beforeEach(() => {
  jest.clearAllMocks();
  jest.replaceProperty(env, 'showDevSettings', true);
  jest.mocked(apiFetch).mockResolvedValue(null);
  useConfigStore.setState({ backendUrl: serverUrl, hydrated: true });
  useKakaoSettingsStore.getState().loadSettings(savedSettings);
  useSessionStore.setState({
    user: null,
    accessToken: null,
    refreshToken: null,
    hydrated: true,
  });
});
afterEach(async () => {
  await act(() => tree.unmount());
  useAuthStore.getState().logout();
  runtime.__DEV__ = initialDevelopment;
  jest.restoreAllMocks();
});

test('release settings hides technical inputs and preserves stored configuration', async () => {
  runtime.__DEV__ = false;
  const navigate = await renderSettings();

  expect(
    tree.root.findAll(node => typeof node.props.onChangeText === 'function'),
  ).toHaveLength(0);
  const rendered = JSON.stringify(tree.toJSON());
  for (const text of [
    ...Object.values(savedSettings),
    serverUrl,
    'https://localhost',
    '서버 주소(개발용)',
  ]) {
    expect(rendered).not.toContain(text);
  }
  expect(button('오픈소스 안내')).toBeDefined();
  expect(button('개발용 점주 로그인')).toBeUndefined();
  await act(() => button('카카오 계정으로 로그인').props.onPress());
  expect(navigate).toHaveBeenCalledWith('Login', undefined, { pop: true });
  expect(useKakaoSettingsStore.getState().settings).toEqual(savedSettings);
  expect(useConfigStore.getState().backendUrl).toBe(serverUrl);
});

test('기본 빌드에서는 개발 서버 입력과 개발용 메뉴를 보여 주지 않는다', async () => {
  jest.replaceProperty(env, 'showDevSettings', false);
  await renderSettings();
  expect(tree.root.findAllByType(TextInput)).toHaveLength(0);
  expect(JSON.stringify(tree.toJSON())).not.toContain('서버 주소');
  expect(button('개발용 점주 로그인')).toBeUndefined();
  expect(button('카카오 계정으로 로그인')).toBeDefined();
});

test('local development settings opens owner code entry without ending the current session', async () => {
  jest.replaceProperty(env, 'useMockApi', false);
  await act(() => useConfigStore.setState({ backendUrl: 'http://127.0.0.1:8080' }));
  const session = {
    accessToken: 'service-token', refreshToken: 'service-refresh',
    user: { id: 42, nickname: '회원', profileImageUrl: null },
  };
  await act(() => useAuthStore.getState().setSession(session));
  const navigate = await renderSettings();

  await act(() => button('개발용 점주 로그인').props.onPress());
  expect(navigate).toHaveBeenCalledWith('OwnerLogin');
  expect(useAuthStore.getState()).toMatchObject(session);
  expect(apiFetch).not.toHaveBeenCalled();
});

test('a signed-in release user can reopen the demonstration code entry without changing the session', async () => {
  runtime.__DEV__ = false;
  const session = {
    accessToken: 'service-token', refreshToken: 'service-refresh',
    user: { id: 42, nickname: '회원', profileImageUrl: null },
  };
  await act(() => useAuthStore.getState().setSession(session));
  const navigate = await renderSettings();

  await act(() => button('점주 체험 코드 입력').props.onPress());
  expect(navigate).toHaveBeenCalledWith('OwnerLogin', { demo: true });
  expect(useAuthStore.getState()).toMatchObject(session);
  expect(apiFetch).not.toHaveBeenCalled();
});

test('development settings hides owner code login for a remote service', async () => {
  jest.replaceProperty(env, 'useMockApi', false);
  await renderSettings();

  expect(button('개발용 점주 로그인')).toBeUndefined();
});

test('development settings saves presets and normalized input and restores the default', async () => {
  const storage = jest.spyOn(native, 'secureSet').mockResolvedValue(undefined);
  await renderSettings();
  const input = () => tree.root.findByType(TextInput);
  const rendered = () => JSON.stringify(tree.toJSON());
  expect(rendered()).toContain('서버 주소(개발용)');
  expect(rendered()).toContain(serverUrl);
  expect(input().props.value).toBe(serverUrl);

  await act(() => button('USB 127.0.0.1:8080').props.onPress());
  expect(input().props.value).toBe('http://127.0.0.1:8080');
  await act(() => button('에뮬레이터 10.0.2.2:8080').props.onPress());
  expect(input().props.value).toBe('http://10.0.2.2:8080');
  await act(() => input().props.onChangeText('  https://other.example/api/// '));
  expect(useConfigStore.getState().backendUrl).toBe('http://10.0.2.2:8080');
  await act(() => button('저장').props.onPress());
  expect(input().props.value).toBe('https://other.example/api');
  expect(rendered()).toContain('https://other.example/api');
  await act(() => button('기본값으로 되돌리기').props.onPress());
  expect(input().props.value).toBe(API_BASE_URL);
  expect(useConfigStore.getState().backendUrl).toBe('');
  expect(storage.mock.calls.map(([, url]) => url)).toEqual([
    'http://127.0.0.1:8080',
    'http://10.0.2.2:8080',
    'https://other.example/api',
    '',
  ]);
});

test('development settings revokes the session on the old server before switching addresses', async () => {
  const storage = jest.spyOn(native, 'secureSet').mockResolvedValue(undefined);
  const calledAt: string[] = [];
  jest.mocked(apiFetch).mockImplementation(async path => {
    calledAt.push(`${getApiBaseUrl()}${path}`);
    return null;
  });
  useAuthStore.getState().setSession({ accessToken: 'service-token', refreshToken: 'service-refresh',
    user: { id: 42, nickname: '회원', profileImageUrl: null } });
  await renderSettings();
  expect(JSON.stringify(tree.toJSON())).toContain('주소를 바꾸면 로그아웃돼요');

  // 같은 주소를 다시 저장하면 로그인은 그대로입니다.
  await act(() => button('저장').props.onPress());
  expect(apiFetch).not.toHaveBeenCalled();
  expect(useAuthStore.getState().accessToken).toBe('service-token');

  await act(() => button('USB 127.0.0.1:8080').props.onPress());
  expect(calledAt).toEqual([`${serverUrl}/api/auth/logout`]);
  expect(jest.mocked(apiFetch).mock.calls[0][1]).toMatchObject({
    method: 'POST', authentication: 'none', body: JSON.stringify({ refreshToken: 'service-refresh' }),
  });
  expect(useAuthStore.getState()).toMatchObject({ accessToken: null, refreshToken: null, user: null });
  expect(useConfigStore.getState().backendUrl).toBe('http://127.0.0.1:8080');
  expect(storage.mock.calls.map(([, url]) => url)).toEqual([serverUrl, 'http://127.0.0.1:8080']);
});

test('development settings displays validation errors and retains the applied URL', async () => {
  const storage = jest.spyOn(native, 'secureSet').mockResolvedValue(undefined);
  await renderSettings();
  const input = tree.root.findByType(TextInput);
  await act(() => input.props.onChangeText('http://example.com'));
  await act(() => button('저장').props.onPress());

  expect(JSON.stringify(tree.toJSON())).toContain('https://로 시작하는 주소');
  expect(useConfigStore.getState().backendUrl).toBe(serverUrl);
  expect(storage).not.toHaveBeenCalled();
});

test.each([[true, false], [true, true], [false, true]])(
  '로그인 화면에 개발용 설정을 표시하는 조건 (개발 빌드 %s, 명시적 허용 %s)',
  async (development, enabled) => {
  jest.replaceProperty(env, 'showDevSettings', enabled);
  runtime.__DEV__ = development;
  const navigate = jest.fn();
  const props = {
    navigation: { navigate },
    route: { name: 'Login' },
  } as unknown as React.ComponentProps<typeof LoginScreen>;
  await act(() => {
    tree = Renderer.create(<LoginScreen {...props} />);
  });
  const shortcuts = tree.root.findAll(
    node => node.props.accessibilityLabel === '개발용 설정' &&
      typeof node.props.onPress === 'function',
  );
  if (development && enabled) {
    expect(shortcuts.length).toBeGreaterThan(0);
    await act(() => shortcuts[0].props.onPress());
    expect(navigate).toHaveBeenCalledWith('Settings');
  } else {
    expect(shortcuts).toHaveLength(0);
  }
});

test.each(['', serverUrl])(
  'logout revokes the refresh token without Bearer auth with saved server %s',
  async backendUrl => {
    useConfigStore.setState({ backendUrl });
    useSessionStore.setState({
      user: { id: 'u1', nickname: '회원', profileImageUrl: null, role: 'USER' },
      accessToken: 'expired-access',
      refreshToken: 'refresh-to-revoke',
    });
    const alert = jest.spyOn(Alert, 'alert');
    await renderSettings();
    await act(() => button('회원 · 로그아웃').props.onPress());
    const confirm = alert.mock.calls[0][2]?.find(
      item => item.text === '로그아웃',
    );
    await act(async () => {
      await confirm!.onPress!();
    });
    expect(apiFetch).toHaveBeenCalledWith('/api/auth/logout', {
      method: 'POST',
      authentication: 'none',
      body: JSON.stringify({ refreshToken: 'refresh-to-revoke' }),
    });
    expect(useSessionStore.getState().accessToken).toBeNull();
    expect(useSessionStore.getState().refreshToken).toBeNull();
  },
);
