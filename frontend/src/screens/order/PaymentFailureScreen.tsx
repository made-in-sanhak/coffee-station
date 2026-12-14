import React, { useRef, useState } from 'react';
import { Linking, ScrollView, StyleSheet, View } from 'react-native';
import { CircleAlert, CircleCheck, X } from 'lucide-react-native';
import { api, useResource } from '../../app/api';
import { native } from '../../app/native';
import { Empty, Screen, formatMoney, tokens } from '../../app/ui';
import type { Deal, Order } from '../../app/domain';
import type { RootStackScreenProps } from '../../navigation/types';
import { beginPayment, isMockPaymentUrl, paymentDeadline, paymentDestination } from './orderFlow';
import { saveLastOrder } from './lastOrder';
import { useSessionStore } from '../../store/sessionStore';
import {
  InfoRow,
  OText,
  OrderAmount,
  OrderButton,
  OrderHeader,
  OrderTimer,
  orderStyles,
} from './OrderParts';

const STOP_REASONS = [
  '카카오톡 결제창에서 닫기를 눌렀을 때',
  '카카오페이 잔액이나 카드 한도가 모자랄 때',
  '결제 인증 시간(약 15분)이 지났을 때',
];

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
      if (!isMockPaymentUrl(result.paymentUrl))
        await Linking.openURL(result.paymentUrl);
    } catch (e) {
      setError(e instanceof Error ? e.message : '다시 결제하지 못했습니다.');
    } finally {
      working.current = false;
      setBusy(false);
    }
  }
  const status = order.data?.status;
  // 서버가 확인한 결과만 초록 안내로 보여 준다. 돈이 빠져나가지 않았다는 말은 서버가 그렇게
  // 알려 주는 값이 없어 쓰지 않는다.
  const resultMessage = order.data?.cancellationPending
    ? null
    : status === 'CANCELLED'
    ? '취소가 확인됐어요.'
    : status === 'FAILED' && !order.data?.paidAt
    ? '결제가 승인되지 않았어요.'
    : null;
  const shownOrderId = order.data?.id ?? orderId;
  return (
    <Screen
      navigation={navigation}
      header={false}
      scroll={false}
      contentStyle={styles.frame}
      footer={<View style={orderStyles.footer}>
        <OrderButton
          testID="payment-retry"
          tone="kakao"
          label={order.data ? '다시 결제하기 · ' + formatMoney(order.data.total) : '다시 결제하기'}
          disabled={!order.data || !!order.error || !account || busy || !!order.data.cancellationPending}
          loading={busy}
          onPress={retry}
        />
        <OrderButton
          label="주문서로 돌아가기"
          tone="quiet"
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
      <OrderHeader onClose={() => navigation.goBack()} />
      <ScrollView style={styles.scroll} contentContainerStyle={styles.content}>
        <View style={styles.icon}>
          <CircleAlert size={32} color={tokens.sale} />
        </View>
        <OText size={28} weight={800} lineHeight={35.84} tracking={-0.84} style={styles.title}>
          {'결제가 완료되지\n않았어요'}
        </OText>
        {resultMessage ? (
          <View style={[styles.notice, styles.confirmed]}>
            <CircleCheck size={20} color={tokens.order.noticeInk} />
            <OText size={14} weight={600} color={tokens.order.noticeInk} lineHeight={21} style={styles.grow}>
              {resultMessage}
            </OText>
          </View>
        ) : (
          <View style={[styles.notice, orderStyles.card]}>
            <CircleAlert size={20} color={tokens.textSecondary} />
            <OText size={14} color={tokens.textSecondary} lineHeight={21} style={styles.grow}>
              {order.data?.cancellationPending ? '환불 처리 결과를 확인하고 있어요.' : reason ?? '카카오페이 결제 상태를 확인해 주세요.'}
            </OText>
          </View>
        )}
        <OText size={18} weight={800} lineHeight={24.3} tracking={-0.36} style={styles.reasonsTitle}>
          이럴 때 결제가 멈춰요
        </OText>
        <View style={styles.reasons}>
          {STOP_REASONS.map(label => (
            <View key={label} style={styles.reason}>
              <View style={styles.reasonIcon}><X size={16} color={tokens.textSecondary} /></View>
              <OText size={15} color={tokens.textSecondary} lineHeight={21.75} style={styles.grow}>{label}</OText>
            </View>
          ))}
        </View>
        <View style={[orderStyles.card, styles.amount]}>
          <OrderAmount label="결제할 금액" amount={order.data?.total} />
          <InfoRow label="주문번호" digits={!!shownOrderId} style={styles.orderRow}>
            {shownOrderId ?? '주문 생성 전'}
          </InfoRow>
          {order.data?.status === 'PENDING_PAYMENT' ? (
            <View style={styles.timer}>
              <OrderTimer endsAt={paymentDeadline(order.data.createdAt)} label="결제 인증 제한 시간" />
            </View>
          ) : deal.data && Date.parse(deal.data.endsAt) > Date.now() ? (
            <View style={styles.timer}>
              <OrderTimer endsAt={deal.data.endsAt} label="타임딜 남은 시간" />
            </View>
          ) : null}
        </View>
        {(error || order.error) && (
          <Empty message={error ?? order.error!} onRetry={order.reload} />
        )}
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  frame: { paddingHorizontal: 0, paddingTop: 0, paddingBottom: 0, gap: 0 },
  scroll: { flex: 1 },
  content: { flexGrow: 1, paddingHorizontal: tokens.space.page, paddingTop: tokens.space.sm, paddingBottom: tokens.space.wide },
  grow: { flex: 1 },
  icon: { width: 60, height: 60, alignItems: 'center', justifyContent: 'center', borderRadius: 30, backgroundColor: tokens.errorBg },
  title: { marginTop: 15 },
  notice: { flexDirection: 'row', alignItems: 'flex-start', gap: tokens.space.compact, minHeight: 70, marginTop: 17, paddingHorizontal: tokens.space.card, paddingVertical: 15, borderRadius: tokens.radius.control },
  confirmed: { backgroundColor: tokens.greenLight },
  reasonsTitle: { marginTop: 27 },
  reasons: { marginTop: tokens.space.md, gap: tokens.space.compact },
  reason: { flexDirection: 'row', alignItems: 'center', gap: tokens.space.compact },
  reasonIcon: { width: 26, height: 26, borderRadius: 8, alignItems: 'center', justifyContent: 'center', backgroundColor: tokens.surfaceTint },
  amount: { marginTop: tokens.space.wide, paddingHorizontal: tokens.space.board, paddingVertical: tokens.space.card },
  orderRow: { marginTop: 13 },
  timer: { marginTop: tokens.space.board },
});
