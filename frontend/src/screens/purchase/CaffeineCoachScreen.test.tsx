import React from 'react';
import Renderer, { act } from 'react-test-renderer';
import { Text, TextInput } from 'react-native';
import { coachAnswer, coachReport } from '../../api/mocks/caffeineCoach';
import CaffeineCoachScreen from './CaffeineCoachScreen';

const mockEnv = { useMockApi: true };
// 모듈을 불러올 때는 mockEnv가 아직 없으므로, 화면이 읽는 순간에 값을 넘긴다.
jest.mock('../../utils/env', () => ({ get env() { return mockEnv; } }));
jest.mock('react-native-safe-area-context', () => ({
  SafeAreaView: require('react-native').View,
}));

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

afterEach(() => { mockEnv.useMockApi = true; });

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
  expect(weekly().props.accessibilityState).toEqual({ checked: true });
  act(() => weekly().props.onPress());
  expect(weekly().props.accessibilityState).toEqual({ checked: false });
  expect(texts(tree)).toContain('시연용 설정이며 실제 알림을 보내지 않아요.');
  act(() => tree.unmount());
});

test('실제 서버 모드에서는 코치 화면을 준비 중으로 둔다', () => {
  mockEnv.useMockApi = false;
  const { tree } = render('chat');
  expect(texts(tree)).toContain('카페인 코치는 준비 중이에요.');
  expect(texts(tree)).not.toContain('여유 175mg');
  act(() => tree.unmount());
});
