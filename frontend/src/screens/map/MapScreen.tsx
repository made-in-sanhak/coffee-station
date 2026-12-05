import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Modal,
  PanResponder,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useResource } from '../../app/api';
import type { Cafe } from '../../app/domain';
import { native } from '../../app/native';
import {
  Button, Chip, Screen, V2Price, V2PriceBoard, V2PriceRow, V2Segment,
  tokens,
} from '../../app/ui';
import ExploreIcon from '../../components/map/ExploreIcon';
import KakaoMapView, { type KakaoPlace } from '../../components/map/KakaoMapView';
import { isParkMockToken } from '../../integration/parkSession';
import type { RootStackScreenProps } from '../../navigation/types';
import { useAuthStore } from '../../store/authStore';
import { usePersonalStore } from '../../store/personalStore';
import { useKakaoSettingsStore } from '../../store/kakaoSettingsStore';
import { env } from '../../utils/env';
import {
  cheapestMenu, distanceLabel, filterCafes, MENU_CHOICES, priceSummary,
  sizeLabel, temperatureLabel, type CafeSort,
} from './exploreLogic';
import { useExploreSession } from './exploreSession';

const SORTS: { value: CafeSort; label: string }[] = [
  { value: 'price', label: '가격순' },
  { value: 'distance', label: '거리순' },
];
const TEMPERATURES = [
  { label: '아이스', value: 'ICE' },
  { label: '핫', value: 'HOT' },
] as const;
const menuLabel = (value: string) => value.replace(/^아이스\s+/, '');
const registeredMapMenus = ['아메리카노', '카페라떼'];

export default function MapScreen({ navigation }: RootStackScreenProps<'Map'>) {
  const preferences = usePersonalStore(state => state.preferences);
  const onboarded = usePersonalStore(state => state.onboarded);
  const preferredMenu = preferences.menus[0] ?? '아이스 아메리카노';
  const preferredSize = onboarded ? preferences.sizes[0] ?? null : null;
  const preferredTemperature = preferences.temperatures[0] ?? 'ICE';
  const center = useExploreSession(state => state.center);
  const command = useExploreSession(state => state.command);
  const placeName = useExploreSession(state => state.placeName);
  const hasMapKey = useKakaoSettingsStore(state => !!state.settings.kakaoMapJsKey);
  const preview = useAuthStore(state => env.useMockApi && isParkMockToken(state.accessToken));
  const [menu, setMenu] = useState(preferredMenu);
  const [size, setSize] = useState<string | null>(preferredSize);
  const [temperature, setTemperature] = useState(preferredTemperature);
  const sizeOptions = useResource<string[]>('/api/cafes/options');
  const [driveThrough, setDriveThrough] = useState(false);
  const [openOnly, setOpenOnly] = useState(false);
  const [priceLimit, setPriceLimit] = useState(false);
  const [sort, setSort] = useState<CafeSort>('price');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [locationHelp, setLocationHelp] = useState(false);
  const [locating, setLocating] = useState(false);
  const [listening, setListening] = useState(false);
  const [chooser, setChooser] = useState<'menu' | 'sort' | 'conditions' | null>(null);
  const [menuFromConditions, setMenuFromConditions] = useState(false);
  const [sheetExpanded, setSheetExpanded] = useState(true);
  const sheetDrag = useMemo(() => PanResponder.create({
    onMoveShouldSetPanResponderCapture: (_, { dx, dy }) =>
      Math.abs(dy) > 8 && Math.abs(dy) > Math.abs(dx),
    onPanResponderRelease: (_, { dy }) => {
      if (Math.abs(dy) >= 24) setSheetExpanded(dy < 0);
    },
  }), []);

  const queryMenu = temperature === 'HOT' ? menuLabel(menu) : menu;
  // TODO(백엔드 협의) 지도 가격 검색에서 나머지 메뉴도 지원합니다.
  const availableMenu = preview || registeredMapMenus.includes(menuLabel(menu));
  const response = useResource<Cafe[]>('/api/cafes', {
    ...center,
    radius: 1000,
    menu: queryMenu,
    size: size ?? undefined,
    temperature,
    sort,
  }, availableMenu);
  const cafes = useMemo(() => availableMenu ? response.data ?? [] : [], [availableMenu, response.data]);
  useEffect(() => useExploreSession.getState().setCafes(cafes), [cafes]);
  useEffect(() => setMenu(preferredMenu), [preferredMenu]);
  useEffect(() => setSize(preferredSize), [preferredSize]);
  useEffect(() => setTemperature(preferredTemperature), [preferredTemperature]);

  const sizes = [...new Set([
    ...(sizeOptions.data ?? []),
    ...(size ? [size] : []),
    ...cafes.flatMap(cafe => (cafe.menus ?? []).map(item => item.size)),
  ])];
  const visible = useMemo(() => filterCafes(
    cafes.filter(cafe => cheapestMenu(cafe, menu, size, temperature) !== null),
    { menu, size, temperature, driveThrough, openOnly, maxPrice: priceLimit ? 3000 : null, sort },
  ), [cafes, menu, size, temperature, driveThrough, openOnly, priceLimit, sort]);
  const rows = useMemo(() => visible.flatMap(cafe => {
    const option = cheapestMenu(cafe, menu, size, temperature);
    return option ? [{ cafe, option }] : [];
  }), [visible, menu, size, temperature]);
  const sortedPrices = useMemo(
    () => rows.map(({ option }) => option.price).sort((a, b) => a - b),
    [rows],
  );
  // 사이즈를 고르지 않은 탐색에서는 실제 옵션을 매장별로 보여 주고 통계는 집계하지 않습니다.
  const summary = size === null ? undefined : priceSummary(sortedPrices);
  const minimum = size === null ? undefined : sortedPrices[0];
  const markers = useMemo(() => rows.map(({ cafe, option }) => ({
    id: cafe.id,
    latitude: cafe.latitude,
    longitude: cafe.longitude,
    title: cafe.brand ?? cafe.name,
    label: option.price.toLocaleString('ko-KR'),
    lowest: option.price === minimum,
  })), [rows, minimum]);

  const onCenterChange = useCallback((next: { latitude: number; longitude: number }) => {
    const current = useExploreSession.getState().center;
    if (Math.round(current.latitude * 1000) !== Math.round(next.latitude * 1000) ||
      Math.round(current.longitude * 1000) !== Math.round(next.longitude * 1000)) {
      useExploreSession.getState().updateCenter(next);
    }
  }, []);
  const onSearchResult = useCallback((place: KakaoPlace) => {
    useExploreSession.getState().updateCenter(place);
    useExploreSession.getState().setPlaceName(place.name);
    setSelectedId(null);
    setExpandedId(null);
    setMessage(null);
  }, []);
  const locate = async () => {
    if (locating) return;
    setLocating(true);
    setMessage(null);
    setLocationHelp(false);
    try {
      const location = await native.requestLocation();
      useExploreSession.getState().recenter(location, true);
      setExpandedId(null);
    } catch (reason) {
      const message = reason instanceof Error ? reason.message : '현재 위치를 확인하지 못했습니다.';
      const code = (reason as { code?: string } | null)?.code;
      setMessage(message);
      setLocationHelp(code === 'E_PERMISSION' || code === 'E_LOCATION_UNAVAILABLE' ||
        message.includes('위치 권한') || message === '이 기능은 최신 Android 앱에서 사용할 수 있습니다.');
    } finally {
      setLocating(false);
    }
  };
  const voiceSearch = async () => {
    if (listening) return;
    setListening(true);
    setMessage(null);
    try {
      const query = await native.recognizeSpeech();
      if (!query.trim()) throw new Error('음성에서 검색어를 확인하지 못했습니다. 다시 말하거나 글자로 검색해 주세요.');
      useExploreSession.getState().search(query);
    } catch (reason) {
      if ((reason as { code?: string })?.code !== 'E_CANCELLED') {
        setMessage(reason instanceof Error ? reason.message : '음성 검색을 시작하지 못했습니다. 글자로 검색해 주세요.');
      }
    } finally {
      setListening(false);
    }
  };

  const openCafe = (cafe: Cafe, orderMenuId?: string) =>
    navigation.navigate('CafeDetail', { cafeId: cafe.id, cafe, ...(orderMenuId ? { orderMenuId } : {}) });
  const openCompare = () => navigation.navigate('Compare', {
    menu: queryMenu, ...(size ? { size } : {}),
    ...(temperature === 'ICE' || temperature === 'HOT' ? { temperature } : {}),
  });
  const toggleCafe = (id: string) => {
    setExpandedId(previous => previous === id ? null : id);
    setSelectedId(id);
    setSheetExpanded(true);
  };
  const closeChooser = () => {
    setChooser(null);
    setMenuFromConditions(false);
  };
  const selectMenu = (value: string) => {
    setMenu(value);
    setExpandedId(null);
    setChooser(menuFromConditions ? 'conditions' : null);
    setMenuFromConditions(false);
  };
  const comparisonBasis = [menuLabel(menu), temperatureLabel(temperature), size ? sizeLabel(size) : '사이즈 선택 전'].join(' · ');
  const sortLabel = SORTS.find(item => item.value === sort)?.label ?? '가격순';
  const resetFilters = () => {
    setMenu(preferredMenu);
    setTemperature(preferredTemperature);
    setSize(preferredSize);
    setDriveThrough(false);
    setOpenOnly(false);
    setPriceLimit(false);
  };

  return (
    <Screen navigation={navigation} tab="map" header={false} scroll={false} contentStyle={styles.canvas}>
      <View style={styles.map} testID="original-map-screen">
        <KakaoMapView
          initialCenter={center} markers={markers} selectedId={selectedId}
          onMarkerPress={id => toggleCafe(String(id))}
          onMapPress={() => { setSelectedId(null); setExpandedId(null); }}
          onCenterChange={onCenterChange} command={command} browseNearby
          onSearchResult={onSearchResult} onSearchError={setMessage} onPlacesError={setMessage}
        />
        <View pointerEvents="box-none" style={styles.topControls}>
          <View style={styles.searchBar}>
            <Pressable
              testID="map-search" accessibilityRole="button" accessibilityLabel="카페 메뉴 지역 검색"
              onPress={() => navigation.navigate('PlaceSearch')} style={styles.searchField}
            >
              <ExploreIcon name={placeName ? 'comparePin' : 'search'} />
              <Text numberOfLines={1} style={[styles.searchText, !!placeName && styles.searchValue]}>
                {placeName || '카페·메뉴·지역 검색'}
              </Text>
            </Pressable>
            {placeName ? (
              <Pressable accessibilityRole="button" accessibilityLabel="검색어 지우고 내 위치로"
                hitSlop={10} onPress={locate}>
                <Text style={styles.clear}>×</Text>
              </Pressable>
            ) : (
              <Pressable accessibilityRole="button" accessibilityLabel={listening ? '음성 검색 중' : '음성으로 장소 검색'}
                disabled={listening} hitSlop={8} onPress={voiceSearch}>
                <ExploreIcon name="mic" />
              </Pressable>
            )}
            <Pressable accessibilityRole="button" accessibilityLabel="알림"
              hitSlop={8} onPress={() => navigation.navigate('Notification')}>
              <ExploreIcon name="bell" />
            </Pressable>
          </View>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.filters}>
            <Pressable testID="menu-filter-AMERICANO" accessibilityRole="button"
              onPress={() => setChooser('menu')} style={styles.menuChip}>
              <ExploreIcon name="coffeeRow" style={styles.menuIcon} />
              <Text style={styles.menuChipText}>{menuLabel(menu)}</Text>
              <ExploreIcon name="chevronDown" style={styles.menuIcon} />
            </Pressable>
            <V2Segment items={TEMPERATURES} value={temperature} onChange={setTemperature} dark />
            <Chip label={size ? sizeLabel(size) : '사이즈'} onPress={() => setChooser('conditions')} />
            <Chip label="조건" onPress={() => setChooser('conditions')} />
          </ScrollView>
        </View>

        <View pointerEvents="box-none" style={[styles.sheetDock, expandedId && styles.sheetDockExpanded]}>
          <View pointerEvents="box-none" style={styles.sheetControls}>
            {message && (
              <Pressable
                accessibilityRole={locationHelp ? 'button' : 'alert'}
                accessibilityLabel={locationHelp ? '현재 위치 권한 안내' : undefined}
                onPress={() => {
                  setMessage(null);
                  setLocationHelp(false);
                  if (locationHelp) navigation.navigate('LocationPermission');
                }}
                style={styles.message}>
                <Text style={styles.messageText}>{message}</Text>
                {locationHelp && <Text style={styles.sortText}>위치 권한 안내 ›</Text>}
              </Pressable>
            )}
            <Pressable testID="map-location" accessibilityRole="button" accessibilityLabel="내 위치로 지도 이동"
              accessibilityState={{ busy: locating, disabled: locating }} disabled={locating}
              onPress={locate} style={styles.locate}>
              {locating ? <ActivityIndicator size="small" color={tokens.green} /> : <ExploreIcon name="locate" />}
              {!!placeName && <Text style={styles.locateText}>내 위치로</Text>}
            </Pressable>
          </View>
          <View style={styles.bottomSheet}>
            <View style={styles.handleTarget} {...sheetDrag.panHandlers}>
              <Pressable testID="map-sheet-toggle" accessibilityRole="button"
                accessibilityLabel={sheetExpanded ? '주변 카페 목록 접기' : '주변 카페 목록 펼치기'}
                accessibilityState={{ expanded: sheetExpanded }}
                onPress={() => { setSheetExpanded(current => !current); setExpandedId(null); }}
                style={styles.handleButton}>
                <View style={styles.handle} />
              </Pressable>
            </View>
            <View style={styles.sheetHeading}>
              <Pressable testID="map-compare" accessibilityRole="button" accessibilityLabel="주변 메뉴 가격 비교"
                onPress={openCompare} style={styles.headingMain}>
                <Text numberOfLines={1} style={styles.sheetTitle}>
                  {placeName ? placeName + ' ' : ''}주변 카페 {visible.length}곳
                </Text>
                <Text numberOfLines={1} style={styles.sheetSubtitle}>{comparisonBasis}</Text>
              </Pressable>
              <Pressable accessibilityRole="button" accessibilityLabel="카페 정렬 방식 선택"
                onPress={() => setChooser('sort')} style={styles.sort}>
                <Text style={styles.sortText}>{sortLabel}</Text>
                <ExploreIcon name="chevronDown" />
              </Pressable>
            </View>
            {sheetExpanded && (
              <>
                {!placeName && summary && summary.count > 0 && <V2PriceBoard summary={summary} compact />}
                {(response.loading || response.error) && (
                  <Pressable accessibilityRole="button" accessibilityLabel="매장 가격 새로고침" onPress={response.reload}>
                    <Text style={styles.emptyText}>
                      {response.error ? '가격 정보를 불러오지 못했어요. 눌러서 다시 시도' : '매장 가격을 불러오고 있어요.'}
                    </Text>
                  </Pressable>
                )}
                <ScrollView style={styles.cafeList} nestedScrollEnabled keyboardShouldPersistTaps="handled">
                  {rows.map(({ cafe, option }) => {
                    const expanded = expandedId === cafe.id;
                    const rank = minimum != null && sort === 'price' ? sortedPrices.indexOf(option.price) + 1 : undefined;
                    const priceNote = option.isDemo ? '시연 가격 · 확인일 미확인'
                      : option.priceScope === 'BRAND' ? '브랜드 기준 가격'
                      : option.source === 'OWNER' ? '점주 확인' : undefined;
                    const meta = [
                      distanceLabel(cafe.distance),
                      cafe.tags?.some(tag => tag === '영업 중' || tag === 'OPEN') ? '영업 중' : '',
                      size === null ? sizeLabel(option.size) : '',
                    ].filter(Boolean).join(' · ');
                    return (
                      <React.Fragment key={cafe.id}>
                        <V2PriceRow name={cafe.name} meta={meta} badge={priceNote} price={option.price}
                          rank={rank} average={summary?.average} lowest={option.price === minimum}
                          expanded={expanded} testID={'cafe-' + cafe.id}
                          accessibilityLabel={cafe.name + (expanded ? ' 대표 메뉴 접기' : ' 대표 메뉴 보기')}
                          onPress={() => toggleCafe(cafe.id)} />
                        {expanded && (
                          <View style={styles.sampleMenus}>
                            <Text style={styles.sortText}>대표 메뉴</Text>
                            {[option, ...(cafe.menus ?? []).filter(item => item.id !== option.id && item.available !== false)]
                              .slice(0, 3).map(item => (
                                <View style={styles.sampleRow} key={item.id}>
                                  <Text numberOfLines={1} style={styles.sampleName}>
                                    {item.name} <Text style={styles.sheetSubtitle}>{sizeLabel(item.size)}</Text>
                                  </Text>
                                  <V2Price amount={item.price} size={20} />
                                </View>
                              ))}
                            <View style={styles.actions}>
                              <Button label="카페 보기" accessibilityLabel={cafe.name + ' 상세 보기'} variant="outline"
                                onPress={() => openCafe(cafe)} style={styles.action} />
                              <Button label="주문하기" onPress={() => openCafe(cafe, option.id)} style={styles.action} />
                            </View>
                          </View>
                        )}
                      </React.Fragment>
                    );
                  })}
                  {!rows.length && !response.loading && !response.error && (
                    <View style={styles.empty}>
                      <Text style={styles.emptyText}>
                        {!availableMenu ? '이 메뉴의 지도 가격 조회는 준비 중이에요.'
                          : !hasMapKey ? '설정에서 지도 JavaScript 키를 입력해 주세요.'
                          : driveThrough || openOnly || priceLimit ? '선택한 조건이 확인된 카페가 없습니다.'
                          : '선택한 메뉴·온도·사이즈에 등록된 매장 가격이 없습니다.'}
                      </Text>
                      {!hasMapKey && <Button label="지도 설정" variant="outline" onPress={() => navigation.navigate('Settings')} />}
                      <Button label="메뉴 가격 비교하기" variant="quiet" onPress={openCompare} />
                    </View>
                  )}
                </ScrollView>
              </>
            )}
          </View>
        </View>
      </View>
      <Modal visible={chooser !== null} transparent animationType="slide" onRequestClose={closeChooser}>
        <Pressable style={styles.scrim} accessibilityLabel="선택 창 닫기" onPress={closeChooser} />
        <View style={styles.choiceSheet} accessibilityViewIsModal>
          <View style={styles.choiceHeader}>
            <Text style={styles.choiceTitle}>{chooser === 'conditions' ? '비교 조건' : chooser === 'menu' ? '지도에 표시할 메뉴' : '카페 정렬'}</Text>
            {chooser === 'conditions' && (
              <Pressable accessibilityRole="button" onPress={resetFilters}><Text style={styles.sortText}>초기화</Text></Pressable>
            )}
          </View>
          {chooser === 'conditions' ? (
            <>
              <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.conditionBody}>
                <Text style={styles.sortText}>메뉴</Text>
                <View style={styles.chipWrap}>
                  {[...new Set([...MENU_CHOICES.slice(0, 4), menu])].map(label => (
                    <Chip key={label} label={menuLabel(label)} selected={menu === label}
                      onPress={() => { setMenu(label); setExpandedId(null); }} />
                  ))}
                  <Chip label="다른 메뉴" onPress={() => { setMenuFromConditions(true); setChooser('menu'); }} />
                </View>
                <Text style={styles.sortText}>온도</Text>
                <V2Segment items={TEMPERATURES} value={temperature} onChange={setTemperature} />
                <Text style={styles.sortText}>사이즈</Text>
                {sizes.length ? (
                  <V2Segment items={sizes.map(value => ({ value, label: sizeLabel(value) }))} value={size} onChange={setSize} />
                ) : <Text style={styles.sheetSubtitle}>등록된 사이즈를 불러오고 있어요.</Text>}
                <View style={styles.choiceHeader}>
                  <Text style={styles.sortText}>추가 조건</Text>
                  <Text style={styles.sheetSubtitle}>여러 개 고를 수 있어요</Text>
                </View>
                <View style={styles.chipWrap}>
                  <Chip label="드라이브스루" selected={driveThrough} onPress={() => setDriveThrough(value => !value)} />
                  <Chip label="영업 중" selected={openOnly} onPress={() => setOpenOnly(value => !value)} />
                  <Chip label="3천원 이하" selected={priceLimit} onPress={() => setPriceLimit(value => !value)} />
                </View>
              </ScrollView>
              <Button label={response.loading ? '카페 찾는 중' : '카페 ' + visible.length + '곳 보기'} onPress={closeChooser} />
            </>
          ) : (
            <ScrollView keyboardShouldPersistTaps="handled">
              {chooser === 'menu' ? [...new Set([...MENU_CHOICES, menu])].map(label => (
                <Pressable key={label} accessibilityRole="button" accessibilityState={{ selected: menu === label }}
                  onPress={() => selectMenu(label)} style={styles.choiceRow}>
                  <Text style={[styles.sortText, menu === label && styles.selectedChoice]}>{menuLabel(label)}</Text>
                </Pressable>
              )) : SORTS.map(item => (
                <Pressable key={item.value} accessibilityRole="button" accessibilityState={{ selected: sort === item.value }}
                  onPress={() => { setSort(item.value); closeChooser(); }} style={styles.choiceRow}>
                  <Text style={[styles.sortText, sort === item.value && styles.selectedChoice]}>{item.label}</Text>
                </Pressable>
              ))}
            </ScrollView>
          )}
        </View>
      </Modal>
    </Screen>
  );
}

const styles = StyleSheet.create({
  canvas: { padding: 0, gap: 0 },
  map: { flex: 1, overflow: 'hidden', backgroundColor: tokens.v2.map },
  topControls: { position: 'absolute', top: 8, left: 0, right: 0, gap: 10 },
  searchBar: {
    height: 54, marginHorizontal: 16, paddingHorizontal: 16, borderRadius: 16,
    flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: tokens.white,
    elevation: 4, shadowColor: tokens.ink, shadowOffset: { width: 0, height: 4 }, shadowOpacity: 0.12, shadowRadius: 12,
  },
  searchField: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 10 },
  searchText: { flex: 1, fontFamily: tokens.font, fontSize: 16, color: tokens.v2.faint },
  searchValue: { color: tokens.ink, fontWeight: '700' },
  clear: { fontFamily: tokens.font, fontSize: 24, color: tokens.v2.label },
  filters: { gap: 8, paddingHorizontal: 16, alignItems: 'center' },
  menuChip: {
    minHeight: 38, paddingHorizontal: 12, borderRadius: 999, backgroundColor: tokens.ink,
    alignItems: 'center', flexDirection: 'row', gap: 6,
  },
  menuChipText: { fontFamily: tokens.font, fontSize: 15, fontWeight: '600', color: tokens.white },
  menuIcon: { tintColor: tokens.white },
  sheetDock: { position: 'absolute', bottom: 0, left: 0, right: 0, maxHeight: '55%' },
  sheetDockExpanded: { maxHeight: '68%' },
  sheetControls: { flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'flex-end', gap: 8, marginHorizontal: 16, marginBottom: 2 },
  locate: {
    minHeight: 44, minWidth: 46, paddingHorizontal: 12, borderRadius: 24,
    backgroundColor: tokens.white, alignItems: 'center', justifyContent: 'center', flexDirection: 'row', gap: 4, elevation: 4,
  },
  locateText: { fontFamily: tokens.font, fontWeight: '700', fontSize: 14, color: tokens.ink },
  message: { flex: 1, backgroundColor: tokens.white, padding: 12, borderRadius: 12, elevation: 4 },
  messageText: { fontFamily: tokens.font, color: tokens.sale, fontSize: 12, lineHeight: 18 },
  bottomSheet: {
    flexShrink: 1, paddingBottom: 4, paddingHorizontal: 20, gap: 8, backgroundColor: tokens.white,
    borderTopLeftRadius: 24, borderTopRightRadius: 24, elevation: 5,
  },
  handleTarget: { alignSelf: 'center', width: 88 },
  handleButton: { minHeight: 25, alignItems: 'center', justifyContent: 'center' },
  handle: { width: 40, height: 5, borderRadius: 3, backgroundColor: tokens.v2.stroke },
  sheetHeading: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8, marginBottom: 3 },
  headingMain: { flex: 1, gap: 1 },
  sheetTitle: { fontFamily: tokens.font, fontSize: 18, fontWeight: '800', color: tokens.ink },
  sheetSubtitle: { fontFamily: tokens.font, fontSize: 13, color: tokens.v2.muted },
  sort: { flexDirection: 'row', alignItems: 'center', gap: 3 },
  sortText: { fontFamily: tokens.font, fontSize: 14, fontWeight: '700', color: tokens.v2.label },
  cafeList: { flexGrow: 0, flexShrink: 1 },
  sampleMenus: { paddingVertical: 10, gap: 6 },
  sampleRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 6 },
  sampleName: { flex: 1, fontFamily: tokens.font, color: tokens.ink, fontWeight: '600', fontSize: 15 },
  actions: { flexDirection: 'row', gap: 8, marginTop: 8 },
  action: { flex: 1, minHeight: 46 },
  empty: { paddingVertical: 12, gap: 4, alignItems: 'center' },
  emptyText: { fontFamily: tokens.font, fontSize: 13, lineHeight: 20, textAlign: 'center', color: tokens.v2.muted },
  scrim: { flex: 1, backgroundColor: tokens.scrim },
  choiceSheet: {
    backgroundColor: tokens.white, padding: 20, paddingBottom: 30, gap: 12,
    borderTopLeftRadius: 24, borderTopRightRadius: 24, maxHeight: '78%',
  },
  choiceHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 6 },
  choiceTitle: { fontFamily: tokens.font, fontSize: 22, fontWeight: '800', color: tokens.ink },
  conditionBody: { gap: 12, paddingVertical: 6 },
  chipWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  choiceRow: { paddingVertical: 14, borderBottomWidth: 1, borderBottomColor: tokens.v2.stroke },
  selectedChoice: { color: tokens.green },
});
