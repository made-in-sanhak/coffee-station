import React from 'react';
import Renderer, { act } from 'react-test-renderer';
import { api } from '../../app/api';
import { ApiError } from '../../api/client';
import type { Purchase, ReceiptDraft } from '../../app/domain';
import { native } from '../../app/native';
import { usePersonalStore } from '../../store/personalStore';
import { useSessionStore } from '../../store/sessionStore';
import { queryClient } from '../../app/queryClient';
import ReceiptReviewScreen from './ReceiptReviewScreen';

jest.mock('react-native-safe-area-context', () => ({
  SafeAreaView: require('react-native').View,
}));
const mockUseResource = jest.fn();
jest.mock('../../app/api', () => ({
  api: { post: jest.fn() },
  useResource: (...args: unknown[]) => mockUseResource(...args),
}));
jest.mock('../../app/native', () => ({
  native: { secureSet: jest.fn(), secureGet: jest.fn(), randomHex: jest.fn() },
}));

const draft: ReceiptDraft = {
  storeName: '테스트 카페',
  purchasedAt: '2026-10-13T08:42:00',
  total: 2000,
  verified: false,
  items: [
    { menuName: '아메리카노', quantity: 1, unitPrice: 2000, caffeineMg: null },
  ],
};
const control = (tree: Renderer.ReactTestRenderer, id: string) =>
  tree.root.findAll(node => node.props.testID === id)[0];
// 인증할 영수증은 저장 전에 방문 매장을 골라야 해요.
const NO_STORE = '목록에 없는 매장이에요';
const pickStore = async (tree: Renderer.ReactTestRenderer, label: string) => {
  const option = tree.root.findAll(node => node.props.accessibilityLabel === label && typeof node.props.onPress === 'function')[0];
  await act(() => option.props.onPress());
};
const render = async (value = draft, localPurchaseId?: string) => {
  const replace = jest.fn();
  const popTo = jest.fn();
  const goBack = jest.fn();
  let tree!: Renderer.ReactTestRenderer;
  const props = {
    navigation: {
      replace,
      popTo,
      navigate: jest.fn(),
      goBack,
      canGoBack: () => true,
    },
    route: { params: { draft: value, localPurchaseId } },
  } as unknown as React.ComponentProps<typeof ReceiptReviewScreen>;
  await act(() => {
    tree = Renderer.create(<ReceiptReviewScreen {...props} />);
  });
  return { tree, replace, goBack, popTo };
};

beforeEach(() => {
  jest.clearAllMocks();
  (native.secureSet as jest.Mock).mockResolvedValue(undefined);
  (native.randomHex as jest.Mock).mockResolvedValue('test-random');
  usePersonalStore.setState({ purchases: [], hydrated: true, error: null });
  useSessionStore.setState({ user: null, accessToken: null });
  mockUseResource.mockReturnValue({ data: undefined, error: null });
});

test('포장 영수증은 읽은 내용 확인과 구매 메뉴 수정에 온도를 유지한 같은 이름을 표시한다', async () => {
  const receipt: ReceiptDraft = { ...draft, scanned: true, total: 1700,
    items: [{ menuName: '[포장](HOT)아메리카노', quantity: 1, unitPrice: 1700, caffeineMg: null }] };
  const { tree } = await render(receipt);
  try {
    const menu = control(tree, 'receipt-edit-item-0');
    expect(menu.findAll(node => node.props.children === '(HOT)아메리카노').length).toBeGreaterThan(0);
    expect(menu.findAll(node => node.props.children === '[포장](HOT)아메리카노')).toHaveLength(0);
    await act(() => menu.props.onPress());
    expect(control(tree, 'receipt-menu-field').props.value).toBe('(HOT)아메리카노');
    expect(control(tree, 'receipt-amount-field').props.value).toBe('1700');
    await act(() => control(tree, 'receipt-editor-done').props.onPress());
    expect(control(tree, 'receipt-edit-item-0').findAll(node => node.props.children === '(HOT)아메리카노').length).toBeGreaterThan(0);
    expect(receipt.items[0].menuName).toBe('[포장](HOT)아메리카노');
  } finally { await act(() => tree.unmount()); }
});

test('영수증 인증 저장은 리뷰로 돌아가지 않고, 리뷰 가능 매장 목록도 새로 불러오게 한다', async () => {
  useSessionStore.setState({ user: { id: '1', nickname: '손님', role: 'USER', profileImageUrl: null }, accessToken: 'token' });
  const receipt: ReceiptDraft = {
    ...draft, scanned: true, id: 'receipt-id', matchedCafeId: '101', purchasedAt: '2026-12-15T08:42:00Z',
    storeCandidates: [{ cafeId: '101', name: '테스트 카페 행신점', address: '경기 고양시 중앙로 1' }],
    storeCandidatesProof: '101.abcdefghijklmnopqrstuvwxyz012345678901234',
  };
  (api.post as jest.Mock).mockResolvedValue([{ ...receipt.items[0], source: 'ocr', id: 'purchase-id', cafeId: '101', cafeName: receipt.storeName, menuName: '아메리카노', purchasedAt: receipt.purchasedAt, total: 2000, verified: true, receiptId: receipt.id }]);
  const invalidate = jest.spyOn(queryClient, 'invalidateQueries').mockResolvedValue(undefined);
  const { tree, popTo } = await render(receipt);
  try {
    expect(control(tree, 'receipt-no-review-cafe')).toBeUndefined();
    // 방문 매장을 확인하기 전에는 저장할 수 없어요.
    expect(control(tree, 'receipt-save').props.disabled).toBe(true);
    expect(JSON.stringify(tree.toJSON())).toContain('영수증에서 찾은 매장');
    await pickStore(tree, '테스트 카페 행신점 선택');
    expect(control(tree, 'receipt-no-review-cafe')).toBeUndefined();
    await act(async () => control(tree, 'receipt-save').props.onPress());
    expect(api.post).toHaveBeenCalledWith('/api/purchases/batch', expect.objectContaining({
      receiptCafeId: '101',
      receiptCafeProof: '101.abcdefghijklmnopqrstuvwxyz012345678901234',
      items: [expect.objectContaining({ source: 'ocr', receiptId: 'receipt-id', cafeId: '101', cafeName: '테스트 카페 행신점' })],
    }));
    expect(popTo).not.toHaveBeenCalled();
    const predicate = (invalidate.mock.calls[0][0] as unknown as { predicate: (query: { queryKey: unknown[] }) => boolean }).predicate;
    const affected = (path: string) => predicate({ queryKey: ['coffee-api', 'base', '1', path, {}] });
    expect(affected('/api/reviews/eligible-cafes')).toBe(true);
    expect(affected('/api/coupons')).toBe(true);
    expect(affected('/api/reviews')).toBe(false);
  } finally {
    invalidate.mockRestore();
    await act(() => tree.unmount());
  }
});

test('목록에 없는 매장을 고른 인증 영수증은 리뷰에 쓸 수 없다고 알리고 저장은 막지 않는다', async () => {
  useSessionStore.setState({ user: { id: '1', nickname: '손님', role: 'USER', profileImageUrl: null }, accessToken: 'token' });
  const receipt: ReceiptDraft = { ...draft, scanned: true, id: 'receipt-id', purchasedAt: '2026-12-15T08:42:00Z' };
  (api.post as jest.Mock).mockResolvedValue([{ ...receipt.items[0], source: 'ocr', id: 'purchase-id', cafeName: receipt.storeName, menuName: '아메리카노', purchasedAt: receipt.purchasedAt, total: 2000, verified: true, receiptId: receipt.id }]);
  const { tree } = await render(receipt);
  try {
    expect(control(tree, 'receipt-no-review-cafe')).toBeUndefined();
    await pickStore(tree, NO_STORE);
    expect(JSON.stringify(control(tree, 'receipt-no-review-cafe').props.children))
      .toContain('구매 기록과 도장은 저장되지만 이 영수증으로는 리뷰를 쓸 수 없어요.');
    expect(control(tree, 'receipt-save').props.disabled).toBeFalsy();
    await act(async () => control(tree, 'receipt-save').props.onPress());
    expect(api.post).toHaveBeenCalledWith('/api/purchases/batch', expect.objectContaining({ receiptCafeId: null }));
    expect((api.post as jest.Mock).mock.calls[0][1].items[0].cafeId).toBeUndefined();
  } finally { await act(() => tree.unmount()); }
});

test('직접 입력은 예시 영수증과 촬영 안내 대신 기기 저장 안내를 보여 준다', async () => {
  const { tree, goBack } = await render(draft);
  try {
    const screen = JSON.stringify(tree.toJSON());
    expect(screen).toContain('직접 입력');
    expect(screen).toContain('기기에 개인 기록으로 저장');
    expect(screen).not.toMatch(/4,900|다시 찍기|읽은 내용 확인|메가MGC커피/);
    const cancel = tree.root.findAll(node => node.props.label === '취소' && node.props.onPress)[0];
    await act(() => cancel.props.onPress());
    expect(goBack).toHaveBeenCalled();
    expect(api.post).not.toHaveBeenCalled();
  } finally { await act(() => tree.unmount()); }
});

test('인식할 때 선택한 사진이 있으면 원본을 그대로 표시한다', async () => {
  const { tree } = await render({ ...draft, scanned: true, imageUri: 'file:///receipt.jpg' });
  try {
    expect(control(tree, 'receipt-save')).toBeDefined();
    const photo = tree.root.findAllByProps({ accessibilityLabel: '영수증 원본' })[0];
    expect(photo.props.source.uri).toBe('file:///receipt.jpg');
    expect(JSON.stringify(tree.toJSON())).not.toContain('메가MGC커피');
  } finally { await act(() => tree.unmount()); }
});

test('an OCR sample cannot be saved as a purchase', async () => {
  const { tree } = await render({ ...draft, sample: true });
  expect(control(tree, 'receipt-save')).toBeUndefined();
  expect(control(tree, 'receipt-save-local')).toBeUndefined();
  await act(() => tree.unmount());
});

test('shows the matched menu and clears the match when the receipt store is edited', async () => {
  const { tree } = await render({
    ...draft,
    scanned: true,
    items: [{ ...draft.items[0], menuName: '카페 아메리카노', matchedMenuId: '1', standardMenuName: '아메리카노' }],
  });
  const matchBadge = () => tree.root.findAll(node => node.props.children === '메뉴 매칭됨');
  try {
    expect(matchBadge().length).toBeGreaterThan(0);
    await act(() => control(tree, 'receipt-edit-store').props.onPress());
    await act(() => control(tree, 'receipt-store-field').props.onChangeText('수정 매장'));
    expect(matchBadge()).toHaveLength(0);
  } finally {
    await act(() => tree.unmount());
  }
});

test.each(['store', 'item'])('서버 저장 전에 100자를 넘긴 이름을 알려 주고 원문을 보존한다 (%s)', async field => {
  useSessionStore.setState({ user: { id: 'user', nickname: '회원', role: 'USER', profileImageUrl: null }, accessToken: 'token' });
  const store = field === 'store';
  const name = '가'.repeat(101);
  const { tree } = await render({
    ...draft,
    scanned: true,
    ...(store ? { storeName: name } : { items: [{ ...draft.items[0], menuName: name }] }),
  });
  try {
    const save = () => control(tree, 'receipt-save');
    expect(save().props.disabled).toBe(true);
    expect(JSON.stringify(tree.toJSON())).toContain(store ? '매장명은 100자' : '1번째 메뉴명은 100자');
    await act(async () => save().props.onPress());
    expect(api.post).not.toHaveBeenCalled();
    expect(native.randomHex).not.toHaveBeenCalled();
    await act(() => control(tree, store ? 'receipt-edit-store' : 'receipt-edit-item-0').props.onPress());
    const input = control(tree, store ? 'receipt-store-field' : 'receipt-menu-field');
    expect(input.props.value).toBe(name);
    await act(() => input.props.onChangeText(name.slice(0, 100)));
    await act(() => control(tree, 'receipt-editor-done').props.onPress());
    expect(save().props.disabled).toBe(false);
  } finally {
    await act(() => tree.unmount());
  }
});

test('a rejected input unlocks editing and uses a new key for the corrected batch', async () => {
  useSessionStore.setState({ user: { id: 'user', nickname: '회원', role: 'USER', profileImageUrl: null }, accessToken: 'token' });
  (native.randomHex as jest.Mock).mockResolvedValueOnce('rejected-key').mockResolvedValueOnce('corrected-key');
  (api.post as jest.Mock).mockRejectedValue(new ApiError(400, '입력값 확인'));
  const { tree } = await render({ ...draft, scanned: true, storeName: '가'.repeat(100) });
  try {
    await act(async () => control(tree, 'receipt-save').props.onPress());
    expect(control(tree, 'receipt-edit-store').props.disabled).toBe(false);
    await act(() => control(tree, 'receipt-edit-store').props.onPress());
    await act(() => control(tree, 'receipt-store-field').props.onChangeText('수정 매장'));
    await act(() => control(tree, 'receipt-editor-done').props.onPress());
    await act(async () => control(tree, 'receipt-save').props.onPress());
    expect((api.post as jest.Mock).mock.calls[0][1].idempotencyKey).toBe('rejected-key');
    expect((api.post as jest.Mock).mock.calls[1][1]).toMatchObject({ idempotencyKey: 'corrected-key', items: [expect.objectContaining({ cafeName: '수정 매장' })] });
  } finally { await act(() => tree.unmount()); }
});

test.each([3000, 0])('OCR total %i requires confirmation again only if the saved total changes', async total => {
  const { tree, replace } = await render({
    ...draft,
    scanned: true,
    total,
  });
  const save = () => control(tree, 'receipt-save');
  const confirm = () => control(tree, 'receipt-confirm-total');

  expect(save().props.disabled).toBe(true);
  await act(async () => save().props.onPress());
  expect(usePersonalStore.getState().purchases).toEqual([]);

  await act(() => confirm().props.onPress());
  expect(save().props.disabled).toBe(false);
  await act(() => control(tree, 'receipt-edit-store').props.onPress());
  await act(() => control(tree, 'receipt-store-field').props.onChangeText('수정 매장'));
  await act(() => control(tree, 'receipt-editor-done').props.onPress());
  expect(save().props.disabled).toBe(false);
  await act(() => control(tree, 'receipt-edit-item-0').props.onPress());
  await act(() =>
    control(tree, 'receipt-menu-field').props.onChangeText('아이스 아메리카노'),
  );
  expect(save().props.disabled).toBe(false);
  await act(() => control(tree, 'receipt-amount-field').props.onChangeText('2200'));
  await act(() => control(tree, 'receipt-editor-done').props.onPress());
  expect(save().props.disabled).toBe(true);

  await act(() => confirm().props.onPress());
  await act(async () => save().props.onPress());
  expect(usePersonalStore.getState().purchases).toEqual([
    expect.objectContaining({ cafeName: '수정 매장', menuName: '아이스 아메리카노', total: 2200 }),
  ]);
  expect(replace).toHaveBeenCalledWith('Calendar', { purchaseDate: '2026-10-13' });
  await act(() => tree.unmount());
});

test.each(['address', 'conflict', 'ambiguous'] as const)('a cafe match flagged as %s requires confirmation before saving', async storeMatch => {
  const storeName = '컴포즈커피 고양행신점';
  const { tree, replace } = await render({ ...draft, scanned: true, storeName, storeMatch });
  const save = () => control(tree, 'receipt-save');
  try {
    expect(save().props.disabled).toBe(true);
    await act(async () => save().props.onPress());
    expect(usePersonalStore.getState().purchases).toEqual([]);
    await act(() => control(tree, 'receipt-confirm-store').props.onPress());
    expect(save().props.disabled).toBe(false);
    await act(async () => save().props.onPress());
    expect(usePersonalStore.getState().purchases).toContainEqual(expect.objectContaining({ cafeName: storeName }));
    expect(replace).toHaveBeenCalledWith('Calendar', { purchaseDate: '2026-10-13' });
  } finally {
    await act(() => tree.unmount());
  }
});

test('an unreadable OCR total does not require confirmation', async () => {
  const { tree } = await render({ ...draft, scanned: true, total: null });
  expect(control(tree, 'receipt-confirm-total')).toBeUndefined();
  expect(control(tree, 'receipt-save').props.disabled).toBe(false);
  await act(() => tree.unmount());
});

test('a partially read item stays visible and blocks saving without an OCR total', async () => {
  (native.randomHex as jest.Mock)
    .mockResolvedValueOnce('coffee-id')
    .mockResolvedValueOnce('latte-id');
  const { tree, replace } = await render({
    ...draft,
    scanned: true,
    total: null,
    items: [
      { menuName: '커피', quantity: 1, unitPrice: 4000, caffeineMg: null },
      { menuName: '라떼', quantity: null, unitPrice: 5000, caffeineMg: null },
    ],
  });
  const save = () => control(tree, 'receipt-save').props.onPress();
  try {
    await act(async () => save());
    expect(usePersonalStore.getState().purchases).toEqual([]);
    expect(replace).not.toHaveBeenCalled();

    await act(() => control(tree, 'receipt-edit-item-1').props.onPress());
    const quantity = tree.root.findByProps({ label: '수량 (잔)' });
    const amount = tree.root.findByProps({ label: '이 메뉴의 합계 금액 (원)' });
    expect(control(tree, 'receipt-menu-field').props.value).toBe('라떼');
    expect(quantity.props.value).toBe('');
    expect(amount.props.value).toBe('');
    await act(() => quantity.props.onChangeText('1'));
    await act(() => amount.props.onChangeText('5000'));
    await act(() => control(tree, 'receipt-editor-done').props.onPress());
    await act(async () => save());

    expect(usePersonalStore.getState().purchases).toEqual(expect.arrayContaining([
      expect.objectContaining({ menuName: '커피', total: 4000 }),
      expect.objectContaining({ menuName: '라떼', total: 5000 }),
    ]));
    expect(replace).toHaveBeenCalledWith('Calendar', { purchaseDate: '2026-10-13' });
  } finally {
    await act(() => tree.unmount());
  }
});

test.each([5000, 0])('an unnamed OCR item with amount %i requires a name before saving', async unitPrice => {
  (native.randomHex as jest.Mock)
    .mockResolvedValueOnce('coffee-id')
    .mockResolvedValueOnce('unnamed-id');
  const { tree, replace } = await render({
    ...draft,
    scanned: true,
    total: null,
    items: [...draft.items, { menuName: '', quantity: 1, unitPrice, caffeineMg: null }],
  });
  const save = () => control(tree, 'receipt-save').props.onPress();
  try {
    await act(async () => save());
    expect(usePersonalStore.getState().purchases).toEqual([]);
    expect(replace).not.toHaveBeenCalled();
    expect(control(tree, 'receipt-save-error').props.children).toBe('2번째 메뉴 이름을 입력해 주세요.');

    await act(() => control(tree, 'receipt-edit-item-1').props.onPress());
    expect(tree.root.findByProps({ label: '수량 (잔)' }).props.value).toBe('1');
    expect(tree.root.findByProps({ label: '이 메뉴의 합계 금액 (원)' }).props.value).toBe(String(unitPrice));
    await act(() => control(tree, 'receipt-menu-field').props.onChangeText('라떼'));
    await act(() => control(tree, 'receipt-editor-done').props.onPress());
    await act(async () => save());

    expect(usePersonalStore.getState().purchases).toHaveLength(2);
    expect(usePersonalStore.getState().purchases).toContainEqual(
      expect.objectContaining({ menuName: '라떼', total: unitPrice }),
    );
    expect(replace).toHaveBeenCalledWith('Calendar', { purchaseDate: '2026-10-13' });
  } finally {
    await act(() => tree.unmount());
  }
});

test('anonymous save persists personal manual purchase without fabricated verification or caffeine', async () => {
  const { tree, replace } = await render();
  await act(async () => control(tree, 'receipt-save').props.onPress());
  expect(api.post).not.toHaveBeenCalled();
  expect(usePersonalStore.getState().purchases).toEqual([
    expect.objectContaining({
      id: 'local-test-random',
      source: 'manual',
      verified: false,
      caffeineMg: null,
      total: 2000,
    }),
  ]);
  expect(replace).toHaveBeenCalledWith('Calendar', { purchaseDate: '2026-10-13' });
  await act(() => tree.unmount());
});

test('lost server response retries the original key without offering duplicate local records', async () => {
  useSessionStore.setState({
    user: {
      id: 'user',
      nickname: '테스트',
      profileImageUrl: null,
      role: 'USER',
    },
    accessToken: 'token',
  });
  (api.post as jest.Mock).mockRejectedValue(new Error('서버 연결 실패'));
  const { tree, replace } = await render({
    ...draft,
    id: 'receipt-id',
    verified: true,
  });
  await pickStore(tree, NO_STORE);
  await act(async () => control(tree, 'receipt-save').props.onPress());
  expect(replace).not.toHaveBeenCalled();
  expect(usePersonalStore.getState().purchases).toHaveLength(0);
  expect(api.post).toHaveBeenCalledWith('/api/purchases/batch', {
    idempotencyKey: 'test-random',
    receiptCafeId: null,
    items: [
      expect.objectContaining({ receiptId: 'receipt-id', source: 'ocr' }),
    ],
  });
  expect(control(tree, 'receipt-save-local')).toBeUndefined();
  expect(control(tree, 'receipt-edit-store').props.disabled).toBe(true);
  await act(async () => control(tree, 'receipt-save').props.onPress());
  expect((api.post as jest.Mock).mock.calls[1]).toEqual((api.post as jest.Mock).mock.calls[0]);
  expect(usePersonalStore.getState().purchases).toHaveLength(0);
  await act(() => tree.unmount());
});

test('two immediate save taps commit the draft once', async () => {
  const { tree } = await render();
  const save = control(tree, 'receipt-save').props.onPress;
  await act(async () => {
    await Promise.all([save(), save()]);
  });
  expect(native.secureSet).toHaveBeenCalledTimes(1);
  expect(usePersonalStore.getState().purchases).toHaveLength(1);
  await act(() => tree.unmount());
});

test('successful server batch is not resubmitted when local storage needs a retry', async () => {
  useSessionStore.setState({
    user: {
      id: 'user',
      nickname: '테스트',
      profileImageUrl: null,
      role: 'USER',
    },
    accessToken: 'token',
  });
  const saved: Purchase[] = [
    {
      id: 'server-purchase',
      cafeName: draft.storeName,
      menuName: '아메리카노',
      quantity: 1,
      unitPrice: 2000,
      total: 2000,
      caffeineMg: null,
      source: 'manual',
      purchasedAt: draft.purchasedAt,
      verified: false,
    },
  ];
  (api.post as jest.Mock).mockResolvedValue(saved);
  (native.secureSet as jest.Mock).mockRejectedValueOnce(
    new Error('기기 저장 실패'),
  );
  const { tree, replace } = await render({ ...draft, scanned: true });
  await act(async () => control(tree, 'receipt-save').props.onPress());
  expect(replace).not.toHaveBeenCalled();
  expect(usePersonalStore.getState().purchases).toEqual([]);
  await act(async () => control(tree, 'receipt-save').props.onPress());
  expect(api.post).toHaveBeenCalledTimes(1);
  expect(usePersonalStore.getState().purchases).toEqual(saved);
  const skip = tree.root.findAll(node =>
    node.props.accessibilityLabel === '카페인 기록 건너뛰기' && typeof node.props.onPress === 'function',
  )[0];
  await act(() => skip.props.onPress());
  expect(replace).toHaveBeenCalledWith('Calendar', { purchaseDate: '2026-10-13' });
  await act(() => tree.unmount());
});

test.each([undefined, 150.5])('records an OCR intake (matched caffeine %s) and retries with the same key', async matchedCaffeineMg => {
  useSessionStore.setState({ user: { id: 'user', nickname: '회원', role: 'USER', profileImageUrl: null }, accessToken: 'token' });
  const purchasedAt = '2026-09-30T16:10:00.000Z';
  const saved: Purchase[] = [{
    id: 'server-receipt', cafeName: draft.storeName, menuName: '아메리카노',
    quantity: 2, unitPrice: 2000, total: 4000, caffeineMg: null,
    source: 'manual', purchasedAt, verified: false,
  }];
  jest.mocked(api.post).mockResolvedValueOnce(saved)
    .mockRejectedValueOnce(new Error('네트워크 오류')).mockResolvedValueOnce([]);
  const { tree, replace } = await render({
    ...draft, scanned: true, purchasedAt, total: 4000,
    items: [{ ...draft.items[0], quantity: 2, matchedMenuId: '1', matchedCaffeineMg }],
  });
  const button = (label: string) => tree.root.findAll(node =>
    node.props.accessibilityLabel === label && typeof node.props.onPress === 'function',
  )[0];
  try {
    await act(async () => control(tree, 'receipt-save').props.onPress());
    expect(api.post).toHaveBeenCalledTimes(1);
    expect(replace).not.toHaveBeenCalled();
    await act(() => button('아메리카노 마신 잔 수 줄이기').props.onPress());
    await act(async () => button(matchedCaffeineMg === undefined ? '마신 양 기록하기' : '150.5mg 기록하기').props.onPress());
    expect(button('카페인 기록 건너뛰기')).toBeUndefined();
    expect(button('카페인 기록 확인하기')).toBeDefined();
    await act(async () => button('카페인 기록 다시 저장').props.onPress());
    const batch = {
      idempotencyKey: 'test-random-0',
      items: [{
        source: 'manual', menuName: '아메리카노', quantity: 1, consumedAt: purchasedAt,
        ...(matchedCaffeineMg === undefined ? {} : { labelCaffeineMg: matchedCaffeineMg }),
      }],
    };
    expect(api.post).toHaveBeenNthCalledWith(2, '/api/caffeine/intakes/batch', batch);
    expect(api.post).toHaveBeenNthCalledWith(3, '/api/caffeine/intakes/batch', batch);
    expect(replace).toHaveBeenCalledWith('Calendar', { purchaseDate: '2026-10-01', tab: 'caffeine' });
  } finally {
    await act(() => tree.unmount());
  }
});


test('logged-in manual input saves locally without contacting the server', async () => {
  useSessionStore.setState({ user: { id: 'user', nickname: '회원', role: 'USER', profileImageUrl: null }, accessToken: 'token' });
  const { tree, replace } = await render();
  await act(async () => control(tree, 'receipt-save').props.onPress());
  expect(api.post).not.toHaveBeenCalled();
  expect(usePersonalStore.getState().purchases[0]).toMatchObject({ source: 'manual', verified: false });
  expect(replace).toHaveBeenCalledWith('Calendar', { purchaseDate: '2026-10-13' });
  await act(() => tree.unmount());
});

test('editing a saved local record keeps its ID and updates the durable purchase once', async () => {
  const existing: Purchase = { id: 'local-existing', cafeName: draft.storeName, menuName: '아메리카노', quantity: 1, unitPrice: 2000, total: 2000, caffeineMg: null, source: 'manual', verified: false, purchasedAt: draft.purchasedAt };
  usePersonalStore.setState({ purchases: [existing] });
  const { tree, replace, goBack } = await render(draft, existing.id);
  await act(() => control(tree, 'receipt-edit-item-0').props.onPress());
  await act(() => control(tree, 'receipt-menu-field').props.onChangeText('콜드브루'));
  await act(() => control(tree, 'receipt-editor-done').props.onPress());
  await act(async () => control(tree, 'receipt-save').props.onPress());
  expect(api.post).not.toHaveBeenCalled();
  expect(usePersonalStore.getState().purchases).toEqual([{ ...existing, menuName: '콜드브루' }]);
  expect(goBack).toHaveBeenCalledTimes(1);
  expect(replace).not.toHaveBeenCalled();
  expect(JSON.parse((native.secureSet as jest.Mock).mock.calls[0][1]).purchases).toEqual([{ ...existing, menuName: '콜드브루' }]);
  await act(() => tree.unmount());
});

test('a receipt the server can verify is saved with its receipt id and shows the coupon step', async () => {
  useSessionStore.setState({
    user: { id: 'user', nickname: '회원', role: 'USER', profileImageUrl: null },
    accessToken: 'token',
  });
  mockUseResource.mockImplementation((path: string, _query: unknown, enabled: boolean) =>
    path === '/api/users/me/statistics' && enabled
      ? { data: { receiptReward: { total: 5, progress: 2, target: 3 } }, error: null }
      : { data: undefined, error: null },
  );
  const receiptId = '0b5b1c3e-1d2f-4a5b-8c9d-0e1f2a3b4c5d';
  (api.post as jest.Mock).mockResolvedValue([]);
  const { tree, replace } = await render({ ...draft, scanned: true, id: receiptId });
  expect(control(tree, 'receipt-live-reward')).toBeDefined();
  expect(JSON.stringify(tree.toJSON())).toContain('세 번째 인증');
  await pickStore(tree, NO_STORE);
  await act(async () => control(tree, 'receipt-save').props.onPress());
  expect((api.post as jest.Mock).mock.calls[0][1].items).toEqual([
    expect.objectContaining({ source: 'ocr', receiptId }),
  ]);
  expect(replace).toHaveBeenCalledWith('Calendar', undefined);
  await act(() => tree.unmount());
});

test('a receipt the server cannot verify explains why and saves as a plain record', async () => {
  useSessionStore.setState({
    user: { id: 'user', nickname: '회원', role: 'USER', profileImageUrl: null },
    accessToken: 'token',
  });
  (api.post as jest.Mock).mockResolvedValue([]);
  const { tree } = await render({
    ...draft,
    scanned: true,
    verificationNote: '이미 인증된 영수증이에요.',
  });
  expect(control(tree, 'receipt-live-reward')).toBeUndefined();
  expect(control(tree, 'receipt-verification-note').props.children).toBe('이미 인증된 영수증이에요.');
  await act(async () => control(tree, 'receipt-save').props.onPress());
  expect((api.post as jest.Mock).mock.calls[0][1].items).toEqual([
    expect.objectContaining({ source: 'manual' }),
  ]);
  expect((api.post as jest.Mock).mock.calls[0][1].items[0].receiptId).toBeUndefined();
  await act(() => tree.unmount());
});

test('a definitive receipt rejection unlocks retake and saves the same items without verification', async () => {
  useSessionStore.setState({
    user: { id: 'user', nickname: '회원', role: 'USER', profileImageUrl: null },
    accessToken: 'token',
  });
  (native.randomHex as jest.Mock)
    .mockResolvedValueOnce('verify-key')
    .mockResolvedValueOnce('plain-key');
  const message = '같은 영수증은 한 번만 인증할 수 있어요. 인증 없이 기록으로 저장할 수 있어요.';
  (api.post as jest.Mock)
    .mockRejectedValueOnce(new ApiError(409, message, 'RECEIPT_REJECTED'))
    .mockResolvedValueOnce([]);
  const receiptId = '0b5b1c3e-1d2f-4a5b-8c9d-0e1f2a3b4c5d';
  const { tree, replace } = await render({ ...draft, scanned: true, id: receiptId });
  const retake = () =>
    tree.root.findAll(node => node.props.label === '다시 찍기' && node.props.onPress)[0];
  await pickStore(tree, NO_STORE);
  await act(async () => control(tree, 'receipt-save').props.onPress());
  expect(replace).not.toHaveBeenCalled();
  expect(control(tree, 'receipt-verification-note').props.children).toBe(message);
  // 인증이 거절되면 방문 매장 확인도 사라지고 미인증 기록으로 저장해요.
  expect(control(tree, 'receipt-store-picker')).toBeUndefined();
  expect(control(tree, 'receipt-live-reward')).toBeUndefined();
  expect(retake().props.disabled).toBe(false);
  await act(async () => control(tree, 'receipt-save').props.onPress());
  const [first, second] = (api.post as jest.Mock).mock.calls.map(call => call[1]);
  expect(first).toMatchObject({ idempotencyKey: 'verify-key', items: [expect.objectContaining({ source: 'ocr', receiptId })] });
  expect(second.idempotencyKey).toBe('plain-key');
  expect(second.items).toEqual([expect.objectContaining({ source: 'manual' })]);
  expect(second.items[0].receiptId).toBeUndefined();
  expect(second.receiptCafeId).toBeUndefined();
  expect(replace).toHaveBeenCalledWith('Calendar', undefined);
  await act(() => tree.unmount());
});

test('an unexplained 409 keeps the request key so a lost response is never saved twice', async () => {
  useSessionStore.setState({
    user: { id: 'user', nickname: '회원', role: 'USER', profileImageUrl: null },
    accessToken: 'token',
  });
  (native.randomHex as jest.Mock).mockResolvedValue('same-key');
  (api.post as jest.Mock).mockRejectedValue(new ApiError(409, '이미 다른 내용으로 사용한 저장 요청입니다.'));
  const { tree } = await render({ ...draft, scanned: true, id: '0b5b1c3e-1d2f-4a5b-8c9d-0e1f2a3b4c5d' });
  await pickStore(tree, NO_STORE);
  await act(async () => control(tree, 'receipt-save').props.onPress());
  const retake = tree.root.findAll(node => node.props.label === '다시 찍기' && node.props.onPress)[0];
  expect(retake.props.disabled).toBe(true);
  expect(control(tree, 'receipt-verification-note')).toBeUndefined();
  await act(() => tree.unmount());
});

test('직접 검색한 후보 밖 매장은 저장 전에 리뷰 불가를 알리고 매장명만 개인 기록에 보낸다', async () => {
  useSessionStore.setState({ user: { id: '1', nickname: '손님', role: 'USER', profileImageUrl: null }, accessToken: 'token' });
  const found = { id: '9007', name: '빽다방 행신역점', address: '경기도 고양시 덕양구 충경로 52', latitude: 37.6, longitude: 126.8 };
  mockUseResource.mockImplementation((path: string, query: { query?: string } | undefined, enabled: boolean) =>
    path === '/api/cafes' && enabled && query?.query === '빽다방'
      ? { data: [found], error: null, loading: false, reload: jest.fn() }
      : { data: undefined, error: null },
  );
  const receipt: ReceiptDraft = {
    ...draft, scanned: true, id: 'receipt-id', matchedCafeId: '101', storeName: '빽다방 행신점', purchasedAt: '2026-12-15T08:42:00Z',
    storeCandidates: [{ cafeId: '101', name: '빽다방 행신점', address: '경기 고양시 중앙로 1' }],
    storeCandidatesProof: '101.abcdefghijklmnopqrstuvwxyz012345678901234',
    items: [{ ...draft.items[0], matchedMenuId: '1', standardMenuName: '아메리카노' }],
  };
  (api.post as jest.Mock).mockResolvedValue([]);
  const { tree } = await render(receipt);
  try {
    const search = tree.root.findAll(node => node.props.label === '다른 매장 찾기' && node.props.onChangeText)[0];
    await act(() => search.props.onChangeText('빽다방'));
    expect(mockUseResource).toHaveBeenCalledWith('/api/cafes', { query: '빽다방' }, true);
    await pickStore(tree, '빽다방 행신역점 선택');
    expect(control(tree, 'receipt-no-review-cafe').props.children).toContain('리뷰를 쓸 수 없어요');
    expect(control(tree, 'receipt-save').props.disabled).toBeFalsy();
    // 서버가 찾은 매장이 아닌 곳을 고르면 메뉴 매칭은 다시 확인 대상이에요.
    expect(JSON.stringify(tree.toJSON())).not.toContain('메뉴 매칭됨');
    await act(async () => control(tree, 'receipt-save').props.onPress());
    const body = (api.post as jest.Mock).mock.calls[0][1];
    expect(body.receiptCafeId).toBeNull();
    expect(body).not.toHaveProperty('receiptCafeProof');
    expect(body.items[0]).toMatchObject({ cafeName: '빽다방 행신역점', receiptId: 'receipt-id' });
    expect(body.items[0]).not.toHaveProperty('cafeId');
  } finally { await act(() => tree.unmount()); }
});

test('서명되지 않은 후보(같은 브랜드 다른 지점)는 확인용으로만 보이고 인증 매장으로 보내지 않는다', async () => {
  useSessionStore.setState({ user: { id: '1', nickname: '손님', role: 'USER', profileImageUrl: null }, accessToken: 'token' });
  const receipt: ReceiptDraft = {
    ...draft, scanned: true, id: 'receipt-id', matchedCafeId: '9007', storeName: '빽다방 행신역점', purchasedAt: '2026-12-15T08:42:00Z',
    storeCandidates: [
      { cafeId: '9007', name: '빽다방 행신역점', address: '경기도 고양시 덕양구 충경로 52' },
      { cafeId: '9018', name: '빽다방 행신햇빛마을점', address: '경기도 고양시 덕양구 중앙로 554' },
    ],
    storeCandidatesProof: '9007.abcdefghijklmnopqrstuvwxyz012345678901234',
  };
  (api.post as jest.Mock).mockResolvedValue([]);
  const { tree } = await render(receipt);
  try {
    expect(JSON.stringify(tree.toJSON())).toContain('구매 기록에만 남아요 · 리뷰 불가');
    await pickStore(tree, '빽다방 행신햇빛마을점 선택');
    expect(control(tree, 'receipt-no-review-cafe')).toBeDefined();
    await act(async () => control(tree, 'receipt-save').props.onPress());
    const body = (api.post as jest.Mock).mock.calls[0][1];
    expect(body.receiptCafeId).toBeNull();
    expect(body).not.toHaveProperty('receiptCafeProof');
    expect(body.items[0]).toMatchObject({ cafeName: '빽다방 행신햇빛마을점' });
  } finally { await act(() => tree.unmount()); }
});

test('서버 서명이 없으면 서버가 찾은 매장은 그 연결을 그대로 두고, 다른 후보는 인증 매장으로 보내지 않는다', async () => {
  useSessionStore.setState({ user: { id: '1', nickname: '손님', role: 'USER', profileImageUrl: null }, accessToken: 'token' });
  const receipt: ReceiptDraft = {
    ...draft, scanned: true, id: 'receipt-id', matchedCafeId: '101', purchasedAt: '2026-12-15T08:42:00Z',
    storeCandidates: [
      { cafeId: '101', name: '테스트 카페 행신점', address: '' },
      { cafeId: '102', name: '테스트 카페 다른점', address: '' },
    ],
  };
  (api.post as jest.Mock).mockResolvedValue([]);
  for (const [label, expected] of [['테스트 카페 행신점 선택', undefined], ['테스트 카페 다른점 선택', null]] as const) {
    (api.post as jest.Mock).mockClear();
    const { tree } = await render(receipt);
    try {
      await pickStore(tree, label);
      await act(async () => control(tree, 'receipt-save').props.onPress());
      const body = (api.post as jest.Mock).mock.calls[0][1];
      if (expected === undefined) expect(body).not.toHaveProperty('receiptCafeId');
      else expect(body.receiptCafeId).toBeNull();
      expect(body).not.toHaveProperty('receiptCafeProof');
    } finally { await act(() => tree.unmount()); }
  }
});

test('로그인하지 않았거나 인증할 수 없는 영수증에는 방문 매장 확인을 보여 주지 않는다', async () => {
  const unsigned = await render({ ...draft, scanned: true, id: 'receipt-id' });
  expect(control(unsigned.tree, 'receipt-store-picker')).toBeUndefined();
  await act(() => unsigned.tree.unmount());
  useSessionStore.setState({ user: { id: '1', nickname: '손님', role: 'USER', profileImageUrl: null }, accessToken: 'token' });
  const plain = await render({ ...draft, scanned: true, verificationNote: '인증할 수 없어요' });
  expect(control(plain.tree, 'receipt-store-picker')).toBeUndefined();
  await act(() => plain.tree.unmount());
});

test('인식한 1회용 컵은 메뉴에서 분리하되 금액 차이를 확인하고 원하면 복원할 수 있다', async () => {
  const cup = { menuName: '1회용 컵', quantity: 1, unitPrice: 300, caffeineMg: null };
  const { tree } = await render({ ...draft, total: 2300, scanned: true, items: [...draft.items, cup] });
  try {
    expect(control(tree, 'receipt-edit-item-1')).toBeUndefined();
    expect(control(tree, 'receipt-save').props.disabled).toBe(true);
    const restore = tree.root.findAllByProps({ accessibilityLabel: '1회용 컵 메뉴에 포함하기' })[0];
    await act(() => {
      restore.props.onPress();
      restore.props.onPress();
    });
    expect(control(tree, 'receipt-edit-item-1')).toBeDefined();
    expect(control(tree, 'receipt-edit-item-2')).toBeUndefined();
    expect(control(tree, 'receipt-save').props.disabled).toBe(false);
  } finally { await act(() => tree.unmount()); }
});
