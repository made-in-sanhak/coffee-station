import React, { useEffect, useRef, useState } from 'react';
import { Animated, AppState, Easing, Linking, ScrollView, StyleSheet, View } from 'react-native';
import { Check, MessageCircle } from 'lucide-react-native';
import Svg, { Circle, Path } from 'react-native-svg';
import { CoffeeLoading } from '../../components/common/CoffeeLoading';
import { useReducedMotion } from '../../components/common/Pressable';
import { api } from '../../app/api';
import { useOrder } from './useOrder';
import { Button, Empty, Screen, tokens } from '../../app/ui';
import type { Order } from '../../app/domain';
import type { RootStackScreenProps } from '../../navigation/types';
import {
  InfoRow,
  OText,
  OrderAmount,
  OrderButton,
  OrderHeader,
  OrderTimer,
  Pill,
  orderStyles,
} from './OrderParts';
import {
  isPaymentReturn,
  paymentDestination,
  trustedPaymentUrl,
  paymentDeadline,
} from './orderFlow';

const STEPS = [
  '주문서 만들기',
  '카카오페이 결제 준비',
  '카카오톡에서 결제 인증',
  '결제 승인 확인',
];

export default function PaymentPendingScreen({
  navigation,
  route,
}: RootStackScreenProps<'PaymentPending'>) {
  const { orderId, paymentUrl } = route.params;
  const returned = !!paymentUrl && isPaymentReturn(paymentUrl, orderId);
  const reduced = useReducedMotion();
  const order = useOrder(orderId, 2500);
  const [error, setError] = useState<string | null>(null),
    [busy, setBusy] = useState(false);
  const opened = useRef<string | null>(null);
  useEffect(() => {
    if (!paymentUrl || returned || !trustedPaymentUrl(paymentUrl)) return;
    const open = () => {
      if (navigation.isFocused?.() === false || opened.current === paymentUrl) return;
      opened.current = paymentUrl;
      void Linking.openURL(paymentUrl).catch(() => {
        setError('카카오페이 결제창을 열지 못했습니다. 아래 버튼으로 다시 열어 주세요.');
      });
    };
    if (navigation.isFocused?.() === false) return navigation.addListener?.('focus', open);
    open();
  }, [navigation, paymentUrl, returned]);
  const rotation = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (returned || reduced) return;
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
  }, [rotation, returned, reduced]);
  const reload = order.reload;
  useEffect(() => {
    const subscription = AppState.addEventListener('change', state => {
      if (state === 'active') reload();
    });
    const links = Linking.addEventListener('url', event => {
      if (isPaymentReturn(event.url, orderId)) reload();
    });
    return () => {
      subscription.remove();
      links.remove();
    };
  }, [reload, orderId]);
  const finished = useRef<string | null>(null);
  const status = order.data?.status;
  useEffect(() => {
    if (!status) return;
    const destination = paymentDestination(status);
    if (!destination) return;
    const finish = () => {
      if (finished.current === orderId || navigation.isFocused?.() === false) return;
      finished.current = orderId;
      if (destination === 'OrderComplete') {
        navigation.replace('OrderComplete', { orderId });
      } else {
        navigation.replace('PaymentFailure', {
          orderId,
          paymentRequestKey: route.params.paymentRequestKey,
          reason: status === 'CANCELLED' ? '결제가 취소되었어요.' : '결제가 승인되지 않았어요.',
        });
      }
    };
    // 다른 화면을 보고 있을 때 도착한 최종 결과도 이 주문이 다시 보일 때 한 번만 반영한다.
    if (navigation.isFocused?.() === false) return navigation.addListener?.('focus', finish);
    finish();
  }, [navigation, status, orderId, route.params.paymentRequestKey]);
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
  // 주문을 취소하거나 서버 상태를 바꾸지 않고 메인으로 나간다. 진행 중인 주문은 홈에서 다시 열 수 있다.
  const leave = () => navigation.reset({ index: 0, routes: [{ name: 'Home' }] });
  const leaveButton = <Button label="나중에 확인하기" variant="quiet" onPress={leave} />;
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
  if (returned || (!order.data && order.error)) {
    return (
      <Screen title="결제 상태 확인" navigation={navigation}>
        {order.error
          ? <Empty message={order.error} onRetry={order.reload} />
          : (
              <CoffeeLoading label="서버에서 주문 상태를 확인하고 있어요.">
                <Button label="결제 상태 다시 확인" variant="outline" onPress={order.reload} />
              </CoffeeLoading>
            )}
        {leaveButton}
      </Screen>
    );
  }
  return (
    <Screen
      navigation={navigation}
      header={false}
      scroll={false}
      contentStyle={styles.frame}
      footer={<View style={orderStyles.footer}>
        <OrderButton label="카카오톡 다시 열기" tone="kakao" onPress={reopen}
          icon={MessageCircle} iconSize={22} />
        <OrderButton label="결제 취소" tone="quiet" loading={busy} onPress={cancel} />
        {leaveButton}
      </View>}
    >
      <OrderHeader
        title="결제 진행 중"
        onClose={() => (navigation.canGoBack?.() ? navigation.goBack() : navigation.navigate('Home'))}
      />
      <ScrollView style={styles.scroll} contentContainerStyle={styles.content}>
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
                <Circle cx={48} cy={48} r={40} fill="none" stroke={tokens.surfaceTint} strokeWidth={8} />
                <Path d="M48 8 A40 40 0 1 1 8 48" fill="none" stroke={tokens.kakao}
                  strokeWidth={8} strokeLinecap="round" />
              </Svg>
            </Animated.View>
            <View style={styles.ring}><MessageCircle size={32} color={tokens.ink} /></View>
          </View>
          <OText size={22} weight={800} lineHeight={28.6} tracking={-0.55} align="center" style={styles.title}>
            {'카카오톡에서\n결제를 진행해 주세요'}
          </OText>
          <OText size={15} color={tokens.textSecondary} lineHeight={22.5} align="center" style={styles.subtitle}>
            결제를 마치면 이 화면으로 자동으로 돌아와요
          </OText>
        </View>
        <View style={[orderStyles.card, styles.details]}>
          <OrderAmount label="결제 금액" amount={order.data?.total} />
          <InfoRow label="매장" style={styles.storeRow}>
            {order.data?.cafeName ?? '확인 중'}
          </InfoRow>
          <InfoRow label="주문번호" digits style={styles.orderRow}>{order.data?.id ?? orderId}</InfoRow>
          {order.data && (
            <View style={styles.timer}>
              {/* 주문 금액은 주문을 만들 때 정해지고 결제 인증 제한 시간까지 그대로 유지된다. */}
              <OrderTimer
                endsAt={paymentDeadline(order.data.createdAt)}
                label="결제 인증 제한 시간"
              />
            </View>
          )}
        </View>
        <View style={styles.steps}>
          {STEPS.map((label, index) => (
            <View key={label} style={styles.step}>
              {index < 3 && <View style={[styles.rail, index < 2 && styles.railDone]} />}
              <View
                style={[styles.dot, index < 2 && styles.done, index === 2 && styles.progress]}
              >
                {index < 2 && <Check size={16} color={tokens.white} strokeWidth={3} />}
              </View>
              <OText
                size={15}
                weight={index < 2 ? 700 : index === 2 ? 800 : 600}
                color={index === 3 ? tokens.textFaint : tokens.ink}
                lineHeight={21.75}
              >
                {label}
              </OText>
              {index === 2 && <Pill tone="deal" small>진행 중</Pill>}
            </View>
          ))}
        </View>
        {(order.error || error) && (
          <Empty message={error ?? order.error!} onRetry={order.reload} />
        )}
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  frame: { paddingHorizontal: 0, paddingTop: 0, paddingBottom: 0, gap: 0 },
  scroll: { flex: 1 },
  content: { flexGrow: 1, paddingHorizontal: tokens.space.page, paddingTop: tokens.space.page, paddingBottom: tokens.space.wide },
  hero: { alignItems: 'center' },
  orbit: { width: 96, height: 96, alignItems: 'center', justifyContent: 'center' },
  ring: { width: 72, height: 72, borderRadius: 36, backgroundColor: tokens.white, alignItems: 'center', justifyContent: 'center' },
  title: { marginTop: tokens.space.page },
  subtitle: { marginTop: tokens.space.sm },
  details: { marginTop: tokens.space.wide, paddingHorizontal: tokens.space.board, paddingVertical: tokens.space.card },
  storeRow: { marginTop: 15 },
  orderRow: { marginTop: 14 },
  timer: { marginTop: tokens.space.board },
  steps: { marginTop: tokens.space.wide, marginBottom: tokens.space.sm },
  step: { height: 41.75, flexDirection: 'row', alignItems: 'flex-start', gap: tokens.space.compact },
  rail: { position: 'absolute', left: 11, top: 24, width: 2, height: 19.75, backgroundColor: tokens.line },
  railDone: { backgroundColor: tokens.green },
  dot: { width: 24, height: 24, borderRadius: 12, borderWidth: 2, borderColor: tokens.line, backgroundColor: tokens.white, alignItems: 'center', justifyContent: 'center' },
  done: { backgroundColor: tokens.green, borderColor: tokens.green },
  progress: { borderColor: tokens.deal, borderWidth: 7 },
});
