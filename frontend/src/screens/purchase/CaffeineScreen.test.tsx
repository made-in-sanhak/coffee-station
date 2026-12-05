import React from 'react';
import { AppState, TextInput } from 'react-native';
import Renderer, { act } from 'react-test-renderer';
import { useSessionStore } from '../../store/sessionStore';
import CaffeineScreen from './CaffeineScreen';
import { makeCaffeineDraft, toCaffeineInput } from './caffeineDraft';

const mockUseResource = jest.fn();
const mockPost = jest.fn();
const mockReload = jest.fn();
let mockFocused = true;
const mockRandomHex = jest.fn(async () => 'batch-key');
jest.mock('../../app/api', () => ({
  useResource: (...args: unknown[]) => mockUseResource(...args),
  api: { post: (...args: unknown[]) => mockPost(...args) },
}));
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useIsFocused: () => mockFocused,
}));
jest.mock('../../app/native', () => ({
  native: { randomHex: () => mockRandomHex() },
}));
jest.mock('react-native-safe-area-context', () => ({
  SafeAreaView: require('react-native').View,
}));

test('a blank time uses the draft’s Korean time and preserves the selected date', () => {
  const draft = makeCaffeineDraft(undefined, new Date('2026-11-29T15:05:00Z'));
  const input = { ...draft, menuName: '아메리카노', date: '2026-11-29' };
  expect(draft.date).toBe('2026-11-30');
  expect(toCaffeineInput(input).consumedAt).toBe('2026-11-29T00:05:00+09:00');
  expect(toCaffeineInput({ ...input, time: '10:20' }).consumedAt).toBe('2026-11-29T10:20:00+09:00');
  expect(() => toCaffeineInput({ ...input, time: '25:00' })).toThrow();
});

test('locks the draft and retries the exact batch after a save response is lost', async () => {
  useSessionStore.setState({
    user: { id: '1', nickname: '테스트', profileImageUrl: null, role: 'USER' },
    accessToken: 'test-token',
  });
  mockUseResource.mockImplementation((path: string, _query: unknown, enabled: boolean) => ({
    reload: mockReload,
    data: !enabled ? undefined : path === '/api/cafes' ? [{ id: '9007', name: '빽다방 행신역점' }]
      : path === '/api/cafes/9007/menus' ? [
        { id: '101', name: '아메리카노', size: 'Regular', temperature: 'HOT', caffeineMg: 197 },
        { id: '102', name: '아메리카노', size: 'Regular', temperature: 'ICE', caffeineMg: 166 },
      ] : {
        date: '2026-11-29', knownCaffeineMg: 0, adultReferenceMg: 400,
        remainingCaffeineMg: 400, overReferenceMg: 0, unknownCount: 0, items: [],
      },
  }));
  mockPost
    .mockResolvedValueOnce({
      items: [{ source: 'naturalLanguage', menuName: '아이스 아메리카노', quantity: 2, consumedAt: '2026-11-29T09:00:00+09:00' }],
      unresolved: [],
    })
    .mockRejectedValueOnce(new Error('저장 응답을 받지 못했어요.'))
    .mockResolvedValueOnce([]);
  const props = { navigation: { navigate: jest.fn() } } as unknown as React.ComponentProps<typeof CaffeineScreen>;
  let tree!: Renderer.ReactTestRenderer;
  await act(() => { tree = Renderer.create(<CaffeineScreen {...props} />); });
  const enter = (label: string, value: string) => act(() => {
    tree.root.findAllByType(TextInput).find(node => node.props.accessibilityLabel === label)!.props.onChangeText(value);
  });
  const press = (label: string) => act(async () => {
    const button = tree.root.findAll(node => node.props.label === label && typeof node.props.onPress === 'function')[0];
    expect(button.props.disabled).not.toBe(true);
    await button.props.onPress();
  });
  try {
    await press('마신 음료 기록');
    await enter('마신 음료를 알려 주세요', '아이스 아메리카노 두 잔');
    await press('음료 확인하기');
    expect(mockPost.mock.calls).toEqual([['/api/caffeine/intakes/preview', { message: '아이스 아메리카노 두 잔' }]]);
    await press('매장 메뉴 찾기');
    await enter('매장 검색', '빽다방');
    await press('빽다방 행신역점');
    await press('아메리카노 · Regular ICE');
    await press('1건 기록하기');
    expect(JSON.stringify(tree.toJSON())).toContain('저장 응답을 받지 못했어요.');
    const quantity = tree.root.findAllByType(TextInput).find(node => node.props.accessibilityLabel === '수량(잔)')!;
    expect(quantity.props.editable).toBe(false);
    await enter('수량(잔)', '3');
    await enter('날짜', '2026-11-30');
    for (const label of ['직접 입력', '이 음료 빼기', '메뉴 옵션 변경']) {
      const button = tree.root.findAll(node => node.props.label === label && node.props.disabled === true);
      expect(button.length).toBeGreaterThan(0);
    }
    expect(quantity.props.value).toBe('2');
    await press('저장 결과 다시 확인');
    expect(mockPost.mock.calls[1]).toEqual(['/api/caffeine/intakes/batch', {
      idempotencyKey: 'batch-key',
      items: [{ source: 'naturalLanguage', menuName: '아메리카노', menuId: '102', quantity: 2, consumedAt: '2026-11-29T09:00:00+09:00' }],
    }]);
    expect(mockPost.mock.calls[2]).toEqual(mockPost.mock.calls[1]);
    expect(mockRandomHex).toHaveBeenCalledTimes(1);
    expect(mockReload).toHaveBeenCalledTimes(1);
    expect(JSON.stringify(tree.toJSON())).toContain('1건을 저장했어요.');
  } finally {
    await act(() => tree.unmount());
  }
});

test('updates the daily query and displayed total at Korean midnight and on return', async () => {
  jest.useFakeTimers();
  jest.setSystemTime(new Date('2026-11-30T14:59:59Z'));
  const appState = jest.spyOn(AppState, 'addEventListener');
  useSessionStore.setState({ accessToken: 'test-token' });
  mockUseResource.mockImplementation((_path: string, { date }: { date: string }) => {
    const total = date === '2026-11-30' ? 390 : 0;
    return { data: {
      date, knownCaffeineMg: total, adultReferenceMg: 400,
      remainingCaffeineMg: 400 - total, overReferenceMg: 0, unknownCount: 0, items: [],
    } };
  });
  const props = { navigation: { navigate: jest.fn() } } as unknown as React.ComponentProps<typeof CaffeineScreen>;
  let tree: Renderer.ReactTestRenderer | undefined;
  try {
    await act(() => { tree = Renderer.create(<CaffeineScreen {...props} />); });
    expect(mockUseResource).toHaveBeenLastCalledWith('/api/caffeine/daily', { date: '2026-11-30' }, true);
    expect(JSON.stringify(tree!.toJSON())).toContain('기준까지 10mg');

    await act(() => { jest.advanceTimersByTime(1000); });
    expect(mockUseResource).toHaveBeenLastCalledWith('/api/caffeine/daily', { date: '2026-12-01' }, true);
    expect(JSON.stringify(tree!.toJSON())).toContain('기준까지 400mg');

    jest.setSystemTime(new Date('2026-12-01T15:10:00Z'));
    await act(() => appState.mock.calls.at(-1)![1]('active'));
    expect(mockUseResource).toHaveBeenLastCalledWith('/api/caffeine/daily', { date: '2026-12-02' }, true);

    mockFocused = false;
    await act(() => tree!.update(<CaffeineScreen {...props} />));
    jest.setSystemTime(new Date('2026-12-02T15:10:00Z'));
    mockFocused = true;
    await act(() => tree!.update(<CaffeineScreen {...props} />));
    expect(mockUseResource).toHaveBeenLastCalledWith('/api/caffeine/daily', { date: '2026-12-03' }, true);
  } finally {
    await act(() => tree?.unmount());
    mockFocused = true;
    appState.mockRestore();
    jest.useRealTimers();
  }
});
