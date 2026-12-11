import React from 'react';
import Renderer, { act } from 'react-test-renderer';
import { Text } from 'react-native';
import NotificationScreen, { timeLabel } from './NotificationScreen';
import { notificationTarget } from '../../api/notifications';

const mockEnv = { useMockApi: false };
jest.mock('../../utils/env', () => ({ get env() { return mockEnv; } }));
jest.mock('react-native-safe-area-context', () => ({ SafeAreaView: require('react-native').View }));
const mockResource: { data?: unknown; error: string | null; errorStatus: number | null } = { error: null, errorStatus: null };
const mockReload = jest.fn();
jest.mock('../../app/api', () => ({
  useResource: () => ({ ...mockResource, loading: false, reload: mockReload }),
}));
const mockRead = jest.fn(), mockDismiss = jest.fn(), mockMute = jest.fn();
jest.mock('../../api/notifications', () => ({
  ...jest.requireActual('../../api/notifications'),
  readNotification: (...args: unknown[]) => mockRead(...args),
  dismissNotification: (...args: unknown[]) => mockDismiss(...args),
  muteNotification: (...args: unknown[]) => mockMute(...args),
}));

type Node = Renderer.ReactTestInstance;
const textOf = (node: Node): string => node.children.map(child => (typeof child === 'string' ? child : textOf(child))).join('');
const texts = (tree: Renderer.ReactTestRenderer) => tree.root.findAllByType(Text).map(textOf);
const press = (tree: Renderer.ReactTestRenderer, label: string) =>
  tree.root.findAll(node => typeof node.props.onPress === 'function' && (node.props.accessibilityLabel === label || textOf(node) === label))[0];

const now = Date.now();
const item = (id: string, type: string, title: string, minutesAgo: number, readAt: string | null = null) => ({
  id, type, title, body: `${title} 본문`, targetId: null, createdAt: new Date(now - minutesAgo * 60_000).toISOString(), readAt, muted: false,
});

function render() {
  const navigation = { navigate: jest.fn(), goBack: jest.fn(), canGoBack: jest.fn(() => true) };
  let tree!: Renderer.ReactTestRenderer;
  act(() => { tree = Renderer.create(<NotificationScreen navigation={navigation as never} route={{ key: 'n', name: 'Notification' } as never} />); });
  return { tree, navigation };
}

afterEach(() => {
  mockEnv.useMockApi = false;
  delete mockResource.data;
  mockResource.error = null;
  mockResource.errorStatus = null;
  [mockRead, mockDismiss, mockMute, mockReload].forEach(fn => fn.mockReset());
});

test('알림 종류마다 갈 화면이 정해져 있다', () => {
  expect(notificationTarget('CAFFEINE_LIMIT')).toEqual({ name: 'CaffeineCoach', params: { view: 'chat' } });
  expect(notificationTarget('CAFFEINE_LATE')).toEqual({ name: 'Caffeine', params: undefined });
  expect(notificationTarget('CAFFEINE_REPORT')).toEqual({ name: 'CaffeineCoach', params: { view: 'report' } });
  expect(notificationTarget('COUPON')).toBeNull();
  expect(timeLabel(new Date(now - 30_000).toISOString(), now)).toBe('방금');
  expect(timeLabel(new Date(now - 5 * 60_000).toISOString(), now)).toBe('5분 전');
  expect(timeLabel(new Date(now - 3 * 3_600_000).toISOString(), now)).toBe('3시간 전');
  expect(timeLabel('2026-12-06T16:00:00.000Z', Date.parse('2026-12-10T00:00:00.000Z'))).toBe('12월 7일');
});

test('서버 알림을 보여 주고, 누르면 읽음 처리 후 해당 화면으로 간다', async () => {
  mockResource.data = { unreadCount: 1, items: [
    item('2', 'CAFFEINE_LIMIT', '오늘 기준 400mg을 넘었어요', 3),
    item('1', 'CAFFEINE_REPORT', '지난주 카페인 리포트가 도착했어요', 120, new Date(now).toISOString()),
  ] };
  mockRead.mockResolvedValue(null);
  const { tree, navigation } = render();
  expect(texts(tree)).toEqual(expect.arrayContaining(['읽지 않은 알림 1개', '오늘 기준 400mg을 넘었어요', '3분 전', '2시간 전']));
  await act(async () => { press(tree, '오늘 기준 400mg을 넘었어요. 오늘 기준 400mg을 넘었어요 본문').props.onPress(); });
  expect(mockRead).toHaveBeenCalledWith('2');
  expect(navigation.navigate).toHaveBeenLastCalledWith('CaffeineCoach', { view: 'chat' });
  expect(texts(tree)).toContain('읽지 않은 알림 0개');
  expect(mockReload).toHaveBeenCalled();
  // 이미 읽은 알림은 다시 읽음 요청을 보내지 않는다
  await act(async () => { press(tree, '지난주 카페인 리포트가 도착했어요. 지난주 카페인 리포트가 도착했어요 본문').props.onPress(); });
  expect(mockRead).toHaveBeenCalledTimes(1);
  expect(navigation.navigate).toHaveBeenLastCalledWith('CaffeineCoach', { view: 'report' });
  act(() => tree.unmount());
});

test('그만 받기와 닫기는 바로 반영하고, 실패하면 되돌린다', async () => {
  mockResource.data = { unreadCount: 2, items: [item('2', 'CAFFEINE_LATE', '오후 5시 이후 카페인이에요', 1), item('1', 'CAFFEINE_LIMIT', '오늘 기준의 80%를 넘었어요', 2)] };
  mockMute.mockResolvedValue({ type: 'CAFFEINE_LATE', setting: 'lateAlert' });
  const { tree } = render();
  await act(async () => { press(tree, '오후 5시 이후 카페인이에요 그만 받기').props.onPress(); });
  expect(mockMute).toHaveBeenCalledWith('2');
  expect(texts(tree)).toContain('이 알림은 더 받지 않아요');
  mockDismiss.mockRejectedValueOnce(new Error('알림을 찾을 수 없어요.'));
  await act(async () => { press(tree, '오늘 기준의 80%를 넘었어요 닫기').props.onPress(); });
  expect(texts(tree)).toEqual(expect.arrayContaining(['오늘 기준의 80%를 넘었어요', '알림을 찾을 수 없어요.']));
  mockDismiss.mockResolvedValueOnce(null);
  await act(async () => { press(tree, '오늘 기준의 80%를 넘었어요 닫기').props.onPress(); });
  expect(texts(tree)).not.toContain('오늘 기준의 80%를 넘었어요');
  act(() => tree.unmount());
});

test('빈 목록, 로그인 필요, 불러오기 실패를 구분한다', () => {
  mockResource.data = { unreadCount: 0, items: [] };
  let { tree } = render();
  expect(texts(tree)).toContain('알림이 없어요');
  act(() => tree.unmount());
  delete mockResource.data;
  mockResource.error = '로그인이 필요합니다.';
  mockResource.errorStatus = 401;
  ({ tree } = render());
  expect(texts(tree)).toContain('로그인하면 알림을 볼 수 있어요.');
  act(() => tree.unmount());
  mockResource.error = '서비스 서버에 연결할 수 없습니다.';
  mockResource.errorStatus = null;
  ({ tree } = render());
  expect(texts(tree)).toContain('서비스 서버에 연결할 수 없습니다.');
  act(() => press(tree, '다시 불러오기').props.onPress());
  expect(mockReload).toHaveBeenCalled();
  act(() => tree.unmount());
});

test('모의 모드는 서버를 부르지 않고 시연 알림을 보여 준다', () => {
  mockEnv.useMockApi = true;
  const { tree } = render();
  expect(texts(tree)).toEqual(expect.arrayContaining(['오늘 기준 400mg을 넘었어요', '시연용 알림이에요.']));
  act(() => tree.unmount());
});
