import React from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Bell, Check, ChevronDown, ChevronRight, MapPin, Plus, ScanLine, Search, Settings, Sparkles, Star, Ticket, Zap } from 'lucide-react-native';
import { mockRewardsCoupons, mockVerifiedProgress } from '../../api/mocks/rewards';
import { useResource } from '../../app/api';
import type { Cafe } from '../../app/domain';
import { Board, BoardDigits, Screen, V2Price, V2StoreLogo, tokens } from '../../app/ui';
import type { RootStackScreenProps } from '../../navigation/types';
import { useAuthStore } from '../../store/authStore';
import { useSessionStore } from '../../store/sessionStore';
import TimeDealPromotion from '../events/TimeDealPromotion';
import { cheapestMenu, distanceLabel } from '../map/exploreLogic';
import { useExploreSession } from '../map/exploreSession';
import { couponStatus, receiptCouponProgress, type ReceiptRewardStatistics } from '../purchase/purchaseMath';
import { useRewardPreview } from '../receipt/useRewardPreview';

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
  const statistics = useResource<ReceiptRewardStatistics>('/api/users/me/statistics', undefined, isServiceUser);
  const priced = (catalog.data ?? []).flatMap(cafe => {
    const menu = cheapestMenu(cafe, MENU, null, 'ICE');
    return menu && menu.available !== false ? [{ cafe, menu }] : [];
  });
  // 같은 옵션의 가격으로만 순위와 평균을 표시해요.
  const size = priced[0]?.menu.size;
  const comparable = priced.filter(({ menu }) => menu.size === size)
    .sort((a, b) => a.menu.price - b.menu.price);
  const best = comparable[0];
  const average = comparable.length
    ? Math.round(comparable.reduce((total, { menu }) => total + menu.price, 0) / comparable.length)
    : null;
  // TODO(백엔드 협의) 홈 쿠폰 보유 수
  const available = preview ? mockRewardsCoupons().filter(coupon => couponStatus(coupon) === 'available').length : undefined;
  const progress = preview ? mockVerifiedProgress : receiptCouponProgress(statistics.data);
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
        <Pressable accessibilityRole="button" onPress={search} style={s.inline}>
          <MapPin size={18} color={tokens.ink} />
          <Text style={s.area}>{place || (preview ? '행신동' : '우리 동네')}</Text>
          <ChevronDown size={18} color={tokens.ink} />
        </Pressable>
        <View style={s.headerIcons}>
          <Pressable accessibilityRole="button" accessibilityLabel="쿠폰함" onPress={showCoupons} hitSlop={8}>
            <Ticket size={22} color={tokens.textSecondary} />
            {!!available && <Text style={s.count}>{available}</Text>}
          </Pressable>
          <Pressable accessibilityRole="button" accessibilityLabel="알림" onPress={() => navigation.navigate('Notification')} hitSlop={8}>
            <Bell size={22} color={tokens.textSecondary} />
          </Pressable>
        </View>
      </View>
      <Text style={s.hero}>{nickname ? `${nickname}님, ` : ''}오늘은{'\n'}어떤 커피로 주유할까요?</Text>
      <Pressable accessibilityRole="button" onPress={search} style={s.search}>
        <Search size={20} color={tokens.ink} />
        <Text style={s.placeholder}>카페, 메뉴, 이벤트 검색</Text>
      </Pressable>
      <Board style={s.board}>
        <View style={s.row}>
          <Text style={s.boardMeta}>오늘 우리 동네 아아 최저가</Text>
          <Pressable accessibilityRole="button" onPress={showMap} style={s.inline}>
            <Text style={s.boardLink}>지도에서 보기</Text>
            <ChevronRight size={16} color={tokens.deal} />
          </Pressable>
        </View>
        {best ? (
          <>
            <View style={s.row}>
              <BoardDigits value={best.menu.price} compact />
              <View style={s.best}>
                <Text style={s.bestTag}>최저</Text>
                <Text style={s.boardMeta} numberOfLines={1}>{best.cafe.brand || best.cafe.name}</Text>
                <Text style={s.boardMeta}>{distanceLabel(best.cafe.distance)} · {best.menu.size}</Text>
              </View>
            </View>
            <View style={s.boardStats}>
              {comparable.slice(1, 3).map(({ cafe, menu }) => (
                <View key={cafe.id} style={s.stat}>
                  <Text style={s.boardMeta} numberOfLines={1}>{cafe.brand || cafe.name}</Text>
                  <V2Price amount={menu.price} size={20} color={tokens.white} />
                </View>
              ))}
              <View style={s.stat}>
                <Text style={s.boardMeta}>주변 평균</Text>
                <V2Price amount={average} size={20} color={tokens.white} />
              </View>
            </View>
            {comparable.some(({ menu }) => menu.isDemo || menu.source === 'DEMO') &&
              <Text style={s.boardMeta}>시연용 가격이 포함돼요.</Text>}
          </>
        ) : (
          <Text accessibilityLiveRegion="polite" style={s.boardEmpty}>
            {catalog.loading ? '주변 가격을 불러오고 있어요' : '주변에 비교할 가격이 아직 없어요'}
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
          <Text style={s.stampTitle}>{progress === 2 ? '영수증 한 장이면 쿠폰이 나와요' : '영수증을 찍고 쿠폰을 모아 보세요'}</Text>
          <Text style={s.stampCaption}>{progress == null ? '영수증 찍기' : `벌써 ${progress}장 모았어요`}</Text>
        </View>
        {progress != null && [0, 1, 2].map(index => (
          <View key={index} style={[s.stamp, progress > index && s.stampDone]}>
            {progress > index ? <Check size={16} color={tokens.ink} /> : <Plus size={16} color={tokens.amberInk} />}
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
            <View style={s.row}><V2StoreLogo name={cafe.name} />{index === 0 && <Text style={s.bestTag}>최저가</Text>}</View>
            <Text style={s.cafeName} numberOfLines={1}>{cafe.name}</Text>
            <View style={s.inline}>
              {cafe.rating != null && <Star size={16} color={tokens.deal} />}
              <Text style={s.more}>{[cafe.rating, distanceLabel(cafe.distance)].filter(Boolean).join(' · ')}</Text>
            </View>
            <View style={s.row}>
              <Text numberOfLines={1} style={s.cafeMenu}>{menu.name}</Text>
              <V2Price amount={menu.price} size={24} />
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

const s = StyleSheet.create({
  body: { paddingTop: space.sm, gap: space.md },
  row: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  inline: { flexDirection: 'row', alignItems: 'center', gap: space.xs },
  headerIcons: { flexDirection: 'row', gap: space.page, paddingRight: space.sm },
  area: { fontFamily: tokens.fontExtrabold, fontSize: 18, color: tokens.ink },
  count: { position: 'absolute', top: -5, right: -8, minWidth: 16, borderRadius: radius.chip, backgroundColor: tokens.sale, color: tokens.white, textAlign: 'center', fontFamily: tokens.fontNumbers, fontSize: 13 },
  hero: { marginTop: space.xs, fontFamily: tokens.fontExtrabold, color: tokens.ink, fontSize: 26, lineHeight: 33, letterSpacing: -0.78 },
  search: { height: tokens.size.action, paddingHorizontal: space.card, flexDirection: 'row', alignItems: 'center', gap: space.compact, borderRadius: radius.control, backgroundColor: tokens.surface },
  placeholder: { fontFamily: tokens.fontMedium, fontSize: 16, color: tokens.textFaint },
  board: { minHeight: 190 },
  boardMeta: { fontFamily: tokens.fontSemibold, color: tokens.onDarkMuted, fontSize: 13, flexShrink: 1 },
  boardLink: { fontFamily: tokens.font, fontWeight: '700', fontSize: 13, color: tokens.deal },
  boardEmpty: { marginVertical: space.wide, fontFamily: tokens.font, color: tokens.white, fontSize: 16 },
  best: { flex: 1, alignItems: 'flex-end', marginLeft: space.sm, gap: space.xs },
  bestTag: { backgroundColor: tokens.deal, borderRadius: 6, paddingHorizontal: 7, paddingVertical: 3, fontFamily: tokens.font, fontWeight: '700', color: tokens.ink, fontSize: 12 },
  boardStats: { flexDirection: 'row', paddingTop: space.sm, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: tokens.onDarkLine },
  stat: { flex: 1, gap: space.xs },
  shortcuts: { flexDirection: 'row', gap: space.sm },
  shortcut: { flex: 1, minHeight: 88, paddingVertical: space.md, paddingHorizontal: space.xs, alignItems: 'center', justifyContent: 'center', gap: space.sm, borderRadius: radius.tile, backgroundColor: tokens.surface },
  shortcutIcon: { width: 40, height: 40, borderRadius: 13, alignItems: 'center', justifyContent: 'center' },
  shortcutLabel: { fontFamily: tokens.font, fontWeight: '700', color: tokens.ink, fontSize: 13 },
  stamps: { minHeight: 68, padding: space.card, backgroundColor: tokens.dealSoft, borderRadius: radius.card, flexDirection: 'row', gap: space.xs, alignItems: 'center' },
  grow: { flex: 1 },
  stampTitle: { fontFamily: tokens.fontExtrabold, fontSize: 15, color: tokens.ink },
  stampCaption: { fontFamily: tokens.fontSemibold, fontSize: 13, color: tokens.amberInk, marginTop: space.xs },
  stamp: { width: 30, height: 30, borderRadius: radius.chip, alignItems: 'center', justifyContent: 'center', borderWidth: 2, borderColor: tokens.deal },
  stampDone: { backgroundColor: tokens.deal },
  cafesHeader: { marginTop: space.card },
  heading: { fontFamily: tokens.fontExtrabold, color: tokens.ink, fontSize: 19, letterSpacing: -0.38 },
  more: { fontFamily: tokens.fontSemibold, color: tokens.muted, fontSize: 14 },
  carousel: { marginHorizontal: -space.page },
  cards: { gap: space.compact, paddingHorizontal: space.page },
  cafeCard: { width: 212, minHeight: 161, padding: 14, borderRadius: radius.card, backgroundColor: tokens.surface, gap: space.sm },
  cafeName: { fontFamily: tokens.fontExtrabold, color: tokens.ink, fontSize: 16 },
  cafeMenu: { flexShrink: 1, fontFamily: tokens.fontSemibold, color: tokens.textSecondary, fontSize: 13 },
  settings: { minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: space.sm, alignSelf: 'flex-end' },
});
