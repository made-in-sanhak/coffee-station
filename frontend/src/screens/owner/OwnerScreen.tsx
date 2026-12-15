import React, { useEffect, useState } from 'react';
import { Modal, ScrollView, StyleSheet, View } from 'react-native';
import { CoffeeLoading } from '../../components/common/CoffeeLoading';
import { Pressable } from '../../components/common/Pressable';
import {
  Bell,
  ChartColumn,
  ChevronDown,
  ChevronRight,
  Megaphone,
  Pencil,
  Receipt,
  Star,
  Store,
  User,
} from 'lucide-react-native';
import { useOwnerApi, useOwnerDemo, useOwnerResource } from './ownerDemoScope';
import { Button, Card, Empty, Screen, formatMoney, tokens } from '../../app/ui';
import type {
  Menu,
  OwnerDashboard,
  PriceConfirmationRequest,
} from '../../app/domain';
import type { RootStackScreenProps } from '../../navigation/types';
import { P, Row, Tag, Txt, ownerType as t, s } from './ownerUi';
import OrderReception, { useOrderReception } from './OrderReception';

export default function OwnerScreen({
  navigation,
}: RootStackScreenProps<'Owner'>) {
  const [selected, setSelected] = useState<string | undefined>();
  const demo = useOwnerDemo();
  const api = useOwnerApi();
  const resource = useOwnerResource<OwnerDashboard>('/api/owner/dashboard', {
    cafeId: selected,
  });
  const [selectOpen, setSelectOpen] = useState(false),
    [statsOpen, setStatsOpen] = useState(false),
    [requestsOpen, setRequestsOpen] = useState(false),
    [busy, setBusy] = useState<string | null>(null),
    [error, setError] = useState<string | null>(null);
  const d = resource.data,
    cafe =
      d?.cafes.find(value => value.id === (selected ?? d.selectedCafeId)) ??
      (!selected ? d?.cafes[0] : undefined);
  useEffect(
    () => navigation.addListener?.('focus', resource.reload),
    [navigation, resource.reload],
  );
  const requests = d?.priceRequests ?? [];
  const reception = useOrderReception(cafe?.id);
  const cafeMenus = d?.menus.filter(menu => menu.cafeId === cafe?.id) ?? [];
  const checkedOn = latestCheck(cafeMenus);
  const requestCount = d?.priceRequestCount ?? requests.length;
  const metrics = [
    { label: '매장 페이지 조회', note: '손님이 우리 매장 정보를 열어 본 횟수', value: d?.detailViews, change: d?.detailViewsChange, unit: '회' },
    { label: '길찾기 시작', note: '우리 매장을 경유지로 넣은 횟수', value: d?.directions, change: d?.directionsChange, unit: '회' },
    {
      label: '영수증 인증',
      note: d?.verifiedReceipts == null ? '매장별 인증 수는 제공되지 않아요' : '우리 매장 영수증이 인증된 건수',
      value: d?.verifiedReceipts,
      change: d?.verifiedReceiptsChange,
      unit: d?.verifiedReceipts == null ? '' : '건',
    },
  ];
  async function resolve(
    request: PriceConfirmationRequest,
    decision: 'ACCEPT' | 'REJECT',
  ) {
    if (busy) return;
    setBusy(request.id);
    setError(null);
    try {
      await api.post(
        `/api/owner/price-requests/${encodeURIComponent(request.id)}/resolve`,
        { decision, expectedPrice: request.currentPrice },
      );
      resource.reload();
    } catch (reason) {
      setError(
        reason instanceof Error
          ? reason.message
          : '요청을 처리하지 못했습니다.',
      );
    } finally {
      setBusy(null);
    }
  }
  return (
    <Screen
      navigation={navigation}
      header={false}
      headerTone="dark"
      contentStyle={styles.content}
    >
      <View style={styles.darkHeader}>
        <Row style={styles.headline}>
          <Row>
            <Store size={20} color={tokens.white} />
            <Txt size={20} color={tokens.white} style={t.p800}>
              점주 센터
            </Txt>
          </Row>
          <Row style={styles.headerActions}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="새 주문 확인"
              hitSlop={8}
              onPress={() =>
                navigation.navigate('OwnerOrders', { cafeId: cafe?.id })
              }
            >
              <Bell size={22} color={tokens.white} />
              {!!d?.waitingOrders && <View style={styles.notificationDot} />}
            </Pressable>
            {!demo && <Pressable
              accessibilityRole="button"
              accessibilityLabel="내 기록"
              hitSlop={8}
              onPress={() => navigation.navigate('Calendar')}
            >
              <User size={22} color={tokens.white} />
            </Pressable>}
          </Row>
        </Row>
        {cafe && (
          <>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="관리 매장 선택"
              onPress={() => setSelectOpen(true)}
            >
              <Row style={styles.storeRow}>
                <View style={styles.storeMark}>
                  <Txt size={18} color={tokens.white} style={t.p800}>{cafe.name.charAt(0)}</Txt>
                </View>
                <View style={s.grow}>
                  <Row style={styles.storeNameRow}>
                    <Txt size={17} color={tokens.white} style={[t.p800, styles.shrink, styles.storeName]}>
                      {cafe.name}
                    </Txt>
                    {demo ? <Tag tone="green">발표 시연용</Tag> : cafe.verified && <Tag tone="green">인증</Tag>}
                  </Row>
                  <Txt size={13} color={tokens.onDarkMuted}>
                    {checkedOn ? '정보 확인일 ' + checkedOn.replace(/-/g, '.') + ' · ' + daysAgo(checkedOn) : cafe.address}
                  </Txt>
                </View>
                <ChevronDown size={20} color={tokens.white} />
              </Row>
            </Pressable>
            {requestCount > 0 && (
              <Pressable accessibilityRole="button" accessibilityLabel="가격 확인 요청 보기"
                onPress={() => { setError(null); setRequestsOpen(true); }} style={styles.requestsBanner}>
                <Receipt size={20} color={tokens.ink} />
                <View style={s.grow}>
                  <Txt size={14} style={t.p800}>가격 확인 요청 {requestCount}건</Txt>
                  <Txt size={13}>
                    {requests[0] ? requests[0].menuName + ' ' + formatMoney(requests[0].currentPrice) +
                      ' → ' + formatMoney(requests[0].reportedPrice) : '요청 내역 보기'}
                  </Txt>
                </View>
                <Row style={styles.checkPrice}><Txt size={14} style={t.p800}>확인</Txt><ChevronRight size={16} color={tokens.ink} /></Row>
              </Pressable>
            )}
          </>
        )}
      </View>
      {resource.error && <Empty message={resource.error} onRetry={resource.reload} />}
      {resource.loading && <CoffeeLoading label="점주 정보를 불러오고 있어요." />}
      {d && !cafe && <Empty message="관리할 수 있는 매장이 없습니다. 승인된 점주 매장을 연결해 주세요." />}
      {cafe && (<>
          <Card style={[styles.flatCard, styles.orderCard]}>
            <Row style={styles.orderRow}>
              <View style={styles.orderIcon}><Receipt size={20} color={tokens.green} /></View>
              <Pressable accessibilityRole="button" accessibilityLabel="주문 접수 보기" style={s.grow}
                onPress={() => navigation.navigate('OwnerOrders', { cafeId: cafe.id })}>
                <Txt size={16} style={t.p800}>{reception.label}</Txt>
                <Txt size={13} color={tokens.muted}>
                  오늘 주문 {d?.todayOrders ?? 0}건 · <Txt size={13} bold color={tokens.sale}>신규 {d?.waitingOrders ?? 0}</Txt>
                </Txt>
              </Pressable>
              <OrderReception {...reception} />
            </Row>
          </Card>
          <Row style={[styles.section, styles.sectionGap]}>
            <Txt size={18} style={[t.p800, styles.sectionTitle]}>이번 주 손님 반응</Txt>
            <Txt size={13} color={tokens.muted}>
              {d?.period ? dayLabel(d.period.from) + ' – ' + dayLabel(d.period.to) : '최근 7일'} · 지난주와 비교
            </Txt>
          </Row>
          <Card style={[styles.flatCard, styles.metricCard]}>
            {metrics.map((metric, index) => (
              <Row key={metric.label} style={[styles.metric, index > 0 && styles.metricDivider]}>
                <View style={s.grow}>
                  <Txt size={15} bold style={styles.metricLabel}>
                    {metric.label}
                  </Txt>
                  <Txt size={13} color={tokens.muted}>{metric.note}</Txt>
                </View>
                <View style={styles.metricValue}>
                  <Row style={styles.metricNumber}>
                    <Txt size={28} style={[t.n800, styles.metricDigits]}>
                      {metric.value?.toLocaleString('ko-KR') ?? '—'}
                    </Txt>
                    <Txt size={13} bold color={tokens.textSecondary}>{metric.unit}</Txt>
                  </Row>
                  {metric.change != null && <Txt
                    size={12}
                    bold
                    color={metric.change < 0 ? tokens.sale : tokens.green}
                  >
                    {metric.change >= 0 ? '▲' : '▼'} {Math.abs(metric.change)}%
                  </Txt>}
                </View>
              </Row>
            ))}
          </Card>
          <WeeklyChart days={d?.weeklyViews ?? []} />
          <Row style={styles.actions}>
            <Action
              icon="edit"
              title="메뉴·가격 수정"
              caption={`메뉴 ${cafeMenus.length}개` + (requestCount > 0 ? ` · 확인 필요 ${requestCount}` : '')}
              onPress={() =>
                navigation.navigate('OwnerMenus', { cafeId: cafe.id })
              }
            />
            <Action
              icon="event"
              title="이벤트 등록"
              caption={`진행 중 ${
                d?.deals.filter(
                  v =>
                    v.cafeId === cafe.id &&
                    v.active &&
                    v.stock > 0 &&
                    Date.parse(v.startsAt) <= Date.now() &&
                    Date.parse(v.endsAt) > Date.now(),
                ).length ?? 0
              }개`}
              onPress={() =>
                navigation.navigate('OwnerMenus', {
                  cafeId: cafe.id,
                  mode: 'event',
                })
              }
            />
          </Row>
          {demo && <Button label="메뉴판 OCR 시연" variant="outline" onPress={() =>
            navigation.navigate('OwnerMenuOnboarding', { cafe })} />}
          <Row style={styles.actions}>
            {!demo && <Action
              icon="review"
              title="리뷰 관리"
              caption={`등록 리뷰 ${d?.reviewCount ?? 0}개`}
              onPress={() =>
                navigation.navigate('Community', {
                  tab: 'reviews',
                  cafeId: cafe.id,
                  cafeName: cafe.name,
                })
              }
            />}
            {/* 광고 영역 신청 기능은 아직 없어, 실제로 여는 '매장 이용 통계' 창 이름을 적습니다. */}
            <Action
              icon="chart"
              title="홍보 통계"
              caption="매장 이용 통계"
              onPress={() => setStatsOpen(true)}
            />
          </Row>
        </>
      )}
      {!demo && (reception.enabled || !cafe) && (
        <Button label="점주 인증 신청하기" variant="quiet" onPress={() => navigation.navigate('OwnerVerification')} />
      )}
      {!demo && reception.enabled && <Button label="초대 코드 입력" variant="quiet" onPress={() => navigation.navigate('OwnerInvite')} />}
      {demo && <Button label="시연 종료" variant="quiet" onPress={() => navigation.getParent()?.goBack()} />}
      <Modal
        transparent
        visible={selectOpen}
        onRequestClose={() => setSelectOpen(false)}
      >
        <View
          style={{
            flex: 1,
            backgroundColor: tokens.scrim,
            justifyContent: 'center',
            padding: 20,
          }}
        >
          <Card>
            <View style={{ gap: 12 }}>
              <Txt size={18} bold>
                관리 매장 선택
              </Txt>
              {d?.cafes.map(v => (
                <Button
                  key={v.id}
                  label={v.name}
                  variant={v.id === cafe?.id ? 'primary' : 'outline'}
                  onPress={() => {
                    setSelected(v.id);
                    setSelectOpen(false);
                  }}
                />
              ))}
              <Button
                label="닫기"
                variant="quiet"
                onPress={() => setSelectOpen(false)}
              />
            </View>
          </Card>
        </View>
      </Modal>
      <Modal
        transparent
        visible={requestsOpen}
        onRequestClose={() => setRequestsOpen(false)}
      >
        <View
          style={{
            flex: 1,
            backgroundColor: tokens.scrim,
            justifyContent: 'center',
            padding: 20,
          }}
        >
          <Card>
            <ScrollView
              style={{ maxHeight: 480 }}
              contentContainerStyle={{ gap: 14 }}
            >
              <Txt size={18} bold>
                가격 확인 요청 {d?.priceRequestCount ?? requests.length}건
              </Txt>
              {(d?.priceRequestCount ?? 0) > requests.length && (
                <Txt size={12} color={P.muted}>
                  최근 {requests.length}건을 표시합니다. 처리하면 다음 요청을
                  불러옵니다.
                </Txt>
              )}
              {requests.map(request => (
                <View key={request.id} style={{ gap: 8, paddingVertical: 8 }}>
                  <Txt bold>{request.menuName}</Txt>
                  {!!(request.size || request.temperature) && (
                    <Txt size={12} color={P.muted}>
                      {[request.size, request.temperature]
                        .filter(Boolean)
                        .join(' · ')}
                    </Txt>
                  )}
                  <Txt>
                    등록 {formatMoney(request.currentPrice)} · 확인 요청{' '}
                    {formatMoney(request.reportedPrice)}
                  </Txt>
                  {!!request.note && (
                    <Txt size={12} color={P.muted}>
                      {request.note}
                    </Txt>
                  )}
                  <Button
                    label="가격 수정"
                    variant="outline"
                    disabled={!!busy}
                    onPress={() => {
                      setRequestsOpen(false);
                      navigation.navigate('OwnerMenus', {
                        cafeId: request.cafeId,
                      });
                    }}
                  />
                  <Button
                    label="제보 가격 승인"
                    loading={busy === request.id}
                    disabled={!!busy}
                    onPress={() => resolve(request, 'ACCEPT')}
                  />
                  <Button
                    label="제보 거절"
                    variant="outline"
                    disabled={!!busy}
                    onPress={() => resolve(request, 'REJECT')}
                  />
                </View>
              ))}
              {!requests.length && (
                <Txt color={P.muted}>처리할 가격 확인 요청이 없습니다.</Txt>
              )}
              {error && <Txt color={P.red}>{error}</Txt>}
              <Button
                label="닫기"
                variant="quiet"
                onPress={() => setRequestsOpen(false)}
              />
            </ScrollView>
          </Card>
        </View>
      </Modal>
      <Modal
        transparent
        visible={statsOpen}
        onRequestClose={() => setStatsOpen(false)}
      >
        <View
          style={{
            flex: 1,
            backgroundColor: tokens.scrim,
            justifyContent: 'center',
            padding: 20,
          }}
        >
          <Card>
            <View style={{ gap: 14 }}>
              <Txt size={18} bold>
                매장 이용 통계
              </Txt>
              <Txt size={12} color={P.muted}>
                {d?.period ? `${d.period.from} ~ ${d.period.to}` : '최근 7일'} ·
                한국 시간 기준
              </Txt>
              <Txt>
                매장 페이지 조회 {d?.detailViews?.toLocaleString('ko-KR') ?? '—'}회
              </Txt>
              <Txt>
                길찾기 시작 {d?.directions?.toLocaleString('ko-KR') ?? '—'}회
              </Txt>
              <Txt size={12} color={P.muted}>
                매장 페이지 조회 증감:{' '}
                {d?.detailViewsChange == null
                  ? '이전 기간 비교 기록 없음'
                  : `${d.detailViewsChange > 0 ? '+' : ''}${
                      d.detailViewsChange
                    }%`}
              </Txt>
              <Txt size={12} color={P.muted}>
                길찾기 시작 증감:{' '}
                {d?.directionsChange == null
                  ? '이전 기간 비교 기록 없음'
                  : `${d.directionsChange > 0 ? '+' : ''}${
                      d.directionsChange
                    }%`}
              </Txt>
              <Button
                label="닫기"
                variant="quiet"
                onPress={() => setStatsOpen(false)}
              />
            </View>
          </Card>
        </View>
      </Modal>
    </Screen>
  );
}
const ACTION_TONES = {
  edit: { Icon: Pencil, color: tokens.amberInk, backgroundColor: tokens.dealSoft },
  event: { Icon: Megaphone, color: tokens.green, backgroundColor: tokens.greenLight },
  review: { Icon: Star, color: tokens.textSecondary, backgroundColor: tokens.surfaceTint },
  chart: { Icon: ChartColumn, color: tokens.textSecondary, backgroundColor: tokens.surfaceTint },
} as const;

function Action({
  icon,
  title,
  caption,
  onPress,
}: {
  icon: keyof typeof ACTION_TONES;
  title: string;
  caption: string;
  onPress: () => void;
}) {
  const { Icon, color, backgroundColor } = ACTION_TONES[icon];
  return (
    <Pressable accessibilityRole="button" onPress={onPress} style={styles.action}>
      <View style={[styles.actionIcon, { backgroundColor }]}>
        <Icon size={18} color={color} />
      </View>
      <Txt size={15} style={[t.p800, styles.actionTitle]}>{title}</Txt>
      <Txt size={13} color={tokens.muted} style={styles.caption}>{caption}</Txt>
    </Pressable>
  );
}

function dayLabel(value: string) {
  const [, month, day] = value.split('-');
  return Number(month) + '/' + Number(day);
}

const KST_OFFSET = 9 * 60 * 60 * 1000;
function kstDay(value: string) {
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) return value;
  const time = Date.parse(value);
  return Number.isFinite(time)
    ? new Date(time + KST_OFFSET).toISOString().slice(0, 10)
    : value.slice(0, 10);
}

// 점주가 직접 확인한 메뉴(OWNER)의 가장 최근 확인일. 시연 가격은 확인일로 쓰지 않습니다.
function latestCheck(menus: Menu[]) {
  return menus.reduce<string | undefined>((latest, menu) => {
    if (menu.isDemo || menu.source !== 'OWNER' || !menu.checkedAt) return latest;
    const day = kstDay(menu.checkedAt);
    return !latest || day > latest ? day : latest;
  }, undefined);
}

function daysAgo(day: string) {
  const today = new Date(Date.now() + KST_OFFSET).toISOString().slice(0, 10);
  const diff = Math.round((Date.parse(today) - Date.parse(day)) / 86_400_000);
  return diff > 0 ? diff + '일 전' : '오늘';
}

// 막대 그래프 눈금: 0 선 위쪽으로 48 간격 두 칸(디자인 13 기준).
const CHART_ZERO = 135.1;
const CHART_STEP = 48;

function WeeklyChart({ days }: { days: NonNullable<OwnerDashboard['weeklyViews']> }) {
  const peak = Math.max(0, ...days.map(day => day.count));
  const scale = Math.max(1, Math.ceil(peak / 20)) * 20;
  return (
    <Card style={[styles.flatCard, styles.chart]}>
      <Row style={styles.section}>
        <Txt size={16} style={[t.p800, styles.chartTitle]}>요일별 매장 페이지 조회</Txt>
        <Txt size={13} color={tokens.muted}>단위: 회</Txt>
      </Row>
      {days.length ? (
        <View style={styles.chartBody}>
          {[scale, scale / 2, 0].map((tick, index) => (
            <Row key={tick} style={[styles.chartGridRow, { top: CHART_ZERO - (2 - index) * CHART_STEP - 7.5 }]}>
              <Txt size={11} color={tokens.textFaint} style={[t.p600, styles.axisLabel]}>{tick}</Txt>
              <View style={styles.chartLine} />
            </Row>
          ))}
          <Row style={styles.chartBars}>
            {days.map((day, index) => {
              const current = index === days.length - 1;
              return (
                <View key={day.date} style={styles.barColumn} accessibilityLabel={day.date + ' 매장 페이지 조회 ' + day.count + '회'}>
                  <Txt size={13} color={current ? tokens.ink : tokens.textFaint} style={[t.n700, styles.barValue]}>{day.count}</Txt>
                  <View style={[styles.chartBar, { height: day.count / scale * CHART_STEP * 2 }, current && styles.chartBarCurrent]} />
                  <Txt size={12} color={current ? tokens.ink : tokens.muted} style={[t.p700, styles.barDay]}>
                    {new Date(day.date + 'T00:00:00+09:00').toLocaleDateString('ko-KR', { weekday: 'short', timeZone: 'Asia/Seoul' })}
                  </Txt>
                </View>
              );
            })}
          </Row>
        </View>
      ) : <Txt size={13} color={tokens.muted} style={styles.chartEmpty}>아직 조회 기록이 없습니다.</Txt>}
    </Card>
  );
}

const styles = StyleSheet.create({
  content: { paddingTop: 0, gap: tokens.space.compact },
  darkHeader: { marginHorizontal: -tokens.space.page, backgroundColor: tokens.ink, paddingHorizontal: tokens.space.page, paddingTop: 14, paddingBottom: tokens.space.board, gap: tokens.space.md },
  headline: { height: 32, justifyContent: 'space-between' },
  headerActions: { gap: 14 },
  notificationDot: { position: 'absolute', width: 8, height: 8, borderRadius: 4, right: 2, top: 2, backgroundColor: tokens.sale },
  storeRow: { gap: tokens.space.md, marginBottom: 2 },
  storeMark: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center', borderRadius: 13, backgroundColor: tokens.inkSoft },
  storeNameRow: { flexWrap: 'wrap', gap: tokens.space.sm },
  shrink: { flexShrink: 1 },
  storeName: { lineHeight: 24.65 },
  requestsBanner: { flexDirection: 'row', alignItems: 'center', minHeight: 63, paddingHorizontal: 14, paddingVertical: tokens.space.md, gap: tokens.space.compact, borderRadius: 14, backgroundColor: tokens.deal },
  checkPrice: { gap: 0 },
  flatCard: { borderWidth: 0, borderRadius: tokens.radius.card },
  orderCard: { minHeight: 76, padding: tokens.space.card, marginTop: 6, justifyContent: 'center' },
  orderRow: { gap: tokens.space.md },
  orderIcon: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center', borderRadius: 14, backgroundColor: tokens.greenLight },
  section: { justifyContent: 'space-between', flexWrap: 'wrap' },
  sectionGap: { marginTop: 9 },
  sectionTitle: { lineHeight: 24.3, letterSpacing: -0.36 },
  metricCard: { paddingHorizontal: tokens.space.card, paddingVertical: tokens.space.xs, gap: 0 },
  metric: { minHeight: 76.23, justifyContent: 'space-between' },
  metricDivider: { borderTopWidth: 1, borderTopColor: tokens.surfaceTint },
  metricLabel: { lineHeight: 21.75 },
  metricValue: { alignItems: 'flex-end', gap: 2 },
  metricNumber: { alignItems: 'flex-end', gap: 6 },
  metricDigits: { lineHeight: 28 },
  chart: { gap: 0 },
  chartTitle: { lineHeight: 23.2 },
  chartBody: { height: 158.8 },
  chartGridRow: { position: 'absolute', left: 0, right: 0, height: 16, gap: tokens.space.sm },
  axisLabel: { width: 28, lineHeight: 16, textAlign: 'right' },
  chartLine: { flex: 1, height: 1, backgroundColor: tokens.line },
  chartBars: { position: 'absolute', top: 0, left: 36, right: 0, bottom: 0, alignItems: 'stretch', gap: tokens.space.sm },
  barColumn: { flex: 1, alignItems: 'center', justifyContent: 'flex-end' },
  barValue: { lineHeight: 13, marginBottom: 4.5 },
  chartBar: { width: '100%', borderTopLeftRadius: 6, borderTopRightRadius: 6, borderBottomLeftRadius: 2, borderBottomRightRadius: 2, backgroundColor: tokens.chartMint },
  chartBarCurrent: { backgroundColor: tokens.ink },
  barDay: { lineHeight: 17.4, marginTop: 5.3 },
  chartEmpty: { marginTop: tokens.space.md },
  actions: { gap: tokens.space.compact, alignItems: 'stretch' },
  action: { flex: 1, minHeight: 122.59, padding: tokens.space.card, borderRadius: tokens.radius.card, backgroundColor: tokens.white },
  actionIcon: { width: 36, height: 36, borderRadius: 11, alignItems: 'center', justifyContent: 'center' },
  actionTitle: { marginTop: 11, lineHeight: 21.75 },
  caption: { marginTop: 2, lineHeight: 18.85 },
});
