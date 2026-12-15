import React, { useEffect, useRef, useState } from 'react';
import { AppState, StyleSheet, Text, View } from 'react-native';
import { ChevronRight, ShoppingBag } from 'lucide-react-native';
import { Pressable } from '../../components/common/Pressable';
import { tokens } from '../../app/ui';
import type { OrderStatus } from '../../app/domain';
import type { RootStackScreenProps } from '../../navigation/types';
import { useSessionStore } from '../../store/sessionStore';
import { getLastOrder } from './lastOrder';
import { useOrder } from './useOrder';

// 끝나지 않은 주문만 홈에서 다시 연다. 결제가 실패·취소됐거나 픽업이 끝난 주문은 보이지 않는다.
const ACTIVE: Partial<Record<OrderStatus, string>> = {
  PENDING_PAYMENT: '결제 결과를 확인하고 있어요',
  PAID: '매장이 주문을 확인하고 있어요',
  ACCEPTED: '음료를 준비하고 있어요',
  READY: '픽업 준비가 끝났어요',
};

export function activeOrderLabel(status?: OrderStatus) {
  return status ? ACTIVE[status] ?? null : null;
}

// 결제 대기 화면에서 '나중에 확인하기'로 나간 주문을 다시 여는 홈 진입.
export function ActiveOrderEntry({
  navigation,
}: {
  navigation: RootStackScreenProps<'Home'>['navigation'];
}) {
  const account = useSessionStore(state => state.user?.id);
  const [orderId, setOrderId] = useState<string | null>(null);
  // 홈은 다른 화면에서 돌아와도 다시 마운트되지 않으므로, 다시 보이거나 앱이 활성화될 때 새로 읽는다.
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    const refresh = () => setRevision(value => value + 1);
    const subscription = AppState.addEventListener('change', state => {
      if (state === 'active' && navigation.isFocused?.() !== false) refresh();
    });
    const unsubscribe = navigation.addListener?.('focus', refresh);
    return () => {
      subscription.remove();
      unsubscribe?.();
    };
  }, [navigation]);
  useEffect(() => {
    if (!account) return;
    let alive = true;
    getLastOrder(account).then(
      id => alive && setOrderId(id),
      () => alive && setOrderId(null),
    );
    return () => {
      alive = false;
    };
  }, [account, revision]);
  const order = useOrder(orderId ?? undefined);
  const reload = order.reload;
  // 처음 읽을 때는 useOrder가 불러오므로, 그 뒤 다시 보일 때만 상태를 새로 읽는다.
  const seen = useRef(false);
  useEffect(() => {
    if (!orderId) return;
    if (seen.current) reload();
    seen.current = true;
  }, [orderId, revision, reload]);
  const status = order.data?.status;
  const label = activeOrderLabel(status);
  if (!account || !orderId || !order.data || !label) return null;
  const open = () =>
    status === 'PENDING_PAYMENT'
      ? navigation.navigate('PaymentPending', { orderId })
      : navigation.navigate('OrderComplete', { orderId });
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`진행 중인 주문 보기, ${label}`}
      testID="home-active-order"
      onPress={open}
      style={s.card}
    >
      <View style={s.icon}>
        <ShoppingBag size={20} color={tokens.green} />
      </View>
      <View style={s.grow}>
        <Text style={s.title}>{label}</Text>
        <Text style={s.caption} numberOfLines={1}>
          {[order.data.cafeName, order.data.menuName].filter(Boolean).join(' · ')}
        </Text>
      </View>
      <ChevronRight size={18} color={tokens.muted} />
    </Pressable>
  );
}

const s = StyleSheet.create({
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.space.compact,
    padding: tokens.space.card,
    borderRadius: tokens.radius.control,
    backgroundColor: tokens.greenLight,
  },
  icon: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: tokens.white,
  },
  grow: { flex: 1 },
  title: { fontFamily: tokens.fontSemibold, color: tokens.ink, fontSize: 15 },
  caption: { marginTop: 2, fontFamily: tokens.font, color: tokens.textSecondary, fontSize: 13 },
});
