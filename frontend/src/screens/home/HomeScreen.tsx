import React, { useEffect } from 'react';
import { AppState, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useDelayedBusy } from '../../components/common/useDelayedBusy';
import { Pressable } from '../../components/common/Pressable';
import { Bell, Check, ChevronDown, ChevronRight, MapPin, Plus, ScanLine, Search, Settings, Sparkles, Star, Ticket, Zap } from 'lucide-react-native';
import { mockRewardsCoupons } from '../../api/mocks/rewards';
import { useResource } from '../../app/api';
import type { Cafe, Coupon } from '../../app/domain';
import { Board, BoardDigits, Button, Screen, V2StoreLogo, formatMoney, tokens } from '../../app/ui';
import type { RootStackScreenProps } from '../../navigation/types';
import { useAuthStore } from '../../store/authStore';
import { useSessionStore } from '../../store/sessionStore';
import TimeDealPromotion from '../events/TimeDealPromotion';
import { distanceLabel, homePriceBoard, sizeLabel } from '../map/exploreLogic';
import { useExploreSession } from '../map/exploreSession';
import { couponStatus, RECEIPT_COUPON_VALUE, RECEIPTS_PER_COUPON } from '../purchase/purchaseMath';
import { notificationsPath, type NotificationList } from '../../api/notifications';
import { useCouponClock } from '../coupon/useCouponClock';
import { useReceiptStatistics } from '../receipt/useReceiptStatistics';
import { useRewardPreview } from '../receipt/useRewardPreview';
import { ActiveOrderEntry } from '../order/ActiveOrderEntry';

const { space, radius } = tokens;
const MENU = '아이스 아메리카노';

export default function HomeScreen({ navigation }: RootStackScreenProps<'Home'>) {
  const nickname = useAuthStore(state => state.user?.nickname);
  const isServiceUser = useSessionStore(state => !!state.user);
  const preview = useRewardPreview();
  const center = useExploreSession(state => state.center);
  const place = useExploreSession(state => state.placeName);
  const catalog = useResource<Cafe[]>('/api/cafes', {
    ...center, radius: 1000, menu: MENU, temperature: 'ICE', sort: 'price',
  });
  const { progress } = useReceiptStatistics({ enabled: isServiceUser, preview });
  const showCatalogLoading = useDelayedBusy(catalog.loading);
  const comparable = homePriceBoard(catalog.error || catalog.loading ? [] : catalog.data ?? [], MENU);
  const best = comparable[0];
  const average = comparable.length
    ? Math.round(comparable.reduce((total, { menu }) => total + menu.price, 0) / comparable.length)
    : null;
  const liveNotifications = isServiceUser && !preview;
  const notifications = useResource<NotificationList>(notificationsPath, undefined, liveNotifications);
  const reloadNotifications = notifications.reload;
  useEffect(() => {
    if (!liveNotifications) return;
    const unsubscribe = navigation.addListener?.('focus', reloadNotifications);
    const subscription = AppState.addEventListener('change', state => {
      if (state === 'active' && navigation.isFocused?.() !== false) reloadNotifications();
    });
    return () => {
      unsubscribe?.();
      subscription.remove();
    };
  }, [liveNotifications, navigation, reloadNotifications]);
  const unread = liveNotifications && !notifications.error && !notifications.loading
    ? notifications.data?.unreadCount : undefined;
  const liveCoupons = useResource<Coupon[]>('/api/coupons', undefined, isServiceUser && !preview);
  const couponList = preview
    ? mockRewardsCoupons()
    : isServiceUser && !liveCoupons.error && !liveCoupons.loading
    ? liveCoupons.data
    : undefined;
  const couponTime = useCouponClock(couponList);
  const available = couponList?.filter(coupon => couponStatus(coupon, couponTime) === 'available').length;
  const receiptCouponValue = preview
    ? couponList?.find(coupon => coupon.id === 'mock-coupon-receipt' && coupon.type === 'FIXED')?.value
    : isServiceUser ? RECEIPT_COUPON_VALUE : undefined;
  const showMap = () => navigation.navigate('Map');
  const search = () => navigation.navigate('PlaceSearch');
  const showCoupons = () => navigation.navigate('Coupons');
  const receipt = () => navigation.navigate('Receipt');
  const shortcuts = [
    { label: 'AI 추천', Icon: Sparkles, color: tokens.deal, fill: tokens.board, onPress: () => navigation.navigate('Recommend') },
    { label: '영수증 찍기', Icon: ScanLine, color: tokens.amberInk, fill: tokens.dealSoft, onPress: receipt },
    { label: available == null ? '쿠폰함' : `쿠폰 ${available}장`, Icon: Ticket, color: tokens.green, fill: tokens.greenLight, onPress: showCoupons },
    { label: '오늘 카페인', Icon: Zap, color: tokens.textSecondary, fill: tokens.surfaceTint, onPress: () => navigation.navigate('Caffeine') },
  ];

  return (
    <Screen navigation={navigation} header={false} tab="home" footer={<TimeDealPromotion navigation={navigation} />} contentStyle={s.body}>
      <View style={s.row}>
        <Pressable accessibilityRole="button" onPress={search} style={s.areaRow}>
          <MapPin size={18} color={tokens.ink} />
          <Text style={s.area}>{place || (preview ? '행신동' : '우리 동네')}</Text>
          <ChevronDown size={18} color={tokens.ink} />
        </Pressable>
        <View style={s.headerIcons}>
          <Pressable accessibilityRole="button" accessibilityLabel="쿠폰함" onPress={showCoupons} hitSlop={8}>
            <Ticket size={22} color={tokens.textSecondary} />
            {!!available && <Text style={s.count}>{available}</Text>}
          </Pressable>
          <Pressable accessibilityRole="button" accessibilityLabel="알림"
            accessibilityValue={unread ? { text: '읽지 않은 알림 ' + unread + '개' } : undefined} onPress={() => navigation.navigate('Notification')} hitSlop={8}>
            <Bell size={22} color={tokens.textSecondary} />
            {unread != null && unread > 0 && (
              <Text testID="home-unread-count" style={s.count}>{unread > 99 ? '99+' : unread}</Text>
            )}
          </Pressable>
        </View>
      </View>
      <Text style={s.hero}>{nickname ? `${nickname}님, ` : ''}오늘은{'\n'}어떤 커피로 주유할까요?</Text>
      <Pressable accessibilityRole="button" onPress={search} style={s.search}>
        <Search size={20} color={tokens.ink} />
        <Text style={s.placeholder}>카페, 메뉴, 이벤트 검색</Text>
      </Pressable>
      {isServiceUser && !preview && <ActiveOrderEntry navigation={navigation} />}
      {isServiceUser && !preview && <Button label="주문·픽업 내역" variant="outline" onPress={() => navigation.navigate('OrderHistory')} />}
      <Board style={s.board}>
        <View style={s.row}>
          <Text style={s.boardMeta}>오늘 우리 동네 아아 최저가</Text>
          <Pressable accessibilityRole="button" onPress={showMap} style={s.boardLinkRow}>
            <Text style={s.boardLink}>지도에서 보기</Text>
            <ChevronRight size={16} color={tokens.deal} />
          </Pressable>
        </View>
        {best ? (
          <>
            <View style={s.bestRow}>
              <BoardDigits value={best.menu.price} compact />
              <View style={s.best}>
                <Text style={[s.tag, s.bestTag]}>최저</Text>
                <Text style={s.bestMeta} numberOfLines={1}>{best.cafe.brand || best.cafe.name}</Text>
                <Text style={s.bestMeta}>{distanceLabel(best.cafe.distance)} · {sizeLabel(best.menu.size)}</Text>
              </View>
            </View>
            <View style={s.boardStats}>
              {[
                ...comparable.slice(1, 3).map(({ cafe, menu }) => ({
                  key: cafe.id,
                  label: `${cafe.brand || cafe.name} · ${distanceLabel(cafe.distance)}`,
                  price: menu.price as number | null,
                })),
                { key: 'average', label: '주변 평균', price: average },
              ].map(({ key, label, price }, index) => (
                <React.Fragment key={key}>
                  {index > 0 && <View style={s.statDivider} />}
                  <View style={s.stat}>
                    <Text style={s.statLabel} numberOfLines={1}>{label}</Text>
                    <Text style={s.statPrice} numberOfLines={1}>{price == null ? '–' : price.toLocaleString('ko-KR')}</Text>
                  </View>
                </React.Fragment>
              ))}
            </View>
          </>
        ) : catalog.error ? (
          <Pressable accessibilityRole="button" accessibilityLabel="주변 가격 다시 불러오기"
            onPress={catalog.reload} style={s.priceRetry}>
            <Text accessibilityLiveRegion="polite" style={s.priceError}>주변 가격을 불러오지 못했어요</Text>
            <Text style={s.boardLink}>다시 불러오기</Text>
          </Pressable>
        ) : (
          <Text accessibilityLiveRegion="polite" style={s.boardEmpty}>
            {catalog.loading ? (showCatalogLoading ? '주변 가격을 불러오고 있어요' : '') : '주변에 비교할 가격이 아직 없어요'}
          </Text>
        )}
      </Board>
      <View style={s.shortcuts}>
        {shortcuts.map(({ label, Icon, fill, color, onPress }) => (
          <Pressable key={label} accessibilityRole="button" onPress={onPress} style={s.shortcut}>
            <View style={[s.shortcutIcon, { backgroundColor: fill }]}><Icon size={20} color={color} /></View>
            <Text style={s.shortcutLabel} numberOfLines={1} adjustsFontSizeToFit>{label}</Text>
          </Pressable>
        ))}
      </View>
      <Pressable accessibilityRole="button" onPress={receipt} style={s.stamps}>
        <View style={s.grow}>
          <Text style={s.stampTitle}>{progress === RECEIPTS_PER_COUPON - 1 ? '영수증 한 장이면 쿠폰이 나와요' : '영수증을 찍고 쿠폰을 모아 보세요'}</Text>
          <Text style={s.stampCaption}>
            {progress == null ? '영수증 찍기' : progress === 0 ? `${RECEIPTS_PER_COUPON}장 인증하면 쿠폰 발급` : `벌써 ${progress}장 모았어요`}
            {progress != null && receiptCouponValue ? ` · ${formatMoney(receiptCouponValue)} 할인` : ''}
          </Text>
        </View>
        {progress != null && [0, 1, 2].map(index => (
          <View key={index} style={[s.stamp, progress > index && s.stampDone]}>
            {progress > index
              ? <Check size={16} color={tokens.ink} strokeWidth={2.5} />
              : <Plus size={16} color={tokens.amberInk} strokeWidth={2.5} />}
          </View>
        ))}
      </Pressable>
      <View style={[s.row, s.cafesHeader]}>
        <Text style={s.heading}>오늘 들르기 좋은 카페</Text>
        <Pressable accessibilityRole="button" onPress={showMap} style={s.inline}>
          <Text style={s.more}>더 보기</Text><ChevronRight size={16} color={tokens.muted} />
        </Pressable>
      </View>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={s.carousel} contentContainerStyle={s.cards}>
        {comparable.slice(0, 5).map(({ cafe, menu }, index) => (
          <Pressable
            key={cafe.id}
            accessibilityRole="button"
            onPress={() => navigation.navigate('CafeDetail', { cafeId: cafe.id, cafe })}
            style={s.cafeCard}
          >
            <View style={s.row}><V2StoreLogo name={cafe.name} />{index === 0 && <Text style={s.tag}>최저가</Text>}</View>
            <Text style={s.cafeName} numberOfLines={1}>{cafe.name}</Text>
            <View style={s.rating}>
              {cafe.rating != null && <Star size={16} color={tokens.deal} fill={tokens.deal} />}
              <Text style={s.ratingText}>{[cafe.rating, distanceLabel(cafe.distance)].filter(Boolean).join(' · ')}</Text>
            </View>
            <View style={s.cardPriceRow}>
              <Text numberOfLines={1} style={s.cafeMenu}>{menu.name}</Text>
              <Text numberOfLines={1} style={s.cardPrice}>
                {menu.price.toLocaleString('ko-KR')}<Text style={s.cardUnit}>{' 원'}</Text>
              </Text>
            </View>
          </Pressable>
        ))}
      </ScrollView>
      <Pressable testID="open-settings" accessibilityRole="button" accessibilityLabel="설정"
        onPress={() => navigation.navigate('Settings')} style={s.settings}>
        <Settings size={18} color={tokens.muted} /><Text style={s.more}>설정</Text>
      </Pressable>
    </Screen>
  );
}

// 15-B 간격은 디자인 좌표 그대로: 본문 기본 간격 12에 모자라는 만큼만 marginTop으로 더한다.
const s = StyleSheet.create({
  body: { paddingTop: space.sm, gap: space.md },
  row: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  inline: { flexDirection: 'row', alignItems: 'center', gap: space.xs },
  areaRow: { flexDirection: 'row', alignItems: 'center' },
  headerIcons: { flexDirection: 'row', gap: space.page, paddingRight: space.sm },
  area: { marginLeft: 2, fontFamily: tokens.fontExtrabold, fontSize: 18, lineHeight: 26, letterSpacing: -0.18, color: tokens.ink },
  count: {
    position: 'absolute', top: -5, right: -7, minWidth: 16, height: 16, paddingHorizontal: 3,
    borderRadius: 8, overflow: 'hidden', backgroundColor: tokens.sale, color: tokens.white,
    textAlign: 'center', fontFamily: tokens.fontNumbers, fontSize: 13, lineHeight: 16,
  },
  hero: { marginTop: 1, fontFamily: tokens.fontExtrabold, color: tokens.ink, fontSize: 26, lineHeight: 33.28, letterSpacing: -0.78 },
  search: { marginTop: space.xs, height: tokens.size.action, paddingHorizontal: space.card, flexDirection: 'row', alignItems: 'center', gap: space.compact, borderRadius: radius.control, backgroundColor: tokens.surface },
  placeholder: { fontFamily: tokens.fontMedium, fontSize: 16, letterSpacing: -0.18, color: tokens.textFaint },
  board: { minHeight: 190, paddingTop: 15, paddingBottom: 14 },
  boardMeta: { fontFamily: tokens.fontSemibold, color: tokens.onDarkMuted, fontSize: 13, lineHeight: 18.85, letterSpacing: -0.18, flexShrink: 1 },
  boardLinkRow: { flexDirection: 'row', alignItems: 'center' },
  boardLink: { fontFamily: tokens.font, fontWeight: '700', fontSize: 13, lineHeight: 18.85, letterSpacing: -0.18, color: tokens.deal },
  priceRetry: { paddingVertical: space.wide, gap: space.sm },
  priceError: { fontFamily: tokens.font, color: tokens.white, fontSize: 16 },
  boardEmpty: { marginVertical: space.wide, fontFamily: tokens.font, color: tokens.white, fontSize: 16 },
  bestRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-end' },
  best: { flex: 1, alignItems: 'flex-end', marginLeft: space.sm },
  tag: {
    height: 22, lineHeight: 22, paddingHorizontal: 7, borderRadius: 6, overflow: 'hidden',
    backgroundColor: tokens.deal, fontFamily: tokens.font, fontWeight: '700', color: tokens.ink, fontSize: 12, letterSpacing: -0.12,
  },
  bestTag: { marginBottom: 5 },
  bestMeta: { fontFamily: tokens.font, color: tokens.onDarkStrong, fontSize: 13, lineHeight: 18.85, letterSpacing: -0.18, textAlign: 'right' },
  boardStats: { flexDirection: 'row', marginTop: 2, paddingTop: 9, borderTopWidth: 1, borderTopColor: tokens.v2.whiteAlpha },
  stat: { flex: 1, gap: space.xs },
  statDivider: { width: 1, marginRight: 11, alignSelf: 'stretch', backgroundColor: tokens.v2.whiteAlpha },
  statLabel: { fontFamily: tokens.font, color: tokens.onDarkMuted, fontSize: 12, lineHeight: 17.4, letterSpacing: -0.18 },
  statPrice: { fontFamily: tokens.fontNumbersStrong, color: tokens.white, fontSize: 20, lineHeight: 20, letterSpacing: 0.2, includeFontPadding: false },
  shortcuts: { flexDirection: 'row', gap: space.sm },
  shortcut: { flex: 1, minHeight: 88, paddingTop: 14, paddingBottom: space.md, paddingHorizontal: space.xs, alignItems: 'center', gap: 7, borderRadius: radius.tile, backgroundColor: tokens.surface },
  shortcutIcon: { width: 40, height: 40, borderRadius: 13, alignItems: 'center', justifyContent: 'center' },
  shortcutLabel: { fontFamily: tokens.font, fontWeight: '700', color: tokens.ink, fontSize: 13, lineHeight: 15.6, letterSpacing: -0.18 },
  stamps: { minHeight: 68, paddingHorizontal: space.card, paddingTop: 13, paddingBottom: 15, backgroundColor: tokens.dealSoft, borderRadius: radius.card, flexDirection: 'row', gap: space.xs, alignItems: 'center' },
  grow: { flex: 1 },
  stampTitle: { fontFamily: tokens.fontExtrabold, fontSize: 15, lineHeight: 21.75, letterSpacing: -0.18, color: tokens.ink },
  stampCaption: { fontFamily: tokens.fontSemibold, fontSize: 13, lineHeight: 18.85, letterSpacing: -0.18, color: tokens.amberInk },
  stamp: { width: 30, height: 30, borderRadius: radius.chip, alignItems: 'center', justifyContent: 'center', borderWidth: 2, borderColor: tokens.deal },
  stampDone: { backgroundColor: tokens.deal },
  cafesHeader: { marginTop: 18 },
  heading: { fontFamily: tokens.fontExtrabold, color: tokens.ink, fontSize: 19, lineHeight: 25.65, letterSpacing: -0.38 },
  more: { fontFamily: tokens.fontSemibold, color: tokens.muted, fontSize: 14, lineHeight: 20.3, letterSpacing: -0.18 },
  carousel: { marginHorizontal: -space.page },
  cards: { gap: space.compact, paddingHorizontal: space.page },
  cafeCard: { width: 212, minHeight: 161, padding: 14, borderRadius: radius.card, backgroundColor: tokens.surface },
  cafeName: { marginTop: space.md, fontFamily: tokens.fontExtrabold, color: tokens.ink, fontSize: 16, lineHeight: 23.2, letterSpacing: -0.18 },
  rating: { marginTop: 1, flexDirection: 'row', alignItems: 'center', gap: space.xs },
  ratingText: { fontFamily: tokens.font, color: tokens.muted, fontSize: 13, lineHeight: 18.85, letterSpacing: -0.18 },
  cardPriceRow: { marginTop: space.compact, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-end', gap: space.sm },
  cafeMenu: { flexShrink: 1, fontFamily: tokens.fontSemibold, color: tokens.textSecondary, fontSize: 13, lineHeight: 18.85, letterSpacing: -0.18 },
  cardPrice: { fontFamily: tokens.fontNumbers, color: tokens.ink, fontSize: 24, lineHeight: 24, includeFontPadding: false },
  cardUnit: { fontFamily: tokens.font, fontWeight: '700', fontSize: 12, letterSpacing: -0.24 },
  settings: { minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: space.sm, alignSelf: 'flex-end' },
});
