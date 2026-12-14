import React, { useEffect, useState } from 'react';
import {
  Modal,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { sizeLabel, temperatureLabel } from '../map/exploreLogic';
import { Pressable } from '../../components/common/Pressable';
import { Coffee, Timer, X, Zap } from 'lucide-react-native';
import { useResource } from '../../app/api';
import { Button, formatMoney, tokens } from '../../app/ui';
import type { Cafe, Deal, Event } from '../../app/domain';
import { remainingTime } from '../order/orderFlow';
import { selectPromotion } from './promotionModel';

import { promotionDay, usePromotionPreferences } from './promotionPreferences';
type PromotionNavigation = {
  navigate: (...args: any[]) => void;
  isFocused?: () => boolean;
  addListener?: (event: 'focus' | 'blur', listener: () => void) => () => void;
};
// 리디자인 v2 15-A(가운데 타임딜 팝업)와 15-B(팝업을 닫은 뒤 남는 검은 띠)
export default function TimeDealPromotion({
  navigation,
}: {
  navigation: PromotionNavigation;
}) {
  const [focused, setFocused] = useState(navigation.isFocused?.() ?? true);
  useEffect(() => {
    const focus = navigation.addListener?.('focus', () => {
      setFocused(true);
      setNow(Date.now());
    });
    const blur = navigation.addListener?.('blur', () => setFocused(false));
    return () => {
      focus?.();
      blur?.();
    };
  }, [navigation]);
  const events = useResource<Event[]>('/api/events');
  const deals = useResource<Deal[]>('/api/deals');
  const cafes = useResource<Cafe[]>('/api/cafes');
  const [open, setOpen] = useState(false),
    [now, setNow] = useState(Date.now()),
    [error, setError] = useState<string | null>(null);
  const storageReady = usePromotionPreferences(state => state.ready);
  const hiddenDay = usePromotionPreferences(state => state.hiddenDay);
  const hydrate = usePromotionPreferences(state => state.hydrate);
  const suppressToday = usePromotionPreferences(state => state.suppressToday);
  const hiddenToday = hiddenDay === promotionDay();
  useEffect(() => {
    void hydrate();
  }, [hydrate]);
  useEffect(() => {
    if (!focused) return;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [focused]);
  const { event, deal } = selectPromotion(
    events.data ?? [],
    deals.data ?? [],
    now,
  );
  const activeDealId = deal?.id;
  useEffect(() => {
    if (storageReady && !hiddenToday && activeDealId) setOpen(true);
  }, [storageReady, hiddenToday, activeDealId]);
  const selectedCafe = cafes.data?.find(c => c.id === deal?.cafeId);
  const percent =
    deal && deal.originalPrice > 0
      ? Math.round((1 - deal.price / deal.originalPrice) * 100)
      : 0;
  const time = remainingTime(deal?.endsAt, now);
  function openOrder() {
    const current = selectPromotion(
      events.data ?? [],
      deals.data ?? [],
      Date.now(),
    );
    if (!deal || current.deal?.id !== deal.id) {
      setNow(Date.now());
      setOpen(false);
      return;
    }
    setOpen(false);
    navigation.navigate('Order', { dealId: deal.id, preview: deal });
  }
  async function hideToday() {
    try {
      await suppressToday();
      setOpen(false);
    } catch (e) {
      setError(
        e instanceof Error ? e.message : '닫기 설정을 저장하지 못했습니다.',
      );
    }
  }
  const option = deal
    ? [deal.temperature && temperatureLabel(deal.temperature), deal.size && sizeLabel(deal.size)].filter(Boolean).join(' · ')
    : '';
  return (
    <>
      {deal && (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="타임딜 주문"
          onPress={openOrder}
          style={styles.bar}
        >
          <Timer size={20} color={tokens.deal} strokeWidth={2.5} />
          <Text style={styles.barTime}>{time}</Text>
          <View style={styles.grow}>
            <Text style={styles.barCafe} numberOfLines={1}>
              {deal.cafeName}에서
            </Text>
            <Text style={styles.barTitle} numberOfLines={1}>
              {deal.menuName} {percent}% 할인 중
            </Text>
          </View>
          <View style={styles.barPill}>
            <Text style={styles.barPillText}>주문</Text>
          </View>
        </Pressable>
      )}
      <Modal
        transparent
        visible={focused && open && !hiddenToday && !!deal}
        animationType="fade"
        onRequestClose={() => setOpen(false)}
      >
        <View style={styles.dim}>
          <View style={styles.popup}>
            <ScrollView bounces={false} showsVerticalScrollIndicator={false}>
              {deal && (
                <>
                  <View style={styles.hero}>
                    <View style={styles.glow} />
                    <View style={styles.heroCup}>
                      <Coffee size={104} color={tokens.white} strokeWidth={2} />
                    </View>
                    <View style={styles.tag}>
                      <Zap size={14} color={tokens.ink} strokeWidth={2.5} />
                      <Text style={styles.tagText}>타임딜</Text>
                    </View>
                    <Text style={styles.heroCafe} numberOfLines={1}>
                      {deal.cafeName}
                      {selectedCafe?.distance != null
                        ? ` · ${selectedCafe.distance}m`
                        : ''}
                    </Text>
                    <View style={styles.heroRate}>
                      <Text style={styles.heroPercent}>{percent}%</Text>
                      <Text style={styles.heroSale}>할인</Text>
                    </View>
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel="이벤트 팝업 닫기"
                      hitSlop={8}
                      onPress={() => setOpen(false)}
                      style={styles.close}
                    >
                      <X size={18} color={tokens.white} strokeWidth={2.5} />
                    </Pressable>
                  </View>
                  <View style={styles.body}>
                    <View style={styles.titleBlock}>
                      <Text style={styles.title}>{deal.menuName}</Text>
                      <Text style={styles.description}>
                        {event?.description ||
                          `마감 전에 주문하면 ${percent}% 할인돼요 · 매장 픽업`}
                      </Text>
                    </View>
                    <View style={styles.item}>
                      <View style={styles.thumb}>
                        <Coffee size={18} color={tokens.ink} strokeWidth={2.5} />
                      </View>
                      <View style={styles.grow}>
                        <Text style={styles.itemName} numberOfLines={1}>{deal.menuName}</Text>
                        <Text style={styles.itemOption} numberOfLines={1}>
                          {[option, formatMoney(deal.originalPrice)].filter(Boolean).join(' · ')}
                        </Text>
                      </View>
                    </View>
                    <View style={styles.timer}>
                      <Timer size={28} color={tokens.ink} strokeWidth={2.5} />
                      <Text style={styles.timerTime}>{time}</Text>
                      <Text style={styles.timerLabel}>마감까지 남은 시간</Text>
                    </View>
                    <View style={styles.priceRow}>
                      <Text style={styles.original}>
                        {formatMoney(deal.originalPrice)}
                      </Text>
                      <Text style={styles.price}>{formatMoney(deal.price)}</Text>
                      <View style={styles.save}>
                        <Text style={styles.saveText}>
                          {formatMoney(deal.originalPrice - deal.price)} 할인
                        </Text>
                      </View>
                    </View>
                    <Button
                      label={`${formatMoney(deal.price)}에 주문하기`}
                      onPress={openOrder}
                      style={styles.order}
                    />
                    <View style={styles.footer}>
                      <Pressable
                        accessibilityRole="button"
                        hitSlop={8}
                        onPress={() => {
                          void hideToday();
                        }}
                      >
                        <Text style={styles.footerMuted}>
                          오늘 하루 보지 않기
                        </Text>
                      </Pressable>
                      <View style={styles.grow} />
                      <Pressable
                        accessibilityRole="button"
                        hitSlop={8}
                        onPress={() => setOpen(false)}
                      >
                        <Text style={styles.footerClose}>닫기</Text>
                      </Pressable>
                    </View>
                    {error && <Text style={styles.error}>{error}</Text>}
                  </View>
                </>
              )}
            </ScrollView>
          </View>
        </View>
      </Modal>
    </>
  );
}
const font = { fontFamily: tokens.font };
// 15-A·15-B 좌표 그대로(띠 16,904 358x56 / 팝업 350폭, 머리 196)
const styles = StyleSheet.create({
  grow: { flex: 1 },
  bar: {
    marginHorizontal: 16,
    marginTop: 6,
    marginBottom: 12,
    minHeight: 56,
    paddingLeft: 14,
    paddingRight: 8,
    paddingVertical: 8,
    borderRadius: 18,
    backgroundColor: tokens.ink,
    flexDirection: 'row',
    alignItems: 'center',
    elevation: 8,
  },
  barTime: {
    fontFamily: tokens.fontNumbers,
    fontSize: 22,
    lineHeight: 22,
    includeFontPadding: false,
    color: tokens.deal,
    marginLeft: 4,
    marginRight: 10,
  },
  barCafe: { ...font, fontSize: 12, lineHeight: 17.4, letterSpacing: -0.18, color: tokens.onDarkMuted },
  barTitle: { ...font, fontSize: 14, lineHeight: 20.3, letterSpacing: -0.18, fontWeight: '700', color: tokens.white },
  barPill: {
    height: 38,
    marginLeft: 8,
    justifyContent: 'center',
    backgroundColor: tokens.deal,
    paddingHorizontal: 14,
    borderRadius: 10,
  },
  barPillText: { ...font, fontSize: 13, lineHeight: 18.85, letterSpacing: -0.26, fontWeight: '700', color: tokens.ink },
  dim: {
    flex: 1,
    backgroundColor: tokens.scrim,
    justifyContent: 'center',
    padding: 20,
  },
  popup: {
    width: '100%',
    maxWidth: 390,
    maxHeight: '92%',
    alignSelf: 'center',
    borderRadius: 24,
    backgroundColor: tokens.white,
    overflow: 'hidden',
    elevation: 12,
  },
  hero: {
    height: 196,
    overflow: 'hidden',
    backgroundColor: tokens.board,
    paddingHorizontal: 20,
    paddingTop: 20,
  },
  glow: {
    position: 'absolute',
    right: -60,
    top: -50,
    width: 200,
    height: 200,
    borderRadius: 100,
    backgroundColor: tokens.onDarkFill,
  },
  heroCup: { position: 'absolute', right: 10, top: 70, opacity: 0.14 },
  tag: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: tokens.deal,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 13,
  },
  tagText: { ...font, fontSize: 12, lineHeight: 18, letterSpacing: -0.12, fontWeight: '700', color: tokens.ink },
  heroCafe: {
    ...font,
    marginTop: 16,
    marginRight: 40,
    fontSize: 14,
    lineHeight: 20.3,
    letterSpacing: -0.18,
    fontWeight: '600',
    color: tokens.onDarkStrong,
  },
  heroRate: { marginTop: 10, flexDirection: 'row', alignItems: 'flex-end', gap: 6 },
  heroPercent: {
    fontFamily: tokens.fontNumbersStrong,
    fontSize: 72,
    lineHeight: 80,
    includeFontPadding: false,
    color: tokens.deal,
    letterSpacing: -0.5,
  },
  heroSale: {
    ...font,
    marginBottom: 8,
    fontSize: 28,
    lineHeight: 36,
    letterSpacing: -0.6,
    fontWeight: '800',
    color: tokens.white,
  },
  close: {
    position: 'absolute',
    right: 12,
    top: 14,
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: tokens.recommend.onDarkClose,
    alignItems: 'center',
    justifyContent: 'center',
  },
  body: { paddingHorizontal: 20, paddingTop: 18, paddingBottom: 33, gap: 12 },
  titleBlock: { gap: 4, marginBottom: 2 },
  title: {
    ...font,
    fontSize: 21,
    lineHeight: 29,
    fontWeight: '800',
    color: tokens.ink,
    letterSpacing: -0.5,
  },
  description: { ...font, fontSize: 13, lineHeight: 18.85, letterSpacing: -0.18, color: tokens.muted },
  item: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: tokens.sand,
    borderRadius: 14,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  thumb: {
    width: 36,
    height: 36,
    borderRadius: 10,
    backgroundColor: tokens.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  itemName: { ...font, fontSize: 12, lineHeight: 17.4, letterSpacing: -0.18, fontWeight: '700', color: tokens.ink },
  itemOption: { ...font, fontSize: 11, lineHeight: 16, letterSpacing: -0.18, color: tokens.muted },
  timer: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: tokens.dealSoft,
    borderRadius: 16,
    paddingHorizontal: 16,
    paddingVertical: 10,
  },
  timerTime: {
    fontFamily: tokens.fontNumbersStrong,
    fontSize: 32,
    lineHeight: 40,
    includeFontPadding: false,
    color: tokens.ink,
  },
  timerLabel: { ...font, fontSize: 13, lineHeight: 18.85, letterSpacing: -0.18, fontWeight: '600', color: tokens.textSecondary },
  priceRow: {
    marginTop: 1,
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 10,
  },
  original: {
    ...font,
    fontSize: 14,
    lineHeight: 20.3,
    letterSpacing: -0.18,
    color: tokens.muted,
    textDecorationLine: 'line-through',
  },
  price: { ...font, fontSize: 26, lineHeight: 34, letterSpacing: -0.6, fontWeight: '800', color: tokens.sale },
  save: {
    backgroundColor: tokens.saleSoft,
    borderRadius: 6,
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  saveText: { ...font, fontSize: 12, lineHeight: 18, letterSpacing: -0.12, fontWeight: '700', color: tokens.sale },
  order: { height: 56, borderRadius: 16, marginTop: 3 },
  footer: { flexDirection: 'row', alignItems: 'center', marginTop: 10 },
  footerMuted: { ...font, fontSize: 13, lineHeight: 18.85, letterSpacing: -0.18, color: tokens.muted },
  footerClose: { ...font, fontSize: 13, lineHeight: 18.85, letterSpacing: -0.18, fontWeight: '700', color: tokens.ink },
  error: { ...font, fontSize: 12, color: tokens.sale },
});
