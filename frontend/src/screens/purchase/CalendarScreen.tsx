import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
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
import { apiFetch } from '../../api/client';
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
  mockCalendarIntakes,
  mockRewardsCoupons,
  mockRewardsPurchases,
  mockVerifiedProgress,
  useMockRewards,
} from '../../api/mocks/rewards';
import { useMockCaffeine } from '../../api/mocks/caffeine';
import { caffeineMonthlyPath, type CaffeineMonth } from '../../api/caffeine';
import { coachDay, coachReport } from '../../api/mocks/caffeineCoach';
import { useRewardPreview } from '../receipt/useRewardPreview';
import type { RootStackScreenProps } from '../../navigation/types';
import { usePersonalStore } from '../../store/personalStore';
import { useSessionStore } from '../../store/sessionStore';
import { useAuthStore } from '../../store/authStore';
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

const recordTabs = [
  { value: 'purchase', label: '구매', Icon: Receipt },
  { value: 'caffeine', label: '카페인', Icon: Zap },
] as const;

// 코치 리포트(모의)는 지난달 것이라, 알림 카드도 리포트의 달과 같은 달을 말해요.
const coachOverDays = coachReport.amounts.filter(
  value => value > coachDay.reference,
).length;

type PurchaseStatistics = ReceiptRewardStatistics & { reviewCount?: number };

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
  const today = koreanDateKey(new Date());
  const initialDate = route?.params?.purchaseDate ?? today;
  const user = useSessionStore(state => state.user);
  const hasKakaoSession = useAuthStore(state => state.accessToken !== null);

  const [logoutBusy, setLogoutBusy] = useState(false);
  const [logoutMessage, setLogoutMessage] = useState<string | null>(null);

  const mounted = useRef(true);
  const operating = useRef(false);
  const confirmingLogout = useRef(false);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  const preview = useRewardPreview();
  const [tab, setTab] = useState<'purchase' | 'caffeine'>(
    route?.params?.tab ?? 'purchase',
  );

  const mockPurchased = useMockRewards(state => state.purchased);
  const mockIntakes = useMockCaffeine(state => state.items);
  const local = usePersonalStore(state => state.purchases);
  const removePurchase = usePersonalStore(state => state.removePurchase);
  const personalError = usePersonalStore(state => state.error);
  const hydratePersonal = usePersonalStore(state => state.hydrate);

  const [{ year, month }, setMonth] = useState({
    year: Number(initialDate.slice(0, 4)),
    month: Number(initialDate.slice(5, 7)) - 1,
  });

  const [selectedKey, setSelectedKey] = useState(initialDate);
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

  // 실제 서버 모드의 카페인 보기
  const liveCaffeine = tab === 'caffeine' && !preview;

  const caffeineMonth = useResource<CaffeineMonth>(
    caffeineMonthlyPath,
    { month: `${year}-${String(month + 1).padStart(2, '0')}` },
    liveCaffeine && !!user,
  );

  const coupons = useResource<Coupon[]>(
    '/api/coupons',
    undefined,
    !!user,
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

  const reviewCount =
    statistics.data?.reviewCount === undefined
      ? preview
        ? 7
        : null
      : statistics.data.reviewCount;

  const sideStats = [
    {
      id: 'cups',
      label: '구매',
      value: String(stats.totalCups),
      unit: '잔',
    },
    {
      id: 'average',
      label: '한 잔 평균',
      value: perCup === null ? '—' : perCup.toLocaleString('ko-KR'),
      unit: perCup === null ? '' : '원',
    },
    {
      id: 'reviews',
      label: '리뷰',
      value: reviewCount === null ? '—' : String(reviewCount),
      unit: reviewCount === null ? '' : '개',
    },
  ];

  const availableCoupons = (
    preview ? mockRewardsCoupons() : user ? coupons.data ?? [] : []
  ).filter(coupon => couponStatus(coupon) === 'available').length;

  const couponCountLabel =
    user && (coupons.error || coupons.loading)
      ? '확인 필요'
      : `${availableCoupons}장`;

  const couponTitle =
    couponCountLabel === '확인 필요'
      ? '사용 가능 쿠폰 확인 필요'
      : `쿠폰 ${couponCountLabel} 사용 가능`;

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
        cause instanceof Error
          ? cause.message
          : '기록을 삭제하지 못했습니다.',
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
                  navigation.navigate('CafeDetail', {
                    cafeId: record.cafeId!,
                  }),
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

  const monthData = liveCaffeine ? caffeineMonth.data : undefined;
  const showCalendar = tab === 'purchase' || preview || !!monthData;

  const intakes =
    preview && tab === 'caffeine'
      ? [...mockCalendarIntakes(year, month), ...mockIntakes]
      : monthData
      ? monthData.days.flatMap(day => day.items)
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

  // 실제 서버 모드는 날짜 칸·요약 숫자를 서버 계산값으로 씁니다.
  if (monthData) {
    totals.clear();

    for (const day of monthData.days)
      if (day.unknownCount < day.items.length)
        totals.set(day.date, day.totalMg);
  }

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

  const recordedDays = monthData
    ? monthData.stats.recordedDays
    : amounts.length;

  const peakHour = monthData
    ? monthData.stats.peakHour === null
      ? '–'
      : hourLabel(monthData.stats.peakHour)
    : amounts.length
    ? '오후 2시'
    : '–';

  const limitMg = monthData?.limitMg ?? 400;

  const selectedMg = roundMg(
    dayIntakes.reduce((sum, item) => sum + (item.totalCaffeineMg ?? 0), 0),
  );

  const unknown = dayIntakes.filter(
    item => item.totalCaffeineMg === null,
  ).length;

  const intakeCups = dayIntakes.reduce(
    (sum, item) => sum + item.quantity,
    0,
  );

  const selectedLabel = `${
    selectedDate.getMonth() + 1
  }월 ${selectedDate.getDate()}일 (${weekdays[selectedDate.getDay()]})`;

  const openCaffeine = () => navigation.navigate('Caffeine');

  // 설정 화면과 동일한 로그아웃 처리
  const logout = () => {
    if (operating.current || confirmingLogout.current || !mounted.current)
      return;

    confirmingLogout.current = true;

    Alert.alert(
      user ? '로그아웃' : '미리보기 종료',
      user
        ? '카카오 서비스에서 로그아웃할까요? 기기에 저장한 개인 기록은 유지됩니다.'
        : '미리보기를 종료할까요? 기기에 저장한 개인 기록은 유지됩니다.',
      [
        {
          text: '취소',
          style: 'cancel',
          onPress: () => {
            confirmingLogout.current = false;
          },
        },
        {
          text: user ? '로그아웃' : '종료',
          onPress: async () => {
            confirmingLogout.current = false;

            if (operating.current || !mounted.current) return;

            operating.current = true;
            setLogoutBusy(true);
            setLogoutMessage(null);

            const refreshToken = useSessionStore.getState().refreshToken;

            const revoke = refreshToken
              ? apiFetch('/api/auth/logout', {
                  method: 'POST',
                  authentication: 'none',
                  body: JSON.stringify({ refreshToken }),
                }).catch(() => undefined)
              : Promise.resolve();

            try {
              await useSessionStore.getState().logout();
              await revoke;

              if (mounted.current)
                setLogoutMessage('로그아웃했습니다.');
            } catch (reason) {
              if (mounted.current) {
                setLogoutMessage(
                  reason instanceof Error
                    ? reason.message
                    : '로그아웃 상태를 저장하지 못했습니다.',
                );
              }
            } finally {
              operating.current = false;

              if (mounted.current)
                setLogoutBusy(false);
            }
          },
        },
      ],
      {
        onDismiss: () => {
          confirmingLogout.current = false;
        },
      },
    );
  };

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
            <Plus size={20} color={tokens.white} />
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

          <View style={st.monthNav}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="이전 달"
              testID="calendar-previous-month"
              onPress={() => changeMonth(-1)}
              hitSlop={10}
            >
              <ChevronLeft size={20} color={tokens.ink} />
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
              <ChevronRight size={20} color={tokens.ink} />
            </Pressable>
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

        {tab === 'purchase' ? (
          <Board style={st.board}>
            <View style={st.boardMain}>
              <Text style={st.boardLabel}>이번 달 지출</Text>

              <View
                testID="calendar-summary-spend"
                accessible
                accessibilityLabel={`이번 달 지출 ${formatMoney(
                  stats.totalAmount,
                )}`}
                style={st.bigRow}
              >
                <Text
                  style={st.bigAmount}
                  numberOfLines={1}
                  adjustsFontSizeToFit
                >
                  {Math.round(stats.totalAmount).toLocaleString('ko-KR')}
                </Text>

                <Text style={st.bigUnit}>원</Text>
              </View>
            </View>

            <View style={st.boardSide}>
              {sideStats.map(({ id, label, value, unit }) => (
                <Text key={id} style={st.sideLine}>
                  {label}{' '}

                  <Text testID={`calendar-summary-${id}`}>
                    <Text style={st.sideNumber}>{value}</Text>
                    {unit}
                  </Text>
                </Text>
              ))}
            </View>
          </Board>
        ) : preview || monthData ? (
          <Board style={st.board}>
            <View style={st.boardMain}>
              <Text style={st.boardLabel}>
                {recordedDays}일 기록 · 하루 평균
              </Text>

              <View
                accessible
                accessibilityLabel={`하루 평균 ${mean}mg`}
                style={st.bigRow}
              >
                <Text style={st.bigAmount}>{mean}</Text>
                <Text style={st.bigUnit}>mg</Text>
              </View>
            </View>

            <View style={st.boardSide}>
              <Text style={st.sideLine}>
                많이 마신 시간{' '}
                <Text style={st.sideStrong}>{peakHour}</Text>
              </Text>

              <Text style={st.sideLine}>
                기준 넘긴 날{' '}
                <Text style={[st.sideNumber, st.overNumber]}>{over}</Text>일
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
                  const bought = dayRecords.length > 0;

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
                    </Pressable>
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
                {cups}잔 · {formatMoney(total)}
              </Text>
            </View>

            {selected.length === 0 ? (
              <Empty message="이날의 구매 기록이 없어요." />
            ) : (
              selected.map((record, index) => (
                <View
                  key={record.id}
                  style={[st.dayRecord, index > 0 && st.rowDivider]}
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
              accessibilityLabel={`쿠폰함, 사용 가능 쿠폰 ${couponCountLabel}. ${couponSummary}`}
              testID="calendar-coupon-shortcut"
              onPress={() => navigation.navigate('Coupons')}
              style={({ pressed }) => [
                st.couponShortcut,
                pressed && st.pressed,
              ]}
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
              style={({ pressed }) => [st.coach, pressed && st.pressed]}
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
                  {intakeCups}잔 · {selectedMg}mg
                  {unknown ? ` · 미확인 ${unknown}건` : ''}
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
                    <Text style={st.intakeTime}>
                      {time(item.consumedAt)}
                    </Text>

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
              label="나의 커피 취향 수정"
              variant="outline"
              onPress={() => navigation.navigate('Preferences')}
            />
          </>
        )}

        {logoutMessage ? (
          <Text accessibilityRole="alert" style={s.error}>
            {logoutMessage}
          </Text>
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
            onPress={() =>
              navigation.navigate('Login', undefined, { pop: true })
            }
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
  if (milligrams > 400)
    return { background: tokens.sale, color: tokens.white };

  if (milligrams >= 300)
    return { background: tokens.deal, color: tokens.text };

  if (milligrams >= 150)
    return { background: tokens.dealSoft, color: tokens.amberInk };

  return { background: tokens.white, color: tokens.muted };
}

const st = StyleSheet.create({
  fabClearance: {
    paddingTop: tokens.space.card,
    paddingBottom: 88,
  },
  header: {
    minHeight: 28.6,
  },
  title: {
    fontFamily: tokens.fontExtrabold,
    fontSize: 22,
    lineHeight: 28.6,
    color: tokens.text,
    letterSpacing: -0.55,
  },
  monthNav: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  month: {
    color: tokens.text,
    fontFamily: tokens.fontNumbers,
    fontSize: 20,
    lineHeight: 20,
    includeFontPadding: false,
  },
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
  segmentActive: {
    backgroundColor: tokens.white,
  },
  segmentText: {
    fontFamily: tokens.font,
    fontWeight: '700',
    fontSize: 15,
    lineHeight: 21.75,
    letterSpacing: -0.18,
    color: tokens.muted,
  },
  segmentTextActive: {
    color: tokens.ink,
  },
  board: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'space-between',
    gap: tokens.space.md,
    minHeight: 101,
    paddingTop: tokens.space.card,
  },
  boardMain: {
    flexShrink: 1,
    gap: tokens.space.xs,
  },
  boardLabel: {
    fontFamily: tokens.fontSemibold,
    fontSize: 13,
    lineHeight: 18.85,
    letterSpacing: -0.18,
    color: tokens.onDarkMuted,
  },
  bigRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: 8,
  },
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
  boardSide: {
    alignItems: 'flex-end',
  },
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
  sideStrong: {
    fontWeight: '700',
    color: tokens.white,
  },
  overNumber: {
    color: tokens.reward.overDays,
  },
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
    letterSpacing: -0.18,
    fontWeight: '700',
    color: tokens.white,
  },
  pressed: {
    opacity: 0.8,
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
  calendar: {
    gap: tokens.space.xs,
  },
  week: {
    flexDirection: 'row',
    gap: tokens.space.xs,
  },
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
  // 안드로이드에서 자식 글자가 잘리지 않도록 overflow를 지정하지 않습니다.
  day: {
    flex: 1,
    height: 50,
    borderRadius: 12,
  },
  dayFilled: {
    backgroundColor: tokens.white,
  },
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
  future: {
    color: tokens.textFaint,
  },
  selected: {
    backgroundColor: tokens.ink,
  },
  caffeineSelected: {
    borderColor: tokens.ink,
    borderWidth: 2,
  },
  selectedText: {
    color: tokens.white,
  },
  selectedTotal: {
    color: tokens.deal,
  },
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
  recordEnd: {
    alignItems: 'flex-end',
    gap: 8,
  },
  priceRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: 3,
  },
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
  legendItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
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