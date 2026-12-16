import React from 'react';
import Renderer, { act } from 'react-test-renderer';
import { Keyboard, Text, TextInput, View, type KeyboardEventName } from 'react-native';
import { Screen, TabBar } from '../src/app/ui';
import { KeyboardScrollView } from '../src/components/common/KeyboardScrollView';

const mockReveal = jest.fn();
const mockMeasure = jest.fn((done: (x: number, y: number, w: number, h: number) => void) => done(0, 72, 390, 400));
jest.mock('react-native', () => {
  const actual = jest.requireActual('react-native');
  const react = require('react');
  const result = Object.create(actual);
  Object.defineProperty(result, 'ScrollView', { value: react.forwardRef((props: object, ref: React.Ref<unknown>) => {
    react.useImperativeHandle(ref, () => ({
      getNativeScrollRef: () => ({ measureInWindow: mockMeasure }),
      scrollResponderScrollNativeHandleToKeyboard: mockReveal,
    }));
    return react.createElement(actual.View, props);
  }) });
  return result;
});

const events = new Map<string, Set<() => void>>();
let tree: Renderer.ReactTestRenderer;
let focused = true;
const navigation = { navigate: jest.fn(), goBack: jest.fn(), isFocused: () => focused };
const emit = (event: KeyboardEventName) => act(() => events.get(event)?.forEach(fn => fn()));
beforeEach(() => {
  jest.useFakeTimers();
  events.clear(); focused = true; mockReveal.mockClear(); mockMeasure.mockClear();
  jest.spyOn(Keyboard, 'isVisible').mockReturnValue(false);
  jest.spyOn(Keyboard, 'addListener').mockImplementation((event, listener) => {
    const fn = listener as () => void;
    const handlers = events.get(event) ?? new Set(); handlers.add(fn); events.set(event, handlers);
    return { remove: () => { handlers.delete(fn); } };
  });
});
afterEach(() => {
  if (tree) act(() => tree.unmount());
  jest.restoreAllMocks(); jest.useRealTimers();
});

test('입력 시작 후 키보드가 열리면 머리글 높이를 보정해 입력칸을 올리고 다른 입력칸으로 바뀌어도 따라간다', () => {
  const first = {} as ReturnType<typeof TextInput.State.currentlyFocusedInput>;
  const second = {} as ReturnType<typeof TextInput.State.currentlyFocusedInput>;
  const input = jest.spyOn(TextInput.State, 'currentlyFocusedInput').mockReturnValue(first);
  act(() => { tree = Renderer.create(<KeyboardScrollView navigation={navigation} keyboardOffset={20} testID="body"><TextInput /></KeyboardScrollView>); });
  const body = () => tree.root.findByType(View);
  act(() => body().props.onFocus({}));
  expect(mockReveal).not.toHaveBeenCalled();
  emit('keyboardDidShow'); act(() => jest.runOnlyPendingTimers());
  expect(mockReveal).toHaveBeenLastCalledWith(first, 92, true);
  input.mockReturnValue(second);
  act(() => { body().props.onFocus({}); jest.runOnlyPendingTimers(); });
  expect(mockReveal).toHaveBeenLastCalledWith(second, 92, true);
  mockReveal.mockClear(); focused = false;
  act(() => { body().props.onLayout({}); jest.runOnlyPendingTimers(); });
  expect(mockReveal).not.toHaveBeenCalled();
});

test('키보드를 닫으면 스크롤 보정을 중지하고 원래 onLayout 콜백과 외부 ref를 보존한다', () => {
  const ref = React.createRef<React.ComponentRef<typeof KeyboardScrollView>>();
  const layout = jest.fn();
  jest.spyOn(TextInput.State, 'currentlyFocusedInput').mockReturnValue({} as never);
  act(() => { tree = Renderer.create(<KeyboardScrollView ref={ref} navigation={navigation} onLayout={layout}><TextInput /></KeyboardScrollView>); });
  expect(ref.current).not.toBeNull();
  const body = tree.root.findByType(View);
  act(() => body.props.onFocus({})); emit('keyboardDidShow'); act(() => jest.runOnlyPendingTimers());
  emit('keyboardDidHide'); mockReveal.mockClear();
  act(() => { body.props.onLayout({ nativeEvent: { layout: { height: 700 } } }); jest.runOnlyPendingTimers(); });
  expect(layout).toHaveBeenCalled(); expect(mockReveal).not.toHaveBeenCalled();
});

test('추천 입력 중에는 탭과 추천 버튼을 숨기고 닫으면 기존 내용을 유지한 채 복구한다', () => {
  act(() => { tree = Renderer.create(<Screen navigation={navigation} tab="recommend" header={false} hideFooterOnKeyboard footer={<Text>추천 버튼</Text>}><TextInput value="콘센트 있고 조용한 곳" /></Screen>); });
  const texts = () => tree.root.findAllByType(Text).map(node => node.props.children);
  expect(tree.root.findAllByType(TabBar)).toHaveLength(1);
  expect(texts()).toContain('추천 버튼');
  emit('keyboardDidShow');
  expect(tree.root.findAllByType(TabBar)).toHaveLength(0);
  expect(texts()).not.toContain('추천 버튼');
  expect(tree.root.findByType(TextInput).props.value).toBe('콘센트 있고 조용한 곳');
  emit('keyboardDidHide');
  expect(tree.root.findAllByType(TabBar)).toHaveLength(1);
  expect(texts()).toContain('추천 버튼');
});

test('채팅 footer의 입력칸과 보내기 버튼은 키보드 표시 중에도 같은 위치에 유지한다', () => {
  act(() => { tree = Renderer.create(<Screen navigation={navigation} header={false} footer={<View testID="composer"><TextInput value="질문" /><Text>보내기</Text></View>}><Text>대화</Text></Screen>); });
  const input = tree.root.findByType(TextInput);
  emit('keyboardDidShow');
  expect(tree.root.findByType(TextInput)).toBe(input);
  expect(tree.root.findAllByProps({ testID: 'composer' }).length).toBeGreaterThan(0);
});
