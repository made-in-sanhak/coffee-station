import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useIsFocused } from '@react-navigation/native';
import {
  ActivityIndicator,
  Modal,
  Animated,
  Pressable as NativePressable,
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import { useDelayedBusy } from '../../components/common/useDelayedBusy';
import { Pressable, useReducedMotion } from '../../components/common/Pressable';
import {
  Bell, Car, Check, ChevronDown, ChevronLeft, CupSoda, LocateFixed, Mic, RefreshCw, Search,
  SlidersHorizontal, X, type LucideIcon,
} from 'lucide-react-native';
import { useResource } from '../../app/api';
import type { Cafe, Coordinate, Menu } from '../../app/domain';
import { native } from '../../app/native';
import { Button, Screen, SheetBottomInset, tokens } from '../../app/ui';
import {
  ChoiceSegment, PriceText, RankedPriceRow, StatsBoard, fonts,
} from '../../components/map/ExploreParts';
import KakaoMapView, { type KakaoPlace } from '../../components/map/KakaoMapView';
import { storeBrand } from '../../components/map/storeBrand';
import type { RootStackScreenProps } from '../../navigation/types';
import { usePersonalStore } from '../../store/personalStore';
import { sizeChoiceLabel, sizeChoices, sizeChoiceValue, sizeGroupMembers } from '../../utils/sizeGroups';
import {
  cheapestMenu, directoryPrices, distanceLabel, filterCafes, isDemoSource, MAP_MENUS, mapMenuChoices, optionName, priceSummary,
  sizeLabel, temperatureLabel, walkLabel, type CafeSort,
} from './exploreLogic';
import { CoffeeLoading } from '../../components/common/CoffeeLoading';
import { useMapSheet } from './useMapSheet';
import { DEFAULT_MAP_CENTER, useExploreSession } from './exploreSession';

const SORTS: { value: CafeSort; label: string }[] = [
  { value: 'price', label: '가격순' },
  { value: 'distance', label: '거리순' },
];
// 펼친 줄의 대표 메뉴: 고른 옵션 다음에 이름이 다른 메뉴를 먼저(같은 온도 우선) 보여 줍니다(02-D).
function sampleMenus(cafe: Cafe, option: Menu) {
  const others = (cafe.menus ?? []).filter(item => item.id !== option.id && item.available !== false)
    .sort((left, right) => Number(left.temperature !== option.temperature) - Number(right.temperature !== option.temperature));
  const distinct = others.filter((item, index) =>
    item.name !== option.name && others.findIndex(other => other.name === item.name) === index);
  return [option, ...distinct, ...others.filter(item => !distinct.includes(item))].slice(0, 3);
}

// 지도 위 칩(흰 바탕·그림자). dark 는 메뉴 칩입니다.
function MapChip({ label, accessibilityLabel, icon: Icon, chevron, dark, onPress, testID, compact }: {
  compact: boolean;
  label: string;
  accessibilityLabel: string;
  icon?: LucideIcon;
  chevron?: boolean;
  dark?: boolean;
  onPress: () => void;
  testID?: string;
}) {
  const color = dark ? tokens.white : tokens.v2.label;
  return (
    <Pressable testID={testID} accessibilityRole="button" accessibilityLabel={accessibilityLabel}
      onPress={onPress} style={[styles.mapChip, compact && styles.compactChip, dark && styles.mapChipDark]}>
      {Icon ? <Icon size={16} color={color} strokeWidth={2} /> : null}
      <Text numberOfLines={1} style={[fonts.p600, styles.mapChipText, { color }]}>{label}</Text>
      {chevron ? <ChevronDown size={16} color={color} strokeWidth={2} /> : null}
    </Pressable>
  );
}

// 조건 시트의 칩. ink 는 하나만 고르는 메뉴, check 는 여러 개 고르는 추가 조건입니다.
function FilterChip({ label, selected = false, tone = 'ink', icon: Icon, onPress, disabled = false }: {
  label: string;
  selected?: boolean;
  tone?: 'ink' | 'check';
  icon?: LucideIcon;
  onPress?: () => void;
  disabled?: boolean;
}) {
  const checked = selected && tone === 'check';
  const color = selected ? (tone === 'ink' ? tokens.white : tokens.green) : tokens.v2.label;
  const ChipIcon = checked ? Check : Icon;
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ selected, disabled }}
      disabled={disabled} onPress={disabled ? undefined : onPress}
      style={[styles.filterChip, selected && (tone === 'ink' ? styles.filterChipInk : styles.filterChipCheck), disabled && styles.filterDisabled]}>
      {ChipIcon ? <ChipIcon size={16} color={color} strokeWidth={2} /> : null}
      <Text style={[fonts.p600, styles.filterChipText, { color }]}>{label}</Text>
    </Pressable>
  );
}

export default function MapScreen({ navigation }: RootStackScreenProps<'Map'>) {
  const focused = useIsFocused();
  const { width, fontScale } = useWindowDimensions();
  const compact = width < 360 || fontScale > 1.1;
  const preferences = usePersonalStore(state => state.preferences);
  const onboarded = usePersonalStore(state => state.onboarded);
  const favorites = useMemo(() => mapMenuChoices(preferences.menus), [preferences.menus]);
  const preferredMenu = favorites[0] ?? MAP_MENUS[0];
  const menuChoices = [...favorites, ...MAP_MENUS.filter(value => !favorites.includes(value))];
  const preferredSize = onboarded ? preferences.sizes[0] ?? null : null;
  // 지도에서는 온도를 고르지 않지만 서버에는 비교 기준이 필요합니다.
  const temperature = preferences.temperatures[0] === 'HOT' ? 'HOT' : 'ICE';
  const center = useExploreSession(state => state.center);
  const command = useExploreSession(state => state.command);
  const placeName = useExploreSession(state => state.placeName);
  const pin = useExploreSession(state => state.pin);
  const searchLabel = command?.type === 'search' ? command.query : pin?.name ?? placeName;
  const [menu, setMenu] = useState(preferredMenu);
  const [size, setSize] = useState<string | null>(preferredSize);
  const [driveThrough, setDriveThrough] = useState(false);
  const [openOnly, setOpenOnly] = useState(false);
  const [priceLimit, setPriceLimit] = useState(false);
  const [sort, setSort] = useState<CafeSort>('price');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const filterBar = useRef<React.ElementRef<typeof ScrollView>>(null);
  const cafeList = useRef<React.ElementRef<typeof ScrollView>>(null);
  const scrollTarget = useRef<string | null>(null);
  const reducedMotion = useReducedMotion();
  const initialLocation = useRef(true);
  const [message, setMessage] = useState<string | null>(null);
  const [locationHelp, setLocationHelp] = useState(false);
  const [locating, setLocating] = useState(false);
  const showLocating = useDelayedBusy(locating);
  const [listening, setListening] = useState(false);
  const [chooser, setChooser] = useState<'menu' | 'sort' | 'conditions' | 'size' | null>(null);
  const [mapHeight, setMapHeight] = useState(0);
  const [lastArea, setLastArea] = useState<{
    target: Coordinate; menu: string; temperature: string; size: string | null; cafes: Cafe[];
  } | null>(null);
  const [controlsBottom, setControlsBottom] = useState(0);
  const sheet = useMapSheet(mapHeight, controlsBottom);
  const sheetExpanded = sheet.expanded;

  // 구버전의 /options 응답은 사이즈 배열이다. 서버가 추가 메뉴와 DT 태그 지원을
  // 알리기 전까지는 같은 반경의 매장 목록 한 번으로 해당 옵션을 비교한다.
  const area = { latitude: center.latitude, longitude: center.longitude, radius: 1000 };
  const sizeOptions = useResource<string[] | { sizes: string[]; menus: string[] }>(
    '/api/cafes/options', { includeMenus: true }, true, 60000,
  );
  const options = sizeOptions.data;
  const sizesFromServer = Array.isArray(options) ? options : options?.sizes;
  const extended = !sizeOptions.error && !Array.isArray(options) && Array.isArray(options?.menus)
    && options.menus.includes(menu);
  const basic = menu === '아메리카노' || menu === '카페라떼';
  const needsDirectory = !extended && (!basic || driveThrough || openOnly);
  const waitingForOptions = needsDirectory && sizeOptions.loading;
  const directory = useResource<Cafe[]>('/api/cafes', area,
    !sizeOptions.loading && (needsDirectory || (!extended && chooser === 'conditions')), 30000);
  const prices = useResource<Cafe[]>('/api/cafes', {
    ...area, menu, temperature, sort: 'price',
  }, !needsDirectory);
  const active = needsDirectory ? directory : prices;
  const response = waitingForOptions ? { ...active, loading: true, error: null } : active;
  // 정상 응답이 빈 배열인 경우에만 0곳으로 안내한다. 실패한 조회의 이전 가격은 지도에도 남기지 않는다.
  const pricesReady = !response.loading && !response.error && Array.isArray(response.data);
  const changeConditions = response.errorStatus === 422;
  // 손으로 이동한 경우에만 직전 영역을 구분해 둔다. 새 검색·조건 변경·실패에는 이전 가격을 쓰지 않는다.
  const previous = response.loading && !response.error && !command && lastArea &&
    lastArea.target.latitude === center.latitude && lastArea.target.longitude === center.longitude &&
    lastArea.menu === menu && lastArea.temperature === temperature && lastArea.size === size
    ? lastArea.cafes : null;
  const cafes = useMemo(() => {
    if (!pricesReady || !response.data) return previous ?? [];
    return needsDirectory ? directoryPrices(response.data, menu, temperature) : response.data;
  }, [pricesReady, response.data, previous, needsDirectory, menu, temperature]);
  useEffect(() => {
    if (!response.loading || response.error || command) setLastArea(null);
  }, [response.loading, response.error, command]);
  const facilitySource = extended ? prices : directory;
  const facilities = !facilitySource.error && Array.isArray(facilitySource.data) ? facilitySource.data : [];
  const hasDriveThrough = facilities.some(cafe => cafe.tags?.some(tag => tag === 'DT' || tag === '드라이브스루'));
  const hasOpeningHours = facilities.some(cafe => cafe.tags?.some(tag => tag === 'OPEN' || tag === '영업 중'));
  useEffect(() => useExploreSession.getState().setCafes(pricesReady ? cafes : []), [cafes, pricesReady]);
  useEffect(() => setMenu(preferredMenu), [preferredMenu]);
  useEffect(() => {
    filterBar.current?.scrollTo({ x: 0, animated: !reducedMotion });
  }, [menu, reducedMotion]);
  useEffect(() => setSize(preferredSize), [preferredSize]);

  const sizes = useMemo(() => [...new Set([
    ...(basic && !needsDirectory && Array.isArray(sizesFromServer) ? sizesFromServer : []),
    ...(size ? [size] : []),
    ...cafes.flatMap(cafe => (cafe.menus ?? []).map(item => item.size)),
  ])], [sizesFromServer, size, cafes, basic, needsDirectory]);
  const sizeMembers = useMemo(() => size === null ? null : sizeGroupMembers(size, sizes), [size, sizes]);
  const visible = useMemo(() => filterCafes(
    cafes.filter(cafe => cheapestMenu(cafe, menu, sizeMembers, temperature) !== null),
    { menu, size: sizeMembers, temperature, driveThrough, openOnly, maxPrice: priceLimit ? 3000 : null, sort },
  ), [cafes, menu, sizeMembers, temperature, driveThrough, openOnly, priceLimit, sort]);
  const rows = useMemo(() => visible.flatMap(cafe => {
    const option = cheapestMenu(cafe, menu, sizeMembers, temperature);
    return option ? [{ cafe, option }] : [];
  }), [visible, menu, sizeMembers, temperature]);
  // 정렬은 목록만 바꾼다. 같은 핀을 지웠다 다시 그리지 않는다.
  const sortedPrices = useMemo(
    () => rows.map(({ option }) => option.price).sort((a, b) => a - b),
    [rows],
  );
  // 사이즈를 고르지 않은 탐색에서는 실제 옵션을 매장별로 보여 주고 통계는 집계하지 않습니다.
  const summary = size === null ? undefined : priceSummary(sortedPrices);
  const minimum = size === null ? undefined : sortedPrices[0];
  const markers = useMemo(() => rows.map(({ cafe, option }) => {
    const brand = storeBrand(cafe.brand ?? cafe.name);
    return {
      id: cafe.id,
      latitude: cafe.latitude,
      longitude: cafe.longitude,
      title: cafe.brand ?? cafe.name,
      initial: brand.letter,
      color: brand.color,
      label: option.price.toLocaleString('ko-KR'),
      lowest: option.price === minimum,
    };
  }).sort((a, b) => a.id.localeCompare(b.id)), [rows, minimum]);

  useEffect(() => {
    // 이미 허용한 위치만 사용한다. 권한 요청은 내 위치 버튼에서만 하고, 늦은 GPS가 탐색을 덮지 않게 한다.
    const initial = useExploreSession.getState();
    if (!focused || !initialLocation.current || initial.center !== DEFAULT_MAP_CENTER || initial.command || initial.pin) return;
    let cancelled = false;
    async function centerOnDevice() {
      try {
        const location = await native.getLocation();
        const current = useExploreSession.getState();
        if (!cancelled && initialLocation.current && current.center === initial.center && !current.command && !current.pin)
          current.recenter(location, true);
      } catch {
        // 위치를 얻지 못해도 기본 영역, 지역 검색과 수동 위치 버튼을 그대로 쓸 수 있다.
      } finally {
        if (!cancelled) initialLocation.current = false;
      }
    }
    centerOnDevice();
    return () => { cancelled = true; };
  }, [focused]);

  const onCenterChange = useCallback((next: Coordinate) => {
    const { center: current, command: pending } = useExploreSession.getState();
    // 검색 중에는 이전 지도의 idle 이벤트로 새 목적지를 덮지 않는다.
    if (pending?.type === 'search') return;
    if (Math.round(current.latitude * 1000) !== Math.round(next.latitude * 1000) ||
      Math.round(current.longitude * 1000) !== Math.round(next.longitude * 1000)) {
      if (pricesReady || previous) setLastArea({ target: next, menu, temperature, size, cafes });
      useExploreSession.getState().updateCenter(next);
    }
  }, [cafes, menu, previous, pricesReady, size, temperature]);
  const onSearchResult = useCallback((place: KakaoPlace, commandId: number) => {
    if (!useExploreSession.getState().finishSearch(commandId, place)) return;
    setLocationHelp(false);
    setSelectedId(null);
    setExpandedId(null);
    setMessage(null);
  }, []);
  const onSearchError = useCallback((text: string, commandId: number) => {
    if (!useExploreSession.getState().finishSearch(commandId)) return;
    setLocationHelp(false);
    setMessage(text);
  }, []);
  const locate = async () => {
    if (locating) return;
    initialLocation.current = false;
    const target = useExploreSession.getState();
    setLocating(true);
    setMessage(null);
    setLocationHelp(false);
    try {
      const location = await native.requestLocation();
      const current = useExploreSession.getState();
      if (current.center !== target.center || current.command !== target.command || navigation.isFocused?.() === false) return;
      current.recenter(location, true);
      setSelectedId(null);
      setExpandedId(null);
    } catch (reason) {
      const text = reason instanceof Error ? reason.message : '현재 위치를 확인하지 못했습니다.';
      const code = (reason as { code?: string } | null)?.code;
      setMessage(text);
      setLocationHelp(code === 'E_PERMISSION' || code === 'E_LOCATION_UNAVAILABLE' ||
        text.includes('위치 권한') || text === '이 기능은 최신 Android 앱에서 사용할 수 있습니다.');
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
    menu, ...(size ? { size } : {}),
    temperature,
  });
  const toggleCafe = (id: string) => {
    initialLocation.current = false;
    scrollTarget.current = expandedId === id ? null : id;
    setExpandedId(current => current === id ? null : id);
    setSelectedId(id);
    if (!sheetExpanded) sheet.settle(1);
  };
  const closeChooser = () => setChooser(null);
  const selectMenu = (value: typeof MAP_MENUS[number]) => {
    setMenu(value);
    setExpandedId(null);
    setSelectedId(null);
    if (chooser === 'menu') closeChooser();
  };
  const sizeText = size ? sizeChoiceLabel(size) : '전체 사이즈';
  const comparisonBasis = [menu, temperatureLabel(temperature), sizeText].join(' · ');
  const inlineHeading = !placeName && !compact;
  const sizeSource = !basic || needsDirectory ? response : sizeOptions;
  const showSizeLoading = useDelayedBusy(sizeSource.loading);
  const sizeNotice = sizeSource.error ? (
    <Pressable accessibilityRole="button" accessibilityLabel="사이즈 다시 불러오기" onPress={sizeSource.reload} style={styles.sizeRetry}>
      <Text style={[fonts.p400, styles.sheetSubtitle]}>사이즈 목록을 불러오지 못했어요.</Text>
      <Text style={[fonts.p700, styles.retryText]}>다시 불러오기</Text>
    </Pressable>
  ) : !sizes.length && (!sizeSource.loading || showSizeLoading) ? (
    <Text style={[fonts.p400, styles.sheetSubtitle]}>
      {sizeSource.loading ? '등록된 사이즈를 불러오고 있어요.' : '등록된 사이즈가 없어요.'}
    </Text>
  ) : null;
  const filterAction = response.loading ? '카페 찾는 중'
    : changeConditions ? '조건 선택 닫기'
    : response.error ? '가격 다시 불러오기'
    : '카페 ' + visible.length + '곳 보기';
  const sortLabel = SORTS.find(item => item.value === sort)?.label ?? '가격순';
  const resetFilters = () => {
    setMenu(preferredMenu);
    setExpandedId(null);
    setSelectedId(null);
    setSize(preferredSize);
    setDriveThrough(false);
    setOpenOnly(false);
    setPriceLimit(false);
  };

  return (
    <Screen navigation={navigation} tab="map" header={false} scroll={false} contentStyle={styles.canvas}>
      <View style={styles.map} testID="original-map-screen"
        onTouchStart={() => { initialLocation.current = false; }}
        onLayout={event => setMapHeight(event.nativeEvent.layout.height)}>
        {/* 첫 화면의 검색창과 목록을 먼저 배치한 뒤 비용이 큰 WebView를 시작한다. */}
        <KakaoMapView
          noticeInsets={{ top: controlsBottom, bottom: sheet.dockHeight }}
          showListHint={sheetExpanded && rows.length > 0}
          initialCenter={center} focused={focused && mapHeight > 0} markers={markers} selectedId={selectedId}
          onMarkerPress={id => { if (!previous) toggleCafe(String(id)); }}
          onMapPress={() => { setSelectedId(null); setExpandedId(null); }}
          onCenterChange={onCenterChange} command={command} pin={pin}
          onSearchResult={onSearchResult} onSearchError={onSearchError}
        />
        <View testID="map-top-controls" pointerEvents="box-none" style={styles.topControls}
          onLayout={({ nativeEvent: { layout } }) => setControlsBottom(layout.y + layout.height)}>
          <View style={styles.searchBar}>
            <Pressable
              testID="map-search" accessibilityRole="button" accessibilityLabel="카페 메뉴 지역 검색"
              onPress={() => navigation.navigate('PlaceSearch')} style={styles.searchField}
            >
              {searchLabel
                ? <ChevronLeft size={24} color={tokens.ink} strokeWidth={2} />
                : <Search size={20} color={tokens.ink} strokeWidth={2} />}
              <Text numberOfLines={1} style={[styles.searchText, searchLabel ? [fonts.p700, styles.searchValue] : fonts.p500]}>
                {searchLabel || '카페·메뉴·지역 검색'}
              </Text>
            </Pressable>
            {searchLabel ? (
              <Pressable accessibilityRole="button" accessibilityLabel="검색어 지우고 내 위치로"
                hitSlop={10} onPress={locate} style={styles.clear}>
                <X size={16} color={tokens.v2.label} strokeWidth={2} />
              </Pressable>
            ) : (
              <>
                <Pressable accessibilityRole="button" accessibilityLabel={listening ? '음성 검색 중' : '음성으로 장소 검색'}
                  disabled={listening} hitSlop={8} onPress={voiceSearch}>
                  <Mic size={20} color={tokens.v2.label} strokeWidth={2} />
                </Pressable>
                <Pressable accessibilityRole="button" accessibilityLabel="알림"
                  hitSlop={8} onPress={() => navigation.navigate('Notification')}>
                  <Bell size={20} color={tokens.v2.label} strokeWidth={2} />
                </Pressable>
              </>
            )}
          </View>
          <ScrollView ref={filterBar} horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.filters}>
            <MapChip compact={compact} testID="menu-filter-AMERICANO" dark icon={CupSoda} chevron label={menu}
              accessibilityLabel={'지도 메뉴 ' + menu} onPress={() => setChooser('menu')} />
            <MapChip compact={compact} chevron label={size ? sizeChoiceLabel(size) : '사이즈'}
              accessibilityLabel={'사이즈 ' + (size ? sizeChoiceLabel(size) : '선택')} onPress={() => setChooser('size')} />
            <MapChip compact={compact} icon={SlidersHorizontal} label="조건" accessibilityLabel="조건" onPress={() => setChooser('conditions')} />
            {favorites.filter(label => label !== menu).map(label => (
              <MapChip key={label} compact={compact} label={label} accessibilityLabel={'선호 메뉴 ' + label}
                onPress={() => selectMenu(label)} />
            ))}
          </ScrollView>
        </View>

        <Animated.View testID="map-list-dock" pointerEvents="box-none"
          style={[styles.sheetDock, { height: sheet.height }]} onLayout={sheet.onDockLayout}>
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
                <Text style={[fonts.p400, styles.messageText]}>{message}</Text>
                {locationHelp && <Text style={[fonts.p700, styles.sortText]}>위치 권한 안내 ›</Text>}
              </Pressable>
            )}
            <Pressable testID="map-location" accessibilityRole="button" accessibilityLabel="내 위치로 지도 이동"
              accessibilityState={{ busy: locating, disabled: locating }} disabled={locating}
              onPress={locate} style={placeName ? styles.locatePill : styles.locate}>
              {showLocating
                ? <ActivityIndicator size="small" color={tokens.green} />
                : <LocateFixed size={placeName ? 16 : 20} color={tokens.ink} strokeWidth={2} />}
              {!!placeName && <Text style={[fonts.p700, styles.locateText]}>내 위치로</Text>}
            </Pressable>
          </View>
          <View style={styles.bottomSheet}>
            <View testID="map-sheet-grip" {...sheet.panHandlers} onLayout={sheet.onHeadingLayout}>
              <Pressable testID="map-sheet-toggle" accessibilityRole="button"
                accessibilityLabel={sheetExpanded ? '주변 카페 목록 접기' : '주변 카페 목록 펼치기'}
                accessibilityState={{ expanded: sheetExpanded }}
                accessibilityHint="위아래로 끌어 목록 높이를 조절할 수 있어요."
                accessibilityActions={[{ name: 'increment', label: '목록 늘리기' }, { name: 'decrement', label: '목록 줄이기' }]}
                onAccessibilityAction={({ nativeEvent: { actionName } }) => {
                  if (actionName === 'increment') sheet.settle(sheet.step === 0 ? 1 : 2);
                  if (actionName === 'decrement') sheet.settle(sheet.step === 2 ? 1 : 0);
                }}
                onPress={() => { sheet.settle(sheetExpanded ? 0 : 1); setExpandedId(null); }}
                style={styles.handleButton}>
                <View style={styles.handle} />
              </Pressable>
              <View style={styles.sheetHeading}>
                <Pressable testID="map-compare" accessibilityRole="button" accessibilityLabel="주변 메뉴 가격 비교"
                  disabled={!!previous} accessibilityState={{ busy: !!previous, disabled: !!previous }}
                  onPress={openCompare} style={[styles.headingMain, inlineHeading && styles.headingInline]}>
                  <Text numberOfLines={1} style={[fonts.p800, styles.sheetTitle]}>
                    {placeName ? placeName + ' ' : ''}주변 카페{pricesReady || previous ? ' ' + visible.length + '곳' : ''}
                  </Text>
                  <Text numberOfLines={1} style={[fonts.p400, styles.sheetSubtitle, inlineHeading && styles.inlineSubtitle]}>
                    {previous ? '이전 영역 · 새 위치 확인 중' : placeName && size ? comparisonBasis + ' 기준' : comparisonBasis}
                  </Text>
                </Pressable>
                <Pressable accessibilityRole="button" accessibilityLabel="카페 정렬 방식 선택"
                  onPress={() => setChooser('sort')} style={styles.sort}>
                  <Text style={[fonts.p700, styles.sortText]}>{sortLabel}</Text>
                  <ChevronDown size={16} color={tokens.v2.label} strokeWidth={2} />
                </Pressable>
              </View>
            </View>
            {sheet.showContent && (
              <>
                {!placeName && summary && summary.count > 0 && (
                  <View style={styles.board}><StatsBoard summary={summary} variant="map" /></View>
                )}
                {response.error ? (
                  <Pressable accessibilityRole="button"
                    accessibilityLabel={changeConditions ? '지도 조회 조건 변경' : '매장 가격 새로고침'}
                    onPress={changeConditions ? () => setChooser('conditions') : response.reload} style={styles.priceRetry}>
                    <Text accessibilityLiveRegion="polite" style={[fonts.p400, styles.emptyText]}>
                      {changeConditions ? '이 조건으로는 가격을 조회할 수 없어요.' : '매장 가격을 불러오지 못했어요.'}
                    </Text>
                    <Text style={[fonts.p700, styles.retryText]}>{changeConditions ? '조건 변경' : '다시 불러오기'}</Text>
                  </Pressable>
                ) : response.loading && !previous ? (
                  <CoffeeLoading label="매장 가격을 불러오고 있어요." />
                ) : null}
                <ScrollView ref={cafeList} style={styles.cafeList} contentContainerStyle={styles.cafeListContent}
                  pointerEvents={previous ? 'none' : 'auto'} accessibilityState={{ busy: !!previous }}
                  importantForAccessibility={previous ? 'no-hide-descendants' : 'auto'}
                  nestedScrollEnabled keyboardShouldPersistTaps="handled">
                  {rows.map(({ cafe, option }, index) => {
                    const expanded = expandedId === cafe.id;
                    const lowest = option.price === minimum;
                    const rank = minimum != null && sort === 'price' ? sortedPrices.indexOf(option.price) + 1 : undefined;
                    const demo = !!option.isDemo || isDemoSource(option.source);
                    const owner = option.source === 'OWNER' && !demo && option.priceScope !== 'BRAND';
                    // 시연 가격 안내는 매장 상세의 가격 출처에만 둡니다. 목록 줄은 시연 가격을 확인된 가격처럼 꾸미지도 않습니다.
                    const note = !demo && option.priceScope === 'BRAND' ? '브랜드 기준 가격' : undefined;
                    const meta = [
                      distanceLabel(cafe.distance),
                      walkLabel(cafe.distance),
                      cafe.tags?.some(tag => tag === '영업 중' || tag === 'OPEN') ? '영업 중' : '',
                      // 묶음으로 고르면 그 매장의 실제 사이즈 이름(기본·Tall …)이 칩 이름과 다를 때 적어 둡니다.
                      size === null || sizeLabel(option.size) !== sizeChoiceLabel(size) ? sizeLabel(option.size) : '',
                    ].filter(Boolean).join(' · ');
                    const row = (
                      <RankedPriceRow name={cafe.name} meta={meta} note={note} price={option.price}
                        pill={placeName && lowest ? { label: '최저', tone: 'lowest' }
                          : owner ? { label: '점주 확인', tone: 'owner' } : undefined}
                        rank={rank} average={placeName ? undefined : summary?.average} lowest={lowest}
                        expanded={expanded} testID={'cafe-' + cafe.id}
                        divider={!expanded && index > 0 && rows[index - 1].cafe.id !== expandedId}
                        accessibilityLabel={cafe.name + (expanded ? ' 대표 메뉴 접기' : ' 대표 메뉴 보기')}
                        onPress={() => toggleCafe(cafe.id)} />
                    );
                    if (!expanded) return <React.Fragment key={cafe.id}>{row}</React.Fragment>;
                    return (
                      <View key={cafe.id} style={styles.expandedCard}
                        onLayout={event => {
                          if (scrollTarget.current !== cafe.id) return;
                          scrollTarget.current = null;
                          cafeList.current?.scrollTo({ y: event.nativeEvent.layout.y, animated: !reducedMotion });
                        }}>
                        {row}
                        <Text style={[fonts.p700, styles.sampleTitle]}>대표 메뉴</Text>
                        {sampleMenus(cafe, option).map(item => (
                          <View style={styles.sampleRow} key={item.id}>
                            <Text numberOfLines={1} style={[fonts.p600, styles.sampleName]}>
                              {optionName(item.name, item.temperature)}
                              <Text style={styles.sampleSize}> {sizeLabel(item.size)}</Text>
                            </Text>
                            <PriceText amount={item.price} size={20} unitSize={10} />
                          </View>
                        ))}
                        <View style={styles.actions}>
                          <Button label="카페 보기" accessibilityLabel={cafe.name + ' 상세 보기'} variant="outline"
                            onPress={() => openCafe(cafe)} style={[styles.action, styles.actionOutline]}
                            textStyle={[styles.actionText, styles.actionOutlineText]} />
                          <Button label="주문하기" onPress={() => openCafe(cafe, option.id)} style={styles.action}
                            textStyle={styles.actionText} />
                        </View>
                      </View>
                    );
                  })}
                  {!rows.length && (pricesReady || previous) && (
                    <View style={styles.empty}>
                      <Text style={[fonts.p400, styles.emptyText]}>
                        {driveThrough || openOnly || priceLimit
                          ? '선택한 조건에 맞는 카페가 없어요.'
                          : '이 지역에는 선택한 메뉴와 사이즈의 가격 정보가 없어요.'}
                      </Text>
                      {(size || driveThrough || openOnly || priceLimit) && (
                        <Button label="조건 없이 다시 보기" variant="outline" onPress={() => {
                          setDriveThrough(false);
                          setOpenOnly(false);
                          setPriceLimit(false);
                          setSize(null);
                        }} />
                      )}
                      <Button label="메뉴 가격 비교하기" variant="quiet" onPress={openCompare} />
                    </View>
                  )}
                </ScrollView>
              </>
            )}
          </View>
        </Animated.View>
      </View>
      <Modal visible={chooser !== null} transparent animationType="slide" onRequestClose={closeChooser}>
        <NativePressable style={styles.scrim} accessibilityLabel="선택 창 닫기" onPress={closeChooser} />
        <View style={styles.choiceSheet} accessibilityViewIsModal>
          <View style={styles.grab} />
          <View style={styles.choiceHeader}>
            <Text style={[fonts.p800, styles.choiceTitle]}>
              {chooser === 'conditions' ? '비교 조건' : chooser === 'menu' ? '지도에 표시할 메뉴' : chooser === 'size' ? '사이즈 선택' : '카페 정렬'}
            </Text>
            {chooser === 'conditions' && (
              <Pressable accessibilityRole="button" accessibilityLabel="초기화" hitSlop={8} onPress={resetFilters}
                style={styles.reset}>
                <RefreshCw size={16} color={tokens.v2.muted} strokeWidth={2} />
                <Text style={[fonts.p700, styles.resetText]}>초기화</Text>
              </Pressable>
            )}
          </View>
          {chooser === 'conditions' ? (
            <>
              <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.conditionBody}>
                <View style={styles.conditionSection}>
                  <Text style={[fonts.p700, styles.sectionLabel]}>메뉴</Text>
                  <View style={styles.chipWrap}>
                    {menuChoices.map(label => (
                      <FilterChip key={label} label={label} selected={menu === label}
                        onPress={() => selectMenu(label)} />
                    ))}
                  </View>
                </View>
                <View style={styles.conditionSection}>
                  <Text style={[fonts.p700, styles.sectionLabel]}>사이즈</Text>
                  {sizes.length > 0 && (
                    <ChoiceSegment items={sizeChoices(sizes)} value={size === null ? null : sizeChoiceValue(size)} onChange={setSize} />
                  )}
                  {sizeNotice}
                </View>
                <View style={styles.conditionSection}>
                  <View style={styles.choiceHeader}>
                    <Text style={[fonts.p700, styles.sectionLabel]}>추가 조건</Text>
                    {(hasDriveThrough || hasOpeningHours) && (
                      <Text style={[fonts.p500, styles.sheetSubtitle]}>여러 개 고를 수 있어요</Text>
                    )}
                  </View>
                  <View style={styles.chipWrap}>
                    <FilterChip label="드라이브스루" icon={Car} tone="check" selected={driveThrough}
                      disabled={!hasDriveThrough && !driveThrough} onPress={() => setDriveThrough(value => !value)} />
                    <FilterChip label="영업 중" tone="check" selected={openOnly}
                      disabled={!hasOpeningHours && !openOnly} onPress={() => setOpenOnly(value => !value)} />
                    <FilterChip label="3천원 이하" tone="check" selected={priceLimit} onPress={() => setPriceLimit(value => !value)} />
                  </View>
                  {!extended && directory.error && !needsDirectory ? (
                    <Pressable accessibilityRole="button" onPress={directory.reload}>
                      <Text style={[fonts.p600, styles.retryText]}>매장 시설 정보 다시 불러오기</Text>
                    </Pressable>
                  ) : !facilitySource.error && Array.isArray(facilitySource.data) && !hasDriveThrough && (
                    <Text style={[fonts.p400, styles.sheetSubtitle]}>{extended ? '이 메뉴를 판매하는 드라이브스루 등록 매장이 없어요.' : '주변에 드라이브스루로 등록된 매장이 없어요.'}</Text>
                  )}
                </View>
              </ScrollView>
              <Button label={filterAction} onPress={response.error && !changeConditions ? response.reload : closeChooser}
                style={styles.inkButton} textStyle={styles.inkButtonText} />
            </>
          ) : chooser === 'size' ? (
            sizes.length > 0 ? (
              <ScrollView keyboardShouldPersistTaps="handled" style={styles.sizeList}>
                <Pressable accessibilityRole="button" accessibilityLabel="전체 사이즈"
                  accessibilityState={{ selected: size === null }} onPress={() => { setSize(null); closeChooser(); }}
                  style={styles.choiceRow}>
                  <Text style={[fonts.p600, styles.choiceText, size === null && styles.selectedChoice]}>전체 사이즈</Text>
                  {size === null && <Check size={18} color={tokens.green} strokeWidth={2} />}
                </Pressable>
                {sizeChoices(sizes).map(item => {
                  const selected = (size === null ? null : sizeChoiceValue(size)) === item.value;
                  return (
                    <Pressable key={item.value} accessibilityRole="button" accessibilityLabel={item.label}
                      accessibilityState={{ selected }} onPress={() => { setSize(item.value); closeChooser(); }}
                      style={styles.choiceRow}>
                      <Text style={[fonts.p600, styles.choiceText, selected && styles.selectedChoice]}>{item.label}</Text>
                      {selected && <Check size={18} color={tokens.green} strokeWidth={2} />}
                    </Pressable>
                  );
                })}
              </ScrollView>
            ) : sizeNotice
          ) : (
            <ScrollView keyboardShouldPersistTaps="handled">
              {chooser === 'menu' ? menuChoices.map(label => (
                <Pressable key={label} accessibilityRole="button" accessibilityState={{ selected: menu === label }}
                  onPress={() => selectMenu(label)} style={styles.choiceRow}>
                  <Text style={[fonts.p600, styles.choiceText, menu === label && styles.selectedChoice]}>{label}</Text>
                  {menu === label && <Check size={18} color={tokens.green} strokeWidth={2} />}
                </Pressable>
              )) : SORTS.map(item => (
                <Pressable key={item.value} accessibilityRole="button" accessibilityState={{ selected: sort === item.value }}
                  accessibilityLabel={item.label} onPress={() => { setSort(item.value); closeChooser(); }}
                  style={styles.choiceRow}>
                  <Text style={[fonts.p600, styles.choiceText, sort === item.value && styles.selectedChoice]}>{item.label}</Text>
                  {sort === item.value && <Check size={18} color={tokens.green} strokeWidth={2} />}
                </Pressable>
              ))}
            </ScrollView>
          )}
          <SheetBottomInset />
        </View>
      </Modal>
    </Screen>
  );
}

const chipShadow = {
  elevation: 2, shadowColor: tokens.ink, shadowOffset: { width: 0, height: 4 }, shadowOpacity: 0.06, shadowRadius: 14,
} as const;
const styles = StyleSheet.create({
  canvas: { padding: 0, paddingHorizontal: 0, paddingTop: 0, paddingBottom: 0, gap: 0 },
  map: { flex: 1, overflow: 'hidden', backgroundColor: tokens.v2.map },
  topControls: { position: 'absolute', top: 8, left: 0, right: 0, gap: 4 },
  searchBar: {
    height: 54, marginHorizontal: 16, paddingHorizontal: 16, borderRadius: 18,
    flexDirection: 'row', alignItems: 'center', gap: 16, backgroundColor: tokens.white,
    elevation: 6, shadowColor: tokens.ink, shadowOffset: { width: 0, height: 12 }, shadowOpacity: 0.12, shadowRadius: 32,
  },
  searchField: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 10 },
  searchText: { flex: 1, fontSize: 16, letterSpacing: -0.18, color: tokens.v2.faint },
  searchValue: { color: tokens.ink },
  clear: {
    width: 28, height: 28, marginRight: -8, borderRadius: 14, backgroundColor: tokens.v2.pale,
    alignItems: 'center', justifyContent: 'center',
  },
  filters: { gap: 8, paddingHorizontal: 16, paddingVertical: 6, alignItems: 'center' },
  mapChip: {
    height: 38, paddingHorizontal: 15, borderRadius: 19, backgroundColor: tokens.white,
    flexDirection: 'row', alignItems: 'center', gap: 6, ...chipShadow,
  },
  compactChip: { paddingHorizontal: 9, gap: 4 },
  mapChipDark: { backgroundColor: tokens.ink },
  mapChipText: { fontSize: 15, letterSpacing: -0.18 },
  sheetDock: { position: 'absolute', bottom: 0, left: 0, right: 0 },
  sheetControls: { height: 46, flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'flex-end', gap: 8, marginHorizontal: 16, marginBottom: 4 },
  locate: {
    width: 46, height: 46, borderRadius: 14, backgroundColor: tokens.white,
    alignItems: 'center', justifyContent: 'center', ...chipShadow,
  },
  locatePill: {
    height: 40, paddingHorizontal: 14, borderRadius: 20, backgroundColor: tokens.white,
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, ...chipShadow,
  },
  locateText: { fontSize: 14, letterSpacing: -0.18, color: tokens.ink },
  message: { flex: 1, backgroundColor: tokens.white, padding: 12, borderRadius: 14, ...chipShadow },
  messageText: { color: tokens.sale, fontSize: 12, lineHeight: 18 },
  bottomSheet: {
    flex: 1, overflow: 'hidden', paddingBottom: 4, paddingHorizontal: 20, backgroundColor: tokens.white,
    borderTopLeftRadius: 28, borderTopRightRadius: 28,
    elevation: 10, shadowColor: tokens.ink, shadowOffset: { width: 0, height: -6 }, shadowOpacity: 0.14, shadowRadius: 30,
  },
  handleButton: { height: 25, alignItems: 'center', justifyContent: 'center' },
  handle: { width: 40, height: 5, borderRadius: 2.5, backgroundColor: tokens.v2.stroke },
  sheetHeading: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8, marginTop: 3 },
  headingMain: { flex: 1, gap: 2 },
  headingInline: { flexDirection: 'row', alignItems: 'baseline', gap: 8 },
  sheetTitle: { flexShrink: 1, fontSize: 18, lineHeight: 24, letterSpacing: -0.36, color: tokens.ink },
  sheetSubtitle: { fontSize: 13, lineHeight: 19, letterSpacing: -0.18, color: tokens.v2.muted },
  inlineSubtitle: { flexShrink: 1 },
  sort: { flexDirection: 'row', alignItems: 'center', gap: 2, paddingVertical: 4 },
  sortText: { fontSize: 14, letterSpacing: -0.18, color: tokens.v2.label },
  board: { marginTop: 12 },
  cafeList: { flex: 1, marginTop: 4 },
  cafeListContent: { paddingBottom: 8 },
  expandedCard: {
    marginHorizontal: -12, paddingHorizontal: 12, paddingBottom: 14, borderRadius: 18, backgroundColor: tokens.bg,
  },
  sampleTitle: { fontSize: 14, lineHeight: 20, letterSpacing: -0.18, color: tokens.v2.label, marginBottom: 8 },
  sampleRow: { minHeight: 22, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8, marginBottom: 10 },
  sampleName: { flex: 1, fontSize: 15, letterSpacing: -0.18, color: tokens.ink },
  sampleSize: { fontSize: 13, color: tokens.v2.muted },
  actions: { flexDirection: 'row', gap: 8, marginTop: 6 },
  action: { flex: 1, minHeight: 50, paddingVertical: 0, borderRadius: 14 },
  actionOutline: { borderWidth: 1.5, borderColor: tokens.v2.stroke },
  actionText: { fontSize: 16, letterSpacing: -0.32 },
  actionOutlineText: { color: tokens.ink },
  empty: { paddingVertical: 12, gap: 4, alignItems: 'center' },
  priceRetry: { alignItems: 'center', paddingVertical: 8, gap: 4 },
  sizeRetry: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', columnGap: 8, minHeight: 40 },
  retryText: { fontSize: 14, lineHeight: 21, color: tokens.green },
  emptyText: { fontSize: 13, lineHeight: 20, textAlign: 'center', color: tokens.v2.muted },
  scrim: { flex: 1, backgroundColor: tokens.explore.sheetScrim },
  choiceSheet: {
    // 아래 여백은 마지막 칸 사이 간격(14)과 SheetBottomInset(제스처 바 높이)이 맡습니다.
    backgroundColor: tokens.white, paddingHorizontal: 20, paddingTop: 10, paddingBottom: 0, gap: 14,
    borderTopLeftRadius: 28, borderTopRightRadius: 28, maxHeight: '80%',
  },
  grab: { alignSelf: 'center', width: 40, height: 5, borderRadius: 2.5, backgroundColor: tokens.v2.stroke },
  choiceHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 6 },
  choiceTitle: { fontSize: 22, lineHeight: 29, letterSpacing: -0.55, color: tokens.ink },
  reset: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  resetText: { fontSize: 14, letterSpacing: -0.18, color: tokens.v2.muted },
  conditionBody: { gap: 20, paddingTop: 6, paddingBottom: 4 },
  conditionSection: { gap: 8 },
  sectionLabel: { fontSize: 14, lineHeight: 20, letterSpacing: -0.18, color: tokens.v2.label },
  chipWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  filterChip: {
    height: 38, paddingHorizontal: 13.5, borderRadius: 19, borderWidth: 1.5, borderColor: tokens.v2.stroke,
    backgroundColor: tokens.white, flexDirection: 'row', alignItems: 'center', gap: 6,
  },
  filterDisabled: { opacity: 0.5 },
  filterChipInk: { backgroundColor: tokens.ink, borderColor: tokens.ink },
  filterChipCheck: { backgroundColor: tokens.greenLight, borderColor: tokens.greenBright },
  filterChipText: { fontSize: 15, letterSpacing: -0.18 },
  inkButton: { backgroundColor: tokens.ink, marginTop: 6 },
  inkButtonText: { letterSpacing: -0.34 },
  sizeList: { flexGrow: 0, flexShrink: 1 },
  choiceRow: {
    minHeight: 52, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    borderBottomWidth: 1, borderBottomColor: tokens.v2.pale,
  },
  choiceText: { fontSize: 16, letterSpacing: -0.18, color: tokens.ink },
  selectedChoice: { color: tokens.green },
});
