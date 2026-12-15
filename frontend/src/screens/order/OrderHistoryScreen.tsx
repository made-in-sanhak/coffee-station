import React, { useEffect } from 'react';
import { AppState, Text } from 'react-native';
import { useResource } from '../../app/api';
import type { Order } from '../../app/domain';
import { Button, Card, Empty, Notice, Screen, formatMoney, tokens } from '../../app/ui';
import type { RootStackScreenProps } from '../../navigation/types';
import { useSessionStore } from '../../store/sessionStore';
import { paymentDestination } from './orderFlow';

const labels: Record<Order['status'], string> = {
  PENDING_PAYMENT: '결제 확인 중', PAID: '주문 확인 중', ACCEPTED: '제조 중', READY: '픽업 준비 완료',
  PICKED_UP: '픽업 완료', CANCELLED: '주문 취소', FAILED: '결제 실패',
};
export default function OrderHistoryScreen({ navigation }: RootStackScreenProps<'OrderHistory'>) {
  const signedIn = useSessionStore(state => !!state.user);
  const orders = useResource<Order[]>('/api/orders', undefined, signedIn, 0, 5000);
  const reload = orders.reload;
  useEffect(() => {
    const off = navigation.addListener('focus', reload);
    const sub = AppState.addEventListener('change', state => { if (state === 'active') reload(); });
    return () => { off(); sub.remove(); };
  }, [navigation, reload]);
  const open = (order: Order) => navigation.navigate(paymentDestination(order.status) ?? 'PaymentPending', { orderId: order.id });
  return <Screen title="주문·픽업 내역" navigation={navigation}>
    {!signedIn ? <Notice>로그인 후 주문을 확인할 수 있어요.</Notice> : <>
      {orders.error && <Empty message={orders.error} onRetry={reload} />}
      {orders.loading && <Notice>주문 내역을 불러오고 있어요.</Notice>}
      {!orders.loading && !orders.error && !orders.data?.length && <Notice>아직 주문한 내역이 없어요.</Notice>}
      {orders.data?.map(order => <Card key={order.id}>
        <Text style={{ fontFamily: tokens.fontSemibold, color: tokens.ink }}>{order.cafeName} · {labels[order.status]}</Text>
        <Text style={{ fontFamily: tokens.font, color: tokens.textSecondary }}>{order.menuName} × {order.quantity} · {formatMoney(order.total)}</Text>
        <Button label={['PAID','ACCEPTED','READY','PICKED_UP'].includes(order.status) ? '주문·픽업 번호 보기' : '결제 결과 보기'} onPress={() => open(order)} />
      </Card>)}
    </>}
  </Screen>;
}
