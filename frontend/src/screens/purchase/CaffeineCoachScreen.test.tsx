import React from 'react';
import { BUSY_DELAY_MS } from '../../components/common/useDelayedBusy';
import Renderer, { act } from 'react-test-renderer';
import { KeyboardAvoidingView, Text, TextInput } from 'react-native';
import { coachAnswer, coachReport } from '../../api/mocks/caffeineCoach';
import CaffeineCoachScreen, { coachMessageTime } from './CaffeineCoachScreen';

const mockEnv = { useMockApi: true };
// 모듈을 불러올 때는 mockEnv가 아직 없으므로, 화면이 읽는 순간에 값을 넘긴다.
jest.mock('../../utils/env', () => ({ get env() { return mockEnv; } }));
jest.mock('react-native-safe-area-context', () => ({
  SafeAreaView: require('react-native').View,
}));
// 실제 서버 모드: 화면이 읽는 경로별 응답과 보내기·저장 호출을 바꿔 끼운다.
const mockResources: Record<string, unknown> = {};
let mockMonthlyFailure: number | null = null;
const mockReload = jest.fn();
jest.mock('../../app/api', () => ({
  useResource: (path: string) => ({
    data: mockResources[path], loading: false, errorStatus: null, reload: mockReload,
    error: mockResources[path] === undefined ? '설정을 불러오지 못했어요.' : null,
    ...(path === '/api/caffeine/monthly' && mockMonthlyFailure && { error: '갱신 실패', errorStatus: mockMonthlyFailure }),
  }),
}));
const mockSend = jest.fn();
const mockUpdate = jest.fn();
jest.mock('../../api/caffeineCoach', () => ({
  ...jest.requireActual('../../api/caffeineCoach'),
  sendCoachChat: (...args: unknown[]) => mockSend(...args),
  updateCoachSettings: (...args: unknown[]) => mockUpdate(...args),
}));
const mockSaveIntakes = jest.fn();
jest.mock('../../api/caffeine', () => ({
  ...jest.requireActual('../../api/caffeine'),
  saveIntakes: (...args: unknown[]) => mockSaveIntakes(...args),
}));
jest.mock('../../app/native', () => ({
  native: { ...jest.requireActual('../../app/native').native, randomHex: async () => 'coach-save-key' },
}));
const liveSettings = {
  dailyLimitMg: 400, remainingAlert: true, lateAlert: true, lateAlertTime: '17:00', logHelper: false,
  weeklyReport: true, quietStart: '22:00', quietEnd: '08:00', maxAlertsPerDay: 3,
};

type Node = Renderer.ReactTestInstance;
const textOf = (node: Node): string => node.children.map(child => (typeof child === 'string' ? child : textOf(child))).join('');
const texts = (tree: Renderer.ReactTestRenderer) => tree.root.findAllByType(Text).map(textOf);
const byLabel = (tree: Renderer.ReactTestRenderer, label: string) =>
  tree.root.findAll(node => node.props.accessibilityLabel === label && typeof node.type !== 'string')[0];
const pressable = (tree: Renderer.ReactTestRenderer, label: string) =>
  tree.root.findAll(node => typeof node.props.onPress === 'function' && (node.props.accessibilityLabel === label || textOf(node) === label))[0];

function render(view: 'report' | 'chat' | 'notifications' | 'settings') {
  const navigation = { navigate: jest.fn(), push: jest.fn(), goBack: jest.fn(), canGoBack: jest.fn(() => true) };
  let tree!: Renderer.ReactTestRenderer;
  act(() => {
    tree = Renderer.create(<CaffeineCoachScreen navigation={navigation as never} route={{ key: 'coach', name: 'CaffeineCoach', params: { view } } as never} />);
  });
  return { tree, navigation };
}

afterEach(() => {
  mockEnv.useMockApi = true;
  for (const key of Object.keys(mockResources)) delete mockResources[key];
  mockSend.mockReset();
  mockUpdate.mockReset();
  mockMonthlyFailure = null;
  mockReload.mockReset();
  mockSaveIntakes.mockReset();
});

test('리포트는 기준을 넘은 날을 세고 오늘 막대와 시연 안내를 보여 준다', () => {
  const { tree, navigation } = render('report');
  const shown = texts(tree);
  expect(shown).toContain('하루 평균 · 기록한 22일');
  expect(shown).toContain(String(coachReport.amounts.filter(value => value > 400).length));
  expect(shown).toContain('400mg');
  expect(shown).toContain('시연용 섭취 기록과 코치 분석이에요.');
  expect(byLabel(tree, '11월 일별 카페인 섭취량. 400mg 기준선.')).toBeTruthy();
  act(() => pressable(tree, '코치에게 물어보기').props.onPress());
  expect(navigation.push).toHaveBeenLastCalledWith('CaffeineCoach', { view: 'chat' });
  act(() => tree.unmount());
});

test('코치 대화는 여유량으로 R·L을 비교하고 질문에 시연 답을 단다', () => {
  const { tree, navigation } = render('chat');
  const shown = texts(tree);
  expect(shown).toContain('오늘 225mg');
  expect(shown).toContain('여유 175mg');
  expect(shown).toContain('150 → 375mg');
  expect(shown).toContain('200 → 425mg');
  expect(shown).toContain('시연 대화 · 오늘 14:52');
  act(() => tree.root.findByType(TextInput).props.onChangeText('리포트 보여줘'));
  act(() => pressable(tree, '보내기').props.onPress());
  expect(texts(tree)).toContain(coachAnswer('리포트 보여줘'));
  act(() => pressable(tree, '카페인 코치 설정').props.onPress());
  expect(navigation.push).toHaveBeenLastCalledWith('CaffeineCoach', { view: 'settings' });
  act(() => pressable(tree, '근처 디카페인 카페').props.onPress());
  expect(navigation.navigate).toHaveBeenLastCalledWith('Recommend');
  act(() => tree.unmount());
});

test('알림 미리보기의 버튼은 시연 결과만 보여 주고 이전 화면으로 돌아갈 수 있다', () => {
  const { tree, navigation } = render('notifications');
  expect(texts(tree)).toContain('알림 미리보기 · 시연');
  act(() => pressable(tree, '마셨어요').props.onPress());
  expect(texts(tree)).toContain('시연 기록을 남겼어요');
  act(() => pressable(tree, '이전 화면').props.onPress());
  expect(navigation.goBack).toHaveBeenCalled();
  act(() => tree.unmount());
});

test('코치 설정의 하루 기준은 200~400mg 안에서 25mg 단위로만 바뀐다', () => {
  const { tree } = render('settings');
  const slider = () => byLabel(tree, '내 하루 기준');
  expect(slider().props.accessibilityValue).toMatchObject({ min: 200, max: 400, now: 400 });
  act(() => slider().props.onAccessibilityAction({ nativeEvent: { actionName: 'increment' } }));
  expect(slider().props.accessibilityValue.now).toBe(400);
  act(() => slider().props.onAccessibilityAction({ nativeEvent: { actionName: 'decrement' } }));
  expect(slider().props.accessibilityValue.now).toBe(375);
  act(() => slider().props.onLayout({ nativeEvent: { layout: { width: 314, height: 28, x: 0, y: 0 } } }));
  act(() => slider().props.onResponderGrant({ nativeEvent: { locationX: 160 } }));
  expect(slider().props.accessibilityValue.now).toBe(300);
  act(() => slider().props.onResponderMove({ nativeEvent: { locationX: -40 } }));
  expect(slider().props.accessibilityValue.now).toBe(200);
  const weekly = () => tree.root.findAll(node => node.props.accessibilityRole === 'switch' && node.props.accessibilityLabel === '주간 리포트')[0];
  expect(weekly().props.accessibilityState).toEqual({ checked: true, disabled: false });
  act(() => weekly().props.onPress());
  expect(weekly().props.accessibilityState).toEqual({ checked: false, disabled: false });
  expect(texts(tree)).toContain('시연용 설정이며 실제 알림을 보내지 않아요.');
  act(() => tree.unmount());
});

test('실제 서버 모드의 알림 미리보기는 앱 안 알림 목록으로 안내한다', () => {
  mockEnv.useMockApi = false;
  const { tree, navigation } = render('notifications');
  expect(texts(tree)).toContain('코치 알림은 앱 안 알림 목록에서 볼 수 있어요.');
  act(() => pressable(tree, '알림 목록 보기').props.onPress());
  expect(navigation.navigate).toHaveBeenLastCalledWith('Notification');
  act(() => tree.unmount());
});

test.each([503, 403])('월간 리포트 갱신 실패(%i) 때 일시 장애에만 직전 기록을 보여 준다', status => {
  mockEnv.useMockApi = false;
  mockResources['/api/caffeine/monthly'] = {
    limitMg: 300, stats: { recordedDays: 20, averageMg: 198, overLimitDays: 3, dailyMg: [] }, analysis: [],
  };
  mockMonthlyFailure = status;
  const { tree } = render('report');
  if (status === 503) {
    expect(texts(tree)).toContain('198');
    expect(texts(tree)).toContain('리포트를 갱신하지 못해 마지막으로 확인한 기록을 보여 드려요.');
    expect(pressable(tree, '리포트 공유')).toBeDefined();
  } else {
    expect(texts(tree)).not.toContain('198');
    expect(pressable(tree, '리포트 공유')).toBeUndefined();
  }
  act(() => pressable(tree, '다시 불러오기').props.onPress());
  expect(mockReload).toHaveBeenCalledTimes(1);
  act(() => tree.unmount());
});

test('실제 서버 모드의 리포트는 서버 월간 값으로 평균·초과일·막대·기준선·코치 분석을 보여 준다', () => {
  mockEnv.useMockApi = false;
  const dailyMg = Array.from({ length: 30 }, (_, i) => ({ date: `2026-11-${String(i + 1).padStart(2, '0')}`, mg: [1, 8, 22].includes(i) ? 420 : i % 3 ? 150 : 0 }));
  mockResources['/api/caffeine/monthly'] = {
    month: '2026-11', limitMg: 300, days: [],
    stats: { recordedDays: 20, averageMg: 198, overLimitDays: 3, unknownCount: 1, peakHour: 15, overDays: [], dailyMg },
    analysis: [
      { kind: 'OVER', title: '기준을 넘은 3일이 모두 월요일이에요', note: '2일 420mg · 9일 420mg · 23일 420mg' },
      { kind: 'TIP', title: '월요일엔 두 번째 잔부터 디카페인을 추천할게요', note: '' },
    ],
  };
  const navigation = { navigate: jest.fn(), push: jest.fn(), goBack: jest.fn(), canGoBack: jest.fn(() => true) };
  let tree!: Renderer.ReactTestRenderer;
  act(() => {
    tree = Renderer.create(<CaffeineCoachScreen navigation={navigation as never}
      route={{ key: 'coach', name: 'CaffeineCoach', params: { view: 'report', month: '2026-11' } } as never} />);
  });
  const shown = texts(tree);
  expect(shown).toEqual(expect.arrayContaining([
    '11월 카페인 리포트', '하루 평균 · 기록한 20일', '198', '3', '300mg',
    '기준을 넘은 3일이 모두 월요일이에요', '2일 420mg · 9일 420mg · 23일 420mg', '월요일엔 두 번째 잔부터 디카페인을 추천할게요',
    '분석 숫자와 문장은 서버가 내 기록으로 계산해요. 기준은 내 하루 기준 300mg이에요.',
  ]));
  expect(shown).not.toContain('시연용 섭취 기록과 코치 분석이에요.');
  expect(byLabel(tree, '11월 카페인 리포트 일별 카페인 섭취량. 300mg 기준선.')).toBeTruthy();
  act(() => pressable(tree, '코치에게 물어보기').props.onPress());
  expect(navigation.push).toHaveBeenLastCalledWith('CaffeineCoach', { view: 'chat' });
  act(() => tree.unmount());
});

test('실제 서버 모드의 리포트를 불러오지 못하면 다시 불러오기를 보여 준다', () => {
  mockEnv.useMockApi = false;
  const { tree } = render('report');
  expect(texts(tree)).toContain('설정을 불러오지 못했어요.');
  act(() => pressable(tree, '다시 불러오기').props.onPress());
  expect(mockReload).toHaveBeenCalled();
  act(() => tree.unmount());
});

test('실제 서버 모드의 대화는 서버 합계와 답, 제외 사유를 보여 주고 실패하면 질문을 되돌린다', async () => {
  mockEnv.useMockApi = false;
  const today = { date: '2026-12-11', todayMg: 250, limitMg: 300, remainingMg: 50, overMg: 0, remainingText: '50mg', unknownCount: 1 };
  mockResources['/api/caffeine/coach/advice'] = { ...today, advice: '오늘 250mg 마셨어요. 기준 300mg까지 50mg 남았어요.' };
  mockResources['/api/caffeine/coach/messages'] = [{ id: '1', role: 'USER', content: '어제 질문', createdAt: '2026-12-10T01:00:00.000Z' }];
  const { tree, navigation } = render('chat');
  expect(texts(tree)).toEqual(expect.arrayContaining(['오늘 250mg', '여유 50mg', '어제 질문', '2026.12.10 · 10:00', '오늘 250mg 마셨어요. 기준 300mg까지 50mg 남았어요.']));
  expect(texts(tree)).not.toContain('여유 175mg');

  mockSend.mockResolvedValueOnce({
    intent: 'CAN_DRINK_MORE', reply: '오늘 250mg, 남은 양은 50mg이에요.', model: null, today,
    menus: {
      recommended: [{ priceId: '11', cafeId: '1', cafeName: '행신역 카페', name: '녹차', size: '기본', temperature: 'ICE', price: 2500,
        caffeineMg: 30.6, isDemo: true }],
      excluded: [{ priceId: '12', cafeId: '2', cafeName: '행신 카페', name: '아메리카노', size: 'Large', temperature: 'ICE', price: 2000,
        caffeineMg: 185.9, isDemo: true, reason: '행신 카페의 아메리카노 Large(185.9mg)은 남은 50mg을 넘어서 뺐어요.' }],
      notice: null,
    },
    recommendationConditions: { tastes: ['DECAF'] },
  });
  await act(async () => { pressable(tree, '한 잔 더 마셔도 돼?').props.onPress(); });
  // 지도에서 보고 있던 위치(기본값: 행신)를 함께 보내 근처 메뉴를 고르게 한다.
  const { center } = jest.requireActual('../map/exploreSession').useExploreSession.getState();
  expect(mockSend).toHaveBeenLastCalledWith('한 잔 더 마셔도 돼?', { lat: center.latitude, lng: center.longitude });
  expect(texts(tree)).toEqual(expect.arrayContaining(['오늘 250mg, 남은 양은 50mg이에요.', '행신 카페의 아메리카노 Large(185.9mg)은 남은 50mg을 넘어서 뺐어요.', '행신 카페', '185.9mg']));
  // 오늘 250mg + 30.6mg을 부동소수 오차 없이 보여 준다
  expect(texts(tree)).toContain('30.6 → 280.6mg');
  expect(mockReload).toHaveBeenCalled();
  act(() => pressable(tree, '근처 디카페인 카페').props.onPress());
  // 서버가 준 DECAF 조건을 추천 화면의 '디카페인' 선택으로 넘긴다.
  expect(navigation.navigate).toHaveBeenLastCalledWith('Recommend', { tastes: ['디카페인'] });

  mockSend.mockRejectedValueOnce(new Error('잠시 후 다시 시도해 주세요.'));
  act(() => tree.root.findByType(TextInput).props.onChangeText('이번 주 어땠어?'));
  await act(async () => { pressable(tree, '보내기').props.onPress(); });
  expect(texts(tree)).toContain('잠시 후 다시 시도해 주세요.');
  expect(tree.root.findByType(TextInput).props.value).toBe('이번 주 어땠어?');
  act(() => tree.unmount());
});

test('실제 서버 모드의 상단 계기는 본문과 같이 0.1mg 미만 잔여량을 보여 준다', () => {
  mockEnv.useMockApi = false;
  mockResources['/api/caffeine/coach/advice'] = { date: '2026-12-11', todayMg: 400, limitMg: 400, remainingMg: 0, overMg: 0,
    remainingText: '0.1mg 미만', unknownCount: 0, advice: '오늘 400mg 마셨어요. 기준 400mg까지 0.1mg 미만 남았어요.' };
  mockResources['/api/caffeine/coach/messages'] = [];
  const { tree } = render('chat');
  expect(texts(tree)).toEqual(expect.arrayContaining(['여유 0.1mg 미만', '오늘 400mg 마셨어요. 기준 400mg까지 0.1mg 미만 남았어요.']));
  expect(texts(tree)).not.toContain('여유 0mg');
  act(() => tree.unmount());
});

test('실제 서버 모드의 설정은 200/300/400만 고르고 저장 실패 시 되돌린다', async () => {
  mockEnv.useMockApi = false;
  mockResources['/api/caffeine/coach/settings'] = liveSettings;
  const { tree } = render('settings');
  const radio = (label: string) => tree.root.findAll(node => node.props.accessibilityRole === 'radio' && node.props.accessibilityLabel === label)[0];
  const options = tree.root.findAll(node => node.props.accessibilityRole === 'radio').map(node => node.props.accessibilityLabel);
  expect([...new Set(options)]).toEqual(['200mg', '300mg', '400mg']);
  expect(radio('400mg').props.accessibilityState).toMatchObject({ checked: true });
  expect(texts(tree)).toEqual(expect.arrayContaining(['밤 10시 ~ 아침 8시', '오후 5시 이후 카페인 음료를 기록하면', '알림은 하루 최대 3번까지만 보내요']));
  // 스케줄 실행이 필요한 두 알림은 준비 중이라고 알린다.
  expect(texts(tree).filter(text => text.endsWith(' · 아직 준비 중이에요'))).toHaveLength(2);

  mockUpdate.mockResolvedValueOnce({ ...liveSettings, dailyLimitMg: 300 });
  await act(async () => { radio('300mg').props.onPress(); });
  expect(mockUpdate).toHaveBeenLastCalledWith({ dailyLimitMg: 300 });
  expect(radio('300mg').props.accessibilityState).toMatchObject({ checked: true });

  mockUpdate.mockRejectedValueOnce(new Error('설정을 저장하지 못했어요.'));
  await act(async () => { pressable(tree, '기록 도우미').props.onPress(); });
  expect(mockUpdate).toHaveBeenLastCalledWith({ logHelper: true });
  const helper = tree.root.findAll(node => node.props.accessibilityRole === 'switch' && node.props.accessibilityLabel === '기록 도우미')[0];
  expect(helper.props.accessibilityState).toEqual({ checked: false, disabled: false });
  expect(texts(tree)).toContain('설정을 저장하지 못했어요.');

  mockUpdate.mockResolvedValueOnce({ ...liveSettings, dailyLimitMg: 300, quietStart: '00:00', quietEnd: '00:00' });
  await act(async () => { pressable(tree, '방해 금지 시간').props.onPress(); });
  expect(mockUpdate).toHaveBeenLastCalledWith({ quietStart: '00:00', quietEnd: '00:00' });
  expect(texts(tree)).toContain('꺼짐');
  act(() => tree.unmount());
});

test('실제 서버 모드의 설정을 불러오지 못하면 다시 불러오기를 보여 준다', () => {
  mockEnv.useMockApi = false;
  const { tree } = render('settings');
  expect(texts(tree)).toContain('설정을 불러오지 못했어요.');
  act(() => pressable(tree, '다시 불러오기').props.onPress());
  expect(mockReload).toHaveBeenCalled();
  act(() => tree.unmount());
});

test('실제 서버 모드의 대화: 서버 질문 칩, 되묻기 칩, 기록·기준 확인 버튼, 기다리는 동안 안내', async () => {
  mockEnv.useMockApi = false;
  const today = { date: '2026-12-11', todayMg: 150, limitMg: 400, remainingMg: 250, overMg: 0, remainingText: '250mg', unknownCount: 0 };
  mockResources['/api/caffeine/coach/advice'] = { ...today, advice: '오늘 150mg 마셨어요.' };
  mockResources['/api/caffeine/coach/messages'] = [];
  const { tree, navigation } = render('chat');
  const empty = { recommended: [], excluded: [], notice: null };
  const base = { model: null, today, menus: empty, recommendationConditions: null };

  // 기다리는 동안 안내 문구
  let resolve!: (value: unknown) => void;
  mockSend.mockReturnValueOnce(new Promise(done => { resolve = done; }));
  await act(async () => { pressable(tree, '한 잔 더 마셔도 돼?').props.onPress(); });
  expect(texts(tree)).not.toContain('코치가 확인하고 있어요…');
  // 재연결 시 같은 문답이 이력에도 담겨 도착할 수 있다.
  mockResources['/api/caffeine/coach/messages'] = [
    { id: '7', role: 'USER', content: '한 잔 더 마셔도 돼?' },
    { id: '8', role: 'COACH', content: '매장이나 사이즈에 따라 카페인이 달라요.' },
  ];
  await act(async () => {
    resolve({
      ...base, intent: 'CHECK_MENU', intents: ['CHECK_MENU'], reply: '매장이나 사이즈에 따라 카페인이 달라요.',
      actions: [{ type: 'CLARIFY', question: '골라 주세요.', options: [
        { label: '행신 카페 바닐라라떼 Large 마셔도 돼?', message: '행신 카페 바닐라라떼 Large 마셔도 돼?' },
      ] }],
      suggestions: ['지금 마시면 잠에 영향 있어?', '근처 디카페인 카페', '이번 주 어땠어?'],
    });
  });
  expect(texts(tree).filter(text => text === '매장이나 사이즈에 따라 카페인이 달라요.')).toHaveLength(1);
  // 고정 칩 대신 서버가 고른 칩을 보여 주고, '근처 디카페인 카페'는 추천 화면을 엽니다.
  expect(texts(tree)).toEqual(expect.arrayContaining(['지금 마시면 잠에 영향 있어?', '이번 주 어땠어?']));
  expect(texts(tree)).not.toContain('오늘 기록 보기');
  act(() => pressable(tree, '근처 디카페인 카페').props.onPress());
  expect(navigation.navigate).toHaveBeenLastCalledWith('Recommend', { tastes: ['디카페인'] });

  // 되묻기 칩은 칩 문장을 그대로 질문으로 보냅니다.
  mockSend.mockResolvedValueOnce({
    ...base, intent: 'LOG_INTAKE', intents: ['LOG_INTAKE'], reply: '카페라떼 Regular 2잔 기록을 준비했어요.',
    actions: [{ type: 'CONFIRM_INTAKE', preview: {
      source: 'naturalLanguage', menuName: '카페라떼', quantity: 2, consumedAt: '2026-12-11T04:30:00.000Z',
      menuId: '21', size: 'Regular', caffeineMg: 75, totalCaffeineMg: 150,
    } }],
    suggestions: [],
  });
  await act(async () => { pressable(tree, '행신 카페 바닐라라떼 Large 마셔도 돼?').props.onPress(); });
  expect(mockSend).toHaveBeenLastCalledWith('행신 카페 바닐라라떼 Large 마셔도 돼?', expect.any(Object));
  expect(texts(tree)).toEqual(expect.arrayContaining(['카페라떼 레귤러 2잔', '오후 1:30 · 카페인 150mg']));

  // 기록 확인 → 기존 저장 API. 실패하면 같은 저장 키로 다시 시도합니다.
  mockSaveIntakes.mockRejectedValueOnce(new Error('잠시 후 다시 시도해 주세요.'));
  await act(async () => { pressable(tree, '기록하기').props.onPress(); });
  expect(texts(tree)).toContain('잠시 후 다시 시도해 주세요.');
  mockSaveIntakes.mockResolvedValueOnce([]);
  await act(async () => { pressable(tree, '기록하기').props.onPress(); });
  expect(mockSaveIntakes).toHaveBeenCalledTimes(2);
  for (const call of mockSaveIntakes.mock.calls) {
    expect(call).toEqual(['coach-save-key', [{
      source: 'naturalLanguage', menuName: '카페라떼', quantity: 2, consumedAt: '2026-12-11T04:30:00.000Z', menuId: '21',
    }]]);
  }
  expect(texts(tree)).toContain('기록했어요');

  // 기준 변경 확인 → 기존 설정 API
  mockSend.mockResolvedValueOnce({
    ...base, intent: 'CHANGE_SETTING', intents: ['CHANGE_SETTING'], reply: '하루 기준을 400mg에서 300mg으로 바꿀까요?',
    actions: [{ type: 'CONFIRM_SETTING', change: { dailyLimitMg: 300 } }], suggestions: [],
  });
  act(() => tree.root.findByType(TextInput).props.onChangeText('기준 300으로 바꿔줘'));
  await act(async () => { pressable(tree, '보내기').props.onPress(); });
  mockUpdate.mockResolvedValueOnce({ ...liveSettings, dailyLimitMg: 300 });
  await act(async () => { pressable(tree, '기준 바꾸기').props.onPress(); });
  expect(mockUpdate).toHaveBeenLastCalledWith({ dailyLimitMg: 300 });
  expect(texts(tree)).toContain('바꿨어요');
  act(() => tree.unmount());
});

test('응답 전에도 리포트 판과 설정 카드가 있고 미확정 수치로 공유하거나 설정을 변경할 수 없다', () => {
  mockEnv.useMockApi = false;
  mockResources['/api/caffeine/monthly'] = null;
  mockResources['/api/caffeine/coach/settings'] = null;
  const { tree: report } = render('report');
  expect(texts(report)).toContain('하루 평균 · 기록한 —일');
  expect(texts(report)).not.toContain('0');
  expect(pressable(report, '리포트 공유')).toBeUndefined();
  act(() => report.unmount());
  const { tree: settings } = render('settings');
  expect(texts(settings)).toContain('내 하루 기준');
  expect(texts(settings)).toContain('—');
  for (const label of ['200mg', '300mg', '400mg']) {
    const choice = pressable(settings, label);
    expect(choice.props.accessibilityState).toMatchObject({ disabled: true, checked: false });
    expect(choice.props.disabled).toBe(true);
  }
  act(() => settings.unmount());
});


test('이전 대화만 불러오지 못했을 때는 해당 대화를 다시 불러올 수 있다', () => {
  mockEnv.useMockApi = false;
  mockResources['/api/caffeine/coach/advice'] = { todayMg: 150, limitMg: 400, remainingText: '250mg', advice: '오늘 안내' };
  const { tree } = render('chat');
  expect(texts(tree)).toEqual(expect.arrayContaining(['오늘 안내', '이전 대화를 불러오지 못했어요.']));
  act(() => pressable(tree, '이전 대화 다시 불러오기').props.onPress());
  expect(mockReload).toHaveBeenCalledTimes(1);
  act(() => tree.unmount());
});

test('계산 안내는 대화 위에, 전송 버튼은 입력창과 함께 키보드 위에 둔다', () => {
  mockEnv.useMockApi = false;
  mockResources['/api/caffeine/coach/messages'] = [{ id: '1', role: 'USER', content: '기존 질문' }];
  const { tree } = render('chat');
  const rendered = texts(tree);
  const help = rendered.findIndex(value => value.startsWith('숫자는 서버가'));
  expect(help).toBeGreaterThanOrEqual(0);
  expect(help).toBeLessThan(rendered.indexOf('기존 질문'));
  const keyboard = tree.root.findByType(KeyboardAvoidingView);
  const input = () => keyboard.findByType(TextInput).props;
  expect(input().submitBehavior).toBe('submit');
  expect(input().returnKeyType).toBe('send');
  expect(keyboard.findAllByProps({ accessibilityLabel: '보내기' }).length).toBeGreaterThan(0);
  act(() => tree.unmount());
});

test('연타해도 한 번만 보내며 답변 실패가 다음 글을 지우지 않는다', async () => {
  jest.useFakeTimers();
  mockEnv.useMockApi = false;
  mockResources['/api/caffeine/coach/messages'] = [];
  const { tree } = render('chat');
  const input = () => tree.root.findByType(TextInput).props;
  try {
    let reject!: (error: Error) => void;
    mockSend.mockClear().mockReturnValueOnce(new Promise((_, fail) => { reject = fail; }));
    act(() => { input().onFocus(); input().onChangeText('첫 질문'); });
    act(() => {
      input().onSubmitEditing();
      pressable(tree, '보내기').props.onPress();
    });
    expect(mockSend).toHaveBeenCalledTimes(1);
    act(() => { jest.advanceTimersByTime(BUSY_DELAY_MS); });
    expect(texts(tree)).toContain('코치가 확인하고 있어요…');
    act(() => input().onChangeText('다음 글 초안'));
    await act(async () => reject(new Error('연결 오류')));
    expect(input().value).toBe('다음 글 초안');
    expect(texts(tree)).toContain('다시 보내기 · 첫 질문');
  } finally {
    act(() => tree.unmount());
    jest.useRealTimers();
  }
});


test('코치 시각 표시는 한국 자정을 구분하고 유효한 날짜가 없으면 비운다', () => {
  expect(coachMessageTime('2026-12-14T14:59:59.000Z')).toBe('2026.12.14 · 23:59');
  expect(coachMessageTime(Date.parse('2026-12-14T15:00:01.000Z'))).toBe('2026.12.15 · 00:00');
  expect(coachMessageTime('')).toBe('');
});
