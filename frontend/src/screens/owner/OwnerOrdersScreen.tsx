import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, View } from 'react-native';
import { Pressable } from '../../components/common/Pressable';
import { Bell, ChevronLeft, MessageSquare, Timer } from 'lucide-react-native';
import { useOwnerApi, useOwnerDemo, useOwnerResource } from './ownerDemoScope';
import { Button, Empty, Screen, formatMoney, tokens } from '../../app/ui';
import type { Order, OwnerDashboard } from '../../app/domain';
import type { RootStackScreenProps } from '../../navigation/types';
import { P, Row, Tag, Txt, ownerType as t } from './ownerUi';
import { ActionButton } from './menuBoard/MenuBoardParts';
import OrderReception, { useOrderReception } from './OrderReception';
import { remainingTime } from '../order/orderFlow';

export default function OwnerOrdersScreen({
  navigation,
  route,
}: RootStackScreenProps<'OwnerOrders'>) {
  const demo = useOwnerDemo();
  const api = useOwnerApi();
  const orders = useOwnerResource<Order[]>('/api/owner/orders', {
    cafeId: route.params?.cafeId,
  });
  const dashboard = useOwnerResource<OwnerDashboard>('/api/owner/dashboard', {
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
    if (demo || !focused) return;
    const timer = setInterval(reloadOrders, 4000);
    return () => clearInterval(timer);
  }, [reloadOrders, focused, demo]);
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
          <Txt size={22} color={tokens.white} style={[t.p800, styles.title]}>주문 접수</Txt>
          <Txt size={14} bold color={tokens.white}>{reception.label}</Txt>
          <OrderReception {...reception} />
        </Row>
        <Row style={styles.metrics}>
          <OrderMetric label="오늘 주문" value={dashboard.data?.todayOrders} unit="건" highlight />
          <OrderMetric label="오늘 매출" value={dashboard.data?.todaySales} unit="원" divided />
          {/* 정산 화면은 아직 없어 화살표 없이 안내만 둡니다. */}
          <View style={[styles.metric, styles.metricDivided]}>
            <Txt size={12} color={tokens.onDarkMuted} style={styles.metricLabel}>정산 예정</Txt>
            <Txt size={13} bold color={tokens.white} style={styles.settle}>수수료 차감 후</Txt>
          </View>
        </Row>
      </View>
      {demo && <Button label="시연 주문 추가" variant="outline" disabled={!reception.accepting}
        onPress={() => { demo.addOrder(); setTab('new'); }} />}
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
              <Txt size={16} bold color={tab === id ? tokens.ink : tokens.textFaint} style={styles.tabLabel}>{label}</Txt>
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
      {visible.map(o => {
        const fresh = o.status === 'PAID';
        // 제조 중·픽업 대기 카드는 디자인(20 A-141)처럼 번호·메뉴·다음 단계 버튼만 둡니다.
        const inProgress = o.status === 'ACCEPTED' || o.status === 'READY';
        const locked = !!busy || !!o.cancellationPending;
        const tag = statusTag(o.status);
        return (
          <View key={o.id} style={[styles.card, fresh && styles.freshCard]}>
            <Row style={styles.cardHead}>
              <Txt size={fresh ? 32 : 28} style={[t.n800, styles.code, fresh && styles.codeLarge]}>
                {o.pickupCode ?? o.id}
              </Txt>
              <Tag tone={o.dealId ? 'deal' : 'gray'}>{o.dealId ? '타임딜' : '일반'}</Tag>
              {!fresh && tag && <Tag tone={tag.tone}>{tag.label}</Tag>}
              <Txt size={13} color={tokens.muted} style={styles.ago}>
                {Math.max(
                  0,
                  Math.floor((Date.now() - Date.parse(o.createdAt)) / 60000),
                )}
                분 전
              </Txt>
            </Row>
            <Txt size={fresh ? 17 : 16} style={fresh ? [t.p800, styles.menuLarge] : [t.p700, styles.menu]}>
              {o.menuName} × {o.quantity}
            </Txt>
            {o.requestNote && (
              <View style={styles.note}>
                <MessageSquare size={18} color={tokens.owner.requestInk} />
                <Txt size={14} color={tokens.owner.requestInk} style={styles.noteText}>{o.requestNote}</Txt>
              </View>
            )}
            {!inProgress && (
              <View style={styles.details}>
                <Row style={styles.detail}>
                  <Txt size={15} color={tokens.muted} style={styles.detailLabel}>픽업</Txt>
                  <Txt size={15} style={[t.p600, styles.detailValue]}>{pickupLabel(o)}</Txt>
                </Row>
                <Row style={styles.detail}>
                  <Txt size={15} color={tokens.muted} style={styles.detailLabel}>결제</Txt>
                  <Txt size={15} style={[t.p600, styles.detailValue]}>{demo ? `시연 주문 · ${formatMoney(o.total)}` : paymentLabel(o)}</Txt>
                </Row>
              </View>
            )}
            {o.cancellationPending && (
              <Txt size={13} bold color={P.red}>
                환불 처리 결과를 확인하고 있어요
              </Txt>
            )}
            {fresh && <OrderAcceptanceTimer paidAt={o.paidAt} />}
            {fresh && (
              <Row style={styles.decide}>
                <ActionButton
                  label={demo ? '시연 주문 거절' : '거절 · 환불'}
                  tone="white"
                  size="medium"
                  loading={busy === o.id}
                  disabled={locked}
                  onPress={() => {
                    void transition(o, 'reject');
                  }}
                  style={styles.reject}
                />
                <ActionButton
                  label="수락하기"
                  tone="green"
                  size="medium"
                  loading={busy === o.id}
                  disabled={locked}
                  onPress={() => {
                    void transition(o, 'accept');
                  }}
                  style={styles.accept}
                />
              </Row>
            )}
            {o.status === 'ACCEPTED' && (
              <ActionButton
                label="픽업 준비 완료 알리기"
                tone="soft"
                size="medium"
                icon={Bell}
                loading={busy === o.id}
                disabled={locked}
                onPress={() => {
                  void transition(o, 'ready');
                }}
                style={styles.step}
              />
            )}
            {o.status === 'READY' && (
              <ActionButton
                label="픽업 완료"
                tone="green"
                size="medium"
                loading={busy === o.id}
                disabled={locked}
                onPress={() => {
                  void transition(o, 'complete');
                }}
                style={styles.step}
              />
            )}
          </View>
        );
      })}
    </Screen>
  );
}

const KST_OFFSET = 9 * 60 * 60 * 1000;

function statusTag(status: Order['status']) {
  switch (status) {
    case 'ACCEPTED':
      return { label: '제조 중', tone: 'green' } as const;
    case 'READY':
      return { label: '픽업 대기', tone: 'amber' } as const;
    case 'PICKED_UP':
      return { label: '완료', tone: 'gray' } as const;
    case 'CANCELLED':
      return { label: '취소됨', tone: 'red' } as const;
    case 'FAILED':
      return { label: '결제 실패', tone: 'red' } as const;
    default:
      return null;
  }
}

// '바로 (약 10분) · 14:32 예정' — 새 주문은 결제 시각에 고른 픽업 시간을 더해 예정 시각을 보여 줍니다.
function pickupLabel(o: Order) {
  const label =
    o.pickupMinutes === 20
      ? '20분 후'
      : o.pickupMinutes === 30
      ? '30분 후'
      : '바로 (약 10분)';
  const base = Date.parse(o.paidAt ?? o.createdAt);
  if (o.status !== 'PAID' || !Number.isFinite(base)) return label;
  const at = new Date(base + (o.pickupMinutes ?? 10) * 60000 + KST_OFFSET)
    .toISOString()
    .slice(11, 16);
  return label + ' · ' + at + ' 예정';
}

function paymentLabel(o: Order) {
  const amount = formatMoney(o.total);
  if (o.status === 'CANCELLED')
    return (o.paidAt ? '결제 취소 · 환불 완료' : '결제 전 취소') + ' · ' + amount;
  if (o.status === 'FAILED') return '결제 실패 · ' + amount;
  return '카카오페이 · ' + amount + ' 완료';
}

function OrderMetric({ label, value, unit, highlight = false, divided = false }: { label: string; value?: number; unit: string; highlight?: boolean; divided?: boolean }) {
  return (
    <View style={[styles.metric, divided && styles.metricDivided]}>
      <Txt size={12} color={tokens.onDarkMuted} style={styles.metricLabel}>{label}</Txt>
      <Row style={styles.metricValue}>
        <Txt size={28} color={highlight ? tokens.deal : tokens.white} style={[t.n800, styles.metricDigits]}>{value?.toLocaleString('ko-KR') ?? '—'}</Txt>
        {typeof value === 'number' && <Txt size={12} bold color={tokens.white}>{unit}</Txt>}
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
        <Txt size={12} color={tokens.amberInk} style={[t.p700, styles.timerText]}>
          {deadline ? remainingTime(deadline, now) : '3분'} 안에 수락하지 않으면 자동으로 거절·환불돼요
        </Txt>
      </Row>
      <View style={styles.timerTrack}><View style={[styles.timerFill, { width: (ratio * 100) + '%' as `${number}%` }]} /></View>
    </View>
  );
}

const styles = StyleSheet.create({
  content: { paddingTop: 0, gap: tokens.space.compact },
  darkHeader: { marginHorizontal: -tokens.space.page, backgroundColor: tokens.ink, paddingHorizontal: tokens.space.page, paddingTop: tokens.space.card, paddingBottom: tokens.space.card, gap: tokens.space.compact },
  headerTitle: { justifyContent: 'space-between' },
  title: { flex: 1, lineHeight: 28.6, letterSpacing: -0.55 },
  metrics: { alignItems: 'stretch', gap: 0 },
  metric: { flex: 1, gap: tokens.space.xs },
  metricDivided: { paddingLeft: 14, borderLeftWidth: 1, borderLeftColor: tokens.v2.whiteAlpha },
  metricLabel: { lineHeight: 17.4 },
  metricValue: { alignItems: 'flex-end', gap: tokens.space.xs },
  metricDigits: { lineHeight: 28, letterSpacing: 0.28, fontVariant: ['tabular-nums'] },
  settle: { marginTop: 4, lineHeight: 18.85 },
  tabs: { marginHorizontal: -tokens.space.page, marginTop: -tokens.space.compact, marginBottom: 4, backgroundColor: tokens.white },
  tabsContent: { gap: 22, paddingHorizontal: tokens.space.page },
  tab: { justifyContent: 'center', minHeight: 46, borderBottomWidth: 2, borderColor: 'transparent' },
  activeTab: { borderColor: tokens.ink },
  tabLabel: { lineHeight: 23.2 },
  card: { borderRadius: tokens.radius.card, backgroundColor: tokens.white, padding: tokens.space.card, gap: tokens.space.compact },
  freshCard: { borderWidth: 2.5, borderColor: tokens.deal, padding: 13.5 },
  cardHead: { gap: tokens.space.sm },
  code: { lineHeight: 28, fontVariant: ['tabular-nums'] },
  codeLarge: { lineHeight: 32 },
  ago: { flex: 1, textAlign: 'right', lineHeight: 18.85 },
  menuLarge: { marginTop: -2, lineHeight: 24.65 },
  menu: { marginTop: -4, lineHeight: 23.2 },
  note: { flexDirection: 'row', alignItems: 'center', gap: tokens.space.compact, minHeight: 41, marginTop: 1, paddingHorizontal: tokens.space.md, paddingVertical: tokens.space.compact, borderRadius: 16, backgroundColor: tokens.dealSoft },
  noteText: { flex: 1, lineHeight: 21 },
  details: { marginTop: 4, gap: 14 },
  detail: { justifyContent: 'space-between' },
  detailLabel: { lineHeight: 21.75 },
  detailValue: { flex: 1, textAlign: 'right', lineHeight: 21.75 },
  timer: { marginTop: 7, gap: 7 },
  timerText: { flex: 1, lineHeight: 17.4 },
  timerTrack: { height: 6, backgroundColor: tokens.surfaceTint, borderRadius: 3, overflow: 'hidden' },
  timerFill: { height: '100%', backgroundColor: tokens.deal, borderRadius: 3 },
  decide: { marginTop: 4, gap: tokens.space.sm },
  reject: { flex: 112, paddingHorizontal: 0 },
  accept: { flex: 198 },
  step: { marginTop: 2 },
});
