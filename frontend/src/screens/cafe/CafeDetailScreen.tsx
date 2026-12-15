import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  BackHandler,
  Linking,
  Modal,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useDelayedBusy } from '../../components/common/useDelayedBusy';
import { Pressable } from '../../components/common/Pressable';
import {
  BadgeCheck, Car, ChevronDown, ChevronLeft, ChevronRight, CircleCheck, Heart, Info, Megaphone, Plus, Route,
  Share2, Star, Timer, TrendingDown,
} from 'lucide-react-native';
import { CoffeeLoading } from '../../components/common/CoffeeLoading';
import { api, useResource } from '../../app/api';
import { native } from '../../app/native';
import { useSessionStore } from '../../store/sessionStore';
import { usePersonalStore } from '../../store/personalStore';
import { useScreenActive } from '../../components/common/useScreenActive';
import { dealAvailable, eventAvailable } from '../events/promotionModel';
import { usePromotions } from '../events/usePromotions';
import type { Cafe, Deal, Menu, Review } from '../../app/domain';
import {
  Board,
  Button,
  Card,
  Empty,
  Field,
  Chip,
  Screen,
  formatMoney,
  tokens,
} from '../../app/ui';
import { mockMenuOrderOptions } from '../../api/mocks/menuOrder';
import { Pill, PriceText, StoreLogo, fonts } from '../../components/map/ExploreParts';
import { withAlpha } from '../../components/map/storeBrand';
import type { RootStackScreenProps } from '../../navigation/types';
import { relativeTime } from '../community/socialModel';
import {
  distanceLabel, dottedDate, isDemoSource, optionName, sizeLabel, temperatureLabel,
} from '../map/exploreLogic';
import { remainingTime } from '../order/orderFlow';
import { env } from '../../utils/env';
import MenuOptionSheet from './MenuOptionSheet';
import { findComparedMenu, useNearbyMenuComparison } from './useNearbyMenuComparison';

import {
  COLLAPSED_MENU_COUNT,
  countMenusByCategory,
  getMenuCategory,
  MENU_CATEGORIES,
  type MenuCategory,
} from './menuCategory';

const isDemoMenu = (menu: Menu) => !!menu.isDemo || isDemoSource(menu.source);

// 가격판·메뉴 분류 오른쪽 표시. 점주 확인·영수증 인증처럼 확인된 가격에만 배지를 붙이고,
// 그 밖의 가격(시연 자료·브랜드 기준·출처 미상)에는 아무 표시도 하지 않습니다. 확인되지 않은 가격을 확인된 것처럼 꾸미지 않습니다.
function sourceBadge(menus: Menu[]) {
  if (!menus.length || menus.some(isDemoMenu) || menus.some(menu => menu.priceScope === 'BRAND')) return null;
  const latest = menus.map(menu => menu.checkedAt).filter((value): value is string => !!value).sort().pop();
  const date = latest ? ' · ' + dottedDate(latest, false) : '';
  if (menus.every(menu => menu.source === 'OWNER')) return { verified: true, text: '점주 확인' + date };
  if (menus.every(menu => menu.source === 'RECEIPT')) return { verified: true, text: '영수증 인증' + date };
  return null;
}

// 타임딜 남은 시간(03). 화면 전체가 매초 다시 그려지지 않게 이 부분만 갱신합니다.
function DealCountdown({ endsAt }: { endsAt: string }) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const interval = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(interval);
  }, []);
  return (
    <View style={styles.countdown}>
      <Text style={[fonts.n800, styles.countdownTime]}>{remainingTime(endsAt, now)}</Text>
      <Text style={[fonts.p700, styles.countdownSuffix]}>남음</Text>
    </View>
  );
}

export default function CafeDetailScreen({
  navigation,
  route,
}: RootStackScreenProps<'CafeDetail'>) {
  const { cafeId, comparedOption } = route.params;
  const suppliedCafe = route.params.cafe?.id === cafeId ? route.params.cafe : undefined;
  const detail = useResource<Cafe>(`/api/cafes/${encodeURIComponent(cafeId)}`);
  // 상세 API에 전체 메뉴가 있으면 중복 조회하지 않는다. 비어 있거나 빠진 경우만 별도로 확인한다.
  const detailMenus = detail.data?.menus;
  const needsMenus = !detail.loading && (!Array.isArray(detailMenus) || !detailMenus.length);
  const menuResource = useResource<Menu[]>(
    `/api/cafes/${encodeURIComponent(cafeId)}/menus`, undefined, needsMenus,
  );
  const screenActive = useScreenActive(navigation);
  const { deals, events } = usePromotions(screenActive);
  const reviews = useResource<Review[]>('/api/reviews', { cafeId }, Boolean(detail.data || suppliedCafe));
  const latestReview = reviews.data?.find(item => item.cafeId === cafeId);
  const favorite = usePersonalStore(state => state.favoriteIds.includes(cafeId));
  const toggleFavorite = usePersonalStore(state => state.toggleFavorite);

  const now = Date.now();
  const availableDeals = deals.data?.filter(item => item.cafeId === cafeId && dealAvailable(item, now));
  const deal = availableDeals?.[0];
  const event = events.data?.find(item =>
    item.cafeId === cafeId && eventAvailable(item, now) &&
    (!item.dealId || availableDeals?.some(d => d.id === item.dealId)),
  );
  // 매초 상세 화면 전체를 그리지 않고 노출 중인 딜·소식이 끝날 때만 다시 고른다.
  const [, setExpiredAt] = useState(0);
  const expiresAt = Math.min(...[deal?.endsAt, event?.endsAt].map(end => end ? Date.parse(end) : Infinity));
  useEffect(() => {
    if (!screenActive || !Number.isFinite(expiresAt)) return;
    const delay = Math.max(0, expiresAt - Date.now());
    if (delay > 2147483647) return;
    const timer = setTimeout(() => setExpiredAt(expiresAt), delay);
    return () => clearTimeout(timer);
  }, [screenActive, expiresAt]);

  const cafe = detail.data
    ? {
        ...detail.data,
        distance: detail.data.distance ?? suppliedCafe?.distance,
      }
    : suppliedCafe;

  // 홈·지도에서 받은 메뉴는 검색 조건에 맞는 일부다. 이를 전체 메뉴로 잠깐 노출하지 않는다.
  const waiting = detail.loading || (needsMenus && menuResource.loading);
  const menuError = needsMenus ? menuResource.error : null;
  const sourceMenus = waiting || menuError ? undefined
    : needsMenus ? menuResource.data ?? detailMenus ?? (!detail.error ? suppliedCafe?.menus : undefined)
    : detailMenus;
  const menus = useMemo(() => sourceMenus ?? [], [sourceMenus]);
  const availableMenus = useMemo(
    () => menus.filter(menu => menu.available !== false),
    [menus],
  );

  const [selectedCategory, setSelectedCategory] =
    useState<MenuCategory>('커피');
  const [showAllMenus, setShowAllMenus] = useState(false);
  const [menuView, setMenuView] = useState(false);
  const [optionMenu, setOptionMenu] = useState<Menu | null>(null);
  const initialOrderMenu = useRef<string | undefined>(undefined);

  useEffect(() => {
    const id = route.params.orderMenuId;
    if (!id || id === initialOrderMenu.current) return;
    const match = availableMenus.find(item => item.id === id);
    if (match) {
      initialOrderMenu.current = id;
      setOptionMenu(match);
    }
  }, [route.params.orderMenuId, availableMenus]);

  useEffect(() => {
    if (!menuView) return;
    const listener = BackHandler.addEventListener('hardwareBackPress', () => {
      if (navigation.isFocused?.() === false) return false;
      setMenuView(false);
      setShowAllMenus(false);
      return true;
    });
    return () => listener.remove();
  }, [menuView, navigation]);

  const categoryCounts = useMemo(
    () => countMenusByCategory(availableMenus),
    [availableMenus],
  );

  // 카페가 바뀌거나 카테고리 구성이 달라질 때만 첫 탭·접힌 상태로 되돌립니다.
  const firstAvailable =
    MENU_CATEGORIES.find(category => categoryCounts[category] > 0) ?? '커피';
  const categoryKey = MENU_CATEGORIES.map(
    category => categoryCounts[category],
  ).join(',');
  useEffect(() => {
    setSelectedCategory(firstAvailable);
    setShowAllMenus(false);
  }, [cafeId, categoryKey, firstAvailable]);

  const filteredMenus = availableMenus.filter(
    menu => getMenuCategory(menu) === selectedCategory,
  );

  const visibleMenus = showAllMenus
    ? filteredMenus
    : filteredMenus.slice(0, COLLAPSED_MENU_COUNT);

  const [opening, setOpening] = useState(false);
  const showOpening = useDelayedBusy(opening);
  const token = useSessionStore(state => state.accessToken);
  const trackedCafe = useRef<string | null>(null);
  const registered = detail.data?.id === cafeId;

  const recordInteraction = useCallback(
    async (type: 'DETAIL_VIEW' | 'DIRECTIONS') => {
      if (!registered) return;

      try {
        const interactionKey = await native.randomHex(16);
        await api.post(
          `/api/cafes/${encodeURIComponent(cafeId)}/interactions`,
          { type, interactionKey },
        );
      } catch {
        // Analytics failure must not block viewing a cafe or opening directions.
      }
    },
    [cafeId, registered],
  );

  useEffect(() => {
    if (registered && trackedCafe.current !== cafeId) {
      trackedCafe.current = cafeId;
      recordInteraction('DETAIL_VIEW');
    }
  }, [cafeId, registered, recordInteraction]);

  const [reportMenu, setReportMenu] = useState<Menu | null>(null);
  const [reportPrice, setReportPrice] = useState('');
  const [reportNote, setReportNote] = useState('');
  const [reportBusy, setReportBusy] = useState(false);
  const [reportError, setReportError] = useState<string | null>(null);
  const [reportMessage, setReportMessage] = useState<string | null>(null);

  const openPriceRequest = () => {
    if (!token) {
      navigation.navigate('Login');
      return;
    }

    if (!menus.length) return;

    setReportMenu(menus[0]);
    setReportPrice('');
    setReportNote('');
    setReportError(null);
    setReportMessage(null);
  };

  const submitPriceRequest = async () => {
    if (!reportMenu || reportBusy) return;

    const price = Number(reportPrice);

    if (
      !/^\d+$/.test(reportPrice) ||
      !Number.isSafeInteger(price) ||
      price < 1 ||
      price > 1000000
    ) {
      setReportError(
        '확인한 가격을 1원 이상 100만 원 이하의 정수로 입력해 주세요.',
      );
      return;
    }

    setReportBusy(true);
    setReportError(null);

    try {
      await api.post(
        `/api/cafes/${encodeURIComponent(cafeId)}/price-requests`,
        {
          menuId: reportMenu.id,
          revision: reportMenu.revision,
          reportedPrice: price,
          note: reportNote.trim(),
        },
      );

      setReportMenu(null);
      setReportMessage('가격 확인을 요청했습니다.');
    } catch (reason) {
      setReportError(
        reason instanceof Error
          ? reason.message
          : '가격 확인을 요청하지 못했습니다.',
      );
    } finally {
      setReportBusy(false);
    }
  };

  const directions = async () => {
    if (!cafe || opening) return;

    setOpening(true);

    try {
      if (!Number.isFinite(cafe.latitude) || !Number.isFinite(cafe.longitude))
        throw new Error('카페 위치가 등록되지 않았습니다.');

      await Linking.openURL(
        `https://map.kakao.com/link/to/${encodeURIComponent(cafe.name)},${
          cafe.latitude
        },${cafe.longitude}`,
      );

      recordInteraction('DIRECTIONS');
    } catch (reason) {
      Alert.alert(
        '길찾기',
        reason instanceof Error ? reason.message : '길찾기를 열지 못했습니다.',
      );
    } finally {
      setOpening(false);
    }
  };

  // 기기 공유 창을 엽니다. 무엇을 누구에게 보낼지는 사용자가 고릅니다.
  const shareCafe = async () => {
    if (!cafe) return;
    const located = Number.isFinite(cafe.latitude) && Number.isFinite(cafe.longitude);
    try {
      await Share.share({
        message: [
          cafe.name,
          cafe.address,
          located ? `https://map.kakao.com/link/map/${encodeURIComponent(cafe.name)},${cafe.latitude},${cafe.longitude}` : '',
        ].filter(Boolean).join('\n'),
      });
    } catch {
      // 공유 창을 닫거나 열지 못해도 화면은 그대로 둡니다.
    }
  };

  const open = cafe?.tags?.some(tag => tag === '영업 중' || tag === 'OPEN');
  const through = cafe?.tags?.some(tag => tag === 'DT' || tag === '드라이브스루');
  const comparedMenu = comparedOption ? findComparedMenu(availableMenus, comparedOption) : undefined;
  const defaultMenu = availableMenus.find(menu => menu.name.includes('아메리카노') && menu.temperature === 'ICE') ?? availableMenus[0];
  const representative = comparedMenu ?? defaultMenu;
  // 목록에서 이미 아는 옵션의 평균가는 상세 조회와 병행하되 최종 메뉴와 같은 조건일 때만 표시한다.
  const priceHint = representative ?? (waiting ? suppliedCafe?.menus?.[0] : undefined);
  const comparison = useNearbyMenuComparison(
    comparedOption?.menu ?? priceHint?.name,
    comparedOption?.size ?? priceHint?.size,
    comparedOption?.temperature ?? priceHint?.temperature,
  );
  const nearAverage = (!comparedOption || comparedMenu) ? comparison.summary?.average ?? null : null;
  const difference = representative && nearAverage !== null ? nearAverage - representative.price : null;
  const boardBadge = representative ? sourceBadge([representative]) : null;
  const sectionBadge = sourceBadge(filteredMenus);
  const secondaryMenus = availableMenus.filter(menu => menu.id !== representative?.id && menu.name !== representative?.name)
    .filter((item, index, values) => values.findIndex(value => value.name === item.name) === index).slice(0, 3);
  const overviewMenus = [representative, ...secondaryMenus.slice(0, 2)].filter((item): item is Menu => !!item);
  const dealPercent = (item: Deal) => item.originalPrice > 0 ? Math.round((1 - item.price / item.originalPrice) * 100) : 0;
  // 대표 메뉴에만 샷 추가 안내를 붙입니다. 샷 옵션은 모의 주문 미리보기에서만 고를 수 있습니다.
  const optionMeta = (menu: Menu) => sizeLabel(menu.size) +
    (env.useMockApi && menu.id === representative?.id && getMenuCategory(menu) === '커피'
      ? ' · 샷 추가 +' + formatMoney(mockMenuOrderOptions.shotPrice) : '');
  const compareMenu = (menu: Menu) => navigation.navigate('Compare', (comparedMenu && comparedOption) || {
    menu: menu.name, size: menu.size,
    ...(menu.temperature === 'ICE' || menu.temperature === 'HOT' ? { temperature: menu.temperature } : {}),
  });
  const showOptions = (menu: Menu) => setOptionMenu(menu);
  const openMenus = () => setMenuView(true);
  const closeMenus = () => { setMenuView(false); setShowAllMenus(false); };
  const goBack = () => {
    if (menuView) closeMenus();
    else if (navigation.canGoBack?.()) navigation.goBack();
    else navigation.navigate('Home');
  };
  const openReviews = () => navigation.navigate('Community', { cafeId, cafeName: cafe?.name, tab: 'reviews' });
  const menuRow = (menu: Menu, index: number, badge: boolean) => {
    const discount = deal?.menuId === menu.id ? deal : undefined;
    const percent = discount ? dealPercent(discount) : 0;
    const name = optionName(menu.name, menu.temperature);
    return (
      <View key={menu.id} style={[styles.menuRow, index > 0 && styles.menuDivider]}>
        <View style={styles.menuInfo}>
          <View style={styles.menuNameLine}>
            <Text numberOfLines={1} style={[fonts.p700, styles.menuTitle]}>{name}</Text>
            {badge && menu.id === representative?.id && <Pill label="대표" tone="lowest" />}
            {discount && <Pill label={'타임딜' + (percent > 0 ? ' ' + percent + '%' : '')} tone="deal" />}
          </View>
          <Text numberOfLines={1} style={[fonts.p400, styles.menuMeta]}>{optionMeta(menu)}</Text>
        </View>
        <View style={styles.menuCost}>
          {discount && <Text style={[fonts.p400, styles.cutPrice]}>{formatMoney(menu.price)}</Text>}
          <PriceText amount={discount?.price ?? menu.price} size={24} unitSize={12} color={discount ? tokens.v2.warm : tokens.ink} />
        </View>
        <Pressable accessibilityRole="button" accessibilityLabel={name + ' ' + sizeLabel(menu.size) + ' 옵션 고르기'}
          onPress={() => showOptions(menu)} hitSlop={6} style={styles.add}>
          <Plus size={18} color={tokens.green} strokeWidth={2} />
        </Pressable>
      </View>
    );
  };

  return (
    <Screen navigation={navigation} header={false} scroll={false} surface="white" contentStyle={styles.page}
      footer={cafe && (
        <View style={styles.footer}>
          <Pressable accessibilityRole="button" accessibilityLabel="경유 길찾기"
            accessibilityState={{ disabled: opening, busy: opening }} disabled={opening} onPress={directions}
            style={[styles.routeButton, showOpening && styles.dim]}>
            {showOpening
              ? <ActivityIndicator size="small" color={tokens.green} />
              : <Route size={20} color={tokens.ink} strokeWidth={2} />}
            <Text style={[fonts.p700, styles.routeText]}>경유 길찾기</Text>
          </Pressable>
          <Button label="주문하기" disabled={!defaultMenu} onPress={() => {
            if (defaultMenu) showOptions(defaultMenu);
          }} style={styles.orderButton} textStyle={styles.orderText} />
        </View>
      )}>
      <View style={styles.header}>
        <Pressable accessibilityRole="button" accessibilityLabel="이전 화면" hitSlop={12} onPress={goBack}>
          <ChevronLeft size={24} color={tokens.ink} strokeWidth={2} />
        </Pressable>
        {menuView && cafe ? (
          <Text numberOfLines={1} style={[fonts.p700, styles.headerTitle]}>{cafe.name}</Text>
        ) : null}
        {cafe ? (
          <View style={styles.headerActions}>
            <Pressable accessibilityRole="button" accessibilityLabel={favorite ? '찜 해제' : '찜하기'}
              accessibilityState={{ selected: favorite }} hitSlop={10} onPress={() => { toggleFavorite(cafeId).catch(() => {}); }}>
              <Heart size={22} color={favorite ? tokens.sale : tokens.ink} fill={favorite ? tokens.sale : 'none'} strokeWidth={2} />
            </Pressable>
            <Pressable accessibilityRole="button" accessibilityLabel="카페 공유" hitSlop={10} onPress={shareCafe}>
              <Share2 size={22} color={tokens.ink} strokeWidth={2} />
            </Pressable>
          </View>
        ) : null}
      </View>
      {!cafe ? (
        <View style={styles.emptyPage}>
          {detail.loading
            ? <CoffeeLoading label="카페 정보를 불러오는 중입니다." />
            : <Empty message={detail.error ?? '카페 정보를 찾을 수 없습니다.'} onRetry={detail.reload} />}
        </View>
      ) : menuView ? (
        <>
          <View style={styles.tabs}>
            {MENU_CATEGORIES.map(category => {
              const selected = selectedCategory === category;
              const disabled = categoryCounts[category] === 0;
              return (
                <Pressable key={category} testID={'cafe-menu-tab-' + category} disabled={disabled}
                  accessibilityRole="button" accessibilityState={{ selected, disabled }}
                  onPress={() => { setSelectedCategory(category); setShowAllMenus(false); }}
                  style={[styles.tab, selected && styles.tabActive]}>
                  <Text style={[fonts.p700, styles.tabText, selected && styles.tabTextActive, disabled && styles.tabTextDisabled]}>
                    {category}{selected && categoryCounts[category] > 0 ? ' ' + categoryCounts[category] : ''}
                  </Text>
                </Pressable>
              );
            })}
          </View>
          <ScrollView style={styles.flex} contentContainerStyle={styles.menuBody} keyboardShouldPersistTaps="handled">
            {!showAllMenus && (
              <View style={styles.sectionHeading}>
                <Text style={[fonts.p800, styles.categoryTitle]}>{selectedCategory}</Text>
                {sectionBadge && (
                  <View style={styles.sectionBadge}>
                    {sectionBadge.verified
                      ? <BadgeCheck size={16} color={tokens.v2.muted} strokeWidth={2} />
                      : <Info size={16} color={tokens.v2.muted} strokeWidth={2} />}
                    <Text style={[fonts.p400, styles.sectionBadgeText]}>{sectionBadge.text}</Text>
                  </View>
                )}
              </View>
            )}
            {visibleMenus.map((menu, index) => menuRow(menu, index, true))}
            {!visibleMenus.length && <Text style={[fonts.p400, styles.meta]}>해당 카테고리에 등록된 메뉴가 없습니다.</Text>}
            {filteredMenus.length > COLLAPSED_MENU_COUNT && (
              <Pressable testID="cafe-menu-more" accessibilityRole="button"
                onPress={() => setShowAllMenus(value => !value)}
                style={[styles.more, showAllMenus && styles.moreOpen]}>
                <Text style={[fonts.p700, styles.moreText]}>
                  {showAllMenus ? selectedCategory + ' 메뉴 접기' : selectedCategory + ' ' + filteredMenus.length + '개 전체 보기'}
                </Text>
                <ChevronDown size={18} color={tokens.ink} strokeWidth={2} />
              </Pressable>
            )}
          </ScrollView>
        </>
      ) : (
        <ScrollView style={styles.flex} contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">
          <View style={styles.titleRow}>
            <StoreLogo name={cafe.brand ?? cafe.name} size={60} radius={18} />
            <View style={styles.titleInfo}>
              <Text numberOfLines={2} style={[fonts.p800, styles.name]}>{cafe.name}</Text>
              {detail.loading && cafe.rating == null ? (
                <Text style={[fonts.p400, styles.ratingMeta]}>{distanceLabel(cafe.distance)}</Text>
              ) : (
                <View style={styles.rating}>
                  <Star size={16} color={tokens.deal} fill={tokens.deal} strokeWidth={2} />
                  {cafe.rating == null
                    ? <Text style={[fonts.p400, styles.ratingMeta]}>평점 미등록</Text>
                    : <Text style={[fonts.n700, styles.ratingValue]}>{cafe.rating.toFixed(1)}</Text>}
                  <Text style={[fonts.p400, styles.ratingDot]}>·</Text>
                  <Text style={[fonts.p400, styles.ratingMeta]}>{cafe.reviewCount == null ? '리뷰 정보 없음' : '리뷰 ' + cafe.reviewCount}</Text>
                  <Text style={[fonts.p400, styles.ratingDot]}>·</Text>
                  <Text style={[fonts.p400, styles.ratingMeta]}>{distanceLabel(cafe.distance)}</Text>
                </View>
              )}
            </View>
          </View>
          {waiting ? (
            <View style={styles.menuLoading}>
              <CoffeeLoading label="메뉴와 가격을 확인하고 있어요." />
            </View>
          ) : (
            <>
              <View style={styles.statusRow}>
                {representative && env.useMockApi && (
                  <View style={[styles.status, styles.statusGreen]}>
                    <CircleCheck size={16} color={tokens.green} strokeWidth={2} />
                    <Text style={[fonts.p700, styles.statusText, styles.statusTextGreen]}>주문 미리보기</Text>
                  </View>
                )}
                {open && (
                  <View style={styles.status}>
                    <Text style={[fonts.p700, styles.statusText]}>
                      {'영업 중' + (cafe.closesAt ? ' · ' + cafe.closesAt + '까지' : '')}
                    </Text>
                  </View>
                )}
                {through && (
                  <View style={styles.status}>
                    <Car size={16} color={tokens.v2.label} strokeWidth={2} />
                    <Text style={[fonts.p700, styles.statusText]}>경유 가능</Text>
                  </View>
                )}
              </View>

              {representative && (
                <Pressable testID="cafe-menu-compare" accessibilityRole="button" accessibilityLabel="이 카페 메뉴 가격 비교"
                  onPress={() => compareMenu(representative)} style={styles.boardTarget}>
                  <Board style={styles.board}>
                    <View style={styles.boardTop}>
                      <Text style={[fonts.p600, styles.boardLabel]}>대표 메뉴 · 오늘 가격</Text>
                      {boardBadge && (
                        <View style={styles.boardBadge}>
                          {boardBadge.verified && <BadgeCheck size={16} color={tokens.white} strokeWidth={2} />}
                          <Text style={[fonts.p700, styles.boardBadgeText]}>{boardBadge.text}</Text>
                        </View>
                      )}
                    </View>
                    <View style={styles.boardMain}>
                      <View style={styles.flex}>
                        <Text numberOfLines={2} style={[fonts.p700, styles.boardName]}>
                          {optionName(representative.name, representative.temperature)}
                        </Text>
                        <Text numberOfLines={1} style={[fonts.p400, styles.boardMeta]}>{optionMeta(representative)}</Text>
                      </View>
                      <PriceText amount={representative.price} size={54} unitSize={16} strong color={tokens.deal}
                        glow={withAlpha(tokens.deal, 0.35)} />
                    </View>
                    {comparison.loading && difference === null ? <View style={styles.savingSpace} /> : difference !== null && difference > 0 && (
                      <View style={styles.saving}>
                        <TrendingDown size={16} color={tokens.deal} strokeWidth={2} />
                        <Text style={[fonts.p700, styles.savingText]}>
                          주변 평균({formatMoney(nearAverage)})보다 {formatMoney(difference)} 싸요
                        </Text>
                      </View>
                    )}
                    {!!secondaryMenus.length && (
                      <View style={styles.secondary}>
                        {secondaryMenus.map((menu, index) => (
                          <View key={menu.id} style={[styles.secondaryMenu, index > 0 && styles.secondaryNext]}>
                            <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8}
                              style={[fonts.p400, styles.secondaryLabel]}>
                              {optionName(menu.name, menu.temperature)}
                            </Text>
                            <PriceText amount={menu.price} size={24} unitSize={12} strong unit={null} color={tokens.white} />
                          </View>
                        ))}
                      </View>
                    )}
                  </Board>
                </Pressable>
              )}
              {deal && (
                <Pressable accessibilityRole="button" accessibilityLabel="타임딜 주문하기" style={styles.deal}
                  onPress={() => { if (dealAvailable(deal, Date.now())) navigation.navigate('Order', { dealId: deal.id, preview: deal }); }}>
                  <Timer size={24} color={tokens.ink} strokeWidth={2} />
                  <View style={styles.flex}>
                    <Text numberOfLines={1} style={[fonts.p800, styles.dealTitle]}>
                      타임딜 · {deal.menuName}{dealPercent(deal) > 0 ? ' ' + dealPercent(deal) + '%' : ''}
                    </Text>
                    <Text numberOfLines={1} style={[fonts.p400, styles.dealMeta]}>
                      <Text style={styles.dealCut}>{formatMoney(deal.originalPrice)}</Text>
                      {' → '}
                      <Text style={[fonts.p700, styles.dealMeta]}>{formatMoney(deal.price)}</Text>
                    </Text>
                  </View>
                  <DealCountdown endsAt={deal.endsAt} />
                </Pressable>
              )}
              {event && (
                <Pressable accessibilityRole="button" accessibilityLabel="카페 소식 보기"
                  onPress={() => {
                    if (!eventAvailable(event, Date.now())) return;
                    if (!event.dealId) return navigation.navigate('Events');
                    const linked = availableDeals?.find(item => item.id === event.dealId);
                    if (linked && dealAvailable(linked, Date.now()))
                      navigation.navigate('Order', { dealId: linked.id, preview: linked });
                  }}
                  style={[styles.card, styles.news]}>
                  <View style={styles.newsIcon}>
                    <Megaphone size={18} color={tokens.v2.warm} strokeWidth={2} />
                  </View>
                  <View style={styles.flex}>
                    <Text numberOfLines={1} style={[fonts.p700, styles.newsTitle]}>{event.title}</Text>
                    <Text numberOfLines={1} style={[fonts.p400, styles.meta]}>{event.description}</Text>
                  </View>
                  <View style={styles.link}>
                    <Text style={[fonts.p700, styles.newsLink]}>소식</Text>
                    <ChevronRight size={16} color={tokens.v2.muted} strokeWidth={2} />
                  </View>
                </Pressable>
              )}

              <View style={[styles.sectionHeading, styles.menuHeading]}>
                <Text style={[fonts.p800, styles.sectionTitle]}>메뉴 가격</Text>
                {!!menus.length && (
                  <Pressable testID="cafe-menu-categories" accessibilityRole="button" accessibilityLabel="전체 메뉴"
                    hitSlop={8} onPress={openMenus} style={styles.link}>
                    <Text style={[fonts.p600, styles.linkText]}>전체 메뉴 {availableMenus.length}</Text>
                    <ChevronRight size={16} color={tokens.v2.muted} strokeWidth={2} />
                  </Pressable>
                )}
              </View>
              {menuError && !menus.length ? (
                <Empty message="현재 메뉴와 가격을 불러오지 못했어요." onRetry={menuResource.reload} />
              ) : overviewMenus.length > 0 ? (
                <View>{overviewMenus.map((menu, index) => menuRow(menu, index, false))}</View>
              ) : (
                <Text style={[fonts.p400, styles.meta]}>등록된 메뉴 가격이 없습니다.</Text>
              )}
              {menus.length > 0 && (
                <Pressable accessibilityRole="button" accessibilityLabel="가격 확인 요청" hitSlop={8}
                  onPress={openPriceRequest} style={styles.request}>
                  <Text style={[fonts.p600, styles.requestText]}>가격 확인 요청</Text>
                  <ChevronRight size={14} color={tokens.v2.label} strokeWidth={2} />
                </Pressable>
              )}
              {reportMessage && <Text accessibilityRole="alert" style={[fonts.p400, styles.meta]}>{reportMessage}</Text>}

              <View style={[styles.sectionHeading, styles.reviewHeading]}>
                <Text style={[fonts.p800, styles.sectionTitle]}>
                  리뷰{cafe.reviewCount == null ? '' : ' '}
                  {cafe.reviewCount == null ? null : <Text style={[fonts.n700, styles.reviewCount]}>{cafe.reviewCount}</Text>}
                </Text>
                <Pressable accessibilityRole="button" accessibilityLabel="휴게소에서 보기" hitSlop={8} onPress={openReviews}
                  style={styles.link}>
                  <Text style={[fonts.p600, styles.linkText]}>휴게소에서 보기</Text>
                  <ChevronRight size={16} color={tokens.v2.muted} strokeWidth={2} />
                </Pressable>
              </View>
              {latestReview && (
                <Pressable accessibilityRole="button" accessibilityLabel="최신 리뷰 보기" style={[styles.card, styles.review]}
                  onPress={() => navigation.navigate('ReviewDetail', { reviewId: latestReview.id })}>
                  <View style={styles.reviewTop}>
                    <View style={styles.avatar}>
                      <Text style={[fonts.p800, styles.avatarText]}>{latestReview.authorNickname.trim().charAt(0)}</Text>
                    </View>
                    <Text numberOfLines={1} style={[fonts.p700, styles.reviewAuthor]}>{latestReview.authorNickname}</Text>
                    <View style={styles.stars} accessibilityLabel={'별점 ' + latestReview.rating + '점'}>
                      {[1, 2, 3, 4, 5].map(value => {
                        const filled = value <= Math.round(latestReview.rating);
                        return (
                          <Star key={value} size={12} strokeWidth={2}
                            color={filled ? tokens.deal : tokens.v2.stroke} fill={filled ? tokens.deal : tokens.v2.stroke} />
                        );
                      })}
                    </View>
                    <Text style={[fonts.p400, styles.reviewTime]}>{relativeTime(latestReview.createdAt)}</Text>
                  </View>
                  <Text numberOfLines={3} style={[fonts.p400, styles.reviewBody]}>{latestReview.text}</Text>
                </Pressable>
              )}
              {cafe.address && (
                <Text selectable style={[fonts.p400, styles.address]}>{cafe.address}{cafe.phone ? ' · ' + cafe.phone : ''}</Text>
              )}
            </>
          )}
        </ScrollView>
      )}

      {cafe && optionMenu && (
        <MenuOptionSheet key={optionMenu.id} cafeName={cafe.name} menus={availableMenus} menu={optionMenu}
          onClose={() => setOptionMenu(null)}
          onSubmit={(menu, shotCount, quantity) => {
            // TODO(백엔드 협의): 일반 주문은 모의 주문서에서만 진행합니다.
            if (!env.useMockApi) return;
            setOptionMenu(null);
            navigation.navigate('MenuOrderPreview', {
              cafeName: cafe.name, menuName: menu.name, size: menu.size, temperature: menu.temperature,
              unitPrice: menu.price, shotCount, quantity,
            });
          }} />
      )}

      <Modal
        transparent
        visible={reportMenu !== null}
        animationType="slide"
        onRequestClose={() => {
          if (!reportBusy) setReportMenu(null);
        }}
      >
        <View style={styles.reportScrim}>
          <Card style={styles.reportCard}>
            <Text style={[fonts.p800, styles.sectionTitle]}>가격 확인 요청</Text>

            <View style={styles.reportMenus}>
              {menus.map(menu => (
                <Chip
                  key={menu.id}
                  label={`${menu.name} · ${sizeLabel(menu.size)} · ${temperatureLabel(menu.temperature)}`}
                  selected={menu.id === reportMenu?.id}
                  onPress={() => {
                    if (!reportBusy) setReportMenu(menu);
                  }}
                />
              ))}
            </View>

            <Text style={[fonts.p400, styles.meta]}>
              등록 가격 {formatMoney(reportMenu?.price)}
            </Text>

            <Field
              label="확인한 가격"
              accessibilityLabel="확인한 메뉴 가격"
              value={reportPrice}
              onChangeText={setReportPrice}
              keyboardType="number-pad"
              maxLength={7}
              editable={!reportBusy}
            />

            <Field
              label="메모 (선택)"
              accessibilityLabel="가격 확인 메모"
              value={reportNote}
              onChangeText={setReportNote}
              maxLength={500}
              multiline
              editable={!reportBusy}
            />

            {reportError ? (
              <Text accessibilityRole="alert" style={[fonts.p400, styles.reportError]}>
                {reportError}
              </Text>
            ) : null}

            <Button
              label="요청 보내기"
              onPress={submitPriceRequest}
              loading={reportBusy}
            />

            <Button
              label="닫기"
              variant="quiet"
              disabled={reportBusy}
              onPress={() => setReportMenu(null)}
            />
          </Card>
        </View>
      </Modal>
    </Screen>
  );
}

const cardShadow = {
  elevation: 2, shadowColor: tokens.ink, shadowOffset: { width: 0, height: 4 }, shadowOpacity: 0.06, shadowRadius: 14,
} as const;
const styles = StyleSheet.create({
  flex: { flex: 1 },
  page: { padding: 0, paddingHorizontal: 0, paddingTop: 0, paddingBottom: 0, gap: 0 },
  header: { height: 56, paddingHorizontal: 16, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  headerTitle: {
    position: 'absolute', left: 92, right: 92, textAlign: 'center', fontSize: 17, lineHeight: 24.65,
    letterSpacing: -0.18, color: tokens.ink,
  },
  headerActions: { flexDirection: 'row', alignItems: 'center', gap: 22, paddingRight: 4 },
  emptyPage: { flex: 1, padding: 20, justifyContent: 'center' },
  menuLoading: { minHeight: 240, alignItems: 'center', justifyContent: 'center' },
  body: { paddingHorizontal: 20, paddingBottom: 28 },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  titleInfo: { flex: 1, gap: 4 },
  name: { fontSize: 22, lineHeight: 28.6, letterSpacing: -0.55, color: tokens.ink },
  rating: { flexDirection: 'row', alignItems: 'center', gap: 4, flexWrap: 'wrap' },
  ratingValue: { fontSize: 17, color: tokens.v2.label },
  ratingDot: { fontSize: 14, lineHeight: 20.3, color: tokens.v2.faint },
  ratingMeta: { fontSize: 14, lineHeight: 20.3, letterSpacing: -0.18, color: tokens.v2.label },
  statusRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 12 },
  status: {
    height: 26, paddingHorizontal: 9, borderRadius: 8, backgroundColor: tokens.v2.pale,
    flexDirection: 'row', alignItems: 'center', gap: 3,
  },
  statusGreen: { backgroundColor: tokens.v2.greenTint },
  statusText: { fontSize: 13, lineHeight: 18.85, letterSpacing: -0.13, color: tokens.v2.label },
  statusTextGreen: { color: tokens.green },
  boardTarget: { marginTop: 16 },
  board: { paddingHorizontal: 20, paddingTop: 17, paddingBottom: 17, borderRadius: 22, gap: 0 },
  boardTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  boardLabel: { fontSize: 13, lineHeight: 18.85, letterSpacing: -0.18, color: tokens.onDarkMuted },
  boardBadge: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  boardBadgeText: { fontSize: 12, lineHeight: 17.4, letterSpacing: -0.18, color: tokens.onDarkStrong },
  boardMain: { flexDirection: 'row', alignItems: 'flex-end', gap: 8, marginTop: 10 },
  boardName: { fontSize: 17, lineHeight: 24.65, letterSpacing: -0.18, color: tokens.white },
  boardMeta: { fontSize: 13, lineHeight: 18.85, letterSpacing: -0.18, color: tokens.onDarkMuted },
  savingSpace: { height: 31 },
  saving: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 12 },
  savingText: { flex: 1, fontSize: 13, lineHeight: 18.85, letterSpacing: -0.18, color: tokens.deal },
  secondary: {
    flexDirection: 'row', marginTop: 15, paddingTop: 11, borderTopWidth: 1, borderTopColor: tokens.v2.whiteAlpha,
  },
  secondaryMenu: { flex: 1, gap: 4 },
  secondaryNext: { paddingLeft: 14 },
  secondaryLabel: { fontSize: 12, lineHeight: 17.4, letterSpacing: -0.18, color: tokens.onDarkMuted },
  deal: {
    minHeight: 68, marginTop: 12, paddingHorizontal: 16, paddingVertical: 12, borderRadius: 18,
    backgroundColor: tokens.deal, flexDirection: 'row', alignItems: 'center', gap: 12,
  },
  dealTitle: { fontSize: 15, lineHeight: 21.75, letterSpacing: -0.18, color: tokens.ink },
  dealMeta: { fontSize: 13, lineHeight: 18.85, letterSpacing: -0.18, color: withAlpha(tokens.ink, 0.7) },
  dealCut: { color: withAlpha(tokens.ink, 0.45), textDecorationLine: 'line-through' },
  countdown: { flexDirection: 'row', alignItems: 'baseline', gap: 4 },
  countdownTime: { fontSize: 22, color: tokens.ink },
  countdownSuffix: { fontSize: 12, letterSpacing: -0.18, color: tokens.ink },
  card: { backgroundColor: tokens.white, borderRadius: 20, ...cardShadow },
  news: { minHeight: 68, marginTop: 10, padding: 16, flexDirection: 'row', alignItems: 'center', gap: 12 },
  newsIcon: {
    width: 36, height: 36, borderRadius: 11, backgroundColor: tokens.dealSoft, alignItems: 'center', justifyContent: 'center',
  },
  newsTitle: { fontSize: 15, lineHeight: 21.75, letterSpacing: -0.18, color: tokens.ink },
  newsLink: { fontSize: 14, letterSpacing: -0.18, color: tokens.v2.muted },
  sectionHeading: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  menuHeading: { marginTop: 30, marginBottom: 12 },
  reviewHeading: { marginTop: 28, marginBottom: 12 },
  sectionTitle: { fontSize: 19, lineHeight: 25.65, letterSpacing: -0.38, color: tokens.ink },
  reviewCount: { fontSize: 20, color: tokens.v2.muted },
  link: { flexDirection: 'row', alignItems: 'center', gap: 2 },
  linkText: { fontSize: 14, letterSpacing: -0.18, color: tokens.v2.muted },
  meta: { fontSize: 13, lineHeight: 18.85, letterSpacing: -0.18, color: tokens.v2.muted },
  menuRow: { minHeight: 70, paddingVertical: 12, flexDirection: 'row', alignItems: 'center', gap: 10 },
  menuDivider: { borderTopWidth: 1, borderTopColor: tokens.v2.pale },
  menuInfo: { flex: 1, gap: 0 },
  menuNameLine: { flexDirection: 'row', alignItems: 'center', gap: 7 },
  menuTitle: { flexShrink: 1, fontSize: 16, lineHeight: 23.2, letterSpacing: -0.18, color: tokens.ink },
  menuMeta: { fontSize: 13, lineHeight: 18.85, letterSpacing: -0.18, color: tokens.v2.muted },
  menuCost: { alignItems: 'flex-end' },
  cutPrice: { fontSize: 12, lineHeight: 17.4, letterSpacing: -0.18, color: tokens.v2.faint, textDecorationLine: 'line-through' },
  add: {
    width: 34, height: 34, borderRadius: 17, backgroundColor: tokens.greenLight, alignItems: 'center', justifyContent: 'center',
  },
  source: { flexDirection: 'row', alignItems: 'flex-start', gap: 4, marginTop: 4 },
  sourceText: { flex: 1, fontSize: 12, lineHeight: 16.8, letterSpacing: -0.18, color: tokens.v2.muted },
  request: { flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-start', gap: 2, marginTop: 10 },
  requestText: { fontSize: 13, letterSpacing: -0.18, color: tokens.v2.label },
  review: { padding: 18, gap: 8 },
  reviewTop: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  avatar: {
    width: 28, height: 28, borderRadius: 14, backgroundColor: tokens.explore.reviewAvatar,
    alignItems: 'center', justifyContent: 'center',
  },
  avatarText: { fontSize: 12, letterSpacing: -0.18, color: tokens.white },
  reviewAuthor: { flexShrink: 1, fontSize: 14, lineHeight: 20.3, letterSpacing: -0.18, color: tokens.ink },
  stars: { flexDirection: 'row', gap: 1 },
  reviewTime: { fontSize: 12, lineHeight: 16.8, letterSpacing: -0.18, color: tokens.v2.muted },
  reviewBody: { fontSize: 14, lineHeight: 20.3, letterSpacing: -0.18, color: tokens.v2.label },
  address: { marginTop: 20, fontSize: 13, lineHeight: 18.85, letterSpacing: -0.18, color: tokens.v2.muted },
  tabs: {
    height: 46, flexDirection: 'row', alignItems: 'stretch', gap: 22, paddingHorizontal: 20,
    borderBottomWidth: 1, borderBottomColor: tokens.v2.pale,
  },
  tab: { justifyContent: 'center', borderBottomWidth: 2, borderBottomColor: tokens.white, marginBottom: -1 },
  tabActive: { borderBottomColor: tokens.ink },
  tabText: { fontSize: 16, lineHeight: 23.2, letterSpacing: -0.18, color: tokens.v2.faint },
  tabTextActive: { color: tokens.ink },
  tabTextDisabled: { opacity: 0.6 },
  menuBody: { paddingHorizontal: 20, paddingTop: 13, paddingBottom: 24 },
  categoryTitle: { fontSize: 18, lineHeight: 24.3, letterSpacing: -0.36, color: tokens.ink },
  sectionBadge: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  sectionBadgeText: { fontSize: 12, lineHeight: 16.8, letterSpacing: -0.18, color: tokens.v2.muted },
  more: {
    height: 50, marginTop: 12, marginBottom: 12, borderRadius: 14, borderWidth: 1.5, borderColor: tokens.v2.stroke,
    backgroundColor: tokens.white, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6,
  },
  moreOpen: { backgroundColor: tokens.v2.pale, borderColor: tokens.v2.pale },
  moreText: { fontSize: 16, letterSpacing: -0.32, color: tokens.ink },
  footer: {
    flexDirection: 'row', gap: 10, paddingHorizontal: 20, paddingTop: 12, paddingBottom: 12, backgroundColor: tokens.white,
    borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: tokens.v2.pale,
  },
  routeButton: {
    width: 132, height: 56, borderRadius: 16, borderWidth: 1.5, borderColor: tokens.v2.stroke, backgroundColor: tokens.white,
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8,
  },
  routeText: { fontSize: 17, letterSpacing: -0.34, color: tokens.ink },
  orderButton: { flex: 1, height: 56, borderRadius: 16 },
  orderText: { letterSpacing: -0.34 },
  dim: { opacity: 0.5 },
  reportScrim: { flex: 1, backgroundColor: tokens.scrim, justifyContent: 'center', padding: 20 },
  reportCard: { gap: tokens.space.md },
  reportMenus: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  reportError: { color: tokens.sale, fontSize: 13 },
});
