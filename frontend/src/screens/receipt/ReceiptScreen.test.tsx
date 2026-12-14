import React from 'react';
import Renderer, { act } from 'react-test-renderer';
import { api, useResource } from '../../app/api';
import { useSessionStore } from '../../store/sessionStore';
import { native } from '../../app/native';
import ReceiptScreen from './ReceiptScreen';

jest.mock('react-native-safe-area-context', () => ({
  SafeAreaView: require('react-native').View,
}));
jest.mock('../../app/api', () => ({
  api: { post: jest.fn() },
  useResource: jest.fn(() => ({})),
}));
jest.mock('../../app/native', () => ({ native: { pickImage: jest.fn() } }));

test.each([
  ['촬영하기', true],
  ['앨범', false],
])(
  '%s sends the selected photo and opens the review',
  async (label, camera) => {
    const navigate = jest.fn();
    const props = {
      navigation: { navigate, canGoBack: () => false },
    } as unknown as React.ComponentProps<typeof ReceiptScreen>;
    (native.pickImage as jest.Mock).mockResolvedValue({
      uri: 'file:///receipt.jpg',
      base64: 'photo',
      type: 'image/jpeg',
    });
    (api.post as jest.Mock).mockResolvedValue({
      scanned: true,
      storeName: '테스트 커피 매장',
      storeMatch: 'address',
      purchasedAt: '',
      total: 2600,
      items: [],
    });
    let tree!: Renderer.ReactTestRenderer;
    await act(() => {
      tree = Renderer.create(<ReceiptScreen {...props} />);
    });
    const button = tree.root.findAll(
      node => node.props.accessibilityLabel === label && node.props.onPress,
    )[0];
    await act(async () => {
      await button.props.onPress();
    });
    expect(native.pickImage).toHaveBeenCalledWith(camera);
    expect(api.post).toHaveBeenCalledWith('/api/receipts/scan', {
      base64: 'photo',
      type: 'image/jpeg',
    });
    expect(navigate).toHaveBeenCalledWith('ReceiptReview', {
      draft: expect.objectContaining({
        storeName: '테스트 커피 매장',
        storeMatch: 'address',
        total: 2600,
        scanned: true,
        verified: false,
        imageUri: 'file:///receipt.jpg',
      }),
    });
    await act(() => tree.unmount());
  },
);

test.each([
  [{ receiptReward: { total: 4, progress: 1, target: 3 } }, '영수증 1/3 · 2장 더 인증하면 쿠폰 발급'],
  [{ stamps: 5 }, '영수증 2/3 · 1장 더 인증하면 쿠폰 발급'],
  [{ stamps: 3 }, '영수증 0/3 · 3장 더 인증하면 쿠폰 발급'],
  [undefined, '쿠폰함 보기'],
] as const)('촬영 전에도 로그인한 계정의 영수증 인증 진행률을 보여 준다 %j', async (statistics, label) => {
  const navigate = jest.fn();
  const props = { navigation: { navigate } } as unknown as React.ComponentProps<typeof ReceiptScreen>;
  const before = useSessionStore.getState();
  useSessionStore.setState({ user: { id: 'receipt-user', nickname: '회원', role: 'USER', profileImageUrl: null } });
  (useResource as jest.Mock).mockReturnValue({ data: statistics });
  let tree!: Renderer.ReactTestRenderer;
  try {
    await act(() => { tree = Renderer.create(<ReceiptScreen {...props} />); });
    expect(useResource).toHaveBeenCalledWith('/api/users/me/statistics', undefined, true, 0);
    const pill = tree.root.findAll(node => node.props.accessibilityLabel === label && node.props.onPress)[0];
    expect(pill).toBeDefined();
    expect(JSON.stringify(tree.toJSON())).not.toContain('영수증 한 장이면');
    await act(() => pill.props.onPress());
    expect(navigate).toHaveBeenCalledWith('Coupons');
  } finally {
    await act(() => tree?.unmount());
    useSessionStore.setState(before);
    (useResource as jest.Mock).mockReturnValue({});
  }
});

test.each([false, true])('비로그인 또는 통계 실패 시 이전 인증 횟수를 노출하지 않는다 (로그인 %s)', async signedIn => {
  const before = useSessionStore.getState();
  useSessionStore.setState({
    user: signedIn ? { id: 'receipt-user', nickname: '회원', role: 'USER', profileImageUrl: null } : null,
  });
  (useResource as jest.Mock).mockReturnValue({ data: { stamps: 2 }, error: signedIn ? '조회 실패' : null });
  let tree!: Renderer.ReactTestRenderer;
  try {
    await act(() => {
      tree = Renderer.create(<ReceiptScreen navigation={{ navigate: jest.fn() } as never} route={{} as never} />);
    });
    expect(useResource).toHaveBeenLastCalledWith('/api/users/me/statistics', undefined, signedIn, 0);
    expect(JSON.stringify(tree.toJSON())).not.toContain('2/3');
    expect(JSON.stringify(tree.toJSON())).toContain('쿠폰함 보기');
  } finally {
    await act(() => tree?.unmount());
    useSessionStore.setState(before);
    (useResource as jest.Mock).mockReturnValue({});
  }
});
