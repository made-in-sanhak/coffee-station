import React, { useEffect, useRef, useState } from 'react';
import { Animated, AppState, Easing, Linking, StyleSheet, View } from 'react-native';
import { Check, MessageCircle } from 'lucide-react-native';
import Svg, { Circle } from 'react-native-svg';
import { api, useResource } from '../../app/api';
import { Button, Card, Empty, Screen, tokens } from '../../app/ui';
import type { Order } from '../../app/domain';
import type { RootStackScreenProps } from '../../navigation/types';
import {
  DetailRow,
  Row,
  Txt,
} from '../owner/ownerUi';
import { OrderAmount, OrderTimer, orderStyles } from './OrderParts';
import {
  isPaymentReturn,
  paymentDestination,
  trustedPaymentUrl,
  paymentDeadline,
} from './orderFlow';

export default function PaymentPendingScreen({
  navigation,
  route,
}: RootStackScreenProps<'PaymentPending'>) {
  const { orderId } = route.params;
  const order = useResource<Order>(
    `/api/orders/${encodeURIComponent(orderId)}`,
  );
  const [error, setError] = useState<string | null>(null),
    [busy, setBusy] = useState(false);
  const rotation = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    const animation = Animated.loop(
      Animated.timing(rotation, {
        toValue: 1,
        duration: 1600,
        easing: Easing.linear,
        useNativeDriver: true,
      }),
    );
    animation.start();
    return () => animation.stop();
  }, [rotation]);
  const reload = order.reload;
  useEffect(() => {
    const timer = setInterval(reload, 2500);
    const subscription = AppState.addEventListener('change', state => {
      if (state === 'active') reload();
    });
    const links = Linking.addEventListener('url', event => {
      if (isPaymentReturn(event.url, orderId)) reload();
    });
    return () => {
      clearInterval(timer);
      subscription.remove();
      links.remove();
    };
  }, [reload, orderId]);
  useEffect(() => {
    if (!order.data) return;
    const destination = paymentDestination(order.data.status);
    if (destination === 'OrderComplete')
      navigation.replace('OrderComplete', { orderId });
    if (destination === 'PaymentFailure')
      navigation.replace('PaymentFailure', {
        orderId,
        paymentRequestKey: route.params.paymentRequestKey,
        reason:
          order.data.status === 'CANCELLED'
            ? '결제가 취소되었어요.'
            : '결제가 승인되지 않았어요.',
      });
  }, [navigation, order.data, orderId, route.params.paymentRequestKey]);
  async function reopen() {
    const url = order.data?.paymentUrl ?? route.params.paymentUrl;
    if (!url || !trustedPaymentUrl(url)) {
      setError('다시 열 수 있는 안전한 카카오페이 결제 주소가 없습니다.');
      return;
    }
    try {
      await Linking.openURL(url);
      setError(null);
    } catch {
      setError('카카오페이 결제창을 열지 못했습니다.');
    }
  }
  async function cancel() {
    setBusy(true);
    try {
      await api.post<Order>(
        `/api/orders/${encodeURIComponent(orderId)}/cancel`,
      );
      order.reload();
    } catch (e) {
      setError(e instanceof Error ? e.message : '결제를 취소하지 못했습니다.');
    } finally {
      setBusy(false);
    }
  }
  return (
    <Screen
      navigation={navigation}
      title="결제 진행 중"
      contentStyle={styles.content}
      footer={<View style={orderStyles.footer}>
        <Button label="카카오톡 다시 열기" variant="kakao" onPress={reopen}
          style={orderStyles.kakaoButton} textStyle={orderStyles.kakaoLabel} />
        <Button label="결제 취소" variant="quiet" loading={busy} onPress={cancel} />
      </View>}
    >
      <View style={styles.hero}>
        <View style={styles.orbit}>
        <Animated.View
          style={[StyleSheet.absoluteFill, {
            transform: [
              {
                rotate: rotation.interpolate({
                  inputRange: [0, 1],
                  outputRange: ['0deg', '360deg'],
                }),
              },
            ],
          }]}
        >
          <Svg width={96} height={96} viewBox="0 0 96 96">
            <Circle cx={48} cy={48} r={44} fill="none" stroke={tokens.line} strokeWidth={4} />
            <Circle cx={48} cy={48} r={44} fill="none" stroke={tokens.deal}
              strokeWidth={4} strokeDasharray={[88, 189]} strokeLinecap="round" />
          </Svg>
        </Animated.View>
        <View style={styles.icon}><MessageCircle size={32} color={tokens.ink} /></View>
        </View>
        <Txt size={22} bold style={styles.title}>
          {'카카오톡에서\n결제를 진행해 주세요'}
        </Txt>
        <Txt size={15} color={tokens.textSecondary} style={styles.center}>
          결제를 마친 뒤 ‘앱으로 돌아가기’를 선택해 주세요
        </Txt>
      </View>
      <Card style={styles.details}>
          <OrderAmount label="결제 금액" amount={order.data?.total} />
          <View style={orderStyles.shadowlessLine} />
          <DetailRow label="매장">
            {order.data?.cafeName ?? '확인 중'}
          </DetailRow>
          <DetailRow label="주문번호">{order.data?.id ?? orderId}</DetailRow>
          {order.data && (
            <OrderTimer
              endsAt={paymentDeadline(order.data.createdAt)}
              label="결제 인증 제한 시간"
            />
          )}
      </Card>
        <View>
          {[
            '주문서 만들기',
            '카카오페이 결제 준비',
            '카카오톡에서 결제 인증',
            '결제 승인 확인',
          ].map((label, index) => (
            <Row key={label} style={styles.step}>
              {index < 3 && <View style={[styles.rail, index < 2 && styles.railDone]} />}
              <View
                style={[styles.dot, index < 2 && styles.done, index === 2 && styles.progress]}
              >
                {index < 2 && <Check size={16} color={tokens.white} />}
              </View>
              <Txt
                size={15}
                bold={index < 3}
                color={index === 3 ? tokens.muted : tokens.ink}
              >
                {label}
              </Txt>
              {index === 2 && (
                <View style={styles.badge}><Txt size={12} bold color={tokens.amberInk}>진행 중</Txt></View>
              )}
            </Row>
          ))}
        </View>
      {(order.error || error) && (
        <Empty message={error ?? order.error!} onRetry={order.reload} />
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: { paddingTop: tokens.space.page, gap: tokens.space.wide },
  hero: { alignItems: 'center', gap: tokens.space.md },
  orbit: { width: 96, height: 96, alignItems: 'center', justifyContent: 'center', marginBottom: tokens.space.xs },
  icon: { width: 72, height: 72, borderRadius: 36, backgroundColor: tokens.white, alignItems: 'center', justifyContent: 'center' },
  center: { textAlign: 'center' },
  title: { fontFamily: tokens.fontExtrabold, textAlign: 'center' },
  details: { gap: tokens.space.md },
  step: { minHeight: 42, alignItems: 'flex-start', gap: tokens.space.compact, position: 'relative' },
  rail: { position: 'absolute', left: 11, top: 23, width: 2, height: 19, backgroundColor: tokens.line },
  railDone: { backgroundColor: tokens.green },
  dot: { width: 24, height: 24, borderRadius: 12, borderWidth: 2, borderColor: tokens.line, backgroundColor: tokens.white, alignItems: 'center', justifyContent: 'center' },
  done: { backgroundColor: tokens.green, borderColor: tokens.green },
  progress: { borderColor: tokens.deal, borderWidth: 7 },
  badge: { borderRadius: 6, paddingHorizontal: 7, paddingVertical: 3, backgroundColor: tokens.dealSoft },
});
