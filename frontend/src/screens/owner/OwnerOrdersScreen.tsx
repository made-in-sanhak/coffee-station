import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { ChevronLeft, Timer } from 'lucide-react-native';
import { api, useResource } from '../../app/api';
import { Button, Empty, Screen, formatMoney, tokens } from '../../app/ui';
import type { Order, OwnerDashboard } from '../../app/domain';
import type { RootStackScreenProps } from '../../navigation/types';
import { Badge, DetailRow, P, Row, Txt, s } from './ownerUi';
import OrderReception, { useOrderReception } from './OrderReception';
import { remainingTime } from '../order/orderFlow';

export default function OwnerOrdersScreen({
  navigation,
  route,
}: RootStackScreenProps<'OwnerOrders'>) {
  const orders = useResource<Order[]>('/api/owner/orders', {
    cafeId: route.params?.cafeId,
  });
  const dashboard = useResource<OwnerDashboard>('/api/owner/dashboard', {
    cafeId: route.params?.cafeId,
  });
  const reception = useOrderReception(route.params?.cafeId ?? dashboard.data?.selectedCafeId);
  const [tab, setTab] = useState('new'),
    [busy, setBusy] = useState<string | null>(null),
    [error, setError] = useState<string | null>(null);
  const working = useRef(false);
  const [focused, setFocused] = useState(navigation.isFocused?.() !== false);
  const { reload: reloadOrders } = orders;
  const { reload: reloadDashboard } = dashboard;
  useEffect(() => {
    const focus = navigation.addListener?.('focus', () => {
      setFocused(true);
      reloadOrders();
      reloadDashboard();
    });
    const blur = navigation.addListener?.('blur', () => setFocused(false));
    return () => {
      focus?.();
      blur?.();
    };
  }, [navigation, reloadOrders, reloadDashboard]);
  useEffect(() => {
    if (!focused) return;
    const timer = setInterval(reloadOrders, 4000);
    return () => clearInterval(timer);
  }, [reloadOrders, focused]);
  async function transition(
    order: Order,
    action: 'accept' | 'reject' | 'ready' | 'complete',
  ) {
    if (working.current || order.cancellationPending) return;
    working.current = true;
    setBusy(order.id);
    setError(null);
    try {
      await api.post<Order>(
        `/api/owner/orders/${encodeURIComponent(order.id)}/${action}`,
      );
      orders.reload();
      dashboard.reload();
    } catch (e) {
      setError(e instanceof Error ? e.message : '주문을 변경하지 못했습니다.');
    } finally {
      working.current = false;
      setBusy(null);
    }
  }
  const list = orders.data ?? [],
    count = (status: Order['status']) =>
      list.filter(o => o.status === status).length;
  const visible = list.filter(o =>
    tab === 'new'
      ? o.status === 'PAID'
      : tab === 'making'
      ? o.status === 'ACCEPTED'
      : tab === 'ready'
      ? o.status === 'READY'
      : tab === 'cancelled'
      ? ['CANCELLED', 'FAILED'].includes(o.status)
      : o.status === 'PICKED_UP',
  );
  return (
    <Screen
      navigation={navigation}
      header={false}
      headerTone="dark"
      contentStyle={styles.content}
    >
      <View style={styles.darkHeader}>
        <Row style={styles.headerTitle}>
          <Pressable accessibilityRole="button" accessibilityLabel="이전 화면" onPress={() => navigation.goBack()} hitSlop={8}>
            <ChevronLeft size={24} color={tokens.white} />
          </Pressable>
          <Txt size={22} bold color={tokens.white} style={s.grow}>주문 접수</Txt>
          <Txt size={14} bold color={tokens.white}>{reception.label}</Txt>
          <OrderReception {...reception} />
        </Row>
        <Row>
          <OrderMetric label="오늘 주문" value={dashboard.data?.todayOrders} unit="건" highlight />
          <OrderMetric label="오늘 매출" value={dashboard.data?.todaySales} unit="원" />
          <View style={styles.metric}>
            <Txt size={12} color={tokens.onDarkMuted}>정산 예정</Txt>
            <Txt size={13} bold color={tokens.white}>수수료 차감 후</Txt>
          </View>
        </Row>
      </View>
      <View style={styles.tabs}>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.tabsContent}>
          {[
            ['new', `신규 ${count('PAID')}`],
            ['making', `제조 중 ${count('ACCEPTED')}`],
            ['ready', '픽업 대기'],
            ['done', `완료 ${count('PICKED_UP')}`],
            ['cancelled', '취소'],
          ].map(([id, label]) => (
            <Pressable key={id} accessibilityRole="tab" accessibilityLabel={label} accessibilityState={{ selected: tab === id }}
              onPress={() => setTab(id)} style={[styles.tab, tab === id && styles.activeTab]}>
              <Txt size={16} bold color={tab === id ? tokens.ink : tokens.muted}>{label}</Txt>
            </Pressable>
          ))}
        </ScrollView>
      </View>
      {orders.loading && (
        <ActivityIndicator
          accessibilityLabel="주문 불러오는 중"
          color={P.green}
        />
      )}
      {dashboard.error && (
        <Empty message={dashboard.error} onRetry={dashboard.reload} />
      )}
      {(orders.error || error) && (
        <Empty message={error ?? orders.error!} onRetry={orders.reload} />
      )}
      {!orders.loading && !orders.error && !visible.length && (
        <Empty message="해당 상태의 주문이 없습니다." />
      )}
      {visible.map(o => (
        <View
          key={o.id}
          style={{
            borderRadius: 16,
            borderWidth: o.status === 'PAID' ? 1.5 : 1,
              borderColor: o.status === 'PAID' ? tokens.deal : P.border,
            backgroundColor: P.white,
            padding: 16,
            gap: 10,
          }}
        >
          <Row>
            <Txt size={o.status === 'PAID' ? 32 : 28} style={styles.digits}>
              {o.pickupCode ?? o.id}
            </Txt>
            <View style={[styles.orderType, o.dealId && styles.dealType]}>
              <Txt size={12} bold>{o.dealId ? '타임딜' : '일반'}</Txt>
            </View>
            {o.status !== 'PAID' && (
            <Badge
              tone={
                o.status === 'ACCEPTED'
                  ? 'brown'
                  : 'green'
              }
            >
              {o.status === 'ACCEPTED'
                ? '제조 중'
                : o.status === 'READY'
                ? '픽업 대기'
                : o.status === 'CANCELLED'
                ? '취소됨'
                : o.status === 'FAILED'
                ? '결제 실패'
                : '완료'}
            </Badge>
            )}
            <Txt size={11} color={P.muted} style={s.detailValue}>
              {Math.max(
                0,
                Math.floor((Date.now() - Date.parse(o.createdAt)) / 60000),
              )}
              분 전
            </Txt>
          </Row>
          <Txt size={17} bold>
            {o.menuName} × {o.quantity}
          </Txt>
          {o.requestNote && (
            <View
              style={{
                backgroundColor: tokens.dealSoft,
                paddingHorizontal: 10,
                paddingVertical: 8,
                borderRadius: 10,
              }}
            >
              <Txt size={14} color={tokens.amberInk}>{o.requestNote}</Txt>
            </View>
          )}
          <DetailRow label="픽업">
            {o.pickupMinutes === 20
              ? '20분 후'
              : o.pickupMinutes === 30
              ? '30분 후'
              : '바로 (약 10분)'}
          </DetailRow>
          <DetailRow label="결제" color={P.green}>
            {o.status === 'CANCELLED'
              ? o.paidAt
                ? '결제 취소 · 환불 완료'
                : '결제 전 취소'
              : o.status === 'FAILED'
              ? '결제 실패'
              : '카카오페이 결제 완료'}{' '}
            · {formatMoney(o.total)}
          </DetailRow>
          {o.cancellationPending && (
            <Txt size={13} bold color={P.red}>
              환불 처리 결과를 확인하고 있어요
            </Txt>
          )}
          {o.status === 'PAID' && (
            <OrderAcceptanceTimer paidAt={o.paidAt} />
          )}
          {o.status === 'PAID' && (
            <Row>
              <View style={s.grow}>
                <Button
                  label="거절 · 환불"
                  variant="outline"
                  loading={busy === o.id}
                  disabled={!!busy || !!o.cancellationPending}
                  onPress={() => {
                    void transition(o, 'reject');
                  }}
                />
              </View>
              <View style={styles.accept}>
                <Button
                  label="수락하기"
                  loading={busy === o.id}
                  disabled={!!busy || !!o.cancellationPending}
                  onPress={() => {
                    void transition(o, 'accept');
                  }}
                />
              </View>
            </Row>
          )}
          {o.status === 'ACCEPTED' && (
            <Button
              label="픽업 준비 완료 알리기"
              variant="soft"
              loading={busy === o.id}
              disabled={!!busy || !!o.cancellationPending}
              onPress={() => {
                void transition(o, 'ready');
              }}
            />
          )}
          {o.status === 'READY' && (
            <Button
              label="픽업 완료"
              loading={busy === o.id}
              disabled={!!busy || !!o.cancellationPending}
              onPress={() => {
                void transition(o, 'complete');
              }}
            />
          )}
        </View>
      ))}
    </Screen>
  );
}

function OrderMetric({ label, value, unit, highlight = false }: { label: string; value?: number; unit: string; highlight?: boolean }) {
  return (
    <View style={styles.metric}>
      <Txt size={12} color={tokens.onDarkMuted}>{label}</Txt>
      <Row>
        <Txt size={28} color={highlight ? tokens.deal : tokens.white} style={styles.digits}>{value?.toLocaleString('ko-KR') ?? '—'}</Txt>
        {typeof value === 'number' && <Txt size={12} color={tokens.white}>{unit}</Txt>}
      </Row>
    </View>
  );
}

function OrderAcceptanceTimer({ paidAt }: { paidAt?: string }) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);
  const duration = 3 * 60 * 1000;
  const paidTime = paidAt ? Date.parse(paidAt) : NaN;
  const deadline = Number.isFinite(paidTime) ? new Date(paidTime + duration).toISOString() : undefined;
  const ratio = deadline ? Math.max(0, Math.min(1, (Date.parse(deadline) - now) / duration)) : 1;
  return (
    <View style={styles.timer}>
      <Row>
        <Timer size={16} color={tokens.amberInk} />
        <Txt size={12} bold color={tokens.amberInk}>
          {deadline ? remainingTime(deadline, now) : '3분'} 안에 수락하지 않으면 자동으로 거절·환불돼요
        </Txt>
      </Row>
      <View style={styles.timerTrack}><View style={[styles.timerFill, { width: (ratio * 100) + '%' as `${number}%` }]} /></View>
    </View>
  );
}

const styles = StyleSheet.create({
  content: { paddingTop: 0, gap: tokens.space.md },
  darkHeader: { marginHorizontal: -tokens.space.page, backgroundColor: tokens.ink, paddingHorizontal: tokens.space.page, paddingVertical: tokens.space.card, gap: tokens.space.md },
  headerTitle: { justifyContent: 'space-between' },
  metric: { flex: 1, gap: tokens.space.xs },
  digits: { fontFamily: tokens.fontNumbersStrong, fontVariant: ['tabular-nums'] },
  tabs: { marginHorizontal: -tokens.space.page, marginTop: -tokens.space.md, backgroundColor: tokens.white },
  tabsContent: { gap: tokens.space.page, paddingHorizontal: tokens.space.page },
  tab: { justifyContent: 'center', minHeight: 46, borderBottomWidth: 2, borderColor: 'transparent' },
  activeTab: { borderColor: tokens.ink },
  orderType: { borderRadius: 6, backgroundColor: tokens.surfaceTint, paddingHorizontal: 7, paddingVertical: 3 },
  dealType: { backgroundColor: tokens.deal },
  accept: { flex: 1.7 },
  timer: { gap: tokens.space.sm },
  timerTrack: { height: 6, backgroundColor: tokens.surfaceTint, borderRadius: 3, overflow: 'hidden' },
  timerFill: { height: '100%', backgroundColor: tokens.deal, borderRadius: 3 },
});
