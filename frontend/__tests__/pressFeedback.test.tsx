import React from 'react';
import { BUSY_DELAY_MS } from '../src/components/common/useDelayedBusy';
import { AccessibilityInfo, ActivityIndicator, Animated, StyleSheet, Text, View } from 'react-native';
import Renderer, { act } from 'react-test-renderer';
import { MotionProvider, Pressable } from '../src/components/common/Pressable';
import { CommunityChip, CommunitySegment } from '../src/screens/community/SocialParts';
import { BottomTabBar, Button, Screen } from '../src/app/ui';
import { native } from '../src/app/native';

jest.mock('react-native-safe-area-context', () => ({ SafeAreaView: require('react-native').View }));

let tree: Renderer.ReactTestRenderer;
async function render(element: React.ReactElement) {
  await act(() => { tree = Renderer.create(element); });
}

// 같은 누르기 콜백을 전달받은 실제 터치 컴포넌트에서 손가락을 누르고 떼는 동작을 검사한다.
function gesture(button: Renderer.ReactTestInstance) {
  return button.findAll(node => node !== button && node.props.onPress === button.props.onPress, { deep: false })[0];
}

afterEach(async () => {
  await act(() => tree?.unmount());
  jest.restoreAllMocks();
});

test('휴게소 필터를 누르다 취소하면 선택 없이 크기만 되돌린다', async () => {
  const press = jest.fn();
  const down = jest.spyOn(Animated, 'timing');
  const up = jest.spyOn(Animated, 'spring');
  await render(<CommunityChip selected={false} onPress={press} label="질문" />);
  const chip = gesture(tree.root.findByType(Pressable));
  await act(() => chip.props.onPressIn());
  expect(down).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({
    toValue: 0.96, useNativeDriver: true,
  }));
  await act(() => chip.props.onPressOut());
  expect(up).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({
    toValue: 1, useNativeDriver: true,
  }));
  expect(press).not.toHaveBeenCalled();
  await act(() => chip.props.onPress());
  expect(press).toHaveBeenCalledTimes(1);
});

test('동작 줄이기와 비활성 버튼에는 탄성을 적용하지 않는다', async () => {
  jest.spyOn(AccessibilityInfo, 'isReduceMotionEnabled').mockResolvedValue(true);
  const start = jest.spyOn(Animated, 'timing');
  const press = jest.fn();
  await render(
    <>
      <MotionProvider><Pressable onPress={press}><Text>메뉴</Text></Pressable></MotionProvider>
      <Pressable disabled onPress={press}><Text>대기</Text></Pressable>
    </>,
  );
  const [normal, disabled] = tree.root.findAllByType(Pressable).map(gesture);
  await act(() => { normal.props.onPressIn?.(); disabled.props.onPressIn?.(); });
  expect(start).not.toHaveBeenCalled();
  expect(disabled.props.disabled).toBe(true);
  await act(() => normal.props.onPress());
  expect(press).toHaveBeenCalledTimes(1);
});

test('메뉴는 전환 영역 밖에 두고 탭 선택이 확정된 때에만 진동을 요청한다', async () => {
  const feedback = jest.spyOn(native, 'tabFeedback').mockImplementation(() => {});
  const navigation = { navigate: jest.fn(), goBack: jest.fn() };
  await render(<Screen navigation={navigation} tab="home"><View /></Screen>);
  expect(tree.root.findByProps({ testID: 'tab-content' }).findAllByType(BottomTabBar)).toHaveLength(0);
  const tab = tree.root.findByType(BottomTabBar).findAllByType(Pressable).map(gesture)
    .find(button => button.props.accessibilityLabel === '지도')!;
  await act(() => { tab.props.onPressIn(); tab.props.onPressOut(); });
  expect(feedback).not.toHaveBeenCalled();
  await act(() => tab.props.onPress());
  expect(feedback).toHaveBeenCalledTimes(1);
  expect(navigation.navigate).toHaveBeenCalledWith('Map');
});

test('휴게소 밑줄은 측정된 두 탭 사이를 왕복하며 탭 선택을 가로채지 않는다', async () => {
  const change = jest.fn();
  const slide = jest.spyOn(Animated, 'timing');
  const tabs = (active: 'reviews' | 'meetups') => <CommunitySegment active={active} onChange={change} />;
  await render(tabs('reviews'));
  const [reviews, meetups] = tree.root.findAllByType(Pressable).map(gesture);
  const measure = (x: number, width: number) => ({ nativeEvent: { layout: { x, width, y: 0, height: 46 } } });
  await act(() => {
    reviews.props.onLayout(measure(20, 48));
    meetups.props.onLayout(measure(90, 32));
  });
  expect(tree.root.findByProps({ testID: 'community-underline' }).props.pointerEvents).toBe('none');
  await act(() => meetups.props.onPress());
  expect(change).toHaveBeenCalledWith('meetups');
  await act(() => tree.update(tabs('meetups')));
  expect(slide).toHaveBeenLastCalledWith(expect.anything(), expect.objectContaining({ toValue: 1, useNativeDriver: true }));
  await act(() => tree.update(tabs('reviews')));
  expect(slide).toHaveBeenLastCalledWith(expect.anything(), expect.objectContaining({ toValue: 0, useNativeDriver: true }));
});

test('빠른 저장에서는 버튼 글씨가 깜빡이지 않고 긴 저장만 같은 자리에서 진행 표시로 바뀐다', async () => {
  jest.useFakeTimers();
  const action = (loading: boolean) => <Button label="기록하기" loading={loading} onPress={jest.fn()} />;
  try {
    await render(action(false));
    const label = tree.root.findByType(Text);
    const spinner = () => tree.root.findAllByType(ActivityIndicator);
    await act(() => tree.update(action(true)));
    const control = tree.root.findByType(Pressable);
    expect(control.props.disabled).toBe(true);
    expect(control.props.accessibilityState.busy).toBe(true);
    await act(() => { jest.advanceTimersByTime(BUSY_DELAY_MS - 1); });
    expect(spinner()).toHaveLength(0);
    await act(() => tree.update(action(false)));
    await act(() => { jest.advanceTimersByTime(150); });
    expect(spinner()).toHaveLength(0);
    expect(tree.root.findByType(Text)).toBe(label);
    await act(() => tree.update(action(true)));
    await act(() => { jest.advanceTimersByTime(BUSY_DELAY_MS); });
    expect(spinner()).toHaveLength(1);
    expect(StyleSheet.flatten(label.props.style).opacity).toBe(0);
    await act(() => tree.update(action(false)));
    expect(spinner()).toHaveLength(0);
    expect(tree.root.findByType(Text)).toBe(label);
    expect(StyleSheet.flatten(label.props.style).opacity).toBeUndefined();
  } finally {
    jest.useRealTimers();
  }
});

test('탭 제목과 본문만 한 번 이동하고 상세 복귀와 데이터 갱신 때는 반복하지 않는다', async () => {
  const callbacks: Partial<Record<'focus' | 'blur', () => void>> = {};
  let next = 'Home';
  const navigation = {
    navigate: jest.fn(), goBack: jest.fn(),
    getState: () => ({ routes: [{ name: next }] }),
    addListener: (event: 'focus' | 'blur', cb: () => void) => {
      callbacks[event] = cb;
      return () => { delete callbacks[event]; };
    },
  };
  const show = (label: string) => (
    <Screen title="제목" navigation={navigation} tab="home" footer={<Text>하단 액션</Text>}>
      <Text>{label}</Text>
    </Screen>
  );
  const animate = jest.spyOn(Animated, 'timing');
  await render(show('첫 본문'));
  const content = tree.root.findByProps({ testID: 'tab-content' });
  const labels = content.findAllByType(Text).map(text => text.props.children);
  expect(labels).toEqual(expect.arrayContaining(['제목', '첫 본문', '하단 액션']));
  expect(content.findAllByType(BottomTabBar)).toHaveLength(0);
  const bar = tree.root.findByType(BottomTabBar);
  expect(animate).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({
    toValue: 0, useNativeDriver: true,
  }));
  await act(() => callbacks.focus!());
  await act(() => tree.update(show('갱신된 본문')));
  next = 'CafeDetail';
  await act(() => callbacks.blur!());
  await act(() => callbacks.focus!());
  expect(animate).toHaveBeenCalledTimes(1);
  next = 'Community';
  await act(() => callbacks.blur!());
  await act(() => callbacks.focus!());
  await act(() => callbacks.focus!());
  expect(animate).toHaveBeenCalledTimes(2);
  expect(tree.root.findByType(BottomTabBar)).toBe(bar);
});

test('동작 줄이기에서는 탭 제목과 본문을 즉시 표시한다', async () => {
  jest.spyOn(AccessibilityInfo, 'isReduceMotionEnabled').mockResolvedValue(true);
  const animate = jest.spyOn(Animated, 'timing');
  const navigation = { navigate: jest.fn(), goBack: jest.fn() };
  await render(
    <MotionProvider>
      <Screen title="지도" navigation={navigation} tab="map"><Text>가격 목록</Text></Screen>
    </MotionProvider>,
  );
  expect(tree.root.findByType(BottomTabBar).props.activeTab).toBe('지도');
  expect(animate).not.toHaveBeenCalled();
});
