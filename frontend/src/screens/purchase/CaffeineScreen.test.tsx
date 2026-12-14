import React from 'react';
import { Alert, AppState, TextInput } from 'react-native';
import Renderer, { act } from 'react-test-renderer';
import { useSessionStore } from '../../store/sessionStore';
import CaffeineScreen from './CaffeineScreen';
import { CaffeineGauge } from './caffeineParts';
import { makeCaffeineDraft, toCaffeineInput } from './caffeineDraft';

const mockUseResource = jest.fn();
const mockPost = jest.fn();
const mockDelete = jest.fn();
const mockReload = jest.fn();
let mockFocused = true;
const mockRandomHex = jest.fn(async () => 'batch-key');
jest.mock('../../app/api', () => ({
  useResource: (...args: unknown[]) => mockUseResource(...args),
  api: {
    post: (...args: unknown[]) => mockPost(...args),
    delete: (...args: unknown[]) => mockDelete(...args),
  },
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

const textOf = (node: Renderer.ReactTestInstance): string =>
  node.children.map(child => typeof child === 'string' ? child : textOf(child)).join('');
const remainingText = (tree: Renderer.ReactTestRenderer) =>
  textOf(tree.root.findAll(node => node.props.testID === 'caffeine-remaining')[0]);
const navigationProps = () => ({
  navigation: { navigate: jest.fn(), addListener: jest.fn(() => jest.fn()) },
}) as unknown as React.ComponentProps<typeof CaffeineScreen>;

test('a blank time uses the draft’s Korean time and preserves the selected date', () => {
  const draft = makeCaffeineDraft(undefined, new Date('2026-11-29T15:05:00Z'));
  const input = { ...draft, menuName: '아메리카노', date: '2026-11-29' };
  expect(draft.date).toBe('2026-11-30');
  expect(toCaffeineInput(input).consumedAt).toBe('2026-11-29T00:05:00+09:00');
  expect(toCaffeineInput({ ...input, time: '10:20' }).consumedAt).toBe('2026-11-29T10:20:00+09:00');
  expect(() => toCaffeineInput({ ...input, time: '25:00' })).toThrow();
});

test('자연어 초안에 날짜가 없으면 보고 있는 기록 날짜를 쓰고, 서버가 준 날짜는 그대로 둔다', () => {
  const now = new Date('2026-12-09T03:00:00Z');
  const undated = makeCaffeineDraft({ source: 'naturalLanguage', menuName: '아메리카노', quantity: 1 }, now, '2026-12-08');
  expect(undated.date).toBe('2026-12-08');
  expect(toCaffeineInput(undated).consumedAt).toBe('2026-12-08T12:00:00+09:00');
  const dated = makeCaffeineDraft(
    { source: 'naturalLanguage', menuName: '아메리카노', quantity: 1, consumedAt: '2026-12-07T09:30:00+09:00' }, now, '2026-12-08');
  expect(dated.date).toBe('2026-12-07');
  expect(makeCaffeineDraft({ menuName: '라떼' }, now).date).toBe('2026-12-09');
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
  const props = navigationProps();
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
    const control = (label: string) => tree.root.findAll(node =>
      node.props.accessibilityLabel === label && typeof node.props.onPress === 'function')[0];
    for (const label of ['마신 양 늘리기', '마신 양 줄이기', '아메리카노 기록에 넣기', '이전 단계']) {
      expect(control(label).props.disabled).toBe(true);
    }
    await act(async () => {
      control('마신 양 늘리기').props.onPress();
      control('아메리카노 기록에 넣기').props.onPress();
      control('이전 단계').props.onPress();
    });
    for (const label of ['메뉴 옵션 변경', '직접 입력으로 변경']) {
      const button = tree.root.findAll(node => node.props.label === label && node.props.disabled === true);
      expect(button.length).toBeGreaterThan(0);
    }
    expect(tree.root.findAll(node => node.props.accessibilityLabel === '마신 양 2').length).toBeGreaterThan(0);
    expect(tree.root.findAll(node => node.props.accessibilityRole === 'checkbox')[0].props.accessibilityState.checked).toBe(true);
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

test('saves only the checked drinks and deletes a saved intake after confirmation', async () => {
  useSessionStore.setState({
    user: { id: '1', nickname: '테스트', profileImageUrl: null, role: 'USER' },
    accessToken: 'test-token',
  });
  const saved = {
    id: '331563da-f72c-4a6b-9965-b348e3ae0d23', source: 'manual', menuName: '병커피', quantity: 1,
    consumedAt: '2026-11-28T23:20:00.000Z', totalCaffeineMg: 150,
  };
  mockUseResource.mockReset();
  mockUseResource.mockImplementation((_path: string, _query: unknown, enabled: boolean) => ({
    reload: mockReload,
    data: enabled ? {
      date: '2026-11-29', knownCaffeineMg: 150, adultReferenceMg: 400,
      remainingCaffeineMg: 250, overReferenceMg: 0, unknownCount: 0, items: [saved],
    } : undefined,
  }));
  mockPost.mockReset();
  mockPost
    .mockResolvedValueOnce({
      items: [
        { source: 'naturalLanguage', menuName: '카페라떼', quantity: 1, consumedAt: '2026-11-29T09:10:00+09:00' },
        { source: 'naturalLanguage', menuName: '에너지드링크', quantity: 1, consumedAt: '2026-11-29T12:30:00+09:00' },
      ],
      unresolved: [],
    })
    .mockResolvedValueOnce([]);
  mockDelete.mockReset();
  mockDelete.mockResolvedValueOnce(null);
  mockReload.mockClear();
  const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
  let tree!: Renderer.ReactTestRenderer;
  await act(() => { tree = Renderer.create(<CaffeineScreen {...navigationProps()} />); });
  const press = (label: string) => act(async () => {
    const button = tree.root.findAll(node => node.props.label === label && typeof node.props.onPress === 'function')[0];
    expect(button.props.disabled).not.toBe(true);
    await button.props.onPress();
  });
  const control = (label: string) => tree.root.findAll(node =>
    node.props.accessibilityLabel === label && typeof node.props.onPress === 'function')[0];
  try {
    expect(JSON.stringify(tree.toJSON())).toContain('08:20');
    await press('마신 음료 기록');
    await act(() => {
      tree.root.findAllByType(TextInput).find(node => node.props.accessibilityLabel === '마신 음료를 알려 주세요')!
        .props.onChangeText('라떼랑 에너지드링크');
    });
    await press('음료 확인하기');
    expect(tree.root.findAll(node => node.props.label === '2건 기록하기').length).toBeGreaterThan(0);
    await act(async () => { control('에너지드링크 기록에 넣기').props.onPress(); });
    await press('1건 기록하기');
    expect(mockPost.mock.calls[1]).toEqual(['/api/caffeine/intakes/batch', {
      idempotencyKey: 'batch-key',
      items: [{ source: 'naturalLanguage', menuName: '카페라떼', quantity: 1, consumedAt: '2026-11-29T09:10:00+09:00' }],
    }]);
    expect(JSON.stringify(tree.toJSON())).toContain('1건을 저장했어요.');

    await act(async () => { control('병커피 기록 지우기').props.onPress(); });
    expect(mockDelete).not.toHaveBeenCalled();
    const buttons = alert.mock.calls[0][2]!;
    await act(async () => { buttons.find(button => button.text === '지우기')!.onPress!(); });
    expect(mockDelete).toHaveBeenCalledWith('/api/caffeine/intakes/331563da-f72c-4a6b-9965-b348e3ae0d23');
    expect(JSON.stringify(tree.toJSON())).toContain('기록을 지웠어요.');
  } finally {
    alert.mockRestore();
    await act(() => tree.unmount());
  }
});

test('날짜 변경 중 계기판은 유지하고 지난 날짜의 수치와 0mg을 새 기록으로 표시하지 않는다', async () => {
  jest.useFakeTimers().setSystemTime(new Date('2026-12-14T03:00:00Z'));
  const previous = useSessionStore.getState();
  useSessionStore.setState({ accessToken: 'test-token' });
  let loading = false;
  mockUseResource.mockImplementation((_path: string, { date }: { date: string }) => ({
    loading, data: { date, knownCaffeineMg: 125, adultReferenceMg: 400,
      remainingCaffeineMg: 275, overReferenceMg: 0, unknownCount: 0, items: [] },
  }));
  const props = navigationProps();
  let tree!: Renderer.ReactTestRenderer;
  try {
    await act(() => { tree = Renderer.create(<CaffeineScreen {...props} />); });
    const gauge = tree.root.findByType(CaffeineGauge);
    expect(gauge.props.value).toBe(125);
    loading = true;
    const previousDay = () => tree.root.findAll(node =>
      node.props.accessibilityLabel === '이전 날짜' && typeof node.props.onPress === 'function')[0].props.onPress();
    await act(() => { previousDay(); previousDay(); });
    expect(mockUseResource).toHaveBeenLastCalledWith('/api/caffeine/daily', { date: '2026-12-12' }, true);
    expect(tree.root.findByType(CaffeineGauge)).toBe(gauge);
    expect(gauge.props.value).toBeNull();
    expect(remainingText(tree)).not.toContain('275');
    loading = false;
    await act(() => tree.update(<CaffeineScreen {...props} />));
    expect(gauge.props.value).toBe(125);
  } finally {
    await act(() => tree.unmount());
    useSessionStore.setState(previous);
    jest.useRealTimers();
  }
});

test('updates the daily query and displayed total at Korean midnight and on return', async () => {
  jest.useFakeTimers();
  jest.setSystemTime(new Date('2026-11-30T14:59:59Z'));
  const appState = jest.mocked(AppState.addEventListener);
  useSessionStore.setState({ accessToken: 'test-token' });
  mockUseResource.mockImplementation((_path: string, { date }: { date: string }) => {
    const total = date === '2026-11-30' ? 390 : 0;
    return { data: {
      date, knownCaffeineMg: total, adultReferenceMg: 400,
      remainingCaffeineMg: 400 - total, overReferenceMg: 0, unknownCount: 0, items: [],
    } };
  });
  const props = navigationProps();
  let tree: Renderer.ReactTestRenderer | undefined;
  try {
    await act(() => { tree = Renderer.create(<CaffeineScreen {...props} />); });
    expect(mockUseResource).toHaveBeenLastCalledWith('/api/caffeine/daily', { date: '2026-11-30' }, true);
    expect(remainingText(tree!)).toBe('기준 400mg까지 10mg 남았어요');
    expect(textOf(tree!.root)).toContain('11월 30일 월요일 오늘');

    await act(() => { jest.advanceTimersByTime(1000); });
    expect(mockUseResource).toHaveBeenLastCalledWith('/api/caffeine/daily', { date: '2026-12-01' }, true);
    expect(remainingText(tree!)).toBe('기준 400mg까지 400mg 남았어요');
    expect(textOf(tree!.root)).toContain('12월 1일 화요일 오늘');
    const pressDate = (label: string) => tree!.root.findAll(node =>
      node.props.accessibilityLabel === label && typeof node.props.onPress === 'function')[0].props.onPress();
    await act(() => pressDate('이전 날짜'));
    expect(textOf(tree!.root)).toContain('11월 30일 월요일');
    expect(textOf(tree!.root)).not.toContain('월요일 오늘');
    await act(() => pressDate('다음 날짜'));
    expect(textOf(tree!.root)).toContain('12월 1일 화요일 오늘');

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
    appState.mockClear();
    jest.useRealTimers();
  }
});
