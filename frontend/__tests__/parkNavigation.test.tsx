import React from 'react';
import Renderer, { act } from 'react-test-renderer';
import PreferenceScreen from '../src/screens/auth/PreferenceScreen';
import { usePersonalStore } from '../src/store/personalStore';
import RootNavigator from '../src/navigation/RootNavigator';
import { useAuthStore } from '../src/store/authStore';
import { usePreferenceStore } from '../src/store/preferenceStore';
import AsyncStorage from '@react-native-async-storage/async-storage';
import ParkPreferencesRoute from '../src/integration/ParkPreferencesRoute';

// Native stack presentation is outside Jest. Keep real navigator/store logic,
// and inspect the route definitions and actual preference completion callbacks.
jest.mock('@react-navigation/native-stack', () => ({
  createNativeStackNavigator: () => ({
    Navigator: ({ children }: { children: React.ReactNode }) => children,
    Group: ({ children }: { children: React.ReactNode }) => children,
    Screen: () => null,
  }),
}));
const fixture = { accessToken: 'mock-access-token', refreshToken: 'mock-refresh-token',
  user: { id: 1, nickname: '미리보기', profileImageUrl: null } };
const routes = (tree: Renderer.ReactTestRenderer) => tree.root.findAll(node => typeof node.props.name === 'string').map(node => node.props.name);

test('skip succeeds without reading or overwriting inaccessible personal records', async () => {
  const hydrate = jest.spyOn(usePersonalStore.getState(), 'hydrate').mockRejectedValue(new Error('corrupt'));
  const save = jest.spyOn(usePersonalStore.getState(), 'setPreferences').mockRejectedValue(new Error('unreadable'));
  usePersonalStore.setState({ hydrated: false });
  const navigation = { replace: jest.fn(), goBack: jest.fn(), isFocused: () => true };
  let tree!: Renderer.ReactTestRenderer;
  try {
    await act(() => { tree = Renderer.create(<ParkPreferencesRoute navigation={navigation} onboarding />); });
    await act(async () => tree.root.findByType(PreferenceScreen).props.onSkip());
    expect(hydrate).not.toHaveBeenCalled();
    expect(save).not.toHaveBeenCalled();
    expect(navigation.replace).toHaveBeenCalledWith('Home');
  } finally { hydrate.mockRestore(); save.mockRestore(); await act(() => tree.unmount()); }
});
jest.mock('../src/app/native', () => ({ native: { secureGet: jest.fn(async () => null), secureSet: jest.fn(async () => {}) } }));

beforeEach(() => {
  usePersonalStore.setState({ hydrated: true });
  useAuthStore.getState().logout();
  usePreferenceStore.setState({ hasHydrated: true, isCompleted: false, preferences: null });
});

test('a fresh development launch has login, settings and isolated MVP test', async () => {
  let tree: Renderer.ReactTestRenderer;
  await act(() => { tree = Renderer.create(<RootNavigator />); });
  expect(routes(tree!)).toEqual(['Login', 'OwnerLogin', 'OwnerDemo', 'KakaoLogin', 'Settings', 'MidtermTest']);
  await act(() => tree!.unmount());
});

test('Park login opens first preferences, completion retains Large and opens Home', async () => {
  let tree: Renderer.ReactTestRenderer;
  await act(() => { tree = Renderer.create(<RootNavigator />); useAuthStore.getState().setSession(fixture); });
  expect(routes(tree!)[0]).toBe('Preference');
  const navigation = { replace: jest.fn(), isFocused: () => true };
  const element = tree!.root.findByProps({ name: 'Preference' }).props.children({ navigation });
  let form!: Renderer.ReactTestRenderer;
  await act(() => { form = Renderer.create(element); });
  await act(async () => form.root.findByType(PreferenceScreen).props.onStart({ brands: ['카페라떼'], size: 'Large', orderMethod: '매장 이용', cafeType: '개인 카페', tastes: ['고소한'] }));
  expect(usePreferenceStore.getState().isCompleted).toBe(true);
  expect(usePreferenceStore.getState().preferences?.size).toBe('Large');
  expect(navigation.replace).toHaveBeenCalledWith('Home');
  await act(() => form.unmount());
  expect(routes(tree!)[0]).toBe('Home');
  await act(() => tree!.unmount());
});

test('Park preference skip retains flow and preview private-action login routes exist', async () => {
  useAuthStore.getState().setSession(fixture);
  let tree: Renderer.ReactTestRenderer;
  await act(() => { tree = Renderer.create(<RootNavigator />); });
  const navigation = { replace: jest.fn(), isFocused: () => true };
  const element = tree!.root.findByProps({ name: 'Preference' }).props.children({ navigation });
  let form!: Renderer.ReactTestRenderer;
  await act(() => { form = Renderer.create(element); });
  await act(async () => form.root.findByType(PreferenceScreen).props.onSkip());
  expect(usePreferenceStore.getState().preferences).toBeNull();
  expect(navigation.replace).toHaveBeenCalledWith('Home');
  await act(() => form.unmount());
  for (const name of ['Home','Map','Login','KakaoLogin','LocationPermission','Recommend','Community','Calendar','CaffeineCoach','Receipt','CafeDetail','MenuOrderPreview','Order','OwnerInvite','OwnerStoreConfirm','OwnerVerification'])
    expect(routes(tree!)).toContain(name);
  expect(routes(tree!).filter(name => name === 'Settings')).toHaveLength(1);
  expect(routes(tree!)).not.toContain('Garage');
  await act(() => useAuthStore.getState().logout());
  expect(routes(tree!)).toEqual(['Login', 'OwnerLogin', 'OwnerDemo', 'KakaoLogin', 'Settings', 'MidtermTest']);
  await act(() => tree!.unmount());
});

test('fresh release launch exposes neither Settings nor the development MVP route', async () => {
  const previous = __DEV__;
  let tree: Renderer.ReactTestRenderer | undefined;
  try {
    (globalThis as typeof globalThis & {__DEV__: boolean}).__DEV__ = false;
    await act(() => {tree = Renderer.create(<RootNavigator />);});
    expect(routes(tree!)).toEqual(['Login', 'OwnerLogin', 'OwnerDemo', 'KakaoLogin']);
  } finally {
    if (tree) await act(() => tree!.unmount());
    (globalThis as typeof globalThis & {__DEV__: boolean}).__DEV__ = previous;
  }
});

test.each(['save', 'skip'])('onboarding %s waits for storage and stays retryable after failure', async action => {
  useAuthStore.getState().setSession(fixture);
  let tree!: Renderer.ReactTestRenderer;
  let form!: Renderer.ReactTestRenderer;
  await act(() => { tree = Renderer.create(<RootNavigator />); });
  const navigation = { replace: jest.fn(), isFocused: () => true };
  const element = tree.root.findByProps({ name: 'Preference' }).props.children({ navigation });
  await act(() => { form = Renderer.create(element); });
  let rejectWrite!: (error: Error) => void;
  const write = jest.spyOn(AsyncStorage, 'setItem').mockImplementationOnce(() =>
    new Promise<void>((_resolve, reject) => { rejectWrite = reject; }));
  const submit = () => action === 'skip'
    ? form.root.findByType(PreferenceScreen).props.onSkip()
    : form.root.findByType(PreferenceScreen).props.onStart({ brands: ['아메리카노'], size: 'Large', orderMethod: '매장 이용', cafeType: '', tastes: [] });
  try {
    let pending!: Promise<void>;
    await act(async () => { pending = submit(); await Promise.resolve(); });
    expect(write).toHaveBeenCalledTimes(1);
    expect(usePreferenceStore.getState().isCompleted).toBe(false);
    expect(routes(tree)[0]).toBe('Preference');
    expect(navigation.replace).not.toHaveBeenCalled();
    await act(async () => { rejectWrite(new Error('disk full')); await pending; });
    expect(routes(tree)[0]).toBe('Preference');
    expect(form.root.findByType(PreferenceScreen).props.saveError).toContain('다시 시도');
    await act(async () => { await submit(); });
    expect(usePreferenceStore.getState().isCompleted).toBe(true);
    expect(routes(tree)[0]).toBe('Home');
    expect(write).toHaveBeenCalledTimes(2);
  } finally {
    write.mockRestore();
    await act(() => { form.unmount(); tree.unmount(); });
  }
});

test('하단 탭이 있는 경로만 전체 화면 전환을 끄고 상세 화면은 기존 효과를 쓴다', async () => {
  useAuthStore.getState().setSession(fixture);
  let tree!: Renderer.ReactTestRenderer;
  await act(() => { tree = Renderer.create(<RootNavigator />); });
  try {
    const defaults = tree.root.find(node => typeof node.props.screenOptions === 'function').props.screenOptions;
    const animation = (name: string) => ({
      ...defaults({ route: { name } }),
      ...tree.root.findByProps({ name }).props.options,
    }).animation;
    for (const name of ['Home', 'Map', 'Recommend', 'Community', 'Calendar', 'Events', 'Recommendation', 'RecommendationResult']) {
      expect(animation(name)).toBe('none');
    }
    for (const name of ['Notification', 'Coupons', 'PlaceSearch', 'CafeDetail']) {
      expect(animation(name)).toBe('slide_from_right');
    }
    expect(animation('Order')).toBeUndefined();
  } finally {
    await act(() => tree.unmount());
  }
});
