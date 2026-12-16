import React, { useMemo, useRef, useState } from 'react';
import {
  Alert,
  Pressable as NativePressable,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import { Pressable } from '../../components/common/Pressable';
import {
  Bot,
  ChevronLeft,
  ChevronRight,
  Pencil,
  Plus,
  Receipt,
  ScanLine,
  Ticket,
  Zap,
} from 'lucide-react-native';
import { api, useResource } from '../../app/api';
import type { Coupon, Purchase } from '../../app/domain';
import {
  tokens,
  Board,
  Button,
  Empty,
  Screen,
  V2StoreLogo,
  formatMoney,
} from '../../app/ui';
import {
  mockRewardsCoupons,
  mockRewardsPurchases,
  useMockRewards,
} from '../../api/mocks/rewards';
import { sampleCaffeineItems, useMockCaffeine } from '../../api/mocks/caffeine';
import { caffeineMonthlyPath, type CaffeineMonth } from '../../api/caffeine';
import { coachDay, coachReport } from '../../api/mocks/caffeineCoach';
import { useKoreanDate } from './useKoreanDate';
import { useCouponClock } from '../coupon/useCouponClock';
import { useReceiptStatistics } from '../receipt/useReceiptStatistics';
import { useRewardPreview } from '../receipt/useRewardPreview';
import type { RootStackScreenProps } from '../../navigation/types';
import { usePersonalStore } from '../../store/personalStore';
import { useLogout } from '../../hooks/useLogout';
import { rewardStyles as s } from '../receipt/RewardStyles';
import {
  averagePerCup,
  couponStatus,
  localDateKey,
  monthCells,
  moveMonth,
  purchaseDateKey,
  purchaseSourceLabel,
  RECEIPTS_PER_COUPON,
  summarizePurchases,
} from './purchaseMath';

const CALENDAR_FRESH_MS = 60_000;
const weekdays = ['일', '월', '화', '수', '목', '금', '토'];
const recordTabs = [
  { value: 'purchase', label: '구매', Icon: Receipt },
  { value: 'caffeine', label: '카페인', Icon: Zap },
] as const;
// 코치 리포트(모의)는 지난달 것이라, 알림 카드도 리포트의 달과 같은 달을 말해요.
const coachOverDays = coachReport.amounts.filter(
  value => value > coachDay.reference,
).length;
const time = (value: string) => {
  const date = new Date(Date.parse(value) + 9 * 3600_000);
  return `${String(date.getUTCHours()).padStart(2, '0')}:${String(
    date.getUTCMinutes(),
  ).padStart(2, '0')}`;
};

export default function CalendarScreen({
  navigation,
  route,
}: RootStackScreenProps<'Calendar'>) {
  const today = useKoreanDate(true);
  const initialDate = route?.params?.purchaseDate ?? today;
  // 짧은 화면에서도 첫 구매의 금액과 리뷰가 하단 버튼에 가리지 않게 여백만 줄인다.
  const { height, fontScale } = useWindowDimensions();
  const compact = height < 920 && fontScale <= 1;
  const {
    user,
    hasKakaoSession,
    busy: logoutBusy,
    message: logoutMessage,
    logout,
  } = useLogout();
  const preview = useRewardPreview();
  const [tab, setTab] = useState<'purchase' | 'caffeine'>(route?.params?.tab ?? 'purchase');
  const mockPurchased = useMockRewards(state => state.purchased);
  const mockIntakes = useMockCaffeine(state => state.items);
  const removedSamples = useMockCaffeine(state => state.removed);
  const local = usePersonalStore(state => state.purchases);
  const removePurchase = usePersonalStore(state => state.removePurchase);
  const personalError = usePersonalStore(state => state.error);
  const hydratePersonal = usePersonalStore(state => state.hydrate);
  const [selectedKey, setSelectedKey] = useState(initialDate);
  const year = Number(selectedKey.slice(0, 4));
  const month = Number(selectedKey.slice(5, 7)) - 1;
  const [error, setError] = useState<string | null>(null);
  const [deletedIds, setDeletedIds] = useState<string[]>([]);
  const remoteDeleted = useRef(new Set<string>());
  const monthKey = `${year}-${String(month + 1).padStart(2, '0')}`;
  // 영수증에서 카페인 탭으로 바로 들어오는 경우 구매·통계·쿠폰 호출도 첫 열람까지 미룬다.
  const loadPurchases = tab === 'purchase' && !!user && !preview;
  const resource = useResource<Purchase[]>(
    '/api/purchases',
    { month: monthKey },
    loadPurchases,
    CALENDAR_FRESH_MS,
  );
  const purchaseError = loadPurchases ? resource.error : null;
  const pendingPurchases = loadPurchases && resource.loading;
  const incomplete = !!(purchaseError || pendingPurchases);
  const spendLabel = monthKey === today.slice(0, 7) ? '이번 달 지출' : `${month + 1}월 지출`;
  const statistics = useReceiptStatistics({
    enabled: loadPurchases,
    preview,
    staleTime: CALENDAR_FRESH_MS,
  });
  // 카페인 탭을 처음 열 때만 조회한다. 기록 변경은 api/caffeine에서 캐시를 즉시 무효화한다.
  const liveCaffeine = tab === 'caffeine' && !preview;
  const caffeineMonth = useResource<CaffeineMonth>(
    caffeineMonthlyPath,
    { month: monthKey },
    liveCaffeine && !!user,
    CALENDAR_FRESH_MS,
  );
  const coupons = useResource<Coupon[]>(
    '/api/coupons',
    undefined,
    loadPurchases,
    CALENDAR_FRESH_MS,
  );
  const purchases = useMemo(
    () =>
      [
        ...new Map(
          [
            ...local.filter(record => record.id.startsWith('local-')),
            ...(preview
              ? [...mockRewardsPurchases(), ...mockPurchased]
              : user
              ? resource.data ?? []
              : []),
          ].map(record => [record.id, record]),
        ).values(),
      ].filter(record => !deletedIds.includes(record.id)),
    [local, resource.data, deletedIds, user, preview, mockPurchased],
  );
  const { stats, recordsByDay } = useMemo(() => {
    const grouped = new Map<string, Purchase[]>();
    const summary = summarizePurchases(
      purchases.map(record => {
        const key = purchaseDateKey(record.purchasedAt);
        const records = grouped.get(key) ?? [];
        records.push(record);
        grouped.set(key, records);
        return {
          purchasedAt: record.purchasedAt,
          totalAmount: record.total,
          totalCups: record.quantity,
        };
      }),
      year,
      month,
    );
    for (const records of grouped.values()) {
      records.sort((a, b) => a.purchasedAt.localeCompare(b.purchasedAt));
    }
    return { stats: summary, recordsByDay: grouped };
  }, [purchases, year, month]);
  const selected = recordsByDay.get(selectedKey) ?? [];
  const total = selected.reduce((sum, item) => sum + item.total, 0);
  const cups = selected.reduce((sum, item) => sum + item.quantity, 0);
  const perCup = averagePerCup(stats.totalAmount, stats.totalCups);
  const reviewCount = preview ? 7 : statistics.reviewCount ?? null;
  // 가격판 오른쪽 줄 (디자인 순서: 구매 → 한 잔 평균 → 리뷰). 숫자만 숫자판 글꼴로 크게 써요.
  const sideStats = [
    { id: 'cups', label: '구매', value: String(stats.totalCups), unit: '잔' },
    {
      id: 'average',
      label: '한 잔 평균',
      value: perCup === null ? '—' : perCup.toLocaleString('ko-KR'),
      unit: perCup === null ? '' : '원',
    },
    {
      id: 'reviews',
      label: '누적 리뷰',
      value: reviewCount === null ? '—' : String(reviewCount),
      unit: reviewCount === null ? '' : '개',
    },
  ];
  const couponList = tab !== 'purchase'
    ? undefined
    : preview
    ? mockRewardsCoupons()
    : loadPurchases && !coupons.error && !coupons.loading
    ? coupons.data
    : undefined;
  const couponTime = useCouponClock(couponList);
  const availableCoupons = couponList?.filter(coupon => couponStatus(coupon, couponTime) === 'available').length;
  const couponCountLabel = availableCoupons == null ? '확인 필요' : `${availableCoupons}장`;
  const couponTitle = !preview && !user
    ? '쿠폰함'
    : availableCoupons == null
    ? '사용 가능 쿠폰 확인 필요'
    : `쿠폰 ${couponCountLabel} 사용 가능`;
  const { progress } = statistics;
  const couponSummary =
    !user && !preview
      ? '로그인하면 영수증 인증으로 쿠폰을 받아요 · 눌러서 쿠폰 보기'
      : progress === undefined
      ? '눌러서 쿠폰 보기'
      : progress === RECEIPTS_PER_COUPON - 1
      ? '영수증 한 장 더 인증하면 1장 더 받아요'
      : `영수증 ${RECEIPTS_PER_COUPON - progress}장 더 인증하면 쿠폰이 나와요`;
  const cells = monthCells(year, month);
  const weeks = Array.from({ length: cells.length / 7 }, (_, index) =>
    cells.slice(index * 7, index * 7 + 7),
  );
  const selectedDate = new Date(`${selectedKey}T12:00:00`);
  const changeMonth = (direction: number) => {
    // 빠르게 연속으로 눌러도 마지막으로 요청한 달에서 한 달씩 이동한다.
    setSelectedKey(previous => {
      const next = moveMonth(Number(previous.slice(0, 4)), Number(previous.slice(5, 7)) - 1, direction);
      return localDateKey(new Date(next.year, next.month, 1));
    });
  };
  const deleteRecord = async (record: Purchase) => {
    if (preview && record.id.startsWith('mock-')) return;
    setError(null);
    try {
      if (
        !record.id.startsWith('local-') &&
        !remoteDeleted.current.has(record.id)
      ) {
        await api.delete(`/api/purchases/${encodeURIComponent(record.id)}`);
        remoteDeleted.current.add(record.id);
      }
      if (!record.id.startsWith('local-')) {
        setDeletedIds(previous => [...previous, record.id]);
        resource.reload();
        statistics.reload();
        return;
      }
      await removePurchase(record.id);
      setDeletedIds(previous => [...previous, record.id]);
      if (!record.id.startsWith('local-') && user) {
        resource.reload();
        statistics.reload();
      }
    } catch (cause) {
      setError(
        cause instanceof Error ? cause.message : '기록을 삭제하지 못했습니다.',
      );
    }
  };
  const openRecord = (record: Purchase) => {
    Alert.alert(
      record.cafeName,
      `${record.menuName} · ${record.quantity}잔\n${formatMoney(
        record.total,
      )}\n${purchaseSourceLabel(record)}`,
      [
        { text: '닫기', style: 'cancel' },
        ...(record.id.startsWith('local-') &&
        record.source === 'manual' &&
        !record.verified
          ? [
              {
                text: '기록 수정',
                onPress: () =>
                  navigation.navigate('ReceiptReview', {
                    localPurchaseId: record.id,
                    draft: {
                      storeName: record.cafeName,
                      purchasedAt: record.purchasedAt,
                      total: record.total,
                      verified: false,
                      items: [
                        {
                          menuName: record.menuName,
                          quantity: record.quantity,
                          unitPrice: record.unitPrice,
                          caffeineMg: record.caffeineMg,
                        },
                      ],
                    },
                  }),
              },
            ]
          : []),
        ...(record.cafeId
          ? [
              {
                text: '매장 보기',
                onPress: () =>
                  navigation.navigate('CafeDetail', { cafeId: record.cafeId! }),
              },
            ]
          : []),
        ...(!preview || !record.id.startsWith('mock-')
          ? [
              {
                text: '기록 삭제',
                style: 'destructive' as const,
                onPress: () => deleteRecord(record),
              },
            ]
          : []),
      ],
    );
  };
  // 재조회 오류가 있어도 이전 응답이 캐시에 남는다. 이때는 재시도 안내를 먼저 표시한다.
  const monthData = liveCaffeine && user && !caffeineMonth.error ? caffeineMonth.data : undefined;
  const pendingMonth = liveCaffeine && !!user && caffeineMonth.loading && !monthData;
  const showCalendar = tab === 'purchase' || preview || !!monthData || pendingMonth;
  const { totals, itemsByDay } = useMemo(() => {
    const known = new Map<string, number>();
    const grouped = new Map<string, CaffeineMonth['days'][number]['items']>();
    if (monthData) {
      // 서버가 한국 날짜로 묶은 합계를 쓴다. 미확인 기록만 있는 날은 0mg과 구분한다.
      for (const day of monthData.days) {
        grouped.set(day.date, day.items);
        if (day.unknownCount < day.items.length) known.set(day.date, day.totalMg);
      }
    } else if (preview && tab === 'caffeine') {
      const samples = Array.from({ length: new Date(year, month + 1, 0).getDate() }, (_, i) =>
        sampleCaffeineItems(monthKey + '-' + String(i + 1).padStart(2, '0'), removedSamples, today),
      ).flat();
      for (const item of [...samples, ...mockIntakes]) {
        const key = purchaseDateKey(item.consumedAt);
        if (!key.startsWith(monthKey)) continue;
        const items = grouped.get(key) ?? [];
        items.push(item);
        grouped.set(key, items);
        if (item.totalCaffeineMg !== null) {
          known.set(key, (known.get(key) ?? 0) + item.totalCaffeineMg);
        }
      }
    }
    return { totals: known, itemsByDay: grouped };
  }, [monthData, preview, tab, year, month, monthKey, mockIntakes, removedSamples, today]);
  const dayIntakes = itemsByDay.get(selectedKey) ?? [];
  const amounts = Array.from(totals.values());
  const mean = monthData
    ? monthData.stats.averageMg
    : amounts.length
    ? Math.round(
        amounts.reduce((sum, value) => sum + value, 0) / amounts.length,
      )
    : 0;
  const over = monthData
    ? monthData.stats.overLimitDays
    : amounts.filter(value => value > 400).length;
  const recordedDays = monthData ? monthData.stats.recordedDays : amounts.length;
  const peakHour = monthData
    ? monthData.stats.peakHour === null
      ? '–'
      : hourLabel(monthData.stats.peakHour)
    : amounts.length
    ? '오후 2시'
    : '–';
  const limitMg = monthData?.limitMg ?? 400;
  const selectedMg = roundMg(totals.get(selectedKey) ?? 0);
  const unknown = dayIntakes.filter(
    item => item.totalCaffeineMg === null,
  ).length;
  const intakeCups = dayIntakes.reduce((sum, item) => sum + item.quantity, 0);
  const selectedLabel = `${
    selectedDate.getMonth() + 1
  }월 ${selectedDate.getDate()}일 (${weekdays[selectedDate.getDay()]})`;
  const openCaffeine = () => navigation.navigate('Caffeine');

  return (
    <Screen
      navigation={navigation}
      header={false}
      tab="record"
      contentStyle={[st.calendarContent, compact && st.compactTop]}
      footer={
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={
            tab === 'purchase' ? '영수증 찍기' : '마신 음료 기록'
          }
          testID={
            tab === 'purchase'
              ? 'calendar-receipt-fab'
              : 'calendar-caffeine-fab'
          }
          onPress={
            tab === 'purchase'
              ? () => navigation.navigate('Receipt')
              : openCaffeine
          }
          style={st.fab}
        >
          {tab === 'purchase' ? (
            <ScanLine size={20} color={tokens.white} />
          ) : (
            <Plus size={20} color={tokens.white} />
          )}
          <Text style={st.fabLabel}>
            {tab === 'purchase' ? '영수증 찍기' : '마신 음료 기록'}
          </Text>
        </Pressable>
      }
    >
      <View style={[s.content, compact && st.compactContent]}>
        <View style={[s.between, st.header]}>
          <Text style={st.title}>구매 캘린더</Text>
          <View style={st.monthNav}>
            <NativePressable
              accessibilityRole="button"
              accessibilityLabel="이전 달"
              testID="calendar-previous-month"
              onPress={() => changeMonth(-1)}
              hitSlop={10}
            >
              <ChevronLeft size={20} color={tokens.ink} />
            </NativePressable>
            <Text style={st.month}>
              {year}.{String(month + 1).padStart(2, '0')}
            </Text>
            <NativePressable
              accessibilityRole="button"
              accessibilityLabel="다음 달"
              testID="calendar-next-month"
              onPress={() => changeMonth(1)}
              hitSlop={10}
            >
              <ChevronRight size={20} color={tokens.ink} />
            </NativePressable>
          </View>
        </View>
        <View style={st.segment}>
          {recordTabs.map(({ value, label, Icon }) => {
            const active = tab === value;
            return (
              <Pressable
                key={value}
                accessibilityRole="button"
                accessibilityLabel={label}
                accessibilityState={{ selected: active }}
                onPress={() => setTab(value)}
                style={[st.segmentItem, active && st.segmentActive]}
              >
                <Icon size={16} color={active ? tokens.ink : tokens.muted} />
                <Text
                  style={[st.segmentText, active && st.segmentTextActive]}
                >
                  {label}
                </Text>
              </Pressable>
            );
          })}
        </View>
        {personalError && (
          <View style={s.card}>
            <Text accessibilityRole="alert" style={s.error}>
              {personalError}
            </Text>
            <Button
              label="개인 기록 다시 불러오기"
              variant="outline"
              onPress={hydratePersonal}
            />
          </View>
        )}
        {/* 월이 바뀌어도 가격판과 항목을 유지한다. 아직 모르는 값은 0으로 표시하지 않는다. */}
        {purchaseError ? (
          <View style={s.card}>
            <Text accessibilityRole="alert" style={s.error}>{purchaseError}</Text>
            <Button
              label="서버 기록 다시 불러오기"
              variant="outline"
              onPress={resource.reload}
            />
          </View>
        ) : tab === 'purchase' ? (
          <Board style={st.board}>
            <View style={st.boardMain}>
              <Text style={st.boardLabel}>{spendLabel}</Text>
              <View
                testID={pendingPurchases ? undefined : 'calendar-summary-spend'}
                accessible
                accessibilityState={{ busy: pendingPurchases }}
                accessibilityLiveRegion="polite"
                accessibilityLabel={pendingPurchases ? '구매 기록을 불러오는 중이에요.' : `${spendLabel} ${formatMoney(stats.totalAmount)}`}
                style={st.bigRow}
              >
                <Text
                  style={st.bigAmount}
                  numberOfLines={1}
                  adjustsFontSizeToFit
                >
                  {pendingPurchases ? '—' : Math.round(stats.totalAmount).toLocaleString('ko-KR')}
                </Text>
                <Text style={st.bigUnit}>원</Text>
              </View>
            </View>
            <View style={st.boardSide}>
              {sideStats.map(({ id, label, value, unit }) => (
                <Text key={id} style={st.sideLine}>
                  {label}{' '}
                  <Text testID={`calendar-summary-${id}`}>
                    <Text style={st.sideNumber}>{pendingPurchases && id !== 'reviews' ? '—' : value}</Text>
                    {(!pendingPurchases || id === 'reviews') && unit}
                  </Text>
                </Text>
              ))}
            </View>
          </Board>
        ) : preview || monthData || pendingMonth ? (
          <Board style={st.board}>
            <View style={st.boardMain}>
              <Text style={st.boardLabel}>
                {pendingMonth ? '—' : recordedDays}일 기록 · 하루 평균
              </Text>
              <View
                accessible
                accessibilityState={{ busy: pendingMonth }}
                accessibilityLabel={pendingMonth ? '월간 카페인 기록을 불러오는 중이에요.' : '하루 평균 ' + mean + 'mg'}
                style={st.bigRow}
              >
                <Text style={st.bigAmount}>{pendingMonth ? '—' : mean}</Text>
                <Text style={st.bigUnit}>mg</Text>
              </View>
            </View>
            <View style={st.boardSide}>
              <Text style={st.sideLine}>
                많이 마신 시간{' '}
                <Text style={st.sideStrong}>{pendingMonth ? '—' : peakHour}</Text>
              </Text>
              <Text style={st.sideLine}>
                기준 넘긴 날{' '}
                <Text style={[st.sideNumber, st.overNumber]}>{pendingMonth ? '—' : over}</Text>일
              </Text>
            </View>
          </Board>
        ) : (
          <View style={s.card}>
            <Text style={s.heading}>
              {!user
                ? '로그인하면 월간 카페인 기록을 볼 수 있어요.'
                : caffeineMonth.error ?? '월간 카페인 기록을 불러오는 중이에요.'}
            </Text>
            {!!user && !!caffeineMonth.error && (
              <Button
                label="다시 불러오기"
                onPress={caffeineMonth.reload}
                variant="outline"
              />
            )}
            <Button
              label="오늘 카페인 보기"
              onPress={openCaffeine}
              variant="soft"
            />
          </View>
        )}
        {showCalendar && (
          <View style={[st.calendar, compact && st.compactCalendar]}>
            <View style={st.week}>
              {weekdays.map(day => (
                <View key={day} style={st.weekday}>
                  <Text style={st.weekText}>{day}</Text>
                </View>
              ))}
            </View>
            {weeks.map((week, wi) => (
              <View key={wi} style={st.week}>
                {week.map((day, di) => {
                  if (day === null)
                    return <View key={`empty-${di}`} style={[st.day, compact && st.compactDay]} />;
                  const key = localDateKey(new Date(year, month, day));
                  const dayRecords = recordsByDay.get(key) ?? [];
                  const spent = dayRecords.reduce(
                    (sum, item) => sum + item.total,
                    0,
                  );
                  const totalMg = totals.get(key);
                  const isSelected = key === selectedKey;
                  const future = key > today;
                  const heat =
                    totalMg === undefined ? undefined : caffeineHeat(totalMg);
                  const cuff = tab === 'caffeine';
                  const bought = dayRecords.length > 0;
                  return (
                    <NativePressable
                      key={day}
                      accessibilityRole="button"
                      accessibilityLabel={`${month + 1}월 ${day}일, ${
                        cuff
                          ? pendingMonth
                            ? '불러오는 중'
                            : totalMg !== undefined
                            ? totalMg + 'mg'
                            : itemsByDay.get(key)?.length ? '함량 미확인' : '기록 없음'
                          : incomplete
                          ? pendingPurchases ? '불러오는 중' : '구매 기록 확인 필요'
                          : `구매 ${dayRecords.length}건`
                      }`}
                      accessibilityState={{ selected: isSelected }}
                      testID={`calendar-day-${day}`}
                      onPress={() => setSelectedKey(key)}
                      style={[
                        st.day,
                        compact && st.compactDay,
                        !cuff && bought && st.dayFilled,
                        cuff && heat && { backgroundColor: heat.background },
                        isSelected &&
                          (cuff ? st.caffeineSelected : st.selected),
                      ]}
                    >
                      <View style={st.dayCell}>
                        <Text
                          style={[
                            st.dayText,
                            future && st.future,
                            !cuff && isSelected && st.selectedText,
                            cuff && heat && { color: heat.color },
                          ]}
                        >
                          {day}
                        </Text>
                        {(cuff ? totalMg !== undefined : bought) && (
                          <Text
                            style={[
                              st.dayTotal,
                              !cuff && isSelected && st.selectedTotal,
                              cuff && heat && { color: heat.color },
                            ]}
                          >
                            {cuff ? totalMg : spent.toLocaleString('ko-KR')}
                          </Text>
                        )}
                      </View>
                    </NativePressable>
                  );
                })}
              </View>
            ))}
          </View>
        )}
        {tab === 'purchase' ? (
          <View>
            <View style={st.recordHeader}>
              <Text style={st.dayHeading}>{selectedLabel}</Text>
              <Text style={st.daySummary}>
                {pendingPurchases ? '—' : purchaseError ? '확인된 기록만 표시' : `${cups}잔 · ${formatMoney(total)}`}
              </Text>
            </View>
            {selected.length === 0 ? (
              pendingPurchases ? <View style={st.pendingRecord} /> : !purchaseError && <Empty message="이날의 구매 기록이 없어요." />
            ) : (
              selected.map((record, index) => (
                <View
                  key={record.id}
                  style={[st.dayRecord, compact && st.compactRecord, index > 0 && st.rowDivider]}
                >
                  <Pressable
                    accessibilityRole="button"
                    testID={`purchase-${record.id}`}
                    onPress={() => openRecord(record)}
                    style={st.recordMain}
                  >
                    <V2StoreLogo name={record.cafeName} size={40} />
                    <View style={s.flex}>
                      <Text numberOfLines={1} style={st.recordName}>
                        {record.cafeName}
                      </Text>
                      <Text numberOfLines={1} style={st.recordMeta}>
                        {time(record.purchasedAt)} · {record.menuName}
                        {record.quantity > 1 ? ` · ${record.quantity}잔` : ''}
                      </Text>
                    </View>
                  </Pressable>
                  <View style={st.recordEnd}>
                    {Number.isFinite(record.total) ? (
                      <View style={st.priceRow}>
                        <Text style={st.recordPrice}>
                          {Math.round(record.total).toLocaleString('ko-KR')}
                        </Text>
                        <Text style={st.priceUnit}>원</Text>
                      </View>
                    ) : (
                      <Text style={st.recordMeta}>
                        {formatMoney(record.total)}
                      </Text>
                    )}
                    {/* 리뷰는 영수증으로 인증한 매장만 쓸 수 있어 인증 기록에만 표시합니다. */}
                    {record.verified && record.cafeId && record.receiptId && (
                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel={`${record.cafeName} 리뷰 쓰기`}
                        onPress={() =>
                          navigation.navigate('ReviewWrite', {
                            cafeId: record.cafeId,
                            receiptId: record.receiptId,
                          })
                        }
                        style={st.reviewButton}
                      >
                        <Pencil size={16} color={tokens.amberInk} />
                        <Text style={st.reviewText}>리뷰 쓰기</Text>
                      </Pressable>
                    )}
                  </View>
                </View>
              ))
            )}
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={availableCoupons == null
                ? `${couponTitle}. ${couponSummary}`
                : `쿠폰함, 사용 가능 쿠폰 ${couponCountLabel}. ${couponSummary}`}
              testID="calendar-coupon-shortcut"
              onPress={() => navigation.navigate('Coupons')}
              style={st.couponShortcut}
            >
              <Ticket size={20} color={tokens.ink} />
              <View style={s.flex}>
                <Text style={st.recordName}>{couponTitle}</Text>
                <Text style={st.recordMeta}>{couponSummary}</Text>
              </View>
              <ChevronRight size={18} color={tokens.ink} />
            </Pressable>
          </View>
        ) : preview || monthData ? (
          <>
            <View style={st.legend}>
              {(
                [
                  ['150 미만', 0],
                  ['150~299', 150],
                  ['300 이상', 300],
                  ['400 초과', 401],
                ] as const
              ).map(([label, value]) => (
                <View key={label} style={st.legendItem}>
                  <View
                    style={[
                      st.sample,
                      { backgroundColor: caffeineHeat(value).background },
                    ]}
                  />
                  <Text style={st.legendText}>{label}</Text>
                </View>
              ))}
            </View>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={
                monthData
                  ? `${month + 1}월 카페인 리포트 보기`
                  : `${coachReport.month} 카페인 리포트 보기`
              }
              onPress={() =>
                navigation.navigate(
                  'CaffeineCoach',
                  monthData
                    ? { view: 'report', month: monthData.month }
                    : { view: 'report' },
                )
              }
              style={st.coach}
            >
              <View style={st.coachIcon}>
                <Bot size={20} color={tokens.deal} />
              </View>
              <View style={s.flex}>
                <Text style={st.coachTitle}>
                  {monthData
                    ? `${month + 1}월 카페인을 코치와 돌아봐요`
                    : `${coachReport.month} 카페인 리포트가 나왔어요`}
                </Text>
                <Text style={st.coachNote}>
                  {monthData
                    ? over
                      ? `내 기준 ${limitMg}mg을 넘은 날이 ${over}일 있었어요`
                      : `내 기준 ${limitMg}mg을 넘은 날은 없었어요`
                    : `기준을 넘은 ${coachOverDays}일이 모두 월요일이었어요`}
                </Text>
              </View>
              <ChevronRight size={18} color={tokens.white} />
            </Pressable>
            <View>
              <View style={st.recordHeader}>
                <Text style={st.dayHeading}>
                  {selectedLabel}
                  {selectedKey === today ? ' · 오늘' : ''}
                </Text>
                <Text style={st.daySummary}>
                  {intakeCups}잔 · {unknown && !totals.has(selectedKey)
                    ? '함량 미확인'
                    : `${selectedMg}mg${unknown ? ` · 미확인 ${unknown}건` : ''}`}
                </Text>
              </View>
              {dayIntakes.length === 0 ? (
                <Empty message="이날의 카페인 기록이 없어요." />
              ) : (
                dayIntakes.map((item, index) => (
                  <View
                    key={item.id}
                    style={[st.intakeRecord, index > 0 && st.rowDivider]}
                  >
                    <Text style={st.intakeTime}>{time(item.consumedAt)}</Text>
                    <Text numberOfLines={1} style={[st.recordName, s.flex]}>
                      {item.menuName}
                    </Text>
                    <Text style={st.intakeMg}>
                      {item.totalCaffeineMg === null
                        ? '미확인'
                        : `${roundMg(item.totalCaffeineMg)}mg`}
                    </Text>
                  </View>
                ))
              )}
            </View>
          </>
        ) : null}
        {tab === 'purchase' && (
          <>
            {error && (
              <Text accessibilityRole="alert" style={s.error}>{error}</Text>
            )}
            <Button
              label="나의 커피 취향 수정"
              variant="outline"
              onPress={() => navigation.navigate('Preferences')}
            />
          </>
        )}
        {logoutMessage ? (
          <Text accessibilityRole="alert" style={s.error}>{logoutMessage}</Text>
        ) : null}
        {user || hasKakaoSession ? (
          <Button
            label={user ? `${user.nickname} · 로그아웃` : '미리보기 종료'}
            variant="outline"
            disabled={logoutBusy}
            onPress={logout}
          />
        ) : (
          <Button
            label="카카오 계정으로 로그인"
            variant="outline"
            disabled={logoutBusy}
            onPress={() => navigation.navigate('Login', undefined, { pop: true })}
          />
        )}
      </View>
    </Screen>
  );
}

const roundMg = (value: number) => Math.round(value * 10) / 10;
function hourLabel(hour: number) {
  const shown = hour % 12 === 0 ? 12 : hour % 12;
  return `${hour < 12 ? '오전' : '오후'} ${shown}시`;
}

// 150 미만 흰색, 150부터 연한 노랑, 300부터 진한 노랑, 400을 넘으면 빨강
function caffeineHeat(milligrams: number) {
  if (milligrams > 400) return { background: tokens.sale, color: tokens.white };
  if (milligrams >= 300) return { background: tokens.deal, color: tokens.text };
  if (milligrams >= 150)
    return { background: tokens.dealSoft, color: tokens.amberInk };
  return { background: tokens.white, color: tokens.muted };
}

const st = StyleSheet.create({
  calendarContent: { paddingTop: tokens.space.card, paddingBottom: 0 },
  compactTop: { paddingTop: tokens.space.sm },
  compactContent: { gap: tokens.space.sm },
  compactCalendar: { gap: 1 },
  compactDay: { height: 48 },
  compactRecord: { minHeight: 64, paddingVertical: tokens.space.sm },
  header: { minHeight: 28.6 },
  title: {
    fontFamily: tokens.fontExtrabold,
    fontSize: 22,
    lineHeight: 28.6,
    color: tokens.text,
    letterSpacing: -0.55,
  },
  monthNav: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  month: {
    color: tokens.text,
    fontFamily: tokens.fontNumbers,
    fontSize: 20,
    lineHeight: 20,
    includeFontPadding: false,
  },
  // 구매/카페인 전환 (350x48, 안쪽 170x40 흰 칸)
  segment: {
    flexDirection: 'row',
    gap: 2,
    padding: tokens.space.xs,
    borderRadius: 14,
    backgroundColor: tokens.card,
  },
  segmentItem: {
    flex: 1,
    height: 40,
    borderRadius: 11,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  segmentActive: { backgroundColor: tokens.white },
  segmentText: {
    fontFamily: tokens.font,
    fontWeight: '700',
    fontSize: 15,
    lineHeight: 21.75,
    letterSpacing: -0.18,
    color: tokens.muted,
  },
  segmentTextActive: { color: tokens.ink },
  board: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'space-between',
    gap: tokens.space.md,
    minHeight: 101,
    paddingTop: tokens.space.card,
  },
  pendingRecord: { height: 62 },
  boardMain: { flexShrink: 1, gap: tokens.space.xs },
  boardLabel: {
    fontFamily: tokens.fontSemibold,
    fontSize: 13,
    lineHeight: 18.85,
    letterSpacing: -0.18,
    color: tokens.onDarkMuted,
  },
  bigRow: { flexDirection: 'row', alignItems: 'baseline', gap: 8 },
  bigAmount: {
    flexShrink: 1,
    fontFamily: tokens.fontNumbersStrong,
    fontSize: 44,
    lineHeight: 44,
    letterSpacing: 0.44,
    color: tokens.deal,
    includeFontPadding: false,
  },
  bigUnit: {
    fontFamily: tokens.font,
    fontWeight: '700',
    fontSize: 15,
    lineHeight: 21.75,
    letterSpacing: -0.18,
    color: tokens.deal,
  },
  boardSide: { alignItems: 'flex-end' },
  sideLine: {
    fontFamily: tokens.font,
    fontSize: 13,
    lineHeight: 22.1,
    letterSpacing: -0.18,
    color: tokens.onDarkStrong,
    textAlign: 'right',
  },
  sideNumber: {
    fontFamily: tokens.fontNumbers,
    fontSize: 18,
    letterSpacing: 0,
    color: tokens.white,
  },
  sideStrong: { fontWeight: '700', color: tokens.white },
  overNumber: { color: tokens.reward.overDays },
  fab: {
    alignSelf: 'flex-end',
    marginRight: tokens.space.page,
    marginTop: tokens.space.sm,
    marginBottom: tokens.space.card,
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.space.sm,
    paddingHorizontal: tokens.space.card,
    minHeight: tokens.size.action,
    borderRadius: tokens.size.action / 2,
    backgroundColor: tokens.text,
    shadowColor: tokens.text,
    shadowOpacity: 0.14,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 4 },
    elevation: 4,
  },
  fabLabel: {
    fontFamily: tokens.font,
    fontSize: 16,
    lineHeight: 23.2,
    letterSpacing: -0.18,
    fontWeight: '700',
    color: tokens.white,
  },
  couponShortcut: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.space.md,
    marginTop: tokens.space.sm,
    paddingHorizontal: tokens.space.card,
    paddingVertical: tokens.space.md,
    backgroundColor: tokens.white,
    borderRadius: tokens.radius.card,
    minHeight: 68.59,
  },
  calendar: { gap: tokens.space.xs },
  week: { flexDirection: 'row', gap: tokens.space.xs },
  weekday: {
    flex: 1,
    height: 25,
    alignItems: 'center',
    justifyContent: 'center',
  },
  weekText: {
    color: tokens.muted,
    fontFamily: tokens.font,
    fontSize: 12,
    lineHeight: 17.4,
    letterSpacing: -0.18,
    fontWeight: '700',
  },
  // 안드로이드에서 overflow:'hidden' 칸의 테두리가 생겼다 사라지면 자식 글자가 모두 잘려 보이지 않습니다.
  // 그래서 칸은 자르지 않고, 카페인 색 배경도 둥근 모서리를 가진 칸 자신에 칠합니다.
  day: { flex: 1, height: 50, borderRadius: 12 },
  dayFilled: { backgroundColor: tokens.white },
  dayCell: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'flex-start',
    paddingTop: 5,
    gap: 3,
  },
  dayText: {
    fontFamily: tokens.font,
    fontSize: 13,
    lineHeight: 18.85,
    letterSpacing: -0.18,
    color: tokens.textSecondary,
    fontWeight: '700',
  },
  dayTotal: {
    color: tokens.green,
    fontFamily: tokens.fontNumbers,
    fontSize: 12,
    lineHeight: 17.4,
  },
  future: { color: tokens.textFaint },
  selected: { backgroundColor: tokens.ink },
  caffeineSelected: { borderColor: tokens.ink, borderWidth: 2 },
  selectedText: { color: tokens.white },
  selectedTotal: { color: tokens.deal },
  recordHeader: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    rowGap: 4,
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: tokens.space.sm,
  },
  dayHeading: {
    fontFamily: tokens.fontExtrabold,
    fontSize: 18,
    lineHeight: 24.3,
    letterSpacing: -0.36,
    color: tokens.text,
  },
  daySummary: {
    fontFamily: tokens.font,
    fontSize: 13,
    lineHeight: 18.85,
    letterSpacing: -0.18,
    color: tokens.muted,
  },
  // 구매 한 줄 79.5 (로고 40 · 위아래 여백 약 20), 줄 사이 구분선
  dayRecord: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: tokens.space.sm,
    minHeight: 79.5,
    paddingVertical: tokens.space.md,
  },
  rowDivider: {
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: tokens.border,
  },
  recordMain: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.space.md,
  },
  recordName: {
    fontFamily: tokens.font,
    fontSize: 15,
    fontWeight: '700',
    lineHeight: 21.75,
    letterSpacing: -0.18,
    color: tokens.text,
  },
  recordMeta: {
    fontFamily: tokens.font,
    fontSize: 13,
    lineHeight: 18.85,
    letterSpacing: -0.18,
    color: tokens.muted,
  },
  recordEnd: { alignItems: 'flex-end', gap: 8 },
  priceRow: { flexDirection: 'row', alignItems: 'baseline', gap: 3 },
  recordPrice: {
    fontFamily: tokens.fontNumbers,
    fontSize: 20,
    lineHeight: 22,
    color: tokens.text,
    includeFontPadding: false,
  },
  priceUnit: {
    fontFamily: tokens.font,
    fontWeight: '700',
    fontSize: 10,
    lineHeight: 14.5,
    letterSpacing: -0.2,
    color: tokens.text,
  },
  reviewButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    height: 22,
    paddingHorizontal: 7,
    backgroundColor: tokens.dealSoft,
    borderRadius: 6,
  },
  reviewText: {
    color: tokens.amberInk,
    fontFamily: tokens.font,
    fontWeight: '700',
    fontSize: 12,
    lineHeight: 17.4,
    letterSpacing: -0.12,
  },
  legend: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: tokens.space.md,
    marginTop: -tokens.space.xs,
  },
  legendItem: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  legendText: {
    fontFamily: tokens.font,
    fontSize: 12,
    lineHeight: 16.8,
    letterSpacing: -0.18,
    color: tokens.muted,
  },
  sample: {
    width: 12,
    height: 12,
    borderRadius: 4,
    borderColor: tokens.border,
    borderWidth: 1,
  },
  // 코치 리포트 알림 (350x68.6, 가격판 초록 · 모서리 20)
  coach: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.space.md,
    minHeight: 68.59,
    paddingHorizontal: tokens.space.card,
    paddingVertical: tokens.space.md,
    borderRadius: tokens.radius.card,
    backgroundColor: tokens.board,
  },
  coachTitle: {
    color: tokens.white,
    fontFamily: tokens.font,
    fontWeight: '700',
    fontSize: 15,
    lineHeight: 21.75,
    letterSpacing: -0.18,
  },
  coachNote: {
    color: tokens.v2.onBoardSubtle,
    fontFamily: tokens.font,
    fontSize: 13,
    lineHeight: 18.85,
    letterSpacing: -0.18,
  },
  coachIcon: {
    width: 36,
    height: 36,
    borderRadius: 11,
    backgroundColor: tokens.onDarkLine,
    alignItems: 'center',
    justifyContent: 'center',
  },
  intakeRecord: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.space.sm,
    minHeight: 49.75,
  },
  intakeTime: {
    color: tokens.muted,
    fontFamily: tokens.fontNumbers,
    fontSize: 16,
    minWidth: 44,
  },
  intakeMg: {
    fontFamily: tokens.fontNumbers,
    fontSize: 18,
    color: tokens.text,
  },
});
