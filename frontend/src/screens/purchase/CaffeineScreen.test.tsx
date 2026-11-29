import React from 'react';
import { TextInput } from 'react-native';
import Renderer, { act } from 'react-test-renderer';
import { useSessionStore } from '../../store/sessionStore';
import CaffeineScreen from './CaffeineScreen';
import { makeCaffeineDraft, toCaffeineInput } from './caffeineDraft';

const mockUseResource = jest.fn();
const mockPost = jest.fn();
const mockReload = jest.fn();
const mockRandomHex = jest.fn(async () => 'batch-key');
jest.mock('../../app/api', () => ({
  useResource: (...args: unknown[]) => mockUseResource(...args),
  api: { post: (...args: unknown[]) => mockPost(...args) },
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

test('confirms a precise menu option before saving and retries with the same batch key', async () => {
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
    await enter('마신 음료를 알려 주세요', '아이스 아메리카노 두 잔');
    await press('기록 미리보기');
    expect(mockPost.mock.calls).toEqual([['/api/caffeine/intakes/preview', { message: '아이스 아메리카노 두 잔' }]]);
    await press('매장 메뉴 찾기');
    await enter('매장 검색', '빽다방');
    await press('빽다방 행신역점');
    await press('아메리카노 · Regular ICE');
    await press('확인 후 저장');
    expect(JSON.stringify(tree.toJSON())).toContain('저장 응답을 받지 못했어요.');
    await press('확인 후 저장');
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
