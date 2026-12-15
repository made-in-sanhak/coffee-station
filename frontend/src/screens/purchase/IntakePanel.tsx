import React, { useLayoutEffect, useMemo, useState } from 'react';
import { Animated, Easing, StyleSheet, useAnimatedValue, View } from 'react-native';
import { useReducedMotion } from '../../components/common/Pressable';
import { tokens } from '../../app/ui';

// 계기판의 스크롤 위치를 보존하고 그 위로 불투명한 입력 화면 한 장만 움직인다.
// 열기와 닫기 사이에는 말로 입력·직접 입력·확인 단계를 바꿔도 다시 움직이지 않는다.
export function IntakePanel({ entry, children }: React.PropsWithChildren<{ entry: React.ReactElement | null }>) {
  const reduced = useReducedMotion();
  const [width, setWidth] = useState(0);
  const [retained, setRetained] = useState<React.ReactElement | null>(null);
  const offset = useAnimatedValue(1);
  const translateX = useMemo(() => Animated.multiply(offset, width), [offset, width]);
  const open = !!entry;
  const animate = width > 0 && !reduced;

  useLayoutEffect(() => {
    if (animate && entry) setRetained(entry);
  }, [animate, entry]);

  const exiting = !open && !!retained;
  useLayoutEffect(() => {
    if (!animate || (!open && !exiting)) {
      offset.setValue(open ? 0 : 1);
      setRetained(null);
      return;
    }
    const movement = Animated.timing(offset, {
      toValue: open ? 0 : 1, duration: open ? 180 : 155,
      easing: Easing.inOut(Easing.quad), useNativeDriver: true, isInteraction: false,
    });
    movement.start(({ finished }) => {
      if (finished && !open) setRetained(null);
    });
    return () => movement.stop();
  }, [animate, exiting, offset, open]);

  const panel = entry ?? (animate ? retained : null);
  return (
    <View style={styles.root} onLayout={event => setWidth(event.nativeEvent.layout.width)}>
      <View style={styles.day} pointerEvents={open ? 'none' : 'auto'}
        accessibilityElementsHidden={open} importantForAccessibility={open ? 'no-hide-descendants' : 'auto'}>
        {children}
      </View>
      {panel && (
        <Animated.View testID="intake-panel" style={[styles.panel, animate && {
          transform: [{ translateX }],
        }]} pointerEvents={open ? 'auto' : 'none'} accessibilityViewIsModal={open}
          accessibilityElementsHidden={!open} importantForAccessibility={open ? 'auto' : 'no-hide-descendants'}>
          {panel}
        </Animated.View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, overflow: 'hidden', backgroundColor: tokens.bg },
  day: { flex: 1 },
  panel: { ...StyleSheet.absoluteFill, backgroundColor: tokens.bg },
});
