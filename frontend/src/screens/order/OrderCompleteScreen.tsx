import React, { useEffect, useState } from 'react';
import { Linking, Pressable, StyleSheet, View } from 'react-native';
import { Bell, Check, ChevronRight, Coffee, MessageSquare } from 'lucide-react-native';
import { api, useResource } from '../../app/api';
import {
  Button,
  Board,
  Card,
  Empty,
  Screen,
  formatDate,
  formatMoney,
  tokens,
} from '../../app/ui';
import type { Cafe, Order } from '../../app/domain';
import type { RootStackScreenProps } from '../../navigation/types';
import { DetailRow, P, Row, Txt, s } from '../owner/ownerUi';
import { canCancelOrder, paymentDestination } from './orderFlow';
import { orderStyles } from './OrderParts';

export default function OrderCompleteScreen({
  navigation,
  route,
}: RootStackScreenProps<'OrderComplete'>) {
  const order = useResource<Order>(
    `/api/orders/${encodeURIComponent(route.params.orderId)}`,
  );
  const [error, setError] = useState<string | null>(null),
    [busy, setBusy] = useState(false);
  useEffect(() => {
    const timer = setInterval(order.reload, 4000);
    return () => clearInterval(timer);
  }, [order.reload]);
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
      <Screen navigation={navigation} title="주문 완료">
        <Empty
          message={order.error ?? '서버에서 결제 승인을 확인하고 있어요.'}
          onRetry={order.reload}
        />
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
  return (
    <Screen
      navigation={navigation}
      header={false}
      headerTone="dark"
      contentStyle={styles.content}
      footer={<View style={orderStyles.footer}>
        <Row>
          <Button label="주문 취소" variant="outline"
            disabled={!!o.cancellationPending || !canCancelOrder(o.status)}
            loading={busy} onPress={cancel} style={[orderStyles.outlineButton, styles.cancelButton]} textStyle={styles.darkText} />
          <Button label="매장 가는 길" onPress={directions} style={styles.directionsButton} />
        </Row>
        <Txt size={13} color={P.muted} style={s.mutedCenter}>주문 취소는 매장이 수락하기 전까지만 돼요</Txt>
      </View>}
    >
      <View style={styles.darkHero}>
        <Row>
          <View style={styles.check}><Check size={16} color={tokens.ink} /></View>
          <Txt size={17} bold color={tokens.white}>
          결제가 완료됐어요
          </Txt>
        </Row>
        <Txt size={14} color={tokens.onDarkStrong}>
          {o.cancellationPending
            ? '환불 처리 결과를 확인하고 있어요'
            : `${o.cafeName}에서 `}
          {!o.cancellationPending &&
            (current === 1
              ? '주문을 확인하고 있어요'
              : current === 2
              ? '제조하고 있어요'
              : current === 3
              ? '픽업을 기다리고 있어요'
              : '픽업을 완료했어요')}
        </Txt>
      <Board style={styles.pickupBoard}>
        <Txt size={13} color={tokens.onDarkMuted}>
          픽업 번호
        </Txt>
        {o.pickupCode ? (
          <View accessible accessibilityLabel={'픽업 번호 ' + o.pickupCode} style={styles.pickupNumber}>
            {[...o.pickupCode].map((digit, index) => (
              <View key={index} style={styles.digitTile}>
                <Txt size={63} color={tokens.deal} style={styles.digits}>{digit}</Txt>
              </View>
            ))}
          </View>
        ) : <Txt size={22} bold color={tokens.deal}>발급 대기</Txt>}
        <Txt size={13} color={tokens.onDarkStrong}>
          카운터에서 이 번호를 보여 주세요
        </Txt>
      </Board>
      </View>
      <View style={styles.progress}>
          <View style={styles.progressRail} />
          <Row style={styles.progressSteps}>
            {['결제 완료', '주문 수락', '제조 중', '픽업 대기'].map(
              (label, index) => (
                <View key={label} style={styles.stage}>
                  <View
                    style={[styles.stageDot, index < current && styles.stageDone, index === current && styles.stageCurrent]}
                  >
                    {index < current && <Check size={14} color={tokens.white} />}
                  </View>
                  <Txt
                    size={12}
                    bold={index <= current}
                    color={index <= current ? P.text : P.muted}
                  >
                    {label}
                  </Txt>
                </View>
              ),
            )}
          </Row>
      </View>
      {current === 1 && <Row style={styles.pickupNotice}>
        <Bell size={18} color={tokens.textSecondary} />
        <Txt size={14} color={tokens.textSecondary}>매장이 주문을 받으면 알림으로 알려 드려요</Txt>
      </Row>}
      <Card>
        <View style={{ gap: 8 }}>
          <DetailRow label="메뉴">
            {o.menuName} × {o.quantity}
          </DetailRow>
          <DetailRow label="결제">
            카카오페이 · {formatMoney(o.total)}
          </DetailRow>
          <DetailRow label="결제 일시">
            {o.paidAt
              ? formatDate(o.paidAt, {
                  year: 'numeric',
                  month: '2-digit',
                  day: '2-digit',
                  weekday: 'short',
                  hour: '2-digit',
                  minute: '2-digit',
                  hour12: false,
                })
              : '서버 확인 중'}
          </DetailRow>
        </View>
      </Card>
      <Card>
        <Pressable accessibilityRole="button" accessibilityState={{ disabled: o.status !== 'PICKED_UP' }}
          disabled={o.status !== 'PICKED_UP'} onPress={() => navigation.navigate('ReviewWrite', { cafeId: o.cafeId })}>
          <Row>
            <View style={styles.featureIcon}><MessageSquare size={18} color={tokens.green} /></View>
            <View style={s.grow}>
              <Txt size={15} bold>픽업하고 리뷰 남기기</Txt>
              <Txt size={13} color={tokens.muted}>음료를 받은 뒤 카페와 메뉴에 대한 리뷰를 쓸 수 있어요</Txt>
            </View>
            <ChevronRight size={18} color={tokens.muted} />
          </Row>
        </Pressable>
        {o.status === 'PICKED_UP' && <Pressable accessibilityRole="button"
          onPress={() => navigation.navigate('Caffeine', { orderId: o.id, menuName: o.menuName, quantity: o.quantity })}>
          <Row>
            <View style={styles.featureIcon}><Coffee size={18} color={tokens.green} /></View>
            <Txt size={15} bold style={s.grow}>마신 양 기록하기</Txt>
            <ChevronRight size={18} color={tokens.muted} />
          </Row>
        </Pressable>}
      </Card>
      {error && (
        <Txt size={12} color={P.red}>
          {error}
        </Txt>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: { paddingTop: 0, gap: tokens.space.card },
  darkHero: { marginHorizontal: -tokens.space.page, backgroundColor: tokens.ink, paddingHorizontal: tokens.space.page, paddingVertical: tokens.space.card, gap: tokens.space.md },
  check: { width: 26, height: 26, borderRadius: 13, alignItems: 'center', justifyContent: 'center', backgroundColor: tokens.deal },
  pickupBoard: { alignItems: 'center', paddingVertical: tokens.space.card, gap: tokens.space.md },
  pickupNumber: { flexDirection: 'row', alignSelf: 'stretch', justifyContent: 'center', gap: tokens.space.xs },
  digitTile: { flex: 1, maxWidth: 55, height: 87, borderRadius: 8, alignItems: 'center', justifyContent: 'center', backgroundColor: tokens.boardDigit },
  digits: { fontFamily: tokens.fontNumbersStrong, lineHeight: 72, fontVariant: ['tabular-nums'] },
  progress: { position: 'relative', paddingVertical: tokens.space.sm },
  progressRail: { position: 'absolute', top: 20, left: '12%', right: '12%', height: 2, backgroundColor: tokens.line },
  progressSteps: { justifyContent: 'space-between', alignItems: 'flex-start', gap: 0 },
  stage: { flex: 1, alignItems: 'center', gap: tokens.space.sm },
  stageDot: { width: 24, height: 24, borderRadius: 12, borderWidth: 2, borderColor: tokens.line, backgroundColor: tokens.white, alignItems: 'center', justifyContent: 'center' },
  stageDone: { borderColor: tokens.green, backgroundColor: tokens.green },
  stageCurrent: { borderWidth: 7, borderColor: tokens.deal },
  pickupNotice: { backgroundColor: tokens.surfaceTint, minHeight: 44, borderRadius: tokens.radius.control, paddingHorizontal: tokens.space.card },
  featureIcon: { width: 36, height: 36, borderRadius: 8, alignItems: 'center', justifyContent: 'center', backgroundColor: tokens.greenLight },
  cancelButton: { flex: 1 },
  darkText: { color: tokens.ink },
  directionsButton: { flex: 1.6, minHeight: tokens.size.action, borderRadius: tokens.radius.control },
});
