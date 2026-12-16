import { CoffeeLoading } from '../../components/common/CoffeeLoading';
import React, { useCallback, useEffect, useId, useRef, useState } from 'react';
import { Alert, StyleSheet, Text, View } from 'react-native';
import { Pressable } from '../../components/common/Pressable';
import { Check, Plus, ScanLine, Sun } from 'lucide-react-native';
import { api, useResource } from '../../app/api';
import { ApiError } from '../../api/client';
import type { Coupon } from '../../app/domain';
import {
  tokens,
  Board,
  Button,
  Empty,
  Screen,
  formatMoney,
} from '../../app/ui';
import { native } from '../../app/native';
import { mockRewardsCoupons, useMockRewards } from '../../api/mocks/rewards';
import { useReceiptStatistics } from '../receipt/useReceiptStatistics';
import { useRewardPreview } from '../receipt/useRewardPreview';
import type { RootStackScreenProps } from '../../navigation/types';
import { useSessionStore } from '../../store/sessionStore';
import {
  couponDateKey,
  couponDaysLeft,
  couponStatus,
  RECEIPTS_PER_COUPON,
  type CouponStatus,
} from '../purchase/purchaseMath';

import { rewardColors as c, rewardStyles as s } from '../receipt/RewardStyles';
import { DashedLine } from '../receipt/RewardVisuals';
import { useCouponClock } from './useCouponClock';
import { code128Bars } from './barcode';

// 280x56 바코드. 양옆 흰 여백(35)은 쿠폰 표의 흰 바탕이 맡아요.
function CouponBarcode({ code }: { code: string }) {
  try {
    const bars = code128Bars(code);
    return (
      <View accessibilityLabel={`쿠폰 코드 ${code}`} style={st.barcode}>
        {bars.map((bar, index) => (
          <View
            key={index}
            style={[
              st.bar,
              {
                flex: bar.width,
                backgroundColor: bar.black ? c.text : c.white,
              },
            ]}
          />
        ))}
      </View>
    );
  } catch {
    return null;
  }
}

// 숫자 코드만 네 자리씩 띄어 읽기 쉽게 보여 줘요. (바코드는 원래 코드 그대로)
const spacedCode = (code: string) =>
  /^\d+$/.test(code) ? code.replace(/(\d{4})(?=\d)/g, '$1 ') : code;

// 진행 카드 오른쪽 '찍기' 버튼 (73.6x40, 검정)
function ScanButton({
  label,
  onPress,
  testID,
  accessibilityLabel,
}: {
  label: string;
  onPress: () => void;
  testID?: string;
  accessibilityLabel?: string;
}) {
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      onPress={onPress}
      style={st.scanButton}
    >
      <ScanLine size={16} color={tokens.white} />
      <Text style={st.scanLabel}>{label}</Text>
    </Pressable>
  );
}

export default function CouponsScreen({
  navigation,
}: RootStackScreenProps<'Coupons'>) {
  const user = useSessionStore(state => state.user);
  const preview = useRewardPreview();
  const previewIssuedAt = useMockRewards(state => preview ? state.issuedAt : null);
  const live = !!user && !preview;
  const resource = useResource<Coupon[]>('/api/coupons', undefined, live);
  const statistics = useReceiptStatistics({ enabled: live, preview });
  const { progress } = statistics;
  const listError = live ? resource.error : null;
  const listReady = preview || (live && !listError && !resource.loading && !!resource.data);
  const [filter, setFilter] = useState<CouponStatus>('available');
  const [expanded, setExpanded] = useState<string | null>(null);
  const [updates, setUpdates] = useState<Record<string, Coupon>>({});
  const [using, setUsing] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const coupons = (
    preview ? mockRewardsCoupons(Date.now(), previewIssuedAt) : listReady ? resource.data ?? [] : []
  ).map(coupon => updates[coupon.id] ?? coupon);
  const now = useCouponClock(coupons);
  const available = coupons.filter(
    coupon => couponStatus(coupon, now) === 'available',
  );
  const visible = coupons.filter(coupon => couponStatus(coupon, now) === filter);
  const retry = () => {
    if (listError) resource.reload();
    if (statistics.error) statistics.reload();
  };
  const goReceipt = () => navigation.navigate('Receipt');
  const redeemCoupon = async (coupon: Coupon) => {
    if (using || preview) return;
    // 직원 확인창을 띄워 둔 사이에 만료될 수도 있다.
    if (couponStatus(coupon) !== 'available') {
      setError('사용 기한이 지난 쿠폰이에요.');
      resource.reload();
      return;
    }
    setUsing(coupon.id);
    setError(null);
    try {
      const result = await api.post<Coupon>(
        `/api/coupons/${encodeURIComponent(coupon.id)}/use`,
        coupon.cafeId ? { cafeId: coupon.cafeId } : {},
      );
      if (result.status !== 'USED' && !result.usedAt)
        throw new Error(
          '사용 완료 여부를 확인하지 못했습니다. 다시 확인해 주세요.',
        );
      setUpdates(previous => ({ ...previous, [result.id]: result }));
      setFilter('used');
      setExpanded(result.id);
      resource.reload();
    } catch (cause) {
      // 다른 기기에서 사용됐거나 만료된 쿠폰은 목록만 다시 확인한다.
      if (cause instanceof ApiError && (cause.status === 404 || cause.status === 409)) {
        resource.reload();
      }
      setError(
        cause instanceof Error ? cause.message : '쿠폰을 사용하지 못했습니다.',
      );
    } finally {
      setUsing(null);
    }
  };
  const confirmUse = (coupon: Coupon) =>
    Alert.alert(
      '쿠폰을 사용할까요?',
      '매장 직원이 쿠폰을 확인한 뒤 사용해 주세요. 사용 완료한 쿠폰은 다시 사용할 수 없어요.',
      [
        { text: '취소', style: 'cancel' },
        { text: '직원 확인 후 사용', onPress: () => redeemCoupon(coupon) },
      ],
    );
  const [bright, setBright] = useState(false);
  const brightnessOwner = useId();
  const request = useRef(0);
  const controlsBrightness = useRef(false);
  const resetBrightness = useCallback(() => {
    request.current++;
    if (!controlsBrightness.current) return;
    controlsBrightness.current = false;
    native.setCouponBrightness?.(brightnessOwner, false).catch(() => {});
  }, [brightnessOwner]);
  useEffect(() => {
    const unsubscribe = navigation.addListener?.('blur', () => {
      resetBrightness();
      setBright(false);
    });
    return () => {
      unsubscribe?.();
      resetBrightness();
    };
  }, [navigation, resetBrightness]);
  useEffect(() => {
    if (bright && (filter !== 'available' || available.length === 0)) {
      resetBrightness();
      setBright(false);
    }
  }, [bright, filter, available.length, resetBrightness]);
  const toggleBrightness = async () => {
    const next = !controlsBrightness.current;
    const generation = ++request.current;
    controlsBrightness.current = next;
    setBright(next);
    try {
      const applied = await native.setCouponBrightness?.(brightnessOwner, next);
      if (generation !== request.current) return;
      if (!applied) {
        controlsBrightness.current = false;
        setBright(false);
        Alert.alert('화면 밝기', '기기 설정에서 화면 밝기를 올려 주세요.');
      }
    } catch (reason) {
      if (generation !== request.current) return;
      controlsBrightness.current = false;
      setBright(false);
      setError(
        reason instanceof Error
          ? reason.message
          : '화면 밝기를 바꾸지 못했어요.',
      );
    }
  };
  const remaining =
    progress === undefined ? null : RECEIPTS_PER_COUPON - progress;
  const startingTitle =
    remaining === null
      ? '영수증 인증 내역'
      : remaining === 1
      ? '영수증 한 장만 더\n인증하면 쿠폰이 나와요'
      : `영수증 ${remaining}장 더\n인증하면 쿠폰이 나와요`;

  return (
    <Screen
      navigation={navigation}
      title="쿠폰함"
      contentStyle={st.screenContent}
    >
      <View style={st.body}>
        <View style={st.tabs}>
          {(
            [
              { key: 'available', label: listReady ? `사용 가능 ${available.length}` : '사용 가능' },
              { key: 'used', label: '사용 완료' },
              { key: 'expired', label: '만료' },
            ] as const
          ).map(item => (
            <Pressable
              key={item.key}
              accessibilityRole="tab"
              accessibilityLabel={item.label}
              accessibilityState={{ selected: filter === item.key }}
              onPress={() => {
                resetBrightness();
                setBright(false);
                setFilter(item.key);
                setExpanded(null);
              }}
              style={[st.tab, filter === item.key && st.tabActive]}
            >
              <Text
                style={[st.tabLabel, filter === item.key && st.tabLabelActive]}
              >
                {item.label}
              </Text>
            </Pressable>
          ))}
        </View>
        <Pressable
          accessibilityRole="button"
          accessibilityHint="영수증 찍기 화면으로 이동해요"
          testID="coupon-receipt-progress"
          onPress={goReceipt}
          style={st.progressCard}
        >
          <View style={s.flex}>
            <Text style={st.progressTitle} lineBreakStrategyIOS="hangul-word">
              {startingTitle}
            </Text>
            <Text style={st.description} lineBreakStrategyIOS="hangul-word">
              {'3장 인증할 때마다\n1,000원 할인 쿠폰을 드려요'}
            </Text>
            {progress !== undefined && (
              <View style={st.stamps}>
                {Array.from({ length: RECEIPTS_PER_COUPON }, (_, index) => (
                  <View
                    key={index}
                    style={[st.stamp, index < progress && st.completedStamp]}
                  >
                    {index < progress ? (
                      <Check size={16} color={tokens.text} />
                    ) : (
                      <Plus size={16} color={tokens.amberInk} />
                    )}
                  </View>
                ))}
              </View>
            )}
          </View>
          <ScanButton
            testID="coupon-go-receipt"
            accessibilityLabel="영수증 찍기"
            label="찍기"
            onPress={goReceipt}
          />
        </Pressable>
        {(listError || statistics.error) && (
          <Button
            label={listError ? '쿠폰 다시 불러오기' : '인증 내역 다시 불러오기'}
            variant="outline"
            onPress={retry}
          />
        )}
        {!live && !preview ? (
          <Empty message="발급받은 쿠폰을 확인하려면 서비스 로그인이 필요해요." />
        ) : listError ? (
          <Text accessibilityRole="alert" style={s.error}>{listError}</Text>
        ) : !listReady ? (
          <CoffeeLoading label="쿠폰을 불러오고 있어요." />
        ) : visible.length === 0 ? (
          <Empty
            message={
              filter === 'available'
                ? '사용 가능한 쿠폰이 없어요.'
                : filter === 'used'
                ? '사용 완료한 쿠폰이 없어요.'
                : '만료된 쿠폰이 없어요.'
            }
          />
        ) : (
          <View style={st.tickets}>
            {visible.map((coupon, index) => {
              const open =
                expanded === coupon.id || (expanded === null && index === 0);
              const active = couponStatus(coupon, now) === 'available';
              const percent = coupon.type === 'PERCENT';
              const discount = percent
                ? `${coupon.value}%`
                : coupon.type === 'FREE_ITEM'
                ? '무료'
                : coupon.value.toLocaleString('ko-KR');
              const expires = couponDateKey(coupon.expiresAt).slice(5, 10).replace(/-/g, '.');
              const expiring = couponDaysLeft(coupon.expiresAt, now);
              const stub = (
                <>
                  <Text
                    style={[
                      st.discountAmount,
                      percent && st.discountPercentAmount,
                    ]}
                  >
                    {discount}
                  </Text>
                  <Text
                    style={percent ? st.discountPercentLabel : st.discountLabel}
                  >
                    {coupon.type === 'FREE_ITEM'
                      ? '음료'
                      : percent
                      ? '할인'
                      : '원 할인'}
                  </Text>
                </>
              );
              return (
                <View
                  key={coupon.id}
                  style={[st.coupon, !active && st.inactive]}
                >
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={`${coupon.title} 상세`}
                    accessibilityState={{ expanded: open }}
                    testID={`coupon-${coupon.id}`}
                    onPress={() => {
                      resetBrightness();
                      setBright(false);
                      setExpanded(open ? '' : coupon.id);
                    }}
                    style={[st.couponHeader, open && st.couponHeaderOpen]}
                  >
                    {percent ? (
                      <View style={[st.discount, st.discountPercent]}>
                        {stub}
                      </View>
                    ) : (
                      <Board style={st.discount}>{stub}</Board>
                    )}
                    <DashedLine
                      vertical
                      thickness={2}
                      color={tokens.reward.perforation}
                      style={st.perforation}
                    />
                    <View style={st.details}>
                      <Text style={st.couponTitle}>{coupon.title}</Text>
                      <View style={st.terms}>
                        <Text style={st.description}>
                          {coupon.cafeName || '커피 주유소 제휴 매장'}
                        </Text>
                        <Text style={st.description}>
                          {coupon.minSpend > 0
                            ? `· ${formatMoney(coupon.minSpend)} 이상`
                            : percent
                            ? '· 점주 이벤트'
                            : '· 음료 1잔'}
                        </Text>
                      </View>
                      <View style={st.badges}>
                        <View style={st.badge}>
                          <Text style={st.badgeText}>{expires}까지</Text>
                        </View>
                        {active && percent && expiring >= 0 && (
                          <View style={[st.badge, st.endingBadge]}>
                            <Text style={[st.badgeText, st.endingText]}>
                              {expiring === 0 ? '오늘 만료' : 'D-' + expiring}
                            </Text>
                          </View>
                        )}
                      </View>
                    </View>
                  </Pressable>
                  {!open && (
                    <>
                      <View
                        pointerEvents="none"
                        style={[st.notch, st.notchTop]}
                      />
                      <View
                        pointerEvents="none"
                        style={[st.notch, st.notchBottom]}
                      />
                    </>
                  )}
                  {open && (
                    <View style={st.codePanel}>
                      <DashedLine color={tokens.border} style={st.codeRule} />
                      {coupon.code ? (
                        <>
                          <CouponBarcode code={coupon.code} />
                          <Text selectable style={st.codeText}>
                            {spacedCode(coupon.code)}
                          </Text>
                        </>
                      ) : (
                        <Text style={s.muted}>
                          발급된 쿠폰 코드가 없어요. 다시 불러와 주세요.
                        </Text>
                      )}
                      <View style={st.codeFooter}>
                        <Text style={st.description}>
                          {preview
                            ? '미리보기용 쿠폰이에요'
                            : active
                            ? '직원에게 보여 주세요'
                            : coupon.usedAt
                            ? `${couponDateKey(coupon.usedAt)} 사용 완료`
                            : '사용할 수 없는 쿠폰이에요'}
                        </Text>
                        {active && !!coupon.code && (
                          <Pressable
                            accessibilityRole="button"
                            accessibilityLabel="밝게"
                            accessibilityState={{ selected: bright }}
                            onPress={toggleBrightness}
                            style={st.brightness}
                          >
                            <Sun size={16} color={tokens.textSecondary} />
                            <Text style={st.brightnessLabel}>
                              {bright ? '원래 밝기' : '밝게'}
                            </Text>
                          </Pressable>
                        )}
                      </View>
                      {!preview && active && coupon.code && (
                        <Button
                          testID={`coupon-redeem-${coupon.id}`}
                          label="직원 확인 후 사용하기"
                          disabled={!!using}
                          loading={using === coupon.id}
                          onPress={() => confirmUse(coupon)}
                          style={st.redeem}
                        />
                      )}
                    </View>
                  )}
                </View>
              );
            })}
          </View>
        )}
        {error && (
          <Text accessibilityRole="alert" style={s.error}>{error}</Text>
        )}
      </View>
    </Screen>
  );
}

const st = StyleSheet.create({
  screenContent: { paddingTop: 2 },
  body: { gap: tokens.space.card },
  // 밑줄은 화면 끝에서 끝까지 (디자인 390 폭)
  tabs: {
    flexDirection: 'row',
    gap: 22,
    height: 46,
    marginHorizontal: -tokens.space.page,
    paddingHorizontal: tokens.space.page,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: tokens.border,
  },
  tab: {
    justifyContent: 'center',
    borderBottomWidth: 2,
    borderBottomColor: 'transparent',
  },
  tabActive: { borderBottomColor: tokens.text },
  tabLabel: {
    fontFamily: tokens.font,
    fontSize: 16,
    lineHeight: 23.2,
    letterSpacing: -0.18,
    fontWeight: '700',
    color: tokens.textFaint,
  },
  tabLabelActive: { color: tokens.text },
  // 왼쪽 글·도장, 오른쪽 가운데 '찍기' (350x158)
  progressCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.space.compact,
    minHeight: 158,
    padding: tokens.space.card,
    borderRadius: tokens.radius.card,
    backgroundColor: tokens.white,
  },
  progressTitle: {
    fontFamily: tokens.fontExtrabold,
    fontSize: 16,
    lineHeight: 23.2,
    letterSpacing: -0.18,
    color: tokens.text,
  },
  description: {
    fontFamily: tokens.font,
    fontSize: 13,
    lineHeight: 18.85,
    letterSpacing: -0.18,
    color: tokens.muted,
  },
  stamps: {
    flexDirection: 'row',
    gap: 6,
    marginTop: 11,
  },
  scanButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    height: 40,
    paddingHorizontal: 14,
    borderRadius: 12,
    backgroundColor: tokens.ink,
  },
  scanLabel: {
    fontFamily: tokens.font,
    fontWeight: '700',
    fontSize: 14,
    lineHeight: 20.3,
    letterSpacing: -0.28,
    color: tokens.white,
  },
  stamp: {
    width: 30,
    height: 30,
    borderRadius: 15,
    borderWidth: 2,
    borderColor: tokens.deal,
    alignItems: 'center',
    justifyContent: 'center',
  },
  completedStamp: { backgroundColor: tokens.deal },
  tickets: { gap: tokens.space.md },
  coupon: {
    borderRadius: tokens.radius.tile,
    backgroundColor: tokens.white,
    overflow: 'hidden',
  },
  inactive: { opacity: 0.65 },
  // 접힌 표 104, 펼친 표 머리 112 (왼쪽 104 폭 금액 칸)
  couponHeader: { flexDirection: 'row', minHeight: 104 },
  couponHeaderOpen: { minHeight: 112 },
  discount: {
    width: 104,
    padding: 0,
    gap: 1,
    borderRadius: 0,
    alignItems: 'center',
    justifyContent: 'center',
  },
  discountPercent: { backgroundColor: tokens.deal },
  discountAmount: {
    fontFamily: tokens.fontNumbersStrong,
    fontSize: 34,
    lineHeight: 34,
    letterSpacing: 0.34,
    color: tokens.deal,
    includeFontPadding: false,
  },
  discountPercentAmount: {
    fontSize: 36,
    lineHeight: 36,
    letterSpacing: 0,
    color: tokens.text,
  },
  discountLabel: {
    fontFamily: tokens.font,
    fontSize: 12,
    fontWeight: '700',
    lineHeight: 17.4,
    letterSpacing: -0.18,
    color: tokens.deal,
  },
  discountPercentLabel: {
    fontFamily: tokens.fontExtrabold,
    fontSize: 12,
    lineHeight: 17.4,
    letterSpacing: -0.18,
    color: tokens.text,
  },
  perforation: { position: 'absolute', left: 103, top: 10, bottom: 10 },
  details: {
    flex: 1,
    justifyContent: 'center',
    paddingHorizontal: tokens.space.page,
    paddingVertical: tokens.space.md,
    gap: 1,
  },
  couponTitle: {
    fontFamily: tokens.fontExtrabold,
    fontSize: 16,
    lineHeight: 23.2,
    letterSpacing: -0.18,
    color: tokens.text,
  },
  terms: { flexDirection: 'row', flexWrap: 'wrap', columnGap: 4 },
  badges: { flexDirection: 'row', gap: 6, marginTop: 8 },
  badge: {
    height: 22,
    justifyContent: 'center',
    paddingHorizontal: 7,
    borderRadius: 6,
    backgroundColor: tokens.card,
  },
  badgeText: {
    color: tokens.textSecondary,
    fontFamily: tokens.font,
    fontWeight: '700',
    fontSize: 12,
    lineHeight: 17.4,
    letterSpacing: -0.12,
  },
  endingBadge: { backgroundColor: tokens.errorBg },
  endingText: { color: tokens.sale },
  // 접힌 표의 절취선 위아래 반원 홈
  notch: {
    position: 'absolute',
    left: 96,
    width: 16,
    height: 16,
    borderRadius: 8,
    backgroundColor: tokens.bg,
  },
  notchTop: { top: -8 },
  notchBottom: { bottom: -8 },
  codePanel: {
    alignItems: 'center',
    paddingTop: 17,
    paddingBottom: 14,
    paddingHorizontal: tokens.space.card,
  },
  codeRule: { position: 'absolute', top: 0, left: 0, right: 0 },
  barcode: {
    flexDirection: 'row',
    width: 280,
    maxWidth: '100%',
    height: 56,
    alignSelf: 'center',
    backgroundColor: tokens.white,
  },
  bar: { height: 56 },
  codeText: {
    marginTop: 6,
    fontFamily: tokens.fontNumbers,
    fontSize: 18,
    lineHeight: 18,
    letterSpacing: 2.16,
    color: tokens.text,
    includeFontPadding: false,
  },
  codeFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: tokens.space.sm,
    marginTop: tokens.space.compact,
  },
  brightness: {
    flexDirection: 'row',
    alignItems: 'center',
    height: 22,
    gap: 3,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: tokens.border,
    paddingHorizontal: 7,
  },
  brightnessLabel: {
    fontFamily: tokens.font,
    fontSize: 12,
    fontWeight: '700',
    lineHeight: 17.4,
    letterSpacing: -0.12,
    color: tokens.textSecondary,
  },
  redeem: { alignSelf: 'stretch', marginTop: tokens.space.md },
});
