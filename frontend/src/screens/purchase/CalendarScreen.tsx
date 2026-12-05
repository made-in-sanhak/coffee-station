import React, { useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { ScanLine, Sparkles, Zap } from 'lucide-react-native';
import { api, useResource } from '../../app/api';
import type { Coupon, Purchase } from '../../app/domain';
import {
  tokens,
  Board,
  Button,
  Empty,
  Screen,
  V2Segment,
  V2StoreLogo,
  formatMoney,
} from '../../app/ui';
import {
  mockCalendarIntakes,
  mockRewardsCoupons,
  mockRewardsPurchases,
  mockVerifiedProgress,
  useMockRewards,
} from '../../api/mocks/rewards';
import { useMockCaffeine } from '../../api/mocks/caffeine';
import { useRewardPreview } from '../receipt/useRewardPreview';
import type { RootStackScreenProps } from '../../navigation/types';
import { usePersonalStore } from '../../store/personalStore';
import { useSessionStore } from '../../store/sessionStore';
import { RewardAsset } from '../receipt/RewardVisuals';
import { rewardStyles as s } from '../receipt/RewardStyles';
import {
  averagePerCup,
  couponStatus,
  localDateKey,
  koreanDateKey,
  monthCells,
  moveMonth,
  purchaseDateKey,
  purchaseSourceLabel,
  RECEIPTS_PER_COUPON,
  receiptCouponProgress,
  recordsOnDate,
  summarizePurchases,
  type ReceiptRewardStatistics,
} from './purchaseMath';

const weekdays = ['일', '월', '화', '수', '목', '금', '토'];
type PurchaseStatistics = ReceiptRewardStatistics & { reviewCount?: number };
const time = (value: string) => {
  const date = new Date(Date.parse(value) + 9 * 3600_000);
  return `${String(date.getUTCHours()).padStart(2, '0')}:${String(
    date.getUTCMinutes(),
  ).padStart(2, '0')}`;
};

export default function CalendarScreen({
  navigation,
}: RootStackScreenProps<'Calendar'>) {
  const now = new Date();
  const today = koreanDateKey(now);
  const user = useSessionStore(state => state.user);
  const preview = useRewardPreview();
  const [tab, setTab] = useState<'purchase' | 'caffeine'>('purchase');
  const mockPurchased = useMockRewards(state => state.purchased);
  const mockIntakes = useMockCaffeine(state => state.items);
  const local = usePersonalStore(state => state.purchases);
  const removePurchase = usePersonalStore(state => state.removePurchase);
  const personalError = usePersonalStore(state => state.error);
  const hydratePersonal = usePersonalStore(state => state.hydrate);
  const [{ year, month }, setMonth] = useState({
    year: Number(today.slice(0, 4)),
    month: Number(today.slice(5, 7)) - 1,
  });
  const [selectedKey, setSelectedKey] = useState(today);
  const [error, setError] = useState<string | null>(null);
  const [deletedIds, setDeletedIds] = useState<string[]>([]);
  const remoteDeleted = useRef(new Set<string>());
  const resource = useResource<Purchase[]>(
    '/api/purchases',
    { month: `${year}-${String(month + 1).padStart(2, '0')}` },
    !!user,
  );
  const statistics = useResource<PurchaseStatistics>(
    '/api/users/me/statistics',
    undefined,
    !!user,
  );
  const coupons = useResource<Coupon[]>('/api/coupons', undefined, !!user);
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
  const stats = summarizePurchases(
    purchases.map(record => ({
      purchasedAt: record.purchasedAt,
      totalAmount: record.total,
      totalCups: record.quantity,
    })),
    year,
    month,
  );
  const selected = recordsOnDate(purchases, selectedKey);
  const total = selected.reduce((sum, item) => sum + item.total, 0);
  const cups = selected.reduce((sum, item) => sum + item.quantity, 0);
  const perCup = averagePerCup(stats.totalAmount, stats.totalCups);
  const monthStats = [
    { id: 'spend', label: '이번 달 지출', value: formatMoney(stats.totalAmount) },
    { id: 'cups', label: '구매', value: `${stats.totalCups}잔` },
    {
      id: 'reviews',
      label: '리뷰',
      value:
        statistics.data?.reviewCount === undefined
          ? preview
            ? '7개'
            : '—'
          : `${statistics.data.reviewCount}개`,
    },
    { id: 'average', label: '한 잔 평균', value: perCup === null ? '—' : formatMoney(perCup) },
  ];
  const availableCoupons = (
    preview ? mockRewardsCoupons() : user ? coupons.data ?? [] : []
  ).filter(coupon => couponStatus(coupon) === 'available').length;
  const couponCountLabel =
    user && (coupons.error || coupons.loading)
      ? '확인 필요'
      : `${availableCoupons}장`;
  const progress = preview
    ? mockPurchased.length
      ? 0
      : mockVerifiedProgress
    : user
    ? receiptCouponProgress(statistics.data)
    : undefined;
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
    const next = moveMonth(year, month, direction);
    setMonth(next);
    setSelectedKey(localDateKey(new Date(next.year, next.month, 1)));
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
  // TODO(백엔드 협의): 카페인 월간 기록, 통계 및 코치 리포트 응답.
  const showCalendar = tab === 'purchase' || preview;
  const intakes =
    preview && tab === 'caffeine'
      ? [...mockCalendarIntakes(year, month), ...mockIntakes]
      : [];
  const dayIntakes = intakes.filter(
    item => purchaseDateKey(item.consumedAt) === selectedKey,
  );
  const totals = new Map<string, number>();
  for (const intake of intakes) {
    const key = purchaseDateKey(intake.consumedAt);
    if (
      !key.startsWith(`${year}-${String(month + 1).padStart(2, '0')}`) ||
      intake.totalCaffeineMg === null
    )
      continue;
    totals.set(key, (totals.get(key) ?? 0) + intake.totalCaffeineMg);
  }
  const amounts = Array.from(totals.values());
  const mean = amounts.length
    ? Math.round(
        amounts.reduce((sum, value) => sum + value, 0) / amounts.length,
      )
    : 0;
  const over = amounts.filter(value => value > 400).length;
  const selectedMg = dayIntakes.reduce(
    (sum, item) => sum + (item.totalCaffeineMg ?? 0),
    0,
  );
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
      contentStyle={st.fabClearance}
      floating={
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
          style={({ pressed }) => [st.fab, pressed && st.pressed]}
        >
          {tab === 'purchase' ? (
            <ScanLine size={20} color={tokens.white} />
          ) : (
            <Zap size={20} color={tokens.white} />
          )}
          <Text style={st.fabLabel}>
            {tab === 'purchase' ? '영수증 찍기' : '마신 음료 기록'}
          </Text>
        </Pressable>
      }
    >
      <View style={s.content}>
        <View style={[s.between, st.header]}>
          <Text style={st.title}>구매 캘린더</Text>
          <View style={s.row}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="이전 달"
              testID="calendar-previous-month"
              onPress={() => changeMonth(-1)}
              hitSlop={10}
            >
              <RewardAsset name="left" />
            </Pressable>
            <Text style={st.month}>
              {year}.{String(month + 1).padStart(2, '0')}
            </Text>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="다음 달"
              testID="calendar-next-month"
              onPress={() => changeMonth(1)}
              hitSlop={10}
            >
              <RewardAsset name="right" />
            </Pressable>
          </View>
        </View>
        <V2Segment
          items={[
            { value: 'purchase', label: '구매' },
            { value: 'caffeine', label: '카페인' },
          ]}
          value={tab}
          onChange={setTab}
        />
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
        {tab === 'purchase' ? (
          <Board style={st.board}>
            <View style={s.flex}>
              <Text style={st.boardLabel}>{monthStats[0].label}</Text>
              <Text testID="calendar-summary-spend" style={st.bigAmount} numberOfLines={1} adjustsFontSizeToFit>
                {monthStats[0].value}
              </Text>
            </View>
            <View style={st.boardDetails}>
              {monthStats.slice(1).map(({ id, label, value }) => (
                <View key={id} style={st.boardLine}>
                  <Text style={st.boardLabel}>{label}</Text>
                  <Text testID={`calendar-summary-${id}`} style={st.boardValue}>{value}</Text>
                </View>
              ))}
            </View>
          </Board>
        ) : preview ? (
          <Board style={st.board}>
            <View style={s.flex}>
              <Text style={st.boardLabel}>
                {amounts.length}일 기록 · 하루 평균
              </Text>
              <Text style={st.bigAmount}>
                {mean}
                <Text style={st.unit}>mg</Text>
              </Text>
            </View>
            <View style={st.boardDetails}>
              <Text style={st.boardLabel}>
                많이 마신 시간 {amounts.length ? '오후 2시' : '–'}
              </Text>
              <View style={st.boardLine}>
                <Text style={st.boardLabel}>기준 넘긴 날</Text>
                <Text style={[st.boardValue, st.overValue]}>{over}일</Text>
              </View>
            </View>
          </Board>
        ) : (
          <View style={s.card}>
            <Text style={s.heading}>월간 카페인 기록은 준비 중이에요.</Text>
            <Button
              label="오늘 카페인 보기"
              onPress={openCaffeine}
              variant="soft"
            />
          </View>
        )}
        {showCalendar && (
          <View style={st.calendar}>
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
                    return <View key={`empty-${di}`} style={st.day} />;
                  const key = localDateKey(new Date(year, month, day));
                  const dayRecords = recordsOnDate(purchases, key);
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
                  return (
                    <Pressable
                      key={day}
                      accessibilityRole="button"
                      accessibilityLabel={`${month + 1}월 ${day}일, ${
                        cuff
                          ? totalMg === undefined
                            ? '기록 없음'
                            : totalMg + 'mg'
                          : `구매 ${dayRecords.length}건`
                      }`}
                      accessibilityState={{ selected: isSelected }}
                      testID={`calendar-day-${day}`}
                      onPress={() => setSelectedKey(key)}
                      style={[
                        st.day,
                        isSelected &&
                          (cuff ? st.caffeineSelected : st.selected),
                      ]}
                    >
                      <View
                        style={[
                          st.dayCell,
                          cuff && heat && { backgroundColor: heat.background },
                        ]}
                      >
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
                        {(cuff
                          ? totalMg !== undefined
                          : dayRecords.length > 0) && (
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
                    </Pressable>
                  );
                })}
              </View>
            ))}
          </View>
        )}
        {tab === 'purchase' ? (
          <>
            <View style={st.recordHeader}>
              <Text style={st.dayHeading}>{selectedLabel}</Text>
              <Text style={s.subtitle}>
                {cups}잔 · {formatMoney(total)}
              </Text>
            </View>
            {selected.length === 0 ? (
              <Empty message="이날의 구매 기록이 없어요." />
            ) : (
              selected.map(record => (
                <View key={record.id} style={st.dayRecord}>
                  <Pressable
                    accessibilityRole="button"
                    testID={`purchase-${record.id}`}
                    onPress={() => openRecord(record)}
                    style={[s.row, s.flex]}
                  >
                    <V2StoreLogo name={record.cafeName} size={42} />
                    <View style={s.flex}>
                      <Text style={st.recordName}>{record.cafeName}</Text>
                      <Text style={s.subtitle}>
                        {time(record.purchasedAt)} · {record.menuName}
                        {record.quantity > 1 ? ` · ${record.quantity}잔` : ''}
                      </Text>
                    </View>
                  </Pressable>
                  <View style={st.recordEnd}>
                    <Text style={st.recordPrice}>
                      {formatMoney(record.total)}
                    </Text>
                    {record.cafeId && (
                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel={`${record.cafeName} 리뷰 쓰기`}
                        onPress={() =>
                          navigation.navigate('ReviewWrite', {
                            cafeId: record.cafeId,
                          })
                        }
                        style={st.reviewButton}
                      >
                        <Text style={st.reviewText}>리뷰 쓰기</Text>
                      </Pressable>
                    )}
                  </View>
                </View>
              ))
            )}
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`쿠폰함, 사용 가능 쿠폰 ${couponCountLabel}. ${couponSummary}`}
              testID="calendar-coupon-shortcut"
              onPress={() => navigation.navigate('Coupons')}
              style={({ pressed }) => [
                st.couponShortcut,
                pressed && st.pressed,
              ]}
            >
              <RewardAsset name="ticket" />
              <View style={[s.flex, s.gap2]}>
                <Text style={st.recordName}>
                  사용 가능 쿠폰 {couponCountLabel}
                </Text>
                <Text style={s.subtitle}>{couponSummary}</Text>
              </View>
              <RewardAsset name="right" />
            </Pressable>
          </>
        ) : preview ? (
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
                <View key={label} style={s.row}>
                  <View
                    style={[
                      st.sample,
                      { backgroundColor: caffeineHeat(value).background },
                    ]}
                  />
                  <Text style={s.small}>{label}</Text>
                </View>
              ))}
            </View>
            <Pressable
              accessibilityRole="button"
              onPress={() =>
                navigation.navigate('CaffeineCoach', { view: 'report' })
              }
            >
              <Board style={st.coach}>
                <View style={st.coachIcon}>
                  <Sparkles size={20} color={tokens.deal} />
                </View>
                <View style={s.flex}>
                  <Text style={st.coachTitle}>
                    {month + 1}월 카페인 리포트가 나왔어요
                  </Text>
                  <Text style={st.boardLabel}>
                    기준을 넘긴 날이 {over}일이에요
                  </Text>
                </View>
              </Board>
            </Pressable>
            <View style={st.recordHeader}>
              <Text style={st.dayHeading}>
                {selectedLabel}
                {selectedKey === today ? ' · 오늘' : ''}
              </Text>
              <Text style={s.subtitle}>
                {intakeCups}잔 · {selectedMg}mg
                {unknown ? ` · 미확인 ${unknown}건` : ''}
              </Text>
            </View>
            {dayIntakes.length === 0 ? (
              <Empty message="이날의 카페인 기록이 없어요." />
            ) : (
              dayIntakes.map(item => (
                <View key={item.id} style={st.intakeRecord}>
                  <Text style={st.intakeTime}>{time(item.consumedAt)}</Text>
                  <Text style={[st.recordName, s.flex]}>{item.menuName}</Text>
                  <Text style={st.recordPrice}>
                    {item.totalCaffeineMg === null
                      ? '미확인'
                      : `${item.totalCaffeineMg}mg`}
                  </Text>
                </View>
              ))
            )}
          </>
        ) : null}
        {tab === 'purchase' && (
          <>
            {(error || resource.error) && (
              <Text accessibilityRole="alert" style={s.error}>
                {error || resource.error}
              </Text>
            )}
            {resource.loading && (
              <ActivityIndicator
                accessibilityLabel="서버 구매 기록 불러오는 중"
                color={tokens.green}
              />
            )}
            {resource.error && (
              <Button
                label="서버 기록 다시 불러오기"
                variant="outline"
                onPress={resource.reload}
              />
            )}
            <Button
              label="카페인 관리"
              variant="quiet"
              onPress={openCaffeine}
            />
            <Button
              label="나의 커피 취향 수정"
              variant="quiet"
              onPress={() => navigation.navigate('Preferences')}
            />
          </>
        )}
      </View>
    </Screen>
  );
}

function caffeineHeat(milligrams: number) {
  if (milligrams > 400) return { background: tokens.sale, color: tokens.white };
  if (milligrams >= 300) return { background: tokens.deal, color: tokens.text };
  if (milligrams >= 150)
    return { background: tokens.dealSoft, color: tokens.amberInk };
  return { background: tokens.white, color: tokens.muted };
}

const st = StyleSheet.create({
  fabClearance: { paddingTop: 0, paddingBottom: 88 },
  header: { minHeight: tokens.size.header },
  title: {
    fontFamily: tokens.fontExtrabold,
    fontSize: 22,
    lineHeight: 28.6,
    color: tokens.text,
    letterSpacing: -0.55,
  },
  month: {
    color: tokens.text,
    fontFamily: tokens.fontNumbers,
    fontSize: 20,
    lineHeight: 23,
  },
  board: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.space.md,
    justifyContent: 'space-between',
    minHeight: 102,
  },
  boardDetails: { gap: tokens.space.xs },
  boardLabel: {
    fontFamily: tokens.font,
    fontSize: 13,
    lineHeight: 18.85,
    color: tokens.v2.onBoardSubtle,
  },
  boardLine: {
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'space-between',
    gap: tokens.space.sm,
  },
  bigAmount: {
    fontFamily: tokens.fontNumbersStrong,
    fontSize: 44,
    lineHeight: 49,
    color: tokens.deal,
  },
  unit: { fontFamily: tokens.font, fontWeight: '700', fontSize: 15 },
  boardValue: {
    fontFamily: tokens.fontNumbers,
    fontSize: 18,
    lineHeight: 20,
    color: tokens.white,
  },
  overValue: { color: tokens.chartRed },
  fab: {
    position: 'absolute',
    right: tokens.space.page,
    bottom: tokens.space.card,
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
    fontWeight: '700',
    color: tokens.white,
  },
  pressed: { opacity: 0.8 },
  couponShortcut: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.space.compact,
    padding: tokens.space.card,
    backgroundColor: tokens.white,
    borderRadius: tokens.radius.card,
    minHeight: 69,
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
    fontWeight: '700',
  },
  day: { flex: 1, height: 50, borderRadius: 12, overflow: 'hidden' },
  dayCell: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'flex-start',
    paddingTop: tokens.space.xs,
    gap: tokens.space.xs,
  },
  dayText: {
    fontFamily: tokens.font,
    fontSize: 13,
    lineHeight: 18,
    color: tokens.textSecondary,
    fontWeight: '700',
  },
  dayTotal: {
    color: tokens.green,
    fontFamily: tokens.fontNumbers,
    fontSize: 12,
    lineHeight: 15,
  },
  future: { color: tokens.textFaint },
  selected: { backgroundColor: tokens.board },
  caffeineSelected: { borderColor: tokens.green, borderWidth: 1 },
  selectedText: { color: tokens.white },
  selectedTotal: { color: tokens.deal },
  recordHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: tokens.space.sm,
  },
  dayHeading: {
    fontFamily: tokens.fontExtrabold,
    fontSize: 18,
    lineHeight: 24.3,
    color: tokens.text,
  },
  dayRecord: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: tokens.space.sm,
    minHeight: 64,
  },
  recordName: {
    fontFamily: tokens.font,
    fontSize: 15,
    fontWeight: '700',
    lineHeight: 21.75,
    color: tokens.text,
  },
  recordEnd: { alignItems: 'flex-end', gap: tokens.space.xs },
  recordPrice: {
    fontFamily: tokens.fontNumbers,
    fontSize: 20,
    lineHeight: 24,
    color: tokens.text,
  },
  reviewButton: {
    paddingHorizontal: tokens.space.sm,
    paddingVertical: tokens.space.xs,
    backgroundColor: tokens.dealSoft,
    borderRadius: 6,
  },
  reviewText: {
    color: tokens.amberInk,
    fontFamily: tokens.font,
    fontWeight: '700',
    fontSize: 12,
  },
  legend: { flexDirection: 'row', flexWrap: 'wrap', gap: tokens.space.compact },
  sample: {
    width: 12,
    height: 12,
    borderRadius: 4,
    borderColor: tokens.border,
    borderWidth: 1,
  },
  coach: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.space.md,
    minHeight: 69,
  },
  coachTitle: {
    color: tokens.white,
    fontFamily: tokens.font,
    fontWeight: '700',
    fontSize: 15,
    lineHeight: 21.75,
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
    minHeight: 38,
  },
  intakeTime: {
    color: tokens.muted,
    fontFamily: tokens.fontNumbers,
    fontSize: 16,
    minWidth: 44,
  },
});
