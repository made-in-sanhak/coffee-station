import React, { createContext, useContext } from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { SafeAreaInsetsContext, type Edge, type EdgeInsets } from 'react-native-safe-area-context';

const noInsets = createContext<EdgeInsets | null>(null);
const zero = { top: 0, right: 0, bottom: 0, left: 0 };

export function useScreenInsets() {
  return useContext(SafeAreaInsetsContext ?? noInsets) ?? zero;
}

// 화면을 교체할 때마다 네이티브 뷰가 여백을 다시 재면 첫 프레임이 시스템 바 밑에 그려진다.
// 앱 상단의 SafeAreaProvider가 측정한 값을 첫 렌더부터 사용하고 회전 등 실제 변경만 따라간다.
export function ScreenInsets({ edges, style, children }: {
  edges?: readonly Edge[];
  style?: StyleProp<ViewStyle>;
  children?: React.ReactNode;
}) {
  const insets = useScreenInsets();
  const base = StyleSheet.flatten(style);
  // 화면이 주던 여백에 선택한 방향의 시스템 여백만 더한다.
  const include = (edge: Edge) => insets[edge] > 0 && (!edges || edges.includes(edge));
  const add = (edge: Edge, value: ViewStyle['padding']) =>
    insets[edge] + (typeof value === 'number' ? value : 0);
  const vertical = base?.paddingVertical ?? base?.padding;
  const horizontal = base?.paddingHorizontal ?? base?.padding;
  const padding: ViewStyle = {
    ...(include('top') && { paddingTop: add('top', base?.paddingTop ?? vertical) }),
    ...(include('bottom') && { paddingBottom: add('bottom', base?.paddingBottom ?? vertical) }),
    ...(include('left') && { paddingLeft: add('left', base?.paddingLeft ?? horizontal) }),
    ...(include('right') && { paddingRight: add('right', base?.paddingRight ?? horizontal) }),
  };
  return (
    <View style={[style, padding]}>
      {children}
    </View>
  );
}
