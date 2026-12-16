import React from 'react';
import { Alert, StyleSheet, Text, View } from 'react-native';
import { api } from '../../app/api';
import Renderer, { act } from 'react-test-renderer';
import type { Purchase } from '../../app/domain';
import { useAuthStore } from '../../store/authStore';
import { useConfigStore } from '../../store/configStore';
import { API_BASE_URL } from '../../api/client';
import { usePersonalStore } from '../../store/personalStore';
import { useSessionStore } from '../../store/sessionStore';
import { env } from '../../utils/env';
import CalendarScreen from './CalendarScreen';
import { useMockCaffeine } from '../../api/mocks/caffeine';

const mockUseResource = jest.fn();
jest.mock('../../app/api', () => ({
  api: { delete: jest.fn() },
  useResource: (...args: unknown[]) => mockUseResource(...args),
}));

test('confirmed server deletion removes totals without writing unreadable device storage', async () => {
  const record = {
    id: 'server-delete',
    cafeName: '삭제할 카페',
    menuName: '커피',
    quantity: 1,
    unitPrice: 3000,
    total: 3000,
    purchasedAt: new Date().toISOString(),
    source: 'manual',
    verified: false,
    caffeineMg: null,
  };
  useSessionStore.setState({
    user: {
      id: 'delete-user',
      nickname: '회원',
      role: 'USER',
      profileImageUrl: null,
    },
  });
  const remove = jest
    .spyOn(usePersonalStore.getState(), 'removePurchase')
    .mockRejectedValue(new Error('unreadable'));
  const alert = jest.spyOn(Alert, 'alert');
  const reload = jest.fn();
  jest.mocked(api.delete).mockResolvedValue(null);
  mockUseResource.mockImplementation((path: string) => ({
    data: path === '/api/purchases' ? [record] : undefined,
    reload,
  }));
  let tree!: Renderer.ReactTestRenderer;
  try {
    await act(() => {
      tree = Renderer.create(
        <CalendarScreen
          navigation={{ navigate: jest.fn() } as any}
          route={{} as any}
        />,
      );
    });
    const row = tree.root.findAll(
      node =>
        typeof node.props.onPress === 'function' &&
        JSON.stringify(node.props.accessibilityLabel ?? '').includes(
          '삭제할 카페',
        ),
    )[0];
    if (row) await act(() => row.props.onPress());
    else {
      const pressable = tree.root.findAll(
        node =>
          typeof node.props.onPress === 'function' &&
          node.props.testID === 'purchase-server-delete',
      )[0];
      await act(() => pressable.props.onPress());
    }
    const actions = alert.mock.calls.at(-1)![2]!;
    await act(async () => {
      await actions.find(action => action.text === '기록 삭제')!.onPress!();
    });
    expect(remove).not.toHaveBeenCalled();
    expect(reload).toHaveBeenCalled();
    expect(JSON.stringify(tree.toJSON())).not.toContain('삭제할 카페');
  } finally {
    remove.mockRestore();
    alert.mockRestore();
    await act(() => tree.unmount());
  }
});
jest.mock('react-native-safe-area-context', () => ({
  SafeAreaView: require('react-native').View,
}));

test('opening after a receipt save loads the purchase month and selects its Korean date', async () => {
  const record = {
    id: 'server-receipt',
    cafeName: '영수증 결제 매장',
    menuName: '아메리카노',
    quantity: 1,
    unitPrice: 2000,
    total: 2000,
    purchasedAt: '2026-09-30T16:10:00Z',
    source: 'ocr',
    verified: true,
    caffeineMg: null,
  } satisfies Purchase;
  useSessionStore.setState({
    user: { id: 'receipt-user', nickname: '회원', role: 'USER', profileImageUrl: null },
  });
  mockUseResource.mockImplementation((path: string, query?: { month?: string }) => ({
    data: path === '/api/purchases' && query?.month === '2026-10' ? [record] : undefined,
  }));
  let tree!: Renderer.ReactTestRenderer;
  try {
    await act(() => {
      tree = Renderer.create(
        <CalendarScreen
          navigation={{ navigate: jest.fn() } as never}
          route={{ params: { purchaseDate: '2026-10-01' } } as never}
        />,
      );
    });
    expect(mockUseResource).toHaveBeenCalledWith('/api/purchases', { month: '2026-10' }, true, 60_000);
    expect(JSON.stringify(tree.toJSON())).toContain(record.cafeName);
  } finally {
    await act(() => tree.unmount());
  }
});

test('리뷰 쓰기는 영수증으로 인증한 기록에만 보이고 매장과 영수증을 함께 넘긴다', async () => {
  const base = {
    menuName: '아메리카노', quantity: 1, unitPrice: 2000, total: 2000,
    purchasedAt: '2026-10-01T03:00:00Z', caffeineMg: null,
  };
  const records: Purchase[] = [
    { ...base, id: 'verified', cafeId: '9003', cafeName: '인증한 매장', source: 'ocr', verified: true, receiptId: 'receipt-1' },
    { ...base, id: 'pending', cafeName: '미연결 매장', source: 'ocr', verified: true, receiptId: 'receipt-2' },
    { ...base, id: 'manual', cafeId: '9007', cafeName: '직접 기록한 매장', source: 'manual', verified: false },
    { ...base, id: 'no-receipt', cafeId: '9006', cafeName: '영수증 없는 매장', source: 'ocr', verified: true },
  ];
  useSessionStore.setState({
    user: { id: 'review-user', nickname: '회원', role: 'USER', profileImageUrl: null },
  });
  mockUseResource.mockImplementation((path: string, query?: { month?: string }) => ({
    data: path === '/api/purchases' && query?.month === '2026-10' ? records : undefined,
  }));
  const navigate = jest.fn();
  let tree!: Renderer.ReactTestRenderer;
  try {
    await act(() => {
      tree = Renderer.create(
        <CalendarScreen
          navigation={{ navigate } as never}
          route={{ params: { purchaseDate: '2026-10-01' } } as never}
        />,
      );
    });
    const reviewButtons = tree.root.findAll(
      node => typeof node.props.onPress === 'function' &&
        String(node.props.accessibilityLabel ?? '').endsWith('리뷰 쓰기'),
    );
    expect([...new Set(reviewButtons.map(node => node.props.accessibilityLabel))]).toEqual(['인증한 매장 리뷰 쓰기']);
    await act(() => reviewButtons[0].props.onPress());
    expect(navigate).toHaveBeenCalledWith('ReviewWrite', { cafeId: '9003', receiptId: 'receipt-1' });
    const pending = tree.root.findAll(node => node.props.accessibilityLabel === '미연결 매장 방문 매장 확인' && node.props.onPress)[0];
    await act(() => pending.props.onPress());
    expect(navigate).toHaveBeenCalledWith('ReviewWrite', { receiptId: 'receipt-2' });
  } finally {
    await act(() => tree.unmount());
  }
});

test.each(['local', 'server'])(
  'selecting a %s purchase date shows that day and the month stats',
  async source => {
    const today = new Date();
    const otherDay = today.getDate() === 1 ? 2 : 1;
    const purchaseDate = new Date(
      today.getFullYear(),
      today.getMonth(),
      otherDay,
      12,
    );
    const record: Purchase = {
      id: source === 'local' ? 'local-purchase-test' : 'purchase-test',
      cafeName: '기록 카페',
      menuName: '아메리카노',
      quantity: 2,
      unitPrice: 2000,
      total: 4000,
      purchasedAt: purchaseDate.toISOString(),
      caffeineMg: 125,
      source: 'manual',
      verified: false,
    };
    useSessionStore.setState({
      user:
        source === 'server'
          ? {
              id: 'customer',
              nickname: '테스트',
              profileImageUrl: null,
              role: 'USER',
            }
          : null,
      accessToken: null,
      refreshToken: null,
    });
    usePersonalStore.setState({
      purchases: source === 'local' ? [record] : [],
    });
    mockUseResource.mockImplementation((path: string) => ({
      data:
        source === 'server' && path === '/api/purchases' ? [record] : undefined,
      error: null,
    }));
    const props = {
      navigation: { navigate: jest.fn(), goBack: jest.fn() },
    } as unknown as React.ComponentProps<typeof CalendarScreen>;
    let tree!: Renderer.ReactTestRenderer;
    await act(() => {
      tree = Renderer.create(<CalendarScreen {...props} />);
    });
    expect(JSON.stringify(tree.toJSON())).not.toContain('기록 카페');
    const dayButton = tree.root
      .findAllByProps({ testID: `calendar-day-${otherDay}` })
      .find(node => typeof node.props.onPress === 'function');
    await act(() => dayButton!.props.onPress());
    const rendered = JSON.stringify(tree.toJSON());
    expect(rendered).toContain('기록 카페');
    expect(rendered).not.toContain('mg');
    // 카페인은 위쪽 '카페인' 탭 하나로만 들어갑니다. 아래쪽 중복 버튼은 없앴습니다.
    expect(rendered).not.toContain('카페인 관리');
    expect(rendered).not.toContain('나의 차고');
    const editPreferences = tree.root.findAll(
      node =>
        node.props.label === '나의 커피 취향 수정' &&
        typeof node.props.onPress === 'function',
    )[0];
    expect(editPreferences).toBeDefined();
    await act(() => editPreferences.props.onPress());
    expect(props.navigation.navigate).toHaveBeenCalledWith('Preferences');
    expect(statValues(tree)).toEqual({
      '이번 달 지출': '4,000원',
      구매: '2잔',
      '누적 리뷰': '—',
      '한 잔 평균': '2,000원',
    });
    expect(rendered).not.toMatch(/누적 주유|방문 카페|아낀 금액/);
    const caffeineTab = tree.root.findAll(
      node =>
        node.props.accessibilityLabel === '카페인' &&
        typeof node.props.onPress === 'function',
    )[0];
    await act(() => caffeineTab.props.onPress());
    expect(props.navigation.navigate).not.toHaveBeenCalledWith('Caffeine');
    const caffeineFab = tree.root
      .findAllByProps({ testID: 'calendar-caffeine-fab' })
      .find(node => typeof node.props.onPress === 'function');
    await act(() => caffeineFab!.props.onPress());
    expect(props.navigation.navigate).toHaveBeenCalledWith('Caffeine');
    await act(() => tree.unmount());
  },
);

// 가격판 숫자와 단위는 글꼴이 달라 따로 그려요. 안쪽 글자까지 이어 붙여 읽습니다.
const textOf = (value: unknown): string =>
  typeof value === 'string' || typeof value === 'number'
    ? String(value)
    : Array.isArray(value)
    ? value.map(textOf).join('')
    : React.isValidElement(value)
    ? textOf((value.props as { children?: unknown }).children)
    : '';

function statValues(tree: Renderer.ReactTestRenderer) {
  const labels = [
    ['이번 달 지출', 'spend'],
    ['구매', 'cups'],
    ['누적 리뷰', 'reviews'],
    ['한 잔 평균', 'average'],
  ];
  return Object.fromEntries(
    labels.map(([label, id]) => {
      const node = tree.root.findAll(
        item => item.props.testID === `calendar-summary-${id}`,
      )[0];
      return [label, textOf(node.props.children)];
    }),
  );
}

test('coupon shortcut and floating receipt button lead to coupons and receipt registration', async () => {
  useSessionStore.setState({
    user: { id: '1', nickname: '테스트', profileImageUrl: null, role: 'USER' },
    accessToken: 'token',
    refreshToken: 'refresh',
  });
  usePersonalStore.setState({ purchases: [] });
  const coupon = (
    id: string,
    expiresAt: string,
    usedAt: string | null = null,
  ) => ({
    id,
    title: '쿠폰',
    type: 'FIXED',
    value: 1000,
    minSpend: 0,
    expiresAt,
    usedAt,
  });
  mockUseResource.mockImplementation((path: string) => ({
    data:
      path === '/api/coupons'
        ? [
            coupon('a', '2099-12-31'),
            coupon('b', '2099-12-31'),
            coupon('c', '2099-12-31', '2026-01-01'),
            coupon('d', '2000-01-01'),
          ]
        : path === '/api/users/me/statistics'
        ? { stamps: 5, reviewCount: 7 }
        : [],
    error: null,
  }));
  const navigate = jest.fn();
  const props = {
    navigation: { navigate, goBack: jest.fn() },
  } as unknown as React.ComponentProps<typeof CalendarScreen>;
  // 쿠폰 모의 동작은 모의 모드에서만 켜지므로, 개인 .env의 USE_MOCK_API 값과 상관없이 고정한다.
  const originalMockMode = env.useMockApi;
  env.useMockApi = true;
  let tree!: Renderer.ReactTestRenderer;
  try {
    await act(() => {
      tree = Renderer.create(<CalendarScreen {...props} />);
    });
    const rendered = JSON.stringify(tree.toJSON());
    expect(rendered).toContain('사용 가능 쿠폰 ');
    expect(rendered).toContain('영수증 한 장 더 인증하면 1장 더 받아요');
    expect(rendered).toContain('누적 리뷰');
    expect(statValues(tree)['누적 리뷰']).toBe('7개');
    expect(statValues(tree)['한 잔 평균']).toBe('—');
    const shortcut = tree.root.findAll(
      node =>
        node.props.testID === 'calendar-coupon-shortcut' &&
        node.props.accessibilityLabel,
    )[0];
    expect(shortcut.props.accessibilityLabel).toContain('사용 가능 쿠폰 2장');
    await act(() => shortcut.props.onPress());
    expect(navigate).toHaveBeenLastCalledWith('Coupons');
    const fab = tree.root.findAll(
      node =>
        node.props.testID === 'calendar-receipt-fab' &&
        typeof node.props.onPress === 'function',
    )[0];
    await act(() => fab.props.onPress());
    expect(navigate).toHaveBeenLastCalledWith('Receipt');
  } finally {
    env.useMockApi = originalMockMode;
    await act(() => tree?.unmount());
  }
});

test('월 구매 조회 전과 실패 중에는 0원으로 단정하지 않고 재시도 후 선택 월 합계를 보여 준다', async () => {
  jest.useFakeTimers().setSystemTime(new Date('2026-12-14T01:00:00Z'));
  const previous = useSessionStore.getState();
  useSessionStore.setState({
    user: { id: 'report-user', nickname: '테스트', role: 'USER', profileImageUrl: null },
  });
  const retry = jest.fn();
  let response: { loading?: boolean; error?: string; data?: Purchase[] } = { loading: true };
  mockUseResource.mockImplementation((path: string) => path === '/api/purchases'
    ? { ...response, reload: retry }
    : { data: path === '/api/coupons' ? [] : { reviewCount: 5 } });
  const navigation = { navigate: jest.fn() } as never;
  const route = { params: { purchaseDate: '2026-11-13' } } as never;
  const calendar = () => <CalendarScreen navigation={navigation} route={route} />;
  let tree!: Renderer.ReactTestRenderer;
  const text = () => JSON.stringify(tree.toJSON());
  try {
    await act(() => { tree = Renderer.create(calendar()); });
    expect(text()).toContain('구매 기록을 불러오는 중');
    expect(text()).not.toMatch(/calendar-summary-spend|이날의 구매 기록이 없어요|구매 0건/);

    response = { error: '구매 조회 실패' };
    await act(() => tree.update(calendar()));
    expect(text()).toContain('구매 조회 실패');
    expect(text()).not.toMatch(/calendar-summary-spend|이날의 구매 기록이 없어요|구매 0건/);
    const buttons = tree.root.findAll(node => node.props.label === '서버 기록 다시 불러오기');
    expect(buttons).toHaveLength(1);
    await act(() => buttons[0].props.onPress());
    expect(retry).toHaveBeenCalledTimes(1);

    response = { data: [] };
    await act(() => tree.update(calendar()));
    expect(text()).toContain('11월 지출 0원');
    expect(text()).toContain('누적 리뷰');
    expect(text()).toContain('이날의 구매 기록이 없어요.');

    response = { error: '재조회 실패', data: [{
      id: 'last-server-record', cafeName: '원두 카페', menuName: '카페라떼',
      purchasedAt: '2026-11-13T00:01:00Z', quantity: 1, unitPrice: 2500,
      total: 2500, source: 'manual', verified: false, caffeineMg: null,
    }] };
    await act(() => tree.update(calendar()));
    expect(text()).toContain('원두 카페');
    expect(text()).toContain('확인된 기록만 표시');
    expect(text()).not.toContain('calendar-summary-spend');
  } finally {
    await act(() => tree?.unmount());
    useSessionStore.setState(previous);
    jest.useRealTimers();
  }
});

test('cached server purchases from the personal store cannot leak into an anonymous calendar', async () => {
  const today = new Date();
  useSessionStore.setState({
    user: null,
    accessToken: null,
    refreshToken: null,
  });
  usePersonalStore.setState({
    purchases: [
      {
        id: 'server-old-account',
        cafeName: '다른 계정 카페',
        menuName: '커피',
        quantity: 1,
        unitPrice: 3000,
        total: 3000,
        purchasedAt: today.toISOString(),
        caffeineMg: null,
        source: 'manual',
        verified: false,
      },
    ],
  });
  mockUseResource.mockReturnValue({ data: undefined, error: null });
  let tree!: Renderer.ReactTestRenderer;
  await act(() => {
    tree = Renderer.create(
      <CalendarScreen
        navigation={{ navigate: jest.fn(), goBack: jest.fn() } as any}
        route={{} as any}
      />,
    );
  });
  expect(JSON.stringify(tree.toJSON())).not.toContain('다른 계정 카페');
  expect(JSON.stringify(tree.toJSON())).not.toContain('쿠폰 0장 사용 가능');
  expect(JSON.stringify(tree.toJSON())).toContain('로그인하면 영수증 인증');
  expect(statValues(tree)['이번 달 지출']).toBe('0원');
  await act(() => tree.unmount());
});

test('real calendar loads coupons for a signed-in user and opens the coupon box', async () => {
  const originalMockMode = env.useMockApi;
  env.useMockApi = false;
  useSessionStore.setState({
    user: { id: '1', nickname: '테스트', profileImageUrl: null, role: 'USER' },
  });
  const coupon = {
    id: '7',
    title: '영수증 인증 쿠폰',
    type: 'FIXED',
    value: 1000,
    minSpend: 0,
    expiresAt: '2999-01-01T14:59:59.000Z',
    status: 'ACTIVE',
    code: '12345678901234',
  };
  mockUseResource.mockClear().mockImplementation((path: string) =>
    path === '/api/coupons'
      ? { data: [coupon], error: null }
      : { data: undefined, error: null },
  );
  const navigate = jest.fn();
  let tree: Renderer.ReactTestRenderer | undefined;
  try {
    await act(() => {
      tree = Renderer.create(
        <CalendarScreen navigation={{ navigate } as never} route={{} as never} />,
      );
    });
    expect(
      mockUseResource.mock.calls.some(
        ([path, , enabled]) => path === '/api/coupons' && enabled === true,
      ),
    ).toBe(true);
    const text = JSON.stringify(tree!.toJSON());
    expect(text).not.toContain('쿠폰 서비스는 준비 중이에요.');
    expect(text).toContain('쿠폰 1장 사용 가능');
    const shortcut = tree!.root.findAllByProps({
      testID: 'calendar-coupon-shortcut',
    })[0];
    expect(shortcut.props.disabled).toBeFalsy();
    await act(() => shortcut.props.onPress());
    expect(navigate).toHaveBeenCalledWith('Coupons');
  } finally {
    env.useMockApi = originalMockMode;
    await act(() => tree?.unmount());
  }
});

test('caffeine day cells keep their number after the selection moves to another day', async () => {
  const originalMockMode = env.useMockApi;
  env.useMockApi = true;
  jest.useFakeTimers({
    advanceTimers: true,
    now: new Date('2026-12-20T12:00:00+09:00'),
  });
  useAuthStore.setState({ accessToken: 'mock-access-token' });
  useSessionStore.setState({
    user: null,
    accessToken: null,
    refreshToken: null,
  });
  usePersonalStore.setState({ purchases: [] });
  mockUseResource.mockReset().mockReturnValue({ data: undefined, error: null });
  let tree: Renderer.ReactTestRenderer | undefined;
  try {
    await act(() => {
      tree = Renderer.create(
        <CalendarScreen
          navigation={{ navigate: jest.fn() } as never}
          route={{} as never}
        />,
      );
    });
    const caffeineTab = tree!.root.findAll(
      node =>
        node.props.accessibilityLabel === '카페인' &&
        typeof node.props.onPress === 'function',
    )[0];
    await act(() => caffeineTab.props.onPress());
    const cell = (day: number) =>
      tree!.root
        .findAllByProps({ testID: `calendar-day-${day}` })
        .find(node => typeof node.props.onPress === 'function')!;
    // 같은 날의 상세 시연과 같은 병커피 150mg, 라떼 75mg, 미확인 1건을 쓴다.
    const sample = useMockCaffeine.getState();
    try {
      const current = () => cell(20).findAllByType(Text).map(text => textOf(text.props.children));
      expect(current()).toEqual(['20', '225']);
      await act(() => useMockCaffeine.getState().remove('sample-bottle-2026-12-20'));
      expect(current()).toEqual(['20', '75']);
    } finally {
      await act(() => useMockCaffeine.setState(sample));
    }
    // 선택 테두리가 칸마다 생겼다 사라집니다. 안드로이드는 이때 overflow:'hidden' 칸의 글자를 모두 잘라 버렸습니다.
    for (const day of [2, 3, 2, 9, 1]) {
      await act(() => cell(day).props.onPress());
    }
    for (let day = 1; day <= 28; day += 1) {
      const node = cell(day);
      const style = StyleSheet.flatten(node.props.style);
      expect(style.overflow).not.toBe('hidden');
      expect(
        node.findAllByType(Text).map(text => textOf(text.props.children)),
      ).toContain(String(day));
      // 둥근 칸을 자르지 않으므로 카페인 색은 안쪽 상자가 아니라 칸 자신에 칠합니다.
      expect(
        node
          .findAllByType(View)
          .filter(view => view.props.style !== node.props.style)
          .some(view => StyleSheet.flatten(view.props.style)?.backgroundColor),
      ).toBe(false);
    }
    expect(StyleSheet.flatten(cell(1).props.style).borderWidth).toBe(2);
    expect(StyleSheet.flatten(cell(2).props.style).borderWidth).toBeUndefined();
    expect(
      StyleSheet.flatten(cell(2).props.style).backgroundColor,
    ).toBeTruthy();
    expect(
      cell(2)
        .findAllByType(Text)
        .map(text => textOf(text.props.children)),
    ).toEqual(['2', '420']);
  } finally {
    jest.useRealTimers();
    env.useMockApi = originalMockMode;
    await act(() => tree?.unmount());
    useAuthStore.setState({ accessToken: null });
  }
});

test('real caffeine tab shows server monthly totals, my limit and day records', async () => {
  const originalMockMode = env.useMockApi;
  env.useMockApi = false;
  jest.useFakeTimers({ advanceTimers: true, now: new Date('2026-12-20T12:00:00+09:00') });
  useAuthStore.setState({ accessToken: 'real-access-token' });
  useSessionStore.setState({
    user: { id: '1', nickname: '테스트', profileImageUrl: null, role: 'USER' },
  });
  usePersonalStore.setState({ purchases: [] });
  const monthly = {
    month: '2026-12', limitMg: 300,
    stats: { recordedDays: 2, averageMg: 210, overLimitDays: 1, unknownCount: 1, peakHour: 15, overDays: [], dailyMg: [] },
    analysis: [],
    days: [
      { date: '2026-12-02', totalMg: 420, unknownCount: 0, items: [
        { id: 'a', menuName: '아메리카노', quantity: 1, consumedAt: '2026-12-02T00:40:00.000Z', totalCaffeineMg: 185.81 },
        { id: 'b', menuName: '콜드브루', quantity: 1, consumedAt: '2026-12-02T06:00:00.000Z', totalCaffeineMg: 234.19 },
      ] },
      { date: '2026-12-03', totalMg: 0, unknownCount: 1, items: [
        { id: 'c', menuName: '편의점 커피', quantity: 1, consumedAt: '2026-12-03T02:00:00.000Z', totalCaffeineMg: null },
      ] },
    ],
  };
  let failMonthly = false;
  let cached = true;
  let loadingMonthly = true;
  const reload = jest.fn();
  mockUseResource.mockReset().mockImplementation((path: string, _query: unknown, enabled: boolean) =>
    path === '/api/caffeine/monthly' && enabled
      ? loadingMonthly ? { loading: true, reload } : (failMonthly ? { data: cached ? monthly : undefined, error: '서비스 서버에 연결할 수 없습니다.', reload } : { data: monthly, error: null, reload })
      : { data: undefined, error: null, reload });
  const navigate = jest.fn();
  let tree: Renderer.ReactTestRenderer | undefined;
  const texts = () => tree!.root.findAllByType(Text).map(text => textOf(text.props.children));
  const pressable = (match: (props: Record<string, unknown>) => boolean) =>
    tree!.root.findAll(node => typeof node.props.onPress === 'function' && match(node.props))[0];
  const cell = (day: number) => pressable(props => props.testID === `calendar-day-${day}`);
  try {
    await act(() => {
      tree = Renderer.create(<CalendarScreen navigation={{ navigate } as never} route={{} as never} />);
    });
    expect(mockUseResource).toHaveBeenCalledWith('/api/caffeine/monthly', { month: '2026-12' }, false, 60_000);
    await act(() => pressable(props => props.accessibilityLabel === '카페인').props.onPress());
    expect(mockUseResource).toHaveBeenCalledWith('/api/caffeine/monthly', { month: '2026-12' }, true, 60_000);
    expect(mockUseResource).toHaveBeenCalledWith('/api/purchases', { month: '2026-12' }, false, 60_000);
    expect(mockUseResource).toHaveBeenCalledWith('/api/users/me/statistics', undefined, false, 60_000);
    expect(mockUseResource).toHaveBeenCalledWith('/api/coupons', undefined, false, 60_000);
    expect(cell(2).props.accessibilityLabel).toContain('불러오는 중');
    expect(texts().join('')).not.toContain('0mg');
    loadingMonthly = false;
    await act(() => cell(2).props.onPress());
    expect(texts()).toEqual(expect.arrayContaining(['2일 기록 · 하루 평균', '210', '오후 3시', '내 기준 300mg을 넘은 날이 1일 있었어요']));
    expect(cell(2).findAllByType(Text).map(text => textOf(text.props.children))).toEqual(['2', '420']);
    // 함량을 모르는 기록만 있는 날은 숫자를 칠하지 않습니다.
    expect(cell(3).findAllByType(Text).map(text => textOf(text.props.children))).toEqual(['3']);
    await act(() => cell(2).props.onPress());
    expect(texts()).toEqual(expect.arrayContaining(['2잔 · 420mg', '아메리카노', '185.8mg', '234.2mg']));
    await act(() => cell(3).props.onPress());
    expect(texts()).toEqual(expect.arrayContaining(['1잔 · 함량 미확인', '편의점 커피', '미확인']));
    await act(() => pressable(props => props.accessibilityLabel === '12월 카페인 리포트 보기').props.onPress());
    expect(navigate).toHaveBeenLastCalledWith('CaffeineCoach', { view: 'report', month: '2026-12' });
    // 같은 달 재조회가 실패하면 이전 응답의 평균과 날짜별 수치는 최신값이 아니다.
    failMonthly = true;
    await act(() => cell(2).props.onPress());
    expect(texts()).toContain('서비스 서버에 연결할 수 없습니다.');
    expect(texts()).not.toContain('210');
    expect(texts()).not.toContain('2잔 · 420mg');
    expect(tree!.root.findAllByProps({ testID: 'calendar-day-2' })).toHaveLength(0);
    await act(() => pressable(props => textOf(props.children) === '다시 불러오기' || props.accessibilityLabel === '다시 불러오기').props.onPress());
    expect(reload).toHaveBeenCalledTimes(1);
    failMonthly = false;
    await act(() => pressable(props => props.accessibilityLabel === '구매').props.onPress());
    await act(() => pressable(props => props.accessibilityLabel === '카페인').props.onPress());
    expect(texts()).toContain('210');
    expect(texts()).not.toContain('서비스 서버에 연결할 수 없습니다.');
    failMonthly = true;
    cached = false;
    await act(() => pressable(props => props.testID === 'calendar-next-month').props.onPress());
    expect(texts()).toContain('서비스 서버에 연결할 수 없습니다.');
  } finally {
    env.useMockApi = originalMockMode;
    jest.useRealTimers();
    useSessionStore.setState({ user: null, accessToken: null, refreshToken: null });
    await act(() => tree?.unmount());
  }
});

describe('record screen logout', () => {
  const session = {
    accessToken: 'record-service-access',
    refreshToken: 'record-service-refresh',
    user: { id: 7, nickname: '기록회원', profileImageUrl: null },
  };
  const previousFetch = globalThis.fetch;
  let tree: Renderer.ReactTestRenderer | undefined;
  let navigate: jest.Mock;
  async function render(tab?: 'purchase' | 'caffeine') {
    navigate = jest.fn();
    mockUseResource.mockImplementation(() => ({ data: undefined, reload: jest.fn() }));
    await act(async () => {
      tree = Renderer.create(
        <CalendarScreen
          navigation={{ navigate } as never}
          route={{ params: tab ? { tab } : undefined } as never}
        />,
      );
    });
  }
  const button = (label: string) =>
    tree!.root.findAll(
      node => node.props.label === label && typeof node.props.onPress === 'function',
    )[0];
  beforeEach(() => {
    useAuthStore.getState().logout();
    useConfigStore.setState({ backendUrl: '', hydrated: true });
    globalThis.fetch = jest.fn(
      async () =>
        ({
          ok: true,
          json: async () => ({ success: true, data: null, message: null }),
        } as Response),
    );
  });
  afterEach(async () => {
    await act(async () => {
      tree?.unmount();
    });
    tree = undefined;
    useAuthStore.getState().logout();
    globalThis.fetch = previousFetch;
    jest.restoreAllMocks();
  });

  test.each(['purchase', 'caffeine'] as const)(
    '%s tab logs out through the shared flow and revokes the refresh token',
    async tab => {
      useAuthStore.getState().setSession(session);
      const alert = jest.spyOn(Alert, 'alert');
      await render(tab);
      await act(() => button('기록회원 · 로그아웃').props.onPress());
      expect(alert).toHaveBeenCalledTimes(1);
      expect(alert.mock.calls[0][0]).toBe('로그아웃');
      const confirm = alert.mock.calls[0][2]!.find(item => item.text === '로그아웃');
      await act(async () => {
        await confirm!.onPress!();
      });
      expect(globalThis.fetch).toHaveBeenCalledTimes(1);
      const [url, init] = jest.mocked(globalThis.fetch).mock.calls[0];
      expect(url).toBe(API_BASE_URL + '/api/auth/logout');
      expect(JSON.parse(String(init?.body))).toEqual({
        refreshToken: session.refreshToken,
      });
      expect(new Headers(init?.headers).get('Authorization')).toBeNull();
      expect(useAuthStore.getState().accessToken).toBeNull();
      expect(useSessionStore.getState().refreshToken).toBeNull();
      expect(JSON.stringify(tree!.toJSON())).toContain('로그아웃했습니다.');
      await act(() => button('카카오 계정으로 로그인').props.onPress());
      expect(navigate).toHaveBeenCalledWith('Login', undefined, { pop: true });
    },
  );

  test('cancelling the confirmation keeps the session and sends nothing', async () => {
    useAuthStore.getState().setSession(session);
    const alert = jest.spyOn(Alert, 'alert');
    await render();
    await act(() => button('기록회원 · 로그아웃').props.onPress());
    // 확인 창이 떠 있는 동안 다시 눌러도 창은 하나만 뜬다.
    await act(() => button('기록회원 · 로그아웃').props.onPress());
    expect(alert).toHaveBeenCalledTimes(1);
    const cancel = alert.mock.calls[0][2]!.find(item => item.text === '취소');
    await act(async () => {
      cancel!.onPress!();
    });
    expect(globalThis.fetch).not.toHaveBeenCalled();
    expect(useAuthStore.getState().accessToken).toBe(session.accessToken);
    expect(button('기록회원 · 로그아웃')).toBeDefined();
  });

  test('ending a mock preview from the record screen sends no service logout', async () => {
    useAuthStore.getState().setSession({
      ...session,
      accessToken: 'mock-access-token',
      refreshToken: 'mock-refresh-token',
    });
    const alert = jest.spyOn(Alert, 'alert');
    await render();
    await act(() => button('미리보기 종료').props.onPress());
    const confirm = alert.mock.calls[0][2]!.find(item => item.text === '종료');
    await act(async () => {
      await confirm!.onPress!();
    });
    expect(globalThis.fetch).not.toHaveBeenCalled();
    expect(useAuthStore.getState().accessToken).toBeNull();
  });
});
