import React from 'react';
import { AccessibilityInfo, Alert, Animated, BackHandler, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaInsetsContext } from 'react-native-safe-area-context';
import { defaultScheduler, notifyManager, QueryClientProvider } from '@tanstack/react-query';
import Renderer, { act } from 'react-test-renderer';
import { api } from '../src/app/api';
import { native } from '../src/app/native';
import { queryClient } from '../src/app/queryClient';
import { MotionProvider } from '../src/components/common/Pressable';
import { IntakePanel } from '../src/screens/purchase/IntakePanel';
import { ScreenInsets } from '../src/components/common/ScreenInsets';
import PaymentPendingScreen from '../src/screens/order/PaymentPendingScreen';
import { getApiBaseUrl } from '../src/api/client';
import CaffeineScreen from '../src/screens/purchase/CaffeineScreen';
import { useAuthStore } from '../src/store/authStore';

jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useIsFocused: () => true,
}));
jest.mock('react-native-safe-area-context', () => ({
  SafeAreaInsetsContext: require('react').createContext(null),
}));

const navigation = { navigate: jest.fn(), goBack: jest.fn(), addListener: jest.fn(() => jest.fn()) };
const portrait = { top: 48, right: 0, bottom: 44, left: 0 };
const landscape = { top: 8, right: 42, bottom: 12, left: 32 };
const screen = (insets = portrait) => (
  <QueryClientProvider client={queryClient}>
    <SafeAreaInsetsContext.Provider value={insets}>
      <CaffeineScreen navigation={navigation as never} route={{} as never} />
    </SafeAreaInsetsContext.Provider>
  </QueryClientProvider>
);
let tree: Renderer.ReactTestRenderer;
function expectInsets(insets: typeof portrait) {
  const [entry] = tree.root.findAllByProps({ testID: 'intake-panel' });
  if (entry) {
    expect(StyleSheet.flatten(entry.props.style)).toMatchObject(StyleSheet.absoluteFill);
    expect(entry.props.accessibilityViewIsModal).toBe(true);
    expect(tree.root.findAllByProps({ importantForAccessibility: 'no-hide-descendants', pointerEvents: 'none' }).length).toBeGreaterThan(0);
  }
  const layers = (entry ?? tree.root).findAllByType(ScreenInsets);
  const total = layers.reduce((sum, layer) => {
    const style = StyleSheet.flatten(layer.findByType(View).props.style);
    sum.top += style.paddingTop ?? 0;
    sum.bottom += style.paddingBottom ?? 0;
    sum.left += style.paddingLeft ?? 0;
    sum.right += style.paddingRight ?? 0;
    return sum;
  }, { top: 0, right: 0, bottom: 0, left: 0 });
  expect(total).toEqual(insets);
}
const press = (label: string) => act(async () => {
  const button = tree.root.findAll(({ props }) =>
    (props.label === label || props.accessibilityLabel === label) && typeof props.onPress === 'function')[0];
  expect(button.props.disabled).not.toBe(true);
  await button.props.onPress();
});

beforeEach(() => {
  notifyManager.setScheduler(callback => Promise.resolve().then(callback));
  useAuthStore.getState().setSession({
    accessToken: 'test-session', refreshToken: 'test-refresh',
    user: { id: 42, nickname: '화면 확인', profileImageUrl: null },
  });
});
afterEach(async () => {
  await act(() => tree?.unmount());
  queryClient.clear();
  notifyManager.setScheduler(defaultScheduler);
  useAuthStore.getState().logout();
  jest.restoreAllMocks();
  jest.clearAllMocks();
});

test('시스템 여백은 원래 여백에 더하고 제외한 방향은 유지한다', () => {
  act(() => {
    tree = Renderer.create(
      <SafeAreaInsetsContext.Provider value={landscape}>
        <ScreenInsets edges={['left', 'top']} style={{ paddingTop: 4, paddingHorizontal: 3, paddingBottom: 9 }} />
      </SafeAreaInsetsContext.Provider>,
    );
  });
  expect(StyleSheet.flatten(tree.root.findByType(View).props.style)).toMatchObject({
    paddingTop: landscape.top + 4, paddingLeft: landscape.left + 3, paddingBottom: 9,
  });
});

test('입력 열기·방식 변경·닫기·기기 뒤로 가기 중 여백은 첫 렌더에서 맞고 회전하면 한 번만 적용된다', async () => {
  const get = jest.spyOn(api, 'get').mockResolvedValue({ items: [], adultReferenceMg: 400, knownCaffeineMg: 0 });
  const remove = jest.fn();
  const hardware = jest.spyOn(BackHandler, 'addEventListener').mockReturnValue({ remove } as never);
  await act(async () => { tree = Renderer.create(screen()); });
  expectInsets(portrait);
  await press('마신 음료 기록');
  expectInsets(portrait);
  await press('직접 입력');
  expectInsets(portrait);
  await act(() => tree.update(screen(landscape)));
  expectInsets(landscape);
  await press('기록 닫기');
  expectInsets(landscape);
  await press('마신 음료 기록');
  expect(hardware).toHaveBeenLastCalledWith('hardwareBackPress', expect.any(Function));
  const back = hardware.mock.calls[hardware.mock.calls.length - 1][1];
  await act(() => { expect(back({ type: 'hardwareBackPress', timeStamp: 1 })).toBe(true); });
  expectInsets(landscape);
  expect(tree.root.findAllByType(TextInput)).toHaveLength(0);
  expect(remove).toHaveBeenCalled();
  expect(navigation.goBack).not.toHaveBeenCalled();
  expect(get.mock.calls.filter(([path]) => path === '/api/caffeine/daily')).toHaveLength(1);
});

test('기록 저장과 삭제 뒤 일별 합계를 한 번씩만 다시 읽고, 미리보기 단계에서는 조회하지 않는다', async () => {
  const item = { id: '123', menuName: '라떼', quantity: 1, source: 'manual',
    consumedAt: '2026-12-14T08:15:00+09:00', totalCaffeineMg: 100 };
  let items: typeof item[] = [];
  const get = jest.spyOn(api, 'get').mockImplementation(async path =>
    path === '/api/caffeine/daily' ? { items, adultReferenceMg: 400, knownCaffeineMg: items.length * 100 } : []);
  const dailyCalls = () => get.mock.calls.filter(([path]) => path === '/api/caffeine/daily').length;
  jest.spyOn(native, 'randomHex').mockResolvedValue('save-key');
  jest.spyOn(api, 'post').mockImplementation(async path => {
    if (path.endsWith('/preview')) return { items: [{ source: 'naturalLanguage', menuName: '라떼', quantity: 1 }], unresolved: [] };
    items = [item];
    return items;
  });
  jest.spyOn(api, 'delete').mockImplementation(async () => { items = []; return null; });
  const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
  await act(async () => { tree = Renderer.create(screen()); });
  await press('마신 음료 기록');
  await act(() => {
    tree.root.findByType(TextInput).props.onChangeText('라떼 한 잔');
  });
  await press('음료 확인하기');
  expectInsets(portrait);
  expect(dailyCalls()).toBe(1);
  await press('1건 기록하기');
  expectInsets(portrait);
  expect(dailyCalls()).toBe(2);
  await press('라떼 기록 지우기');
  await act(async () => { alert.mock.calls[0][2]!.find(button => button.text === '지우기')!.onPress!(); });
  expect(dailyCalls()).toBe(3);
  expect(tree.root.findAllByProps({ accessibilityLabel: '라떼 기록 지우기' })).toHaveLength(0);
});

test('키보드 높이나 입력 단계가 바뀌어도 같은 계기판을 두고 열고 닫을 때만 전환한다', async () => {
  jest.useFakeTimers();
  const move = jest.spyOn(Animated, 'timing');
  const panel = (label?: string) => (
    <IntakePanel entry={label ? <Text>{label}</Text> : null}><Text>계기판</Text></IntakePanel>
  );
  try {
    await act(() => { tree = Renderer.create(panel()); });
    const gauge = tree.root.findByType(Text);
    const layout = tree.root.find(node => node.type === View && !!node.props.onLayout).props.onLayout;
    await act(() => layout({ nativeEvent: { layout: { width: 360, height: 800 } } }));
    await act(() => tree.update(panel('음성')));
    expect(move).toHaveBeenLastCalledWith(expect.anything(), expect.objectContaining({ toValue: 0, useNativeDriver: true }));
    move.mockClear();
    await act(() => layout({ nativeEvent: { layout: { width: 360, height: 540 } } }));
    await act(() => tree.update(panel('직접 입력')));
    expect(move).not.toHaveBeenCalled();
    await act(() => tree.update(panel()));
    expect(move).toHaveBeenLastCalledWith(expect.anything(), expect.objectContaining({ toValue: 1, useNativeDriver: true }));
    await act(() => tree.update(panel('재진입')));
    await act(() => { jest.advanceTimersByTime(400); });
    expect(tree.root.findByProps({ children: '계기판' })).toBe(gauge);
    expect(tree.root.findByProps({ children: '재진입' })).toBeDefined();
  } finally {
    jest.useRealTimers();
  }
});

test('동작 줄이기에서는 입력창이 이동 없이 즉시 열리고 닫힌다', async () => {
  jest.spyOn(AccessibilityInfo, 'isReduceMotionEnabled').mockResolvedValue(true);
  const move = jest.spyOn(Animated, 'timing');
  const panel = (open: boolean) => (
    <MotionProvider><IntakePanel entry={open ? <Text>입력</Text> : null}><Text>계기판</Text></IntakePanel></MotionProvider>
  );
  await act(async () => { tree = Renderer.create(panel(false)); });
  const layout = tree.root.find(node => node.type === View && !!node.props.onLayout).props.onLayout;
  await act(() => layout({ nativeEvent: { layout: { width: 360, height: 800 } } }));
  await act(() => tree.update(panel(true)));
  expect(tree.root.findAllByProps({ testID: 'intake-panel' }).length).toBeGreaterThan(0);
  await act(() => tree.update(panel(false)));
  expect(tree.root.findAllByProps({ testID: 'intake-panel' })).toHaveLength(0);
  expect(move).not.toHaveBeenCalled();
});

test('자동 확인 주기보다 늦게 도착한 승인도 주문번호가 맞으면 한 번만 반영한다', async () => {
  jest.useFakeTimers();
  const orderId = 'order-1';
  const paymentUrl = 'coffeestation://payment-return?orderId=' + orderId;
  const replace = jest.fn();
  const view = <PaymentPendingScreen navigation={{ ...navigation, replace } as never}
    route={{ params: { orderId, paymentUrl } } as never} />;
  const path = '/api/orders/' + orderId;
  queryClient.setQueryData(['coffee-api', getApiBaseUrl(), '42', path, {}], { id: orderId, status: 'PENDING_PAYMENT' });
  let approve!: () => void;
  const get = jest.spyOn(api, 'get').mockImplementation(() =>
    new Promise(resolve => { approve = () => resolve({ id: orderId, status: 'PAID' }); }));
  try {
    await act(async () => { tree = Renderer.create(<QueryClientProvider client={queryClient}>{view}</QueryClientProvider>); });
    await act(async () => { await jest.advanceTimersByTimeAsync(5500); });
    expect(get).toHaveBeenCalledTimes(1);
    expect(replace).not.toHaveBeenCalled();
    await act(async () => { approve(); });
    expect(replace).toHaveBeenCalledTimes(1);
    expect(replace).toHaveBeenCalledWith('OrderComplete', { orderId });
  } finally {
    jest.useRealTimers();
  }
});
