import React, { useEffect, useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { Bell, ChevronDown, ChevronRight, Receipt, Store, User } from 'lucide-react-native';
import { api, useResource } from '../../app/api';
import { Button, Card, Empty, Screen, formatMoney, tokens } from '../../app/ui';
import type {
  OwnerDashboard,
  PriceConfirmationRequest,
} from '../../app/domain';
import type { RootStackScreenProps } from '../../navigation/types';
import { Asset, Badge, P, Row, Txt, s } from './ownerUi';
import OrderReception, { useOrderReception } from './OrderReception';

export default function OwnerScreen({
  navigation,
}: RootStackScreenProps<'Owner'>) {
  const [selected, setSelected] = useState<string | undefined>();
  const resource = useResource<OwnerDashboard>('/api/owner/dashboard', {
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
  const metrics = [
    { label: '매장 페이지 조회', note: '손님이 우리 매장 정보를 열어 본 횟수', value: d?.detailViews, change: d?.detailViewsChange, unit: '회' },
    { label: '길찾기 시작', note: '우리 매장을 경유지로 넣은 횟수', value: d?.directions, change: d?.directionsChange, unit: '회' },
    {
      label: '영수증 인증',
      note: '우리 매장 영수증이 인증된 건수',
      value: d?.verifiedReceipts,
      change: d?.verifiedReceiptsChange,
      unit: '건',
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
          <Txt size={20} bold color={tokens.white}>
            점주 센터
          </Txt>
        </Row>
        <Row style={{ gap: 16 }}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="새 주문 확인"
            onPress={() =>
              navigation.navigate('OwnerOrders', { cafeId: cafe?.id })
            }
          >
            <Bell size={22} color={tokens.white} />
            {!!d?.waitingOrders && <View style={styles.notificationDot} />}
          </Pressable>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="내 기록"
            onPress={() => navigation.navigate('Calendar')}
          >
            <User size={22} color={tokens.white} />
          </Pressable>
        </Row>
      </Row>
      {cafe && (
        <>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="관리 매장 선택"
            onPress={() => setSelectOpen(true)}
          >
              <Row style={{ gap: 12 }}>
                <View style={styles.storeMark}>
                  <Txt size={18} bold color={tokens.white}>{cafe.name.charAt(0)}</Txt>
                </View>
                <View style={s.grow}>
                  <Row style={{ flexWrap: 'wrap' }}>
                    <Txt size={17} bold color={tokens.white}>
                      {cafe.name}
                    </Txt>
                    {cafe.verified && <Badge>인증</Badge>}
                  </Row>
                  <Txt size={13} color={tokens.onDarkMuted}>
                    {cafe.address}
                  </Txt>
                </View>
                <ChevronDown size={20} color={tokens.white} />
              </Row>
          </Pressable>
          <Pressable accessibilityRole="button" accessibilityLabel="가격 확인 요청 보기"
            onPress={() => { setError(null); setRequestsOpen(true); }} style={styles.requestsBanner}>
            <Receipt size={20} color={tokens.ink} />
            <View style={s.grow}>
              <Txt bold>가격 확인 요청 {d?.priceRequestCount ?? requests.length}건</Txt>
              <Txt size={13}>
                {requests[0] ? '영수증 제보: ' + requests[0].menuName + ' ' + formatMoney(requests[0].currentPrice) +
                  ' → ' + formatMoney(requests[0].reportedPrice) : '새로운 가격 확인 요청이 없습니다'}
              </Txt>
            </View>
            <Row style={styles.checkPrice}><Txt bold>확인</Txt><ChevronRight size={16} color={tokens.ink} /></Row>
          </Pressable>
        </>
      )}
      </View>
      {resource.error && <Empty message={resource.error} onRetry={resource.reload} />}
      {resource.loading && <Txt color={P.muted}>점주 정보를 불러오고 있어요.</Txt>}
      {d && !cafe && <Empty message="관리할 수 있는 매장이 없습니다. 승인된 점주 매장을 연결해 주세요." />}
      {cafe && (<>
          <Card style={styles.orderCard}>
            <Row>
              <View style={styles.orderIcon}><Receipt size={20} color={tokens.green} /></View>
              <Pressable accessibilityRole="button" accessibilityLabel="주문 접수 보기" style={s.grow}
                onPress={() => navigation.navigate('OwnerOrders', { cafeId: cafe.id })}>
                <Txt size={16} bold>{reception.label}</Txt>
                <Txt size={13} color={tokens.muted}>
                  오늘 주문 {d?.todayOrders ?? 0}건 · <Txt size={13} bold color={tokens.sale}>신규 {d?.waitingOrders ?? 0}</Txt>
                </Txt>
              </Pressable>
              <OrderReception {...reception} />
            </Row>
          </Card>
          <Row style={styles.section}>
            <Txt size={18} bold>이번 주 손님 반응</Txt>
            <Txt size={13} color={tokens.muted}>
              {d?.period ? dayLabel(d.period.from) + ' – ' + dayLabel(d.period.to) : '최근 7일'} · 지난주와 비교
            </Txt>
          </Row>
          <Card style={styles.metricCard}>
            {metrics.map(metric => (
              <Row key={metric.label} style={styles.metric}>
                  <View style={s.grow}>
                    <Txt size={15} bold>
                      {metric.label}
                    </Txt>
                    <Txt size={13} color={tokens.muted}>{metric.note}</Txt>
                  </View>
                  <View style={styles.metricValue}>
                    <Txt size={28} style={styles.digits}>
                      {metric.value?.toLocaleString('ko-KR') ?? '—'} <Txt size={13} bold>{metric.unit}</Txt>
                    </Txt>
                    {metric.change != null && <Txt
                      size={11}
                      color={
                        metric.change != null && metric.change < 0
                          ? P.red
                          : P.green
                      }
                    >
                      {metric.change >= 0 ? '▲' : '▼'} {Math.abs(metric.change)}%
                    </Txt>}
                  </View>
              </Row>
            ))}
          </Card>
          <WeeklyChart days={d?.weeklyViews ?? []} />
          <Row>
            <Action
              icon="edit"
              title="메뉴·가격 수정"
              caption={`메뉴 ${
                d?.menus.filter(m => m.cafeId === cafe.id).length ?? 0
              }개`}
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
          <Row>
            <Action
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
            />
            <Action
              icon="chart"
              title="홍보 통계"
              caption="매장 운영 현황"
              onPress={() => setStatsOpen(true)}
            />
          </Row>
        </>
      )}
      {(reception.enabled || !cafe) && (
        <Button label="점주 인증 신청하기" variant="quiet" onPress={() => navigation.navigate('OwnerVerification')} />
      )}
      {reception.enabled && <Button label="초대 코드 입력" variant="quiet" onPress={() => navigation.navigate('OwnerInvite')} />}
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
function Action({
  icon,
  title,
  caption,
  onPress,
}: {
  icon: 'edit' | 'event' | 'review' | 'chart';
  title: string;
  caption: string;
  onPress: () => void;
}) {
  return (
    <Pressable accessibilityRole="button" onPress={onPress} style={s.grow}>
      <Card style={styles.action}>
        <View style={{ gap: 6 }}>
          <View
            style={{
              width: 36,
              height: 36,
              backgroundColor: icon === 'edit' ? tokens.dealSoft : icon === 'event' ? tokens.greenLight : tokens.surfaceTint,
              borderRadius: 10,
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <Asset name={icon} />
          </View>
          <Txt bold>{title}</Txt>
          <Txt size={13} color={P.muted}>
            {caption}
          </Txt>
        </View>
      </Card>
    </Pressable>
  );
}

function dayLabel(value: string) {
  const [, month, day] = value.split('-');
  return Number(month) + '/' + Number(day);
}

function WeeklyChart({ days }: { days: NonNullable<OwnerDashboard['weeklyViews']> }) {
  const scale = Math.max(200, Math.ceil(Math.max(0, ...days.map(day => day.count)) / 200) * 200);
  return (
    <Card style={styles.chart}>
      <Row style={styles.section}>
        <Txt size={16} bold>요일별 매장 페이지 조회</Txt>
        <Txt size={13} color={tokens.muted}>단위: 회</Txt>
      </Row>
      {days.length ? (
        <View style={styles.chartBody}>
          <View style={styles.chartGrid}>
            {[scale, scale / 2, 0].map(tick => (
              <Row key={tick} style={styles.chartLineRow}>
                <Txt size={11} color={tokens.textFaint} style={styles.axisLabel}>{tick}</Txt>
                <View style={styles.chartLine} />
              </Row>
            ))}
          </View>
          <Row style={styles.chartBars}>
            {days.map((day, index) => {
              const current = index === days.length - 1;
              return (
                <View key={day.date} style={styles.barColumn} accessibilityLabel={day.date + ' 매장 페이지 조회 ' + day.count + '회'}>
                  <Txt size={13} color={current ? tokens.ink : tokens.muted} style={styles.digits}>{day.count}</Txt>
                  <View style={[styles.chartBar, { height: Math.max(1, day.count / scale * 96) }, current && styles.chartBarCurrent]} />
                  <Txt size={12} bold color={current ? tokens.ink : tokens.muted}>
                    {new Date(day.date + 'T00:00:00+09:00').toLocaleDateString('ko-KR', { weekday: 'short', timeZone: 'Asia/Seoul' })}
                  </Txt>
                </View>
              );
            })}
          </Row>
        </View>
      ) : <Txt size={13} color={tokens.muted}>아직 조회 기록이 없습니다.</Txt>}
    </Card>
  );
}

const styles = StyleSheet.create({
  content: { paddingTop: 0, gap: tokens.space.md },
  darkHeader: { marginHorizontal: -tokens.space.page, backgroundColor: tokens.ink, paddingHorizontal: tokens.space.page, paddingTop: tokens.space.compact, paddingBottom: tokens.space.board, gap: tokens.space.md },
  headline: { height: 32, justifyContent: 'space-between' },
  notificationDot: { position: 'absolute', width: 8, height: 8, borderRadius: 4, right: 1, top: 1, backgroundColor: tokens.sale },
  storeMark: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center', borderRadius: 12, backgroundColor: tokens.inkSoft },
  requestsBanner: { flexDirection: 'row', alignItems: 'center', minHeight: 63, paddingHorizontal: 14, paddingVertical: 10, gap: tokens.space.compact, borderRadius: tokens.radius.control, backgroundColor: tokens.deal },
  checkPrice: { gap: tokens.space.xs },
  orderCard: { minHeight: 76, padding: tokens.space.card },
  orderIcon: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center', borderRadius: 12, backgroundColor: tokens.greenLight },
  section: { justifyContent: 'space-between', flexWrap: 'wrap' },
  metricCard: { paddingHorizontal: tokens.space.card, paddingVertical: tokens.space.xs, gap: 0 },
  metric: { minHeight: 76, justifyContent: 'space-between', paddingVertical: tokens.space.sm, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: tokens.surfaceTint },
  metricValue: { alignItems: 'flex-end' },
  digits: { fontFamily: tokens.fontNumbersStrong, fontVariant: ['tabular-nums'] },
  chart: { minHeight: 215 },
  chartBody: { flex: 1, minHeight: 152 },
  chartGrid: { position: 'absolute', top: 19, left: 6, right: 0, height: 113, justifyContent: 'space-between' },
  chartLineRow: { gap: tokens.space.xs },
  axisLabel: { width: 26, textAlign: 'right' },
  chartLine: { height: 1, backgroundColor: tokens.line, flex: 1 },
  chartBars: { height: 146, paddingLeft: 36, alignItems: 'flex-end', gap: tokens.space.sm },
  barColumn: { flex: 1, alignItems: 'center', gap: 2 },
  chartBar: { width: '100%', maxWidth: 34, borderTopLeftRadius: 5, borderTopRightRadius: 5, backgroundColor: tokens.chartMint },
  chartBarCurrent: { backgroundColor: tokens.ink },
  action: { minHeight: 123, padding: tokens.space.card },
});
