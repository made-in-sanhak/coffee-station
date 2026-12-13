import React from 'react';
import { StyleSheet, View } from 'react-native';
import { Pressable } from '../../components/common/Pressable';
import { useMockOwnerReception } from '../../api/mocks/ownerOrderReception';
import { tokens } from '../../app/ui';
import { isParkMockToken } from '../../integration/parkSession';
import { useAuthStore } from '../../store/authStore';
import { env } from '../../utils/env';
import { useOwnerDemo, useOwnerDemoState } from './ownerDemoScope';

export function useOrderReception(cafeId?: string) {
  const token = useAuthStore(state => state.accessToken);
  const accepting = useMockOwnerReception(state => cafeId ? state.acceptingByCafe[cafeId] ?? true : true);
  const setAccepting = useMockOwnerReception(state => state.setAccepting);
  const demo = useOwnerDemo();
  const demoState = useOwnerDemoState();
  if (demo && demoState) return {
    accepting: demoState.accepting, enabled: true,
    label: demoState.accepting ? '주문 받기 · 영업 중' : '주문 받기 · 일시 중지',
    toggle: demo.toggleReception,
  };
  // TODO(백엔드 협의): 실제 주문 접수 여부를 바꾸는 매장 설정 API가 필요합니다.
  const enabled = Boolean(cafeId && env.useMockApi && isParkMockToken(token));
  return {
    accepting,
    enabled,
    label: !enabled ? '주문 받기 · 준비 중' : accepting ? '주문 받기 · 영업 중' : '주문 받기 · 일시 중지',
    toggle: () => {
      if (enabled && cafeId) setAccepting(cafeId, !accepting);
    },
  };
}

export default function OrderReception({ accepting, enabled, label, toggle }: ReturnType<typeof useOrderReception>) {
  return (
    <Pressable accessibilityRole="switch" accessibilityLabel={label} accessibilityHint={enabled ? '시연용 주문 접수 설정' : undefined}
      accessibilityState={{ checked: enabled && accepting, disabled: !enabled }} disabled={!enabled}
      onPress={toggle} style={[styles.track, enabled && accepting && styles.active]}>
      <View style={styles.thumb} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  track: { width: 48, height: 30, borderRadius: 15, padding: 3, justifyContent: 'center', backgroundColor: tokens.textFaint },
  active: { alignItems: 'flex-end', backgroundColor: tokens.green },
  thumb: { width: 24, height: 24, borderRadius: 12, backgroundColor: tokens.white },
});
