import React from 'react';
import Renderer, { act } from 'react-test-renderer';
import { Alert } from 'react-native';
import { api, useResource } from '../../app/api';
import { ApiError } from '../../api/client';
import { useSessionStore } from '../../store/sessionStore';
import CouponsScreen from './CouponsScreen';

jest.mock('react-native-safe-area-context', () => ({
  SafeAreaView: require('react-native').View,
}));
jest.mock('../../app/api', () => ({
  api: { post: jest.fn() },
  useResource: jest.fn(),
}));

test('receipt progress card and its soft button both open receipt registration', async () => {
  useSessionStore.setState({
    user: { id: 'user', nickname: '테스트', profileImageUrl: null, role: 'USER' },
    accessToken: 'token',
  });
  (useResource as jest.Mock).mockImplementation((path: string) => ({
    data: path === '/api/coupons' ? [] : { stamps: 2 },
    loading: false,
    error: null,
    reload: jest.fn(),
  }));
  const navigate = jest.fn();
  const props = {
    navigation: { navigate, goBack: jest.fn(), canGoBack: () => true },
  } as unknown as React.ComponentProps<typeof CouponsScreen>;
  let tree!: Renderer.ReactTestRenderer;
  await act(() => {
    tree = Renderer.create(<CouponsScreen {...props} />);
  });
  const screen = JSON.stringify(tree.toJSON());
  expect(screen).toContain('영수증 인증하고\\n쿠폰 받기');
  expect(screen).toContain('영수증 한 장을 인증할 때마다\\n1,000원 할인 쿠폰을 드려요');
  const pressable = (testID: string) =>
    tree.root.findAll(
      node => node.props.testID === testID && typeof node.props.onPress === 'function',
    )[0];
  expect(pressable('coupon-go-receipt').props.label).toBe('찍기');
  await act(() => pressable('coupon-go-receipt').props.onPress());
  await act(() => pressable('coupon-receipt-progress').props.onPress());
  expect(navigate.mock.calls).toEqual([['Receipt'], ['Receipt']]);
  await act(() => tree.unmount());
});

test('통계 재조회 실패 시 캐시된 인증 횟수를 표시하지 않고 찍기는 유지한다', async () => {
  useSessionStore.setState({
    user: { id: 'user', nickname: '테스트', profileImageUrl: null, role: 'USER' },
    accessToken: 'token',
  });
  (useResource as jest.Mock).mockImplementation((path: string) => ({
    data: path === '/api/coupons' ? [] : { stamps: 2 },
    loading: false,
    error: path === '/api/users/me/statistics' ? '통계 조회 실패' : null,
    reload: jest.fn(),
  }));
  const navigate = jest.fn();
  const props = {
    navigation: { navigate, goBack: jest.fn(), canGoBack: () => true },
  } as unknown as React.ComponentProps<typeof CouponsScreen>;
  let tree!: Renderer.ReactTestRenderer;
  await act(() => {
    tree = Renderer.create(<CouponsScreen {...props} />);
  });
  const screen = JSON.stringify(tree.toJSON());
  expect(screen).not.toContain('영수증 인증하고');
  expect(screen).toContain('영수증 인증 내역');
  await act(() =>
    tree.root.findAll(node => node.props.testID === 'coupon-go-receipt')[0].props.onPress(),
  );
  expect(navigate).toHaveBeenCalledWith('Receipt');
  await act(() => tree.unmount());
});

test('목록 조회 실패 시 0장과 빈 목록을 표시하지 않고 한 번만 다시 요청한다', async () => {
  useSessionStore.setState({
    user: { id: 'user', nickname: '테스트', profileImageUrl: null, role: 'USER' },
    accessToken: 'token',
  });
  const reload = jest.fn();
  (useResource as jest.Mock).mockImplementation((path: string) =>
    path === '/api/coupons'
      ? { data: undefined, error: '쿠폰 목록 조회 실패', reload }
      : { data: { stamps: 2 }, error: null },
  );
  let tree!: Renderer.ReactTestRenderer;
  await act(() => {
    tree = Renderer.create(
      <CouponsScreen navigation={{ navigate: jest.fn() } as never} route={{} as never} />,
    );
  });
  try {
    const screen = JSON.stringify(tree.toJSON());
    expect(screen).toContain('쿠폰 목록 조회 실패');
    expect(screen).toContain('영수증 인증하고');
    expect(screen).not.toMatch(/사용 가능 0|사용 가능한 쿠폰이 없어요|다시 시도/);
    const retry = tree.root.findAll(node => node.props.label === '쿠폰 다시 불러오기');
    expect(retry).toHaveLength(1);
    await act(() => retry[0].props.onPress());
    expect(reload).toHaveBeenCalledTimes(1);
  } finally {
    await act(() => tree.unmount());
  }
});

test.each([
  [new Error('이미 사용되었거나 사용할 수 없는 쿠폰입니다.'), 0],
  [new ApiError(409, '이미 사용한 쿠폰이에요.'), 1],
  [new ApiError(404, '쿠폰을 찾을 수 없어요.'), 1],
] as const)('사용 실패 시 임의 처리 없이 필요한 경우에만 목록을 갱신한다 %s', async (failure, reloads) => {
  useSessionStore.setState({
    user: {
      id: 'user',
      nickname: '테스트',
      profileImageUrl: null,
      role: 'USER',
    },
    accessToken: 'token',
  });
  const coupon = {
    id: 'real-coupon',
    title: '실제 발급 쿠폰',
    type: 'FIXED',
    value: 1000,
    minSpend: 0,
    expiresAt: '2099-12-31',
    status: 'ACTIVE',
    code: 'AB',
  };
  const reload = jest.fn();
  (useResource as jest.Mock).mockImplementation((path: string) => ({
    data: path === '/api/coupons' ? [coupon] : { stamps: 0 },
    loading: false,
    error: null,
    reload: path === '/api/coupons' ? reload : jest.fn(),
  }));
  (api.post as jest.Mock).mockClear().mockRejectedValue(failure);
  const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
  let tree!: Renderer.ReactTestRenderer;
  const props = {
    navigation: {
      navigate: jest.fn(),
      goBack: jest.fn(),
      canGoBack: () => true,
    },
  } as unknown as React.ComponentProps<typeof CouponsScreen>;
  await act(() => {
    tree = Renderer.create(<CouponsScreen {...props} />);
  });
  await act(() =>
    tree.root
      .findAll(node => node.props.testID === 'coupon-redeem-real-coupon')[0]
      .props.onPress(),
  );
  expect(api.post).not.toHaveBeenCalled();
  const confirm = alert.mock.calls[0][2]![1].onPress!;
  await act(async () => {
    await confirm();
  });
  expect(api.post).toHaveBeenCalledWith('/api/coupons/real-coupon/use', {});
  expect(
    tree.root.findAll(node => node.props.testID === 'coupon-redeem-real-coupon')
      .length,
  ).toBeGreaterThan(0);
  expect(JSON.stringify(tree.toJSON())).toContain(failure.message);
  expect(api.post).toHaveBeenCalledTimes(1);
  expect(coupon.status).toBe('ACTIVE');
  await act(() => tree.unmount());
  alert.mockRestore();
  expect(reload).toHaveBeenCalledTimes(reloads);
});
