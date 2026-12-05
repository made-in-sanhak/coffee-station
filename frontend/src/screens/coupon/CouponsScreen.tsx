import React, { useCallback, useEffect, useId, useRef, useState } from 'react';
import { Alert, Pressable, StyleSheet, Text, View } from 'react-native';
import { Check, Plus, Sun } from 'lucide-react-native';
import { api, useResource } from '../../app/api';
import type { Coupon } from '../../app/domain';
import { tokens, Button, Empty, Screen, formatMoney } from '../../app/ui';
import { native } from '../../app/native';
import {
  mockRewardsCoupons,
  mockVerifiedProgress,
  useMockRewards,
} from '../../api/mocks/rewards';
import { useRewardPreview } from '../receipt/useRewardPreview';
import type { RootStackScreenProps } from '../../navigation/types';
import { useSessionStore } from '../../store/sessionStore';
import {
  couponStatus,
  RECEIPTS_PER_COUPON,
  receiptCouponProgress,
  type CouponStatus,
  type ReceiptRewardStatistics,
} from '../purchase/purchaseMath';

import { rewardColors as c, rewardStyles as s } from '../receipt/RewardStyles';
import { code128Bars } from './barcode';

function CouponBarcode({ code }: { code: string }) {
  try {
    const bars = code128Bars(code);
    return (
      <View accessibilityLabel={`쿠폰 코드 ${code}`} style={st.barcode}>
        <View style={st.quietZone} />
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
        <View style={st.quietZone} />
      </View>
    );
  } catch {
    return null;
  }
}

export default function CouponsScreen({
  navigation,
}: RootStackScreenProps<'Coupons'>) {
  const user = useSessionStore(state => state.user);
  const preview = useRewardPreview();
  const previewReceiptSaved = useMockRewards(
    state => state.purchased.length > 0,
  );
  const resource = useResource<Coupon[]>('/api/coupons', undefined, !!user);
  const statistics = useResource<ReceiptRewardStatistics>(
    '/api/users/me/statistics',
    undefined,
    !!user,
  );
  const [filter, setFilter] = useState<CouponStatus>('available');
  const [expanded, setExpanded] = useState<string | null>(null);
  const [updates, setUpdates] = useState<Record<string, Coupon>>({});
  const [using, setUsing] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const coupons = (
    preview ? mockRewardsCoupons() : user ? resource.data ?? [] : []
  ).map(coupon => updates[coupon.id] ?? coupon);
  const available = coupons.filter(
    coupon => couponStatus(coupon) === 'available',
  );
  const visible = coupons.filter(coupon => couponStatus(coupon) === filter);
  const progress = preview
    ? previewReceiptSaved
      ? 0
      : mockVerifiedProgress
    : user
    ? receiptCouponProgress(statistics.data)
    : undefined;
  const goReceipt = () => navigation.navigate('Receipt');
  const redeemCoupon = async (coupon: Coupon) => {
    if (using || preview) return;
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
      ? '영수증 한 장만 더 인증하면 쿠폰이 나와요'
      : `영수증 ${remaining}장 더 인증하면 쿠폰이 나와요`;
  const unavailable = !preview && resource.errorStatus === 404;

  return (
    <Screen navigation={navigation} title="쿠폰함">
      <View style={s.content}>
        <View style={st.tabs}>
          {(
            [
              { key: 'available', label: `사용 가능 ${available.length}` },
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
          <View style={[s.between, s.gap10]}>
            <View style={s.flex}>
              <Text style={st.progressTitle}>{startingTitle}</Text>
              <Text style={st.description}>
                3장 인증할 때마다 1,000원 할인 쿠폰을 드려요
              </Text>
            </View>
            <Button
              testID="coupon-go-receipt"
              accessibilityLabel="영수증 찍기"
              label="찍기"
              style={st.receiptButton}
              onPress={goReceipt}
            />
          </View>
          <View style={s.row}>
            {Array.from({ length: RECEIPTS_PER_COUPON }, (_, index) => (
              <View
                key={index}
                style={[
                  st.stamp,
                  progress !== undefined &&
                    index < progress &&
                    st.completedStamp,
                ]}
              >
                {progress !== undefined && index < progress ? (
                  <Check size={16} color={tokens.text} />
                ) : (
                  <Plus size={16} color={tokens.amberInk} />
                )}
              </View>
            ))}
          </View>
        </Pressable>
        {unavailable ? (
          // TODO(백엔드 협의): 실제 쿠폰 발급, 조회 및 사용 API.
          <Empty message="쿠폰 서비스는 준비 중이에요." />
        ) : !user && !preview ? (
          <Empty message="발급받은 쿠폰을 확인하려면 서비스 로그인이 필요해요." />
        ) : resource.loading && !preview ? (
          <Text style={s.muted}>쿠폰을 불러오고 있어요.</Text>
        ) : visible.length === 0 ? (
          <Empty
            message={
              filter === 'available'
                ? '사용 가능한 쿠폰이 없어요.'
                : filter === 'used'
                ? '사용 완료한 쿠폰이 없어요.'
                : '만료된 쿠폰이 없어요.'
            }
            onRetry={resource.error ? resource.reload : undefined}
          />
        ) : (
          visible.map((coupon, index) => {
            const open =
              expanded === coupon.id || (expanded === null && index === 0);
            const active = couponStatus(coupon) === 'available';
            const percent = coupon.type === 'PERCENT';
            const discount = percent
              ? `${coupon.value}%`
              : coupon.type === 'FREE_ITEM'
              ? '무료'
              : coupon.value.toLocaleString('ko-KR');
            const expires = coupon.expiresAt.slice(5, 10).replace(/-/g, '.');
            const expiring = Math.ceil(
              (Date.parse(coupon.expiresAt) - Date.now()) / 86400000,
            );
            return (
              <View key={coupon.id} style={[st.coupon, !active && st.inactive]}>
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
                  style={st.couponHeader}
                >
                  <View style={[st.discount, percent && st.discountPercent]}>
                    <Text style={[st.discountAmount, percent && st.darkLabel]}>
                      {discount}
                    </Text>
                    <Text style={[st.discountLabel, percent && st.darkLabel]}>
                      {coupon.type === 'FREE_ITEM'
                        ? '음료'
                        : percent
                        ? '할인'
                        : '원 할인'}
                    </Text>
                  </View>
                  <View style={st.details}>
                    <Text style={st.couponTitle}>{coupon.title}</Text>
                    <Text style={st.description}>
                      {coupon.cafeName || '커피 주유소 제휴 매장'}
                      {coupon.minSpend > 0
                        ? ` · ${formatMoney(coupon.minSpend)} 이상`
                        : percent
                        ? ' · 점주 이벤트'
                        : ' · 음료 1잔'}
                    </Text>
                    <View style={s.row}>
                      <Text style={st.expiry}>{expires}까지</Text>
                      {active && percent && expiring >= 0 && (
                        <Text style={[st.expiry, st.ending]}>D-{expiring}</Text>
                      )}
                    </View>
                  </View>
                </Pressable>
                {open && (
                  <View style={st.codePanel}>
                    <View
                      pointerEvents="none"
                      style={[st.notch, st.notchLeft]}
                    />
                    <View
                      pointerEvents="none"
                      style={[st.notch, st.notchRight]}
                    />
                    {coupon.code ? (
                      <>
                        <CouponBarcode code={coupon.code} />
                        <Text selectable style={st.codeText}>
                          {coupon.code}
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
                          ? `${coupon.usedAt.slice(0, 10)} 사용 완료`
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
                      />
                    )}
                  </View>
                )}
              </View>
            );
          })
        )}
        {(error || (!unavailable && resource.error)) && (
          <Text accessibilityRole="alert" style={s.error}>
            {error || resource.error}
          </Text>
        )}
        {!unavailable && resource.error && (
          <Button
            label="쿠폰 다시 불러오기"
            variant="outline"
            onPress={resource.reload}
          />
        )}
      </View>
    </Screen>
  );
}

const st = StyleSheet.create({
  tabs: {
    flexDirection: 'row',
    gap: 22,
    height: 46,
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
    fontWeight: '700',
    color: tokens.textFaint,
  },
  tabLabelActive: { color: tokens.text },
  progressCard: {
    minHeight: 158,
    padding: tokens.space.card,
    borderRadius: tokens.radius.card,
    backgroundColor: tokens.white,
    justifyContent: 'space-between',
    gap: tokens.space.md,
  },
  progressTitle: {
    fontFamily: tokens.fontExtrabold,
    fontSize: 16,
    lineHeight: 23.2,
    color: tokens.text,
  },
  description: {
    fontFamily: tokens.font,
    fontSize: 13,
    lineHeight: 18.85,
    color: tokens.muted,
  },
  receiptButton: {
    alignSelf: 'flex-end',
    minHeight: 40,
    paddingHorizontal: tokens.space.compact,
    paddingVertical: 0,
    borderRadius: tokens.space.compact,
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
  coupon: {
    borderRadius: tokens.radius.tile,
    backgroundColor: tokens.white,
    overflow: 'hidden',
  },
  inactive: { opacity: 0.65 },
  couponHeader: { flexDirection: 'row', minHeight: 104 },
  discount: {
    width: 108,
    padding: tokens.space.sm,
    alignItems: 'center',
    justifyContent: 'center',
    gap: tokens.space.xs,
    backgroundColor: tokens.board,
  },
  discountPercent: { backgroundColor: tokens.deal },
  discountAmount: {
    fontFamily: tokens.fontNumbersStrong,
    fontSize: 34,
    lineHeight: 36,
    color: tokens.deal,
  },
  discountLabel: {
    fontFamily: tokens.font,
    fontSize: 12,
    fontWeight: '700',
    lineHeight: 17.4,
    color: tokens.deal,
  },
  darkLabel: { color: tokens.text },
  details: { flex: 1, padding: tokens.space.card, gap: tokens.space.xs },
  couponTitle: {
    fontFamily: tokens.fontExtrabold,
    fontSize: 16,
    lineHeight: 23.2,
    color: tokens.text,
  },
  expiry: {
    alignSelf: 'flex-start',
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 6,
    backgroundColor: tokens.card,
    color: tokens.textSecondary,
    fontFamily: tokens.font,
    fontWeight: '700',
    fontSize: 12,
  },
  ending: { backgroundColor: tokens.errorBg, color: tokens.sale },
  codePanel: {
    padding: tokens.space.card,
    alignItems: 'center',
    gap: tokens.space.sm,
    borderTopWidth: 1,
    borderStyle: 'dashed',
    borderColor: tokens.border,
  },
  notch: {
    position: 'absolute',
    top: -7,
    width: 14,
    height: 14,
    borderRadius: 7,
    backgroundColor: tokens.bg,
  },
  notchLeft: { left: -7 },
  notchRight: { right: -7 },
  barcode: {
    flexDirection: 'row',
    width: '86%',
    height: 52,
    alignSelf: 'center',
    backgroundColor: tokens.white,
  },
  bar: { height: 52 },
  quietZone: { flex: 10 },
  codeText: {
    fontFamily: tokens.fontNumbers,
    fontSize: 18,
    lineHeight: 21,
    letterSpacing: 2.16,
    color: tokens.text,
  },
  codeFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: tokens.space.md,
  },
  brightness: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 28,
    gap: tokens.space.xs,
    borderRadius: tokens.radius.chip,
    backgroundColor: tokens.card,
    paddingHorizontal: tokens.space.sm,
  },
  brightnessLabel: {
    fontFamily: tokens.font,
    fontSize: 12,
    fontWeight: '700',
    color: tokens.textSecondary,
  },
});
