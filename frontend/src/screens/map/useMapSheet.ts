import { useCallback, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Animated, Easing, PanResponder, useAnimatedValue, type LayoutChangeEvent } from 'react-native';
import { useReducedMotion } from '../../components/common/Pressable';

type Step = 0 | 1 | 2;
type Stops = readonly [number, number, number];
const clamp = (height: number, [min, , max]: Stops) => Math.max(min, Math.min(max, height));

// 높이 기준은 지도와 손잡이 영역이다. 조회 결과 개수나 로딩 문구에는 의존하지 않는다.
export function sheetStops(map: number, top: number, heading: number): Stops {
  const max = Math.max(0, map - top - 8);
  // 픽셀 경계의 56과 56.00003은 같은 손잡이 높이다.
  const min = Math.min(max, Math.round(heading) + 58);
  const mid = Math.round(map * 0.55);
  const gap = Math.min(72, (max - min) / 2);
  return [min, Math.max(min + gap, Math.min(max - gap, mid)), max];
}

export function sheetTarget(stops: Stops, height: number, velocityY: number): Step {
  const projected = clamp(height - Math.max(-1.8, Math.min(1.8, velocityY)) * 135, stops);
  if (projected < (stops[0] + stops[1]) / 2) return 0;
  if (projected > (stops[1] + stops[2]) / 2) return 2;
  return 1;
}

export function useMapSheet(mapHeight: number, controlsBottom: number) {
  const [heading, setHeading] = useState(58);
  const [step, setStep] = useState<Step>(1);
  const [dragging, setDragging] = useState(false);
  const [closing, setClosing] = useState(false);
  const [dockHeight, setDockHeight] = useState(0);
  const reduced = useReducedMotion();
  const height = useAnimatedValue(0);
  const stops = useMemo(() => sheetStops(mapHeight, controlsBottom, heading), [mapHeight, controlsBottom, heading]);
  const start = useRef(0);
  const moving = useRef(false);
  const resting = useRef<Step>(1);

  useLayoutEffect(() => {
    if (!mapHeight) return;
    // 회전·글꼴 변경 중에는 옛 높이로 가던 애니메이션도 멈춘다.
    height.stopAnimation();
    moving.current = false;
    setDragging(false);
    setClosing(false);
    const next = stops[resting.current];
    height.setValue(next);
    setDockHeight(next);
    return () => height.stopAnimation();
  }, [height, mapHeight, stops]);

  const settle = useCallback((next: Step) => {
    height.stopAnimation();
    resting.current = next;
    setStep(next);
    setDragging(false);
    const target = stops[next];
    setDockHeight(target);
    // 접을 때 내용이 먼저 사라져 흰 부분이 드러나지 않도록 마지막 프레임까지 유지한다.
    setClosing(next === 0 && !reduced && !!mapHeight);
    if (reduced || !mapHeight) {
      height.setValue(target);
      moving.current = false;
      return;
    }
    moving.current = true;
    // 뷰의 실제 높이를 바꿔 목록의 마지막 매장까지 스크롤할 수 있게 한다.
    Animated.timing(height, {
      toValue: target, duration: 185, easing: Easing.out(Easing.cubic),
      useNativeDriver: false, isInteraction: false,
    }).start(({ finished }) => {
      if (!finished) return;
      moving.current = false;
      setClosing(false);
    });
  }, [height, mapHeight, reduced, stops]);

  const drag = useMemo(() => PanResponder.create({
    onMoveShouldSetPanResponderCapture: (_, { dx, dy }) =>
      Math.abs(dy) > 6 && Math.abs(dy) > Math.abs(dx),
    onPanResponderGrant: () => {
      height.stopAnimation(value => { start.current = value; });
      moving.current = true;
      setClosing(false);
      setDragging(true);
    },
    onPanResponderMove: (_, { dy }) => height.setValue(clamp(start.current - dy, stops)),
    onPanResponderRelease: (_, { dy, vy }) => settle(sheetTarget(stops, start.current - dy, vy)),
    onPanResponderTerminate: () => settle(resting.current),
  }), [height, settle, stops]);

  return {
    height: mapHeight ? height : '55%' as const,
    step,
    expanded: step !== 0 || dragging,
    showContent: step !== 0 || dragging || closing,
    dockHeight,
    panHandlers: drag.panHandlers,
    settle,
    onHeadingLayout: ({ nativeEvent }: LayoutChangeEvent) => {
      // Android에서 이동 중 생기는 소수점 오차로 제스처가 중간에 초기화되지 않게 한다.
      const measured = Math.round(nativeEvent.layout.height);
      setHeading(current => Math.abs(current - measured) <= 1 ? current : measured);
    },
    onDockLayout: ({ nativeEvent }: LayoutChangeEvent) => {
      // 드래그 중에는 지도·전체 목록을 매 프레임 다시 렌더링하지 않는다.
      if (!moving.current) setDockHeight(nativeEvent.layout.height);
    },
  };
}
