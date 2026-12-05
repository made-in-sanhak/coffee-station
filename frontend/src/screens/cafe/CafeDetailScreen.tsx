
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Alert,
  BackHandler,
  Linking,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { api, useResource } from '../../app/api';
import { native } from '../../app/native';
import { useSessionStore } from '../../store/sessionStore';
import type { Cafe, Deal, Event, Menu, Review } from '../../app/domain';
import {
  Button,
  Card,
  Empty,
  Field,
  Chip,
  Screen,
  V2Price,
  V2StoreLogo,
  formatDate,
  formatMoney,
  tokens,
} from '../../app/ui';
import ExploreIcon from '../../components/map/ExploreIcon';
import type { RootStackScreenProps } from '../../navigation/types';
import { cafePrice, distanceLabel, priceSummary, sizeLabel, temperatureLabel } from '../map/exploreLogic';
import { useExploreSession } from '../map/exploreSession';
import { env } from '../../utils/env';
import MenuOptionSheet from './MenuOptionSheet';

import {
  COLLAPSED_MENU_COUNT,
  countMenusByCategory,
  getMenuCategory,
  MENU_CATEGORIES,
  type MenuCategory,
} from './menuCategory';

export default function CafeDetailScreen({
  navigation,
  route,
}: RootStackScreenProps<'CafeDetail'>) {
  const { cafeId, cafe: suppliedCafe } = route.params;
  const detail = useResource<Cafe>(`/api/cafes/${encodeURIComponent(cafeId)}`);
  const menuResource = useResource<Menu[]>(
    `/api/cafes/${encodeURIComponent(cafeId)}/menus`,
  );
  const dealResource = useResource<Deal[]>('/api/deals');
  const eventResource = useResource<Event[]>('/api/events');
  const reviews = useResource<Review[]>('/api/reviews', { cafeId }, Boolean(detail.data || suppliedCafe));
  const latestReview = reviews.data?.find(item => item.cafeId === cafeId);

  const event = eventResource.data?.find(
    item =>
      item.cafeId === cafeId &&
      (!item.endsAt || new Date(item.endsAt).getTime() > Date.now()),
  );

  const cafe = detail.data
    ? {
        ...detail.data,
        distance: detail.data.distance ?? suppliedCafe?.distance,
      }
    : suppliedCafe;

  // cafe 는 렌더마다 새 객체라 메뉴 목록은 원본 데이터 기준으로 고정합니다.
  const sourceMenus = menuResource.data ?? (detail.data ?? suppliedCafe)?.menus;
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

  const deal = dealResource.data?.find(
    item =>
      item.cafeId === cafeId &&
      item.active &&
      item.stock > 0 &&
      new Date(item.startsAt).getTime() <= Date.now() &&
      new Date(item.endsAt).getTime() > Date.now(),
  );

  const [opening, setOpening] = useState(false);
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

  const open = cafe?.tags?.some(tag => tag === '영업 중' || tag === 'OPEN');
  const through = cafe?.tags?.some(tag => tag === 'DT' || tag === '드라이브스루');
  const representative = availableMenus.find(menu => menu.name.includes('아메리카노') && menu.temperature === 'ICE') ?? availableMenus[0];
  const comparisonCafes = useExploreSession(state => state.cafes);
  const nearPrices = representative ? comparisonCafes.flatMap(item => {
    const value = cafePrice(item, representative.name, representative.size, representative.temperature);
    return value === null ? [] : [value];
  }) : [];
  const nearAverage = priceSummary(nearPrices).average;
  const difference = representative && nearAverage !== null ? nearAverage - representative.price : null;
  const source = representative ?? menus[0];
  const priceOrigin = source?.isDemo ? '시연 가격 · 확인일 미확인'
    : source?.source === 'OWNER' ? '점주 등록' : source?.source ?? '미확인';
  const sourceLabel = source
    ? '가격 출처 · ' + priceOrigin + (source.checkedAt ? ' · ' + formatDate(source.checkedAt) + ' 확인' : '')
    : '출처와 확인일은 가격 등록 후 표시됩니다.';
  const secondaryMenus = availableMenus.filter(menu => menu.id !== representative?.id && menu.name !== representative?.name)
    .filter((item, index, values) => values.findIndex(value => value.name === item.name) === index).slice(0, 3);
  const overviewMenus = [representative, ...secondaryMenus.slice(0, 2)].filter((item): item is Menu => !!item);
  const compareMenu = (menu: Menu) => navigation.navigate('Compare', {
    menu: menu.name, size: menu.size,
    ...(menu.temperature === 'ICE' || menu.temperature === 'HOT' ? { temperature: menu.temperature } : {}),
  });
  const showOptions = (menu: Menu) => setOptionMenu(menu);
  const openMenus = () => setMenuView(true);
  const closeMenus = () => { setMenuView(false); setShowAllMenus(false); };
  const openReviews = () => navigation.navigate('Community', { cafeId, cafeName: cafe?.name, tab: 'reviews' });
  const menuRow = (menu: Menu) => {
    const discount = deal?.menuId === menu.id ? deal : undefined;
    return (
      <View key={menu.id} style={styles.menuRow}>
        <View style={styles.menuName}>
          <Text style={styles.menuTitle}>{menu.name}</Text>
          <Text style={styles.menuMeta}>{sizeLabel(menu.size)} · {temperatureLabel(menu.temperature)}</Text>
        </View>
        <View style={styles.menuCost}>
          {discount && <Text style={styles.cutPrice}>{formatMoney(menu.price)}</Text>}
          <V2Price amount={discount?.price ?? menu.price} size={24} color={discount ? tokens.v2.warm : tokens.ink} />
        </View>
        <Pressable accessibilityRole="button" accessibilityLabel={menu.name + ' 옵션 고르기'} onPress={() => showOptions(menu)}
          hitSlop={6} style={styles.add}>
          <Text style={styles.addText}>+</Text>
        </Pressable>
      </View>
    );
  };

  return (
    <Screen navigation={menuView ? { ...navigation, canGoBack: () => true, goBack: closeMenus } : navigation}
      title={menuView ? cafe?.name ?? '카페 상세' : '카페 상세'} scroll={!menuView}
      contentStyle={styles.content} footer={cafe && (
        <View style={styles.footer}>
          <Button label="경유 길찾기" variant="outline" loading={opening} onPress={directions} style={styles.action} />
          <Button label="주문하기" disabled={!representative} onPress={() => {
            if (representative) showOptions(representative);
          }} style={styles.action} />
        </View>
      )}>
      {!cafe ? (
        <Empty message={detail.loading ? '카페 정보를 불러오는 중입니다.' : detail.error ?? '카페 정보를 찾을 수 없습니다.'} onRetry={detail.reload} />
      ) : menuView ? (
        <>
          <View style={styles.categoryList}>
            {MENU_CATEGORIES.map(category => {
              const selected = selectedCategory === category;
              const disabled = categoryCounts[category] === 0;
              return (
                <Pressable key={category} testID={'cafe-menu-tab-' + category} disabled={disabled}
                  accessibilityRole="button" accessibilityState={{ selected, disabled }}
                  onPress={() => { setSelectedCategory(category); setShowAllMenus(false); }}
                  style={[styles.categoryChip, selected && styles.categoryChipSelected]}>
                  <Text style={[styles.categoryText, selected && styles.categoryTextSelected, disabled && styles.categoryTextDisabled]}>
                    {category}{selected && categoryCounts[category] > 0 ? ' ' + categoryCounts[category] : ''}
                  </Text>
                </Pressable>
              );
            })}
          </View>
          <ScrollView style={styles.menuScroll} keyboardShouldPersistTaps="handled">
            <View style={styles.cardTitle}>
              <Text style={styles.sectionTitle}>{selectedCategory}</Text>
              <Pressable accessibilityRole="button" testID="cafe-menu-compare" accessibilityLabel="이 카페 메뉴 가격 비교"
                disabled={!filteredMenus[0]} onPress={() => filteredMenus[0] && compareMenu(filteredMenus[0])}>
                <Text style={styles.link}>가격 비교</Text>
              </Pressable>
            </View>
            {visibleMenus.map(menuRow)}
            {!visibleMenus.length && <Text style={styles.meta}>해당 카테고리에 등록된 메뉴가 없습니다.</Text>}
            {filteredMenus.length > COLLAPSED_MENU_COUNT && (
              <Button variant="outline" testID="cafe-menu-more"
                label={showAllMenus ? selectedCategory + ' 메뉴 접기' : selectedCategory + ' ' + filteredMenus.length + '개 전체 보기'}
                onPress={() => setShowAllMenus(value => !value)} style={styles.moreButton} />
            )}
            <View style={styles.source}><ExploreIcon name="shield" /><Text style={styles.sourceText}>{sourceLabel}</Text></View>
          </ScrollView>
        </>
      ) : (
        <>
          <View style={styles.info}>
            <View style={styles.titleRow}>
              <V2StoreLogo name={cafe.brand ?? cafe.name} size={56} />
              <View style={styles.menuName}>
                <Text style={styles.name}>{cafe.name}</Text>
                <View style={styles.rating}>
                  <ExploreIcon name="star" />
                  <Text style={styles.ratingValue}>{cafe.rating == null ? '평점 미등록' : cafe.rating.toFixed(1)}</Text>
                  <Text style={styles.meta}>{cafe.reviewCount == null ? '리뷰 정보 없음' : '리뷰 ' + cafe.reviewCount} · {distanceLabel(cafe.distance)}</Text>
                </View>
              </View>
            </View>
            <View style={styles.rating}>
              {representative && <Text style={styles.statusGreen}>{env.useMockApi ? '주문 미리보기' : '일반 주문 준비 중'}</Text>}
              <Text style={styles.status}>{open ? '영업 중' + (cafe.closesAt ? ' · ' + cafe.closesAt + '까지' : '') : '영업 정보 없음'}</Text>
              {through && <Text style={styles.status}>경유 가능</Text>}
            </View>
          </View>

          {representative && (
            <Pressable testID="cafe-menu-compare" accessibilityRole="button" accessibilityLabel="이 카페 메뉴 가격 비교"
              onPress={() => compareMenu(representative)} style={styles.board}>
              <View style={styles.cardTitle}>
                <Text style={styles.boardLabel}>대표 메뉴 · 오늘 가격</Text>
                <Text style={styles.boardSource}>{representative.isDemo ? '시연 가격' : representative.source === 'OWNER' ? '점주 확인' : '출처 ' + (representative.source ?? '미확인')}
                  {representative.checkedAt ? ' · ' + formatDate(representative.checkedAt) : ''}
                </Text>
              </View>
              <View style={styles.cardTitle}>
                <View style={styles.menuName}>
                  <Text style={styles.boardName}>{representative.name}</Text>
                  <Text style={styles.boardLabel}>{sizeLabel(representative.size)} · {temperatureLabel(representative.temperature)}</Text>
                </View>
                <V2Price amount={representative.price} size={46} color={tokens.deal} />
              </View>
              {difference !== null && difference > 0 && (
                <Text style={styles.saving}>주변 평균({formatMoney(nearAverage)})보다 {formatMoney(difference)} 싸요</Text>
              )}
              {!!secondaryMenus.length && (
                <View style={styles.secondary}>
                  {secondaryMenus.map(menu => (
                    <View key={menu.id} style={styles.secondaryMenu}>
                      <Text numberOfLines={1} style={styles.boardLabel}>{menu.name}</Text>
                      <V2Price amount={menu.price} size={24} color={tokens.white} />
                    </View>
                  ))}
                </View>
              )}
            </Pressable>
          )}
          {deal && (
            <Pressable accessibilityRole="button" accessibilityLabel="타임딜 주문하기" style={styles.deal}
              onPress={() => navigation.navigate('Order', { dealId: deal.id })}>
              <ExploreIcon name="megaphone" />
              <View style={styles.menuName}>
                <Text style={styles.dealTitle}>타임딜 · {deal.menuName}</Text>
                <Text style={styles.dealMeta}>{formatMoney(deal.originalPrice)} → {formatMoney(deal.price)}</Text>
              </View>
              <Text style={styles.dealMeta}>{formatDate(deal.endsAt, { hour: '2-digit', minute: '2-digit' })}까지</Text>
            </Pressable>
          )}
          {event && (
            <Pressable accessibilityRole="button" accessibilityLabel="카페 소식 보기"
              onPress={() => event.dealId ? navigation.navigate('Order', { dealId: event.dealId }) : navigation.navigate('Events')}
              style={styles.news}>
              <ExploreIcon name="megaphone" />
              <View style={styles.menuName}>
                <Text style={styles.menuTitle}>{event.title}</Text>
                <Text style={styles.meta}>{event.description}</Text>
              </View>
              <Text style={styles.link}>소식</Text>
            </Pressable>
          )}

          <View style={styles.cardTitle}>
            <Text style={styles.sectionTitle}>메뉴 가격</Text>
            {!!menus.length && (
              <Pressable testID="cafe-menu-categories" accessibilityRole="button" accessibilityLabel="전체 메뉴"
                onPress={openMenus} style={styles.linkTarget}>
                <Text style={styles.link}>전체 메뉴 {availableMenus.length} ›</Text>
              </Pressable>
            )}
          </View>
          {overviewMenus.length > 0 ? <View>{overviewMenus.map(menuRow)}</View> : (
            <Text style={styles.meta}>등록된 메뉴 가격이 없습니다.</Text>
          )}
          <View style={styles.source}><ExploreIcon name="shield" /><Text style={styles.sourceText}>{sourceLabel}</Text></View>

          {menus.length > 0 && <Button label="가격 확인 요청" variant="quiet" onPress={openPriceRequest} />}
          {reportMessage && <Text accessibilityRole="alert" style={styles.meta}>{reportMessage}</Text>}

          <View style={styles.cardTitle}>
            <Text style={styles.sectionTitle}>리뷰{cafe.reviewCount == null ? '' : ' ' + cafe.reviewCount}</Text>
            <Pressable accessibilityRole="button" accessibilityLabel="휴게소에서 보기" onPress={openReviews} style={styles.linkTarget}>
              <Text style={styles.link}>휴게소에서 보기 ›</Text>
            </Pressable>
          </View>
          {latestReview && (
            <Pressable accessibilityRole="button" accessibilityLabel="최신 리뷰 보기"
              onPress={() => navigation.navigate('ReviewDetail', { reviewId: latestReview.id })}>
              <Card style={styles.reviewCard}>
                <View style={styles.rating}>
                  <V2StoreLogo name={latestReview.authorNickname} size={28} />
                  <Text style={styles.menuTitle}>{latestReview.authorNickname}</Text>
                  <Text style={styles.meta}>{formatDate(latestReview.createdAt)}</Text>
                </View>
                <Text numberOfLines={3} style={styles.reviewBody}>{latestReview.text}</Text>
              </Card>
            </Pressable>
          )}
          {cafe.address && <Text selectable style={styles.meta}>{cafe.address}{cafe.phone ? ' · ' + cafe.phone : ''}</Text>}
        </>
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
            <Text style={styles.sectionTitle}>가격 확인 요청</Text>

            <View style={styles.reportMenus}>
              {menus.map(menu => (
                <Chip
                  key={menu.id}
                  label={`${menu.name} · ${menu.size} · ${menu.temperature}`}
                  selected={menu.id === reportMenu?.id}
                  onPress={() => {
                    if (!reportBusy) setReportMenu(menu);
                  }}
                />
              ))}
            </View>

            <Text style={styles.meta}>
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
              <Text accessibilityRole="alert" style={styles.reportError}>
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

const styles = StyleSheet.create({
  reportScrim: { flex: 1, backgroundColor: tokens.scrim, justifyContent: 'center', padding: 20 },
  reportCard: { gap: tokens.space.md },
  reportMenus: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  reportError: { fontFamily: tokens.font, color: tokens.sale, fontSize: 13 },
  content: { paddingTop: 6, paddingBottom: 20, gap: 14 },
  info: { gap: 12 },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  name: { fontFamily: tokens.font, color: tokens.ink, fontWeight: '800', fontSize: 22, lineHeight: 28 },
  rating: { flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap' },
  ratingValue: { fontFamily: tokens.font, fontWeight: '700', fontSize: 16, color: tokens.v2.label },
  meta: { fontFamily: tokens.font, fontSize: 13, lineHeight: 19, color: tokens.v2.muted },
  status: { backgroundColor: tokens.v2.pale, borderRadius: 12, paddingHorizontal: 8, paddingVertical: 4,
    color: tokens.v2.label, fontFamily: tokens.font, fontWeight: '700', fontSize: 13 },
  statusGreen: { backgroundColor: tokens.v2.greenTint, borderRadius: 12, paddingHorizontal: 8, paddingVertical: 4,
    color: tokens.green, fontFamily: tokens.font, fontWeight: '700', fontSize: 13 },
  board: { backgroundColor: tokens.board, borderRadius: 20, padding: 18, gap: 10 },
  boardLabel: { color: tokens.onDarkMuted, fontFamily: tokens.font, fontSize: 13, lineHeight: 19 },
  boardSource: { color: tokens.white, fontFamily: tokens.font, fontWeight: '700', fontSize: 12 },
  boardName: { color: tokens.white, fontFamily: tokens.font, fontWeight: '700', fontSize: 17 },
  saving: { color: tokens.deal, fontFamily: tokens.font, fontWeight: '700', fontSize: 13 },
  secondary: { flexDirection: 'row', gap: 6, borderTopColor: tokens.v2.whiteAlpha, borderTopWidth: 1, paddingTop: 8 },
  secondaryMenu: { flex: 1 },
  deal: { flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: tokens.deal, padding: 14, borderRadius: 14 },
  dealTitle: { color: tokens.ink, fontFamily: tokens.font, fontSize: 15, fontWeight: '800' },
  dealMeta: { color: tokens.ink, fontFamily: tokens.font, fontSize: 13 },
  news: { flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: tokens.white,
    padding: 14, borderWidth: 1, borderColor: tokens.v2.stroke, borderRadius: 14 },
  cardTitle: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 6 },
  sectionTitle: { fontFamily: tokens.font, fontSize: 19, lineHeight: 24, fontWeight: '800', color: tokens.ink },
  linkTarget: { paddingVertical: 8 },
  link: { color: tokens.v2.muted, fontFamily: tokens.font, fontSize: 14, fontWeight: '600' },
  reviewCard: { padding: 14, gap: 6 },
  reviewBody: { color: tokens.v2.label, fontFamily: tokens.font, fontSize: 14, lineHeight: 20 },
  categoryList: { flexDirection: 'row', alignItems: 'center', borderBottomWidth: 1, borderBottomColor: tokens.v2.stroke, gap: 12 },
  categoryChip: { minHeight: 42, paddingVertical: 9, borderBottomWidth: 3, borderBottomColor: tokens.bg, justifyContent: 'center' },
  categoryChipSelected: { borderBottomColor: tokens.ink },
  categoryText: { fontFamily: tokens.font, color: tokens.v2.faint, fontSize: 16, fontWeight: '700' },
  categoryTextSelected: { color: tokens.ink },
  categoryTextDisabled: { opacity: 0.7 },
  menuScroll: { flex: 1 },
  menuRow: { minHeight: 68, flexDirection: 'row', alignItems: 'center', gap: 10,
    borderBottomColor: tokens.v2.stroke, borderBottomWidth: StyleSheet.hairlineWidth },
  menuName: { flex: 1 },
  menuTitle: { color: tokens.ink, fontFamily: tokens.font, fontWeight: '700', fontSize: 16, lineHeight: 23 },
  menuMeta: { color: tokens.v2.muted, fontFamily: tokens.font, fontSize: 13, lineHeight: 19 },
  menuCost: { alignItems: 'flex-end' },
  cutPrice: { color: tokens.v2.faint, fontFamily: tokens.font, fontSize: 12, textDecorationLine: 'line-through' },
  add: { width: 34, height: 34, borderWidth: 1, borderColor: tokens.v2.stroke, borderRadius: 12,
    backgroundColor: tokens.white, alignItems: 'center', justifyContent: 'center' },
  addText: { color: tokens.ink, fontFamily: tokens.font, fontSize: 20, lineHeight: 22 },
  moreButton: { marginTop: 12 },
  source: { flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 30 },
  sourceText: { flex: 1, color: tokens.v2.muted, fontFamily: tokens.font, fontSize: 12, lineHeight: 16 },
  footer: { flexDirection: 'row', gap: 8, paddingHorizontal: 20, paddingTop: 10, paddingBottom: 9, backgroundColor: tokens.white,
    borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: tokens.v2.stroke },
  action: { flex: 1 },
});
