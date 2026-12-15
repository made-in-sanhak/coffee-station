import React, { createContext, useContext, useEffect, useState } from 'react';
import {
  AccessibilityInfo,
  Animated,
  Pressable as NativePressable,
  StyleSheet,
  useAnimatedValue,
  type PressableProps,
  type StyleProp,
  type ViewStyle,
} from 'react-native';

const ReducedMotion = createContext(false);

// 단말의 동작 줄이기 설정은 버튼 수와 상관없이 앱에서 한 번만 구독한다.
export function MotionProvider({ children }: { children: React.ReactNode }) {
  const [reduced, setReduced] = useState(true);
  useEffect(() => {
    let pending = true;
    const subscription = AccessibilityInfo.addEventListener('reduceMotionChanged', enabled => {
      pending = false;
      setReduced(enabled);
    });
    AccessibilityInfo.isReduceMotionEnabled()
      .then(enabled => { if (pending) setReduced(enabled); })
      .catch(() => {});
    return () => {
      pending = false;
      subscription.remove();
    };
  }, []);
  return <ReducedMotion.Provider value={reduced}>{children}</ReducedMotion.Provider>;
}

export function useReducedMotion() {
  return useContext(ReducedMotion);
}

const AnimatedPressable = Animated.createAnimatedComponent(NativePressable);
type Props = Omit<PressableProps, 'style'> & { style?: StyleProp<ViewStyle> };

// 원래 터치 영역과 flex 배치를 유지하고 누르는 동안만 내용 전체를 살짝 줄인다.
export function Pressable({ style, disabled, onPressIn, onPressOut, ...props }: Props) {
  const scale = useAnimatedValue(1);
  const reduced = useReducedMotion();
  const inactive = reduced || !!disabled;
  const transform = StyleSheet.flatten(style)?.transform;
  useEffect(() => {
    if (inactive) scale.setValue(1);
  }, [inactive, scale]);

  // 비활성화되거나 동작 줄이기가 바뀌어도 내부 이미지와 입력을 다시 마운트하지 않는다.
  if (inactive || typeof transform === 'string') {
    return <AnimatedPressable {...props} disabled={disabled} style={style}
      onPressIn={onPressIn} onPressOut={onPressOut} />;
  }
  return (
    <AnimatedPressable
      {...props}
      disabled={disabled}
      style={[style, { transform: [...(transform ?? []), { scale }] }]}
      onPressIn={event => {
        Animated.timing(scale, {
          toValue: 0.96, duration: 80, useNativeDriver: true, isInteraction: false,
        }).start();
        onPressIn?.(event);
      }}
      onPressOut={event => {
        // 손가락을 버튼 밖으로 옮겨 취소해도 원래 크기로 복원한다.
        Animated.spring(scale, {
          toValue: 1, stiffness: 340, damping: 21, mass: 0.7,
          useNativeDriver: true, isInteraction: false,
        }).start();
        onPressOut?.(event);
      }}
    />
  );
}
