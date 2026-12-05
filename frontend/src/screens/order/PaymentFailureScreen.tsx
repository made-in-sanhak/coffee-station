import React, { useRef, useState } from 'react';
import { Linking, Pressable, StyleSheet, View } from 'react-native';
import { CircleAlert, CircleCheck, X } from 'lucide-react-native';
import { api, useResource } from '../../app/api';
import { native } from '../../app/native';
import { Button, Card, Empty, Screen, formatMoney, tokens } from '../../app/ui';
import type { Deal, Order } from '../../app/domain';
import type { RootStackScreenProps } from '../../navigation/types';
import { DetailRow, Row, Txt, s } from '../owner/ownerUi';
import { beginPayment, paymentDeadline, paymentDestination } from './orderFlow';
import { saveLastOrder } from './lastOrder';
import { useSessionStore } from '../../store/sessionStore';
import { OrderAmount, OrderTimer, orderStyles } from './OrderParts';

export default function PaymentFailureScreen({
  navigation,
  route,
}: RootStackScreenProps<'PaymentFailure'>) {
  const { orderId, reason } = route.params ?? {};
  const account = useSessionStore(state => state.user?.id);
  const order = useResource<Order>(
    `/api/orders/${encodeURIComponent(orderId ?? '')}`,
    undefined,
    !!orderId,
  );
  const deal = useResource<Deal>(
    `/api/deals/${encodeURIComponent(order.data?.dealId ?? '')}`,
    undefined,
    !!order.data,
  );
  const [error, setError] = useState<string | null>(null),
    [busy, setBusy] = useState(false);
  const working = useRef(false);
  const attempt = useRef<{ orderId?: string }>({});
  const key = useRef<string | null>(route.params?.paymentRequestKey ?? null);
  async function retry() {
    if (!order.data || !account || working.current) return;
    working.current = true;
    setBusy(true);
    setError(null);
    try {
      const fresh = await api.get<Order>(
        `/api/orders/${encodeURIComponent(
          attempt.current.orderId ?? order.data.id,
        )}`,
      );
      if (paymentDestination(fresh.status) === 'OrderComplete') {
        navigation.replace('OrderComplete', { orderId: fresh.id });
        return;
      }
      if (fresh.cancellationPending)
        throw new Error(
          '환불 처리 결과를 확인 중입니다. 잠시 후 다시 확인해 주세요.',
        );
      if (fresh.status !== 'PENDING_PAYMENT') {
        navigation.replace('Order', { dealId: fresh.dealId });
        return;
      }
      const deadline = paymentDeadline(fresh.createdAt);
      if (!deadline || Date.parse(deadline) <= Date.now())
        throw new Error(
          '결제 인증 시간이 지났습니다. 주문서로 돌아가 다시 주문해 주세요.',
        );
      attempt.current.orderId = fresh.id;
      key.current ??= await native.randomHex(20);
      const result = await beginPayment(api, attempt.current, {
        dealId: fresh.dealId,
        quantity: fresh.quantity,
        couponId: fresh.couponId,
        termsAccepted: true,
        privacyAccepted: true,
        idempotencyKey: key.current,
        pickupMinutes: fresh.pickupMinutes,
        requestNote: fresh.requestNote,
      });
      if (!account) throw new Error('로그인 정보를 확인해 주세요.');
      await saveLastOrder(account, result.orderId);
      navigation.replace('PaymentPending', {
        ...result,
        paymentRequestKey: key.current,
      });
      await Linking.openURL(result.paymentUrl);
    } catch (e) {
      setError(e instanceof Error ? e.message : '다시 결제하지 못했습니다.');
    } finally {
      working.current = false;
      setBusy(false);
    }
  }
  const status = order.data?.status;
  const resultMessage = order.data?.cancellationPending
    ? null
    : status === 'CANCELLED'
    ? '취소가 확인됐어요.'
    : status === 'FAILED' && !order.data?.paidAt
    ? '결제가 승인되지 않았어요.'
    : null;
  return (
    <Screen
      navigation={navigation}
      header={false}
      contentStyle={styles.content}
      footer={<View style={orderStyles.footer}>
        <Button
          testID="payment-retry"
          label={order.data ? '다시 결제하기 · ' + formatMoney(order.data.total) : '다시 결제하기'}
          variant="kakao" style={orderStyles.kakaoButton} textStyle={orderStyles.kakaoLabel}
          disabled={!order.data || !!order.error || !account || busy || !!order.data.cancellationPending}
          loading={busy} onPress={retry}
        />
        <Button
          label="주문서로 돌아가기"
          variant="quiet"
          disabled={busy}
          onPress={async () => {
            if (working.current) return;
            if (!order.data) {
              navigation.popTo('Map');
              return;
            }
            working.current = true;
            setBusy(true);
            setError(null);
            try {
              const current = await api.get<Order>(
                `/api/orders/${encodeURIComponent(order.data.id)}`,
              );
              if (paymentDestination(current.status) === 'OrderComplete') {
                navigation.replace('OrderComplete', { orderId: current.id });
                return;
              }
              if (current.cancellationPending)
                throw new Error(
                  '환불 처리 결과를 확인 중입니다. 잠시 후 다시 확인해 주세요.',
                );
              if (current.status === 'PENDING_PAYMENT') {
                const cancelled = await api.post<Order>(
                  `/api/orders/${encodeURIComponent(current.id)}/cancel`,
                );
                if (cancelled.status !== 'CANCELLED' && cancelled.status !== 'FAILED')
                  throw new Error('주문 취소 결과를 확인해 주세요.');
              }
              navigation.replace('Order', { dealId: current.dealId });
            } catch (e) {
              setError(e instanceof Error ? e.message : '주문 상태를 확인하지 못했습니다.');
            } finally {
              working.current = false;
              setBusy(false);
            }
          }}
        />
      </View>}
    >
      <Pressable accessibilityRole="button" accessibilityLabel="닫기" onPress={() => navigation.goBack()} style={styles.close} hitSlop={8}>
        <X size={24} color={tokens.ink} />
      </Pressable>
      <View style={styles.hero}>
        <View style={styles.icon}>
          <CircleAlert size={32} color={tokens.sale} />
        </View>
        <Txt size={28} bold style={styles.title}>
          {'결제가 완료되지\n않았어요'}
        </Txt>
      </View>
      {resultMessage ? (
          <Row style={styles.notice}>
            <CircleCheck size={20} color={tokens.green} />
            <Txt size={14} bold color={tokens.green} style={s.grow}>
              {resultMessage}
            </Txt>
          </Row>
        ) : <Txt size={14} color={tokens.textSecondary}>
          {order.data?.cancellationPending ? '환불 처리 결과를 확인하고 있어요.' : reason ?? '카카오페이 결제 상태를 확인해 주세요.'}
        </Txt>}
      <View style={styles.reasons}>
        <Txt size={18} bold>이럴 때 결제가 멈춰요</Txt>
        {[
          '카카오톡 결제창에서 닫기를 눌렀을 때',
          '카카오페이 잔액이나 카드 한도가 모자랄 때',
          '결제 인증 시간(약 15분)이 지났을 때',
        ].map(label => (
          <Row key={label}>
            <View style={styles.reasonIcon}><X size={16} color={tokens.textSecondary} /></View>
            <Txt size={15} color={tokens.textSecondary} style={s.grow}>{label}</Txt>
          </Row>
        ))}
      </View>
      <Card style={styles.amount}>
        <OrderAmount label="결제할 금액" amount={order.data?.total} />
        <View style={orderStyles.shadowlessLine} />
        <DetailRow label="주문번호">{order.data?.id ?? orderId ?? '주문 생성 전'}</DetailRow>
        {order.data?.status === 'PENDING_PAYMENT' ? (
          <OrderTimer endsAt={paymentDeadline(order.data.createdAt)} label="결제 인증 제한 시간" />
        ) : deal.data && Date.parse(deal.data.endsAt) > Date.now() ? (
          <OrderTimer endsAt={deal.data.endsAt} label="타임딜 남은 시간" />
        ) : null}
      </Card>
      {(error || order.error) && (
        <Empty message={error ?? order.error!} onRetry={order.reload} />
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: { gap: tokens.space.wide },
  close: { alignSelf: 'flex-start', minHeight: 32, justifyContent: 'center' },
  hero: { gap: tokens.space.md },
  icon: { width: 60, height: 60, alignItems: 'center', justifyContent: 'center', borderRadius: 30, backgroundColor: tokens.errorBg },
  title: { fontFamily: tokens.fontExtrabold, lineHeight: 36 },
  notice: { minHeight: 70, padding: tokens.space.card, borderRadius: tokens.radius.control, alignItems: 'flex-start', backgroundColor: tokens.greenLight },
  reasons: { gap: tokens.space.compact },
  reasonIcon: { width: 26, height: 26, borderRadius: 8, alignItems: 'center', justifyContent: 'center', backgroundColor: tokens.surfaceTint },
  amount: { padding: tokens.space.board, gap: tokens.space.md },
});
