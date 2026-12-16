import React from 'react';
import Renderer, { act } from 'react-test-renderer';
import { Keyboard, Text, TextInput, View, type KeyboardEventName } from 'react-native';
import { Screen, TabBar } from '../src/app/ui';
import { KeyboardScrollView } from '../src/components/common/KeyboardScrollView';
import { KeyboardTextInput } from '../src/components/common/KeyboardTextInput';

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

test('여러 줄 입력으로 내용 높이만 늘어나도 기존 콜백을 호출하고 한 프레임에 한 번 보정한다', () => {
  const content = jest.fn();
  jest.spyOn(TextInput.State, 'currentlyFocusedInput').mockReturnValue({} as never);
  act(() => { tree = Renderer.create(<KeyboardScrollView navigation={navigation} onContentSizeChange={content}><TextInput multiline /></KeyboardScrollView>); });
  const body = tree.root.findByType(View);
  act(() => body.props.onFocus({})); emit('keyboardDidShow'); act(() => jest.runOnlyPendingTimers());
  mockReveal.mockClear(); mockMeasure.mockClear();
  act(() => {
    body.props.onContentSizeChange(390, 900);
    body.props.onContentSizeChange(390, 1100);
    jest.runOnlyPendingTimers();
  });
  expect(content.mock.calls).toEqual([[390, 900], [390, 1100]]);
  expect(mockMeasure).toHaveBeenCalledTimes(1);
  expect(mockReveal).toHaveBeenCalledTimes(1);
});

test('프레임 실행 전에 키보드를 닫으면 예약한 측정과 스크롤을 취소한다', () => {
  jest.spyOn(TextInput.State, 'currentlyFocusedInput').mockReturnValue({} as never);
  act(() => { tree = Renderer.create(<KeyboardScrollView navigation={navigation}><TextInput /></KeyboardScrollView>); });
  act(() => tree.root.findByType(View).props.onFocus({}));
  emit('keyboardDidShow'); emit('keyboardDidHide');
  act(() => jest.runOnlyPendingTimers());
  expect(mockMeasure).not.toHaveBeenCalled();
  expect(mockReveal).not.toHaveBeenCalled();
});

test.each([false, true])('측정 응답 전에 키보드를 닫으면 늦은 응답을 무시한다 (다시 열기: %s)', reopen => {
  let complete!: (x: number, y: number, w: number, h: number) => void;
  mockMeasure.mockImplementationOnce(done => { complete = done; });
  jest.spyOn(TextInput.State, 'currentlyFocusedInput').mockReturnValue({} as never);
  act(() => { tree = Renderer.create(<KeyboardScrollView navigation={navigation}><TextInput /></KeyboardScrollView>); });
  act(() => tree.root.findByType(View).props.onFocus({}));
  emit('keyboardDidShow'); act(() => jest.runOnlyPendingTimers());
  expect(complete).toBeDefined();
  emit('keyboardDidHide');
  if (reopen) emit('keyboardDidShow');
  act(() => complete(0, 72, 390, 400));
  expect(mockReveal).not.toHaveBeenCalled();
});

test('이전 대화를 직접 스크롤한 동안에는 내용 변경으로 위치를 빼앗지 않고 입력 재선택 시 다시 따라간다', () => {
  const content = jest.fn(), drag = jest.fn();
  jest.spyOn(TextInput.State, 'currentlyFocusedInput').mockReturnValue({} as never);
  act(() => { tree = Renderer.create(<KeyboardScrollView navigation={navigation} onContentSizeChange={content} onScrollBeginDrag={drag}><TextInput multiline /></KeyboardScrollView>); });
  const body = tree.root.findByType(View);
  act(() => body.props.onFocus({})); emit('keyboardDidShow'); act(() => jest.runOnlyPendingTimers());
  mockReveal.mockClear();
  act(() => { body.props.onContentSizeChange(390, 1400); body.props.onScrollBeginDrag({}); body.props.onContentSizeChange(390, 1500); jest.runOnlyPendingTimers(); });
  expect(drag).toHaveBeenCalledTimes(1); expect(content).toHaveBeenCalledWith(390, 1500);
  expect(mockReveal).not.toHaveBeenCalled();
  act(() => { body.props.onFocus({}); jest.runOnlyPendingTimers(); });
  expect(mockReveal).toHaveBeenCalledTimes(1);
});

test('측정 도중 화면을 닫으면 늦게 도착한 응답으로 스크롤하지 않는다', () => {
  let complete!: (x: number, y: number, w: number, h: number) => void;
  mockMeasure.mockImplementationOnce(done => { complete = done; });
  jest.spyOn(TextInput.State, 'currentlyFocusedInput').mockReturnValue({} as never);
  act(() => { tree = Renderer.create(<KeyboardScrollView navigation={navigation}><TextInput /></KeyboardScrollView>); });
  act(() => tree.root.findByType(View).props.onFocus({}));
  emit('keyboardDidShow'); act(() => jest.runOnlyPendingTimers());
  act(() => tree.unmount());
  act(() => complete(0, 72, 390, 400));
  expect(mockReveal).not.toHaveBeenCalled();
});

test('드래그 후 같은 입력칸에서 포커스 이벤트 없이 편집을 계속하면 추적을 재개한다', () => {
  const changed = jest.fn(), textChanged = jest.fn(), content = jest.fn();
  const input = {} as ReturnType<typeof TextInput.State.currentlyFocusedInput>;
  jest.spyOn(TextInput.State, 'currentlyFocusedInput').mockReturnValue(input);
  act(() => { tree = Renderer.create(<KeyboardScrollView navigation={navigation} onContentSizeChange={content}><KeyboardTextInput multiline onChange={changed} onChangeText={textChanged} /></KeyboardScrollView>); });
  const body = tree.root.findByType(View);
  const field = tree.root.findByType(TextInput);
  act(() => body.props.onFocus({})); emit('keyboardDidShow'); act(() => jest.runOnlyPendingTimers());
  mockReveal.mockClear();
  act(() => {
    body.props.onScrollBeginDrag({});
    body.props.onContentSizeChange(390, 1000); // 새 메시지나 레이아웃만으로 재개하지 않는다.
    jest.runOnlyPendingTimers();
  });
  expect(mockReveal).not.toHaveBeenCalled();
  const event = { nativeEvent: { text: '콘센트 있는 곳\n조용한 곳' } };
  act(() => {
    field.props.onChange(event);
    field.props.onChangeText(event.nativeEvent.text);
    body.props.onContentSizeChange(390, 1100);
    jest.runOnlyPendingTimers();
  });
  expect(changed).toHaveBeenCalledWith(event);
  expect(textChanged).toHaveBeenCalledWith(event.nativeEvent.text);
  expect(content.mock.calls).toEqual([[390, 1000], [390, 1100]]);
  expect(mockReveal).toHaveBeenCalledTimes(1);
  expect(mockReveal).toHaveBeenCalledWith(input, 84, true);
});
