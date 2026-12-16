import React, { useCallback, useEffect, useState } from 'react';
import { BackHandler, Linking, ScrollView, StatusBar, StyleSheet, View } from 'react-native';
import { Pressable } from '../../components/common/Pressable';
import { ScreenInsets } from '../../components/common/ScreenInsets';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';
import { Check, ChevronLeft, ChevronRight, CupSoda, Info, Pencil, Route } from 'lucide-react-native';
import { CoffeeLoading } from '../../components/common/CoffeeLoading';
import { api } from '../../app/api';
import { useOrder } from './useOrder';
import {
  Board,
  Button,
  Empty,
  Screen,
  formatMoney,
  tokens,
} from '../../app/ui';
import type { Cafe, Order } from '../../app/domain';
import type { RootStackScreenProps } from '../../navigation/types';
import { canCancelOrder, paymentDestination } from './orderFlow';
import { InfoRow, OText, OrderButton, formatOrderTime, orderStyles } from './OrderParts';

const STAGES = ['결제 완료', '주문 수락', '제조 중', '픽업 대기'];

export default function OrderCompleteScreen({
  navigation,
  route,
}: RootStackScreenProps<'OrderComplete'>) {
  const order = useOrder(route.params.orderId, 4000);
  const leave = useCallback(() => navigation.canGoBack?.() ? navigation.goBack() : navigation.popTo('Home'), [navigation]);
  useEffect(() => {
    const back = BackHandler.addEventListener('hardwareBackPress', () => {
      if (navigation.isFocused?.() === false) return false;
      leave();
      return true;
    });
    return () => back.remove();
  }, [navigation, leave]);
  const [error, setError] = useState<string | null>(null),
    [busy, setBusy] = useState(false);
  useEffect(() => {
    if (order.data?.status === 'CANCELLED' || order.data?.status === 'FAILED')
      navigation.replace('PaymentFailure', {
        orderId: route.params.orderId,
        reason: '주문이 취소되었어요.',
      });
  }, [navigation, order.data?.status, route.params.orderId]);
  async function cancel() {
    setBusy(true);
    try {
      await api.post<Order>(
        `/api/orders/${encodeURIComponent(route.params.orderId)}/cancel`,
      );
      order.reload();
    } catch (e) {
      setError(e instanceof Error ? e.message : '취소하지 못했습니다.');
    } finally {
      setBusy(false);
    }
  }
  async function directions() {
    if (!order.data) return;
    try {
      const cafe = await api.get<Cafe>(
        `/api/cafes/${encodeURIComponent(order.data.cafeId)}`,
      );
      if (!Number.isFinite(cafe.latitude) || !Number.isFinite(cafe.longitude))
        throw new Error('매장 위치를 확인할 수 없습니다.');
      await Linking.openURL(
        `https://map.kakao.com/link/to/${encodeURIComponent(cafe.name)},${
          cafe.latitude
        },${cafe.longitude}`,
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : '길찾기를 열지 못했습니다.');
    }
  }
  const o = order.data;
  if (!o || paymentDestination(o.status) !== 'OrderComplete')
    return (
      <Screen navigation={navigation} title="주문 확인">
        {order.loading
          ? <CoffeeLoading label="서버에서 결제 승인을 확인하고 있어요." />
          : <Empty message={order.error ?? '서버에서 결제 승인을 확인하고 있어요.'} onRetry={order.reload} />}
        {o?.status === 'PENDING_PAYMENT' && (
          <Button
            label="결제 상태 확인"
            onPress={() =>
              navigation.replace('PaymentPending', { orderId: o.id })
            }
          />
        )}
      </Screen>
    );
  const current =
    o.status === 'PAID'
      ? 1
      : o.status === 'ACCEPTED'
      ? 2
      : o.status === 'READY'
      ? 3
      : 4;
  const paidAt = formatOrderTime(o.paidAt);
  return (
    // 머리는 가격판과 같은 짙은 초록이라 상태 표시줄 뒤까지 같은 색으로 칠한다.
    <ScreenInsets style={styles.screen} edges={['top', 'left', 'right']}>
      <StatusBar barStyle="light-content" />
      <ScrollView style={styles.scroll} contentContainerStyle={styles.scrollContent}>
        <View style={styles.hero}>
          <View style={styles.titleRow}>
            <Pressable accessibilityRole="button" accessibilityLabel="이전 화면" hitSlop={12} onPress={leave}>
              <ChevronLeft size={24} color={tokens.white} />
            </Pressable>
            <View style={styles.check}><Check size={16} color={tokens.ink} strokeWidth={3} /></View>
            <OText size={17} weight={800} color={tokens.white} lineHeight={24.65}>
              결제가 완료됐어요
            </OText>
          </View>
          <View accessibilityLiveRegion="polite">
            <OText size={14} color={tokens.v2.onBoardSubtle} lineHeight={20.3} style={styles.status}>
              {o.cancellationPending
                ? '환불 처리 결과를 확인하고 있어요'
                : `${o.cafeName}에서 `}
              {!o.cancellationPending &&
                (current === 1
                  ? '주문을 확인하고 있어요'
                  : current === 2
                  ? '제조하고 있어요'
                  : current === 3
                  ? '픽업 준비를 마쳤어요'
                  : '픽업을 완료했어요')}
            </OText>
          </View>
          <Board style={styles.pickupBoard}>
            <View pointerEvents="none" style={StyleSheet.absoluteFill}>
              <Svg width="100%" height="100%">
                <Defs>
                  <LinearGradient id="pickup-sheen" x1="0" y1="0" x2="0" y2="1">
                    <Stop offset="0" stopColor={tokens.white} stopOpacity={0.06} />
                    <Stop offset="0.4" stopColor={tokens.white} stopOpacity={0} />
                  </LinearGradient>
                </Defs>
                <Rect width="100%" height="100%" fill="url(#pickup-sheen)" />
              </Svg>
            </View>
            <OText size={13} weight={600} color={tokens.onDarkMuted} lineHeight={18.85} align="center">
              픽업 번호
            </OText>
            {o.pickupCode ? (
              <View accessible accessibilityLabel={'픽업 번호 ' + o.pickupCode} style={styles.pickupNumber}>
                {[...o.pickupCode].map((digit, index) => (
                  <View key={index} style={styles.digitTile}>
                    <OText digits={800} size={68.64} color={tokens.deal} lineHeight={78} align="center" adjust>
                      {digit}
                    </OText>
                  </View>
                ))}
              </View>
            ) : (
              <OText size={22} weight={800} color={tokens.deal} align="center" style={styles.pickupWaiting}>
                발급 대기
              </OText>
            )}
            <OText size={13} color={tokens.v2.onBoardSubtle} lineHeight={18.85} align="center">
              카운터에서 이 번호를 보여 주세요
            </OText>
          </Board>
        </View>
        <View style={styles.sheet}>
          <View style={styles.progress}>
            {STAGES.map((label, index) => (
              <View key={label} style={styles.stage}>
                <View style={styles.bar}>
                  {index < current && <View style={[styles.barFill, styles.barDone]} />}
                  {index === current && <View style={[styles.barFill, styles.barCurrent]} />}
                </View>
                <OText
                  size={12}
                  weight={700}
                  lineHeight={17.4}
                  align="center"
                  color={index < current ? tokens.green : index === current ? tokens.ink : tokens.textFaint}
                >
                  {label}
                </OText>
              </View>
            ))}
          </View>
          {current === 1 && !o.cancellationPending && (
            <View style={[orderStyles.card, styles.notice]}>
              <Info size={18} color={tokens.textSecondary} />
              <OText size={14} color={tokens.textSecondary} lineHeight={21} style={styles.grow}>
                주문 수락과 픽업 준비 상태는 이 화면에서 확인할 수 있어요.
              </OText>
            </View>
          )}
          <View style={[orderStyles.card, styles.details]}>
            <InfoRow label="메뉴">
              {o.menuName} × {o.quantity}
            </InfoRow>
            <InfoRow label="결제" style={styles.detailRow}>
              카카오페이 · {formatMoney(o.total)}
            </InfoRow>
            <InfoRow label="결제 일시" style={styles.detailRow}>
              {paidAt ?? '서버 확인 중'}
            </InfoRow>
          </View>
          <View style={[orderStyles.card, styles.next]}>
            <Pressable
              accessibilityRole="button"
              accessibilityState={{ disabled: o.status !== 'PICKED_UP' }}
              disabled={o.status !== 'PICKED_UP'}
              onPress={() => navigation.navigate('ReviewWrite', { cafeId: o.cafeId })}
              style={styles.nextRow}
            >
              <View style={styles.featureIcon}><Pencil size={18} color={tokens.amberInk} /></View>
              <View style={styles.grow}>
                <OText size={15} weight={700} lineHeight={21.75}>픽업하고 리뷰 남기기</OText>
                <OText size={13} color={tokens.muted} lineHeight={18.85}>
                  {'음료를 받은 뒤 리뷰를 쓸 수 있고, 마신 양은\n카페인 기록에서 남겨요'}
                </OText>
              </View>
              <ChevronRight size={18} color={tokens.ink} />
            </Pressable>
            {o.status === 'PICKED_UP' && <Pressable
              accessibilityRole="button"
              onPress={() => navigation.navigate('Caffeine', { orderId: o.id, dealId: o.dealId, menuName: o.menuName, quantity: o.quantity, cafeName: o.cafeName })}
              style={[styles.nextRow, styles.nextDivider]}
            >
              <View style={[styles.featureIcon, styles.caffeineIcon]}><CupSoda size={18} color={tokens.green} /></View>
              <OText size={15} weight={700} style={styles.grow}>마신 양 기록하기</OText>
              <ChevronRight size={18} color={tokens.ink} />
            </Pressable>}
          </View>
          {error && (
            <OText size={12} color={tokens.errorInk} style={styles.error}>
              {error}
            </OText>
          )}
        </View>
      </ScrollView>
      <ScreenInsets edges={['bottom']} style={styles.footerArea}>
        <View style={orderStyles.footer}>
          <View style={styles.actions}>
            <OrderButton label="주문 취소" tone="outline"
              disabled={!!o.cancellationPending || !canCancelOrder(o.status)}
              loading={busy} onPress={cancel} style={styles.cancelButton} />
            <OrderButton label="매장 가는 길" tone="green" onPress={directions} style={styles.grow}
              icon={Route} />
          </View>
          <OText size={13} color={tokens.muted} lineHeight={18.85} align="center" style={styles.caption}>
            주문 취소는 매장이 수락하기 전까지만 돼요
          </OText>
          <OrderButton label="홈으로 돌아가기" tone="quiet" onPress={() => navigation.popTo('Home')} />
        </View>
      </ScreenInsets>
    </ScreenInsets>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: tokens.board },
  scroll: { flex: 1 },
  scrollContent: { flexGrow: 1 },
  grow: { flex: 1 },
  hero: { paddingHorizontal: tokens.space.page, paddingTop: 14, paddingBottom: 26 },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: tokens.space.sm },
  check: { width: 28, height: 28, borderRadius: 14, alignItems: 'center', justifyContent: 'center', backgroundColor: tokens.deal },
  status: { marginTop: tokens.space.sm },
  pickupBoard: { marginTop: tokens.space.page, paddingTop: 19, paddingBottom: 19, gap: 0, backgroundColor: tokens.boardDark },
  pickupNumber: { flexDirection: 'row', justifyContent: 'center', gap: 3, marginTop: 13, marginBottom: 19 },
  digitTile: { flex: 1, maxWidth: 48, height: 78, borderRadius: 6, alignItems: 'center', justifyContent: 'center', overflow: 'hidden', backgroundColor: tokens.boardDigit },
  pickupWaiting: { marginVertical: tokens.space.page },
  sheet: { flexGrow: 1, paddingHorizontal: tokens.space.page, paddingTop: tokens.space.wide, paddingBottom: tokens.space.wide, borderTopLeftRadius: 28, borderTopRightRadius: 28, backgroundColor: tokens.bg },
  progress: { flexDirection: 'row', gap: tokens.space.xs },
  stage: { flex: 1, gap: 7 },
  bar: { height: 6, borderRadius: 3, overflow: 'hidden', backgroundColor: tokens.line },
  barFill: { position: 'absolute', top: 0, bottom: 0, left: 0 },
  barDone: { right: 0, backgroundColor: tokens.green },
  // 지금 단계는 60%만 노랗게 채워 진행 중임을 보여 준다.
  barCurrent: { width: '60%', backgroundColor: tokens.deal },
  notice: { flexDirection: 'row', alignItems: 'center', gap: tokens.space.compact, minHeight: 49, marginTop: 17, paddingHorizontal: tokens.space.card, paddingVertical: 14, borderRadius: tokens.radius.control },
  details: { marginTop: tokens.space.md, paddingHorizontal: tokens.space.board, paddingVertical: tokens.space.page },
  detailRow: { marginTop: 14 },
  next: { marginTop: tokens.space.compact, paddingHorizontal: tokens.space.card },
  nextRow: { flexDirection: 'row', alignItems: 'center', gap: tokens.space.md, minHeight: 87, paddingVertical: tokens.space.md },
  nextDivider: { minHeight: 64, borderTopWidth: 1, borderTopColor: tokens.surfaceTint },
  featureIcon: { width: 36, height: 36, borderRadius: 11, alignItems: 'center', justifyContent: 'center', backgroundColor: tokens.dealSoft },
  caffeineIcon: { backgroundColor: tokens.greenLight },
  error: { marginTop: tokens.space.md },
  footerArea: { backgroundColor: tokens.bg },
  actions: { flexDirection: 'row', gap: tokens.space.compact },
  cancelButton: { width: 120, paddingHorizontal: 0 },
  caption: { marginTop: 5 },
});
