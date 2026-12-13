import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useIsFocused } from '@react-navigation/native';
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
import {
  Bell, Car, Check, ChevronDown, ChevronLeft, CupSoda, Flame, LocateFixed, Mic, Plus, RefreshCw, Search,
  SlidersHorizontal, Snowflake, X, type LucideIcon,
} from 'lucide-react-native';
import { useResource } from '../../app/api';
import type { Cafe, Menu } from '../../app/domain';
import { native } from '../../app/native';
import { Button, Screen, SheetBottomInset, tokens } from '../../app/ui';
import {
  ChoiceSegment, PriceText, RankedPriceRow, StatsBoard, fonts,
} from '../../components/map/ExploreParts';
import KakaoMapView, { type KakaoPlace } from '../../components/map/KakaoMapView';
import { storeBrand } from '../../components/map/storeBrand';
import { isParkMockToken } from '../../integration/parkSession';
import type { RootStackScreenProps } from '../../navigation/types';
import { useAuthStore } from '../../store/authStore';
import { usePersonalStore } from '../../store/personalStore';
import { useKakaoSettingsStore } from '../../store/kakaoSettingsStore';
import { env } from '../../utils/env';
import { sizeChoiceLabel, sizeChoices, sizeChoiceValue, sizeGroupMembers } from '../../utils/sizeGroups';
import {
  cheapestMenu, distanceLabel, filterCafes, isDemoSource, MENU_CHOICES, optionName, priceSummary,
  sizeLabel, temperatureLabel, walkLabel, type CafeSort,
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

const TEMPERATURE_CHOICES = [
  { label: '아이스', value: 'ICE', icon: Snowflake },
  { label: '핫', value: 'HOT', icon: Flame },
] as const;

const menuLabel = (value: string) => value.replace(/^아이스\s+/, '');
const registeredMapMenus = ['아메리카노', '카페라떼'];

// 펼친 줄의 대표 메뉴: 고른 옵션 다음에 이름이 다른 메뉴를 먼저(같은 온도 우선) 보여 줍니다(02-D).
function sampleMenus(cafe: Cafe, option: Menu) {
  const others = (cafe.menus ?? [])
    .filter(item => item.id !== option.id && item.available !== false)
    .sort(
      (left, right) =>
        Number(left.temperature !== option.temperature) -
        Number(right.temperature !== option.temperature),
    );

  const distinct = others.filter(
    (item, index) =>
      item.name !== option.name &&
      others.findIndex(other => other.name === item.name) === index,
  );

  return [
    option,
    ...distinct,
    ...others.filter(item => !distinct.includes(item)),
  ].slice(0, 3);
}

// 지도 위 칩(흰 바탕·그림자). dark 는 메뉴 칩입니다.
function MapChip({
  label,
  accessibilityLabel,
  icon: Icon,
  chevron,
  dark,
  onPress,
  testID,
}: {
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
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      onPress={onPress}
      style={[styles.mapChip, dark && styles.mapChipDark]}
    >
      {Icon ? <Icon size={16} color={color} strokeWidth={2} /> : null}

      <Text
        numberOfLines={1}
        style={[fonts.p600, styles.mapChipText, { color }]}
      >
        {label}
      </Text>

      {chevron ? (
        <ChevronDown size={16} color={color} strokeWidth={2} />
      ) : null}
    </Pressable>
  );
}

// 조건 시트의 칩. ink 는 하나만 고르는 메뉴, check 는 여러 개 고르는 추가 조건입니다.
function FilterChip({
  label,
  selected = false,
  tone = 'ink',
  icon: Icon,
  onPress,
}: {
  label: string;
  selected?: boolean;
  tone?: 'ink' | 'check';
  icon?: LucideIcon;
  onPress: () => void;
}) {
  const checked = selected && tone === 'check';

  const color = selected
    ? tone === 'ink'
      ? tokens.white
      : tokens.green
    : tokens.v2.label;

  const ChipIcon = checked ? Check : Icon;

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ selected }}
      onPress={onPress}
      style={[
        styles.filterChip,
        selected &&
          (tone === 'ink'
            ? styles.filterChipInk
            : styles.filterChipCheck),
      ]}
    >
      {ChipIcon ? (
        <ChipIcon size={16} color={color} strokeWidth={2} />
      ) : null}

      <Text style={[fonts.p600, styles.filterChipText, { color }]}>
        {label}
      </Text>
    </Pressable>
  );
}

export default function MapScreen({
  navigation,
}: RootStackScreenProps<'Map'>) {
  const focused = useIsFocused();

  const preferences = usePersonalStore(state => state.preferences);
  const onboarded = usePersonalStore(state => state.onboarded);

  const preferredMenu = preferences.menus[0] ?? '아이스 아메리카노';

  const preferredSize = onboarded
    ? preferences.sizes[0] ?? null
    : null;

  const preferredTemperature = preferences.temperatures[0] ?? 'ICE';

  const center = useExploreSession(state => state.center);
  const command = useExploreSession(state => state.command);
  const placeName = useExploreSession(state => state.placeName);

  const hasMapKey = useKakaoSettingsStore(
    state => !!state.settings.kakaoMapJsKey,
  );

  const preview = useAuthStore(
    state => env.useMockApi && isParkMockToken(state.accessToken),
  );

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

  const [chooser, setChooser] = useState<
    'menu' | 'sort' | 'conditions' | 'size' | null
  >(null);

  const [menuFromConditions, setMenuFromConditions] = useState(false);
  const [sheetExpanded, setSheetExpanded] = useState(true);

  const sheetDrag = useMemo(
    () =>
      PanResponder.create({
        onMoveShouldSetPanResponderCapture: (_, { dx, dy }) =>
          Math.abs(dy) > 8 && Math.abs(dy) > Math.abs(dx),

        onPanResponderRelease: (_, { dy }) => {
          if (Math.abs(dy) >= 24) setSheetExpanded(dy < 0);
        },
      }),
    [],
  );

  const queryMenu = temperature === 'HOT' ? menuLabel(menu) : menu;

  // TODO(백엔드 협의) 지도 가격 검색에서 나머지 메뉴도 지원합니다.
  const availableMenu =
    preview || registeredMapMenus.includes(menuLabel(menu));

  // 사이즈는 서버에 보내지 않고 매장의 모든 사이즈를 받아,
  // 고른 묶음(utils/sizeGroups)에 속한 사이즈만 앱에서 고릅니다.
  // 서버의 사이즈 조건은 이름이 정확히 같아야 해서
  // '레귤러' 묶음의 기본·Tall 가격을 한 번에 받을 수 없습니다.
  const response = useResource<Cafe[]>(
    '/api/cafes',
    {
      ...center,
      radius: 1000,
      menu: queryMenu,
      temperature,
      sort,
    },
    availableMenu,
  );

  const cafes = useMemo(
    () => (availableMenu ? response.data ?? [] : []),
    [availableMenu, response.data],
  );

  useEffect(
    () => useExploreSession.getState().setCafes(cafes),
    [cafes],
  );

  useEffect(() => setMenu(preferredMenu), [preferredMenu]);
  useEffect(() => setSize(preferredSize), [preferredSize]);
  useEffect(() => setTemperature(preferredTemperature), [preferredTemperature]);

  const sizes = useMemo(
    () => [
      ...new Set([
        ...(Array.isArray(sizeOptions.data) ? sizeOptions.data : []),
        ...(size ? [size] : []),
        ...cafes.flatMap(cafe =>
          (cafe.menus ?? []).map(item => item.size),
        ),
      ]),
    ],
    [sizeOptions.data, size, cafes],
  );

  const sizeMembers = useMemo(
    () => (size === null ? null : sizeGroupMembers(size, sizes)),
    [size, sizes],
  );

  const visible = useMemo(
    () =>
      filterCafes(
        cafes.filter(
          cafe =>
            cheapestMenu(cafe, menu, sizeMembers, temperature) !== null,
        ),
        {
          menu,
          size: sizeMembers,
          temperature,
          driveThrough,
          openOnly,
          maxPrice: priceLimit ? 3000 : null,
          sort,
        },
      ),
    [
      cafes,
      menu,
      sizeMembers,
      temperature,
      driveThrough,
      openOnly,
      priceLimit,
      sort,
    ],
  );

  const rows = useMemo(
    () =>
      visible.flatMap(cafe => {
        const option = cheapestMenu(
          cafe,
          menu,
          sizeMembers,
          temperature,
        );

        return option ? [{ cafe, option }] : [];
      }),
    [visible, menu, sizeMembers, temperature],
  );

  const sortedPrices = useMemo(
    () => rows.map(({ option }) => option.price).sort((a, b) => a - b),
    [rows],
  );

  // 사이즈를 고르지 않은 탐색에서는 실제 옵션을 매장별로 보여 주고 통계는 집계하지 않습니다.
  const summary = size === null ? undefined : priceSummary(sortedPrices);
  const minimum = size === null ? undefined : sortedPrices[0];

  const markers = useMemo(
    () =>
      rows.map(({ cafe, option }) => {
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
      }),
    [rows, minimum],
  );

  const onCenterChange = useCallback(
    (next: { latitude: number; longitude: number }) => {
      const current = useExploreSession.getState().center;

      if (
        Math.round(current.latitude * 1000) !==
          Math.round(next.latitude * 1000) ||
        Math.round(current.longitude * 1000) !==
          Math.round(next.longitude * 1000)
      ) {
        useExploreSession.getState().updateCenter(next);
      }
    },
    [],
  );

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
      const text =
        reason instanceof Error
          ? reason.message
          : '현재 위치를 확인하지 못했습니다.';

      const code = (reason as { code?: string } | null)?.code;

      setMessage(text);

      setLocationHelp(
        code === 'E_PERMISSION' ||
          code === 'E_LOCATION_UNAVAILABLE' ||
          text.includes('위치 권한') ||
          text === '이 기능은 최신 Android 앱에서 사용할 수 있습니다.',
      );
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

      if (!query.trim()) {
        throw new Error(
          '음성에서 검색어를 확인하지 못했습니다. 다시 말하거나 글자로 검색해 주세요.',
        );
      }

      useExploreSession.getState().search(query);
    } catch (reason) {
      if ((reason as { code?: string })?.code !== 'E_CANCELLED') {
        setMessage(
          reason instanceof Error
            ? reason.message
            : '음성 검색을 시작하지 못했습니다. 글자로 검색해 주세요.',
        );
      }
    } finally {
      setListening(false);
    }
  };

  const openCafe = (cafe: Cafe, orderMenuId?: string) =>
    navigation.navigate('CafeDetail', {
      cafeId: cafe.id,
      cafe,
      ...(orderMenuId ? { orderMenuId } : {}),
    });

  const openCompare = () =>
    navigation.navigate('Compare', {
      menu: queryMenu,
      ...(size ? { size } : {}),
      ...(temperature === 'ICE' || temperature === 'HOT'
        ? { temperature }
        : {}),
    });

  const toggleCafe = (id: string) => {
    setExpandedId(previous => (previous === id ? null : id));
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

  // '아이스 아메리카노'와 '아메리카노'처럼 같은 칩으로 보이는 메뉴는 한 번만 보여 줍니다.
  const conditionMenus = [
    ...MENU_CHOICES.slice(0, 4),
    menu,
  ].filter(
    (label, index, values) =>
      values.findIndex(
        value => menuLabel(value) === menuLabel(label),
      ) === index,
  );

  const sizeText = size ? sizeChoiceLabel(size) : '사이즈 선택 전';

  const comparisonBasis = [
    menuLabel(menu),
    temperatureLabel(temperature),
    sizeText,
  ].join(' · ');

  const sortLabel =
    SORTS.find(item => item.value === sort)?.label ?? '가격순';

  const resetFilters = () => {
    setMenu(preferredMenu);
    setTemperature(preferredTemperature);
    setSize(preferredSize);
    setDriveThrough(false);
    setOpenOnly(false);
    setPriceLimit(false);
  };

  return (
    <Screen
      navigation={navigation}
      tab="map"
      header={false}
      scroll={false}
      contentStyle={styles.canvas}
    >
      <View style={styles.map} testID="original-map-screen">
        <KakaoMapView
          initialCenter={center}
          focused={focused}
          markers={markers}
          selectedId={selectedId}
          onMarkerPress={id => toggleCafe(String(id))}
          onMapPress={() => {
            setSelectedId(null);
            setExpandedId(null);
          }}
          onCenterChange={onCenterChange}
          command={command}
          browseNearby
          onSearchResult={onSearchResult}
          onSearchError={setMessage}
          onPlacesError={setMessage}
        />

        <View pointerEvents="box-none" style={styles.topControls}>
          <View style={styles.searchBar}>
            <Pressable
              testID="map-search"
              accessibilityRole="button"
              accessibilityLabel="카페 메뉴 지역 검색"
              onPress={() => navigation.navigate('PlaceSearch')}
              style={styles.searchField}
            >
              {placeName ? (
                <ChevronLeft size={24} color={tokens.ink} strokeWidth={2} />
              ) : (
                <Search size={20} color={tokens.ink} strokeWidth={2} />
              )}

              <Text
                numberOfLines={1}
                style={[
                  styles.searchText,
                  placeName
                    ? [fonts.p700, styles.searchValue]
                    : fonts.p500,
                ]}
              >
                {placeName || '카페·메뉴·지역 검색'}
              </Text>
            </Pressable>

            {placeName ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="검색어 지우고 내 위치로"
                hitSlop={10}
                onPress={locate}
                style={styles.clear}
              >
                <X size={16} color={tokens.v2.label} strokeWidth={2} />
              </Pressable>
            ) : (
              <>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={
                    listening
                      ? '음성 검색 중'
                      : '음성으로 장소 검색'
                  }
                  disabled={listening}
                  hitSlop={8}
                  onPress={voiceSearch}
                >
                  <Mic size={20} color={tokens.v2.label} strokeWidth={2} />
                </Pressable>

                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="알림"
                  hitSlop={8}
                  onPress={() => navigation.navigate('Notification')}
                >
                  <Bell size={20} color={tokens.v2.label} strokeWidth={2} />
                </Pressable>
              </>
            )}
          </View>

          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.filters}
          >
            <MapChip
              testID="menu-filter-AMERICANO"
              dark
              icon={CupSoda}
              chevron
              label={menuLabel(menu)}
              accessibilityLabel={'지도 메뉴 ' + menuLabel(menu)}
              onPress={() => setChooser('menu')}
            />

            <View style={styles.temperatureChip}>
              {TEMPERATURES.map(item => {
                const selected = item.value === temperature;

                return (
                  <Pressable
                    key={item.value}
                    accessibilityRole="button"
                    accessibilityLabel={item.label}
                    accessibilityState={{ selected }}
                    onPress={() => setTemperature(item.value)}
                    style={[
                      styles.temperatureItem,
                      selected && styles.temperatureItemActive,
                    ]}
                  >
                    <Text
                      style={[
                        fonts.p700,
                        styles.temperatureText,
                        selected && styles.temperatureTextActive,
                      ]}
                    >
                      {item.label}
                    </Text>
                  </Pressable>
                );
              })}
            </View>

            <MapChip
              chevron
              label={size ? sizeChoiceLabel(size) : '사이즈'}
              accessibilityLabel={
                '사이즈 ' + (size ? sizeChoiceLabel(size) : '선택')
              }
              onPress={() => setChooser('size')}
            />

            <MapChip
              icon={SlidersHorizontal}
              label="조건"
              accessibilityLabel="조건"
              onPress={() => setChooser('conditions')}
            />
          </ScrollView>
        </View>

        <View
          pointerEvents="box-none"
          style={[
            styles.sheetDock,
            expandedId && styles.sheetDockExpanded,
          ]}
        >
          <View pointerEvents="box-none" style={styles.sheetControls}>
            {message && (
              <Pressable
                accessibilityRole={locationHelp ? 'button' : 'alert'}
                accessibilityLabel={
                  locationHelp ? '현재 위치 권한 안내' : undefined
                }
                onPress={() => {
                  setMessage(null);
                  setLocationHelp(false);

                  if (locationHelp) {
                    navigation.navigate('LocationPermission');
                  }
                }}
                style={styles.message}
              >
                <Text style={[fonts.p400, styles.messageText]}>
                  {message}
                </Text>

                {locationHelp && (
                  <Text style={[fonts.p700, styles.sortText]}>
                    위치 권한 안내 ›
                  </Text>
                )}
              </Pressable>
            )}

            <Pressable
              testID="map-location"
              accessibilityRole="button"
              accessibilityLabel="내 위치로 지도 이동"
              accessibilityState={{
                busy: locating,
                disabled: locating,
              }}
              disabled={locating}
              onPress={locate}
              style={placeName ? styles.locatePill : styles.locate}
            >
              {locating ? (
                <ActivityIndicator size="small" color={tokens.green} />
              ) : (
                <LocateFixed
                  size={placeName ? 16 : 20}
                  color={tokens.ink}
                  strokeWidth={2}
                />
              )}

              {!!placeName && (
                <Text style={[fonts.p700, styles.locateText]}>
                  내 위치로
                </Text>
              )}
            </Pressable>
          </View>

          <View style={styles.bottomSheet}>
            <View
              style={styles.handleTarget}
              {...sheetDrag.panHandlers}
            >
              <Pressable
                testID="map-sheet-toggle"
                accessibilityRole="button"
                accessibilityLabel={
                  sheetExpanded
                    ? '주변 카페 목록 접기'
                    : '주변 카페 목록 펼치기'
                }
                accessibilityState={{ expanded: sheetExpanded }}
                onPress={() => {
                  setSheetExpanded(current => !current);
                  setExpandedId(null);
                }}
                style={styles.handleButton}
              >
                <View style={styles.handle} />
              </Pressable>
            </View>

            <View style={styles.sheetHeading}>
              <Pressable
                testID="map-compare"
                accessibilityRole="button"
                accessibilityLabel="주변 메뉴 가격 비교"
                onPress={openCompare}
                style={[
                  styles.headingMain,
                  !placeName && styles.headingInline,
                ]}
              >
                <Text
                  numberOfLines={1}
                  style={[fonts.p800, styles.sheetTitle]}
                >
                  {placeName ? placeName + ' ' : ''}
                  주변 카페 {visible.length}곳
                </Text>

                <Text
                  numberOfLines={1}
                  style={[
                    fonts.p400,
                    styles.sheetSubtitle,
                    !placeName && styles.inlineSubtitle,
                  ]}
                >
                  {placeName && size
                    ? comparisonBasis + ' 기준'
                    : comparisonBasis}
                </Text>
              </Pressable>

              <Pressable
                accessibilityRole="button"
                accessibilityLabel="카페 정렬 방식 선택"
                onPress={() => setChooser('sort')}
                style={styles.sort}
              >
                <Text style={[fonts.p700, styles.sortText]}>
                  {sortLabel}
                </Text>

                <ChevronDown
                  size={16}
                  color={tokens.v2.label}
                  strokeWidth={2}
                />
              </Pressable>
            </View>

            {sheetExpanded && (
              <>
                {!placeName && summary && summary.count > 0 && (
                  <View style={styles.board}>
                    <StatsBoard summary={summary} variant="map" />
                  </View>
                )}

                {(response.loading || response.error) && (
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel="매장 가격 새로고침"
                    onPress={response.reload}
                  >
                    <Text style={[fonts.p400, styles.emptyText]}>
                      {response.error
                        ? '가격 정보를 불러오지 못했어요. 눌러서 다시 시도'
                        : '매장 가격을 불러오고 있어요.'}
                    </Text>
                  </Pressable>
                )}

                <ScrollView
                  style={styles.cafeList}
                  contentContainerStyle={styles.cafeListContent}
                  nestedScrollEnabled
                  keyboardShouldPersistTaps="handled"
                >
                  {rows.map(({ cafe, option }, index) => {
                    const expanded = expandedId === cafe.id;
                    const lowest = option.price === minimum;

                    const rank =
                      minimum != null && sort === 'price'
                        ? sortedPrices.indexOf(option.price) + 1
                        : undefined;

                    const demo =
                      !!option.isDemo || isDemoSource(option.source);

                    const owner =
                      option.source === 'OWNER' &&
                      !demo &&
                      option.priceScope !== 'BRAND';

                    // 시연 가격 안내는 매장 상세의 가격 출처에만 둡니다.
                    const note =
                      !demo && option.priceScope === 'BRAND'
                        ? '브랜드 기준 가격'
                        : undefined;

                    const meta = [
                      distanceLabel(cafe.distance),
                      walkLabel(cafe.distance),

                      cafe.tags?.some(
                        tag => tag === '영업 중' || tag === 'OPEN',
                      )
                        ? '영업 중'
                        : '',

                      size === null ||
                      sizeLabel(option.size) !== sizeChoiceLabel(size)
                        ? sizeLabel(option.size)
                        : '',
                    ]
                      .filter(Boolean)
                      .join(' · ');

                    const row = (
                      <RankedPriceRow
                        name={cafe.name}
                        meta={meta}
                        note={note}
                        price={option.price}
                        pill={
                          placeName && lowest
                            ? { label: '최저', tone: 'lowest' }
                            : owner
                            ? { label: '점주 확인', tone: 'owner' }
                            : undefined
                        }
                        rank={rank}
                        average={
                          placeName ? undefined : summary?.average
                        }
                        lowest={lowest}
                        expanded={expanded}
                        testID={'cafe-' + cafe.id}
                        divider={
                          !expanded &&
                          index > 0 &&
                          rows[index - 1].cafe.id !== expandedId
                        }
                        accessibilityLabel={
                          cafe.name +
                          (expanded
                            ? ' 대표 메뉴 접기'
                            : ' 대표 메뉴 보기')
                        }
                        onPress={() => toggleCafe(cafe.id)}
                      />
                    );

                    if (!expanded) {
                      return (
                        <React.Fragment key={cafe.id}>
                          {row}
                        </React.Fragment>
                      );
                    }

                    return (
                      <View key={cafe.id} style={styles.expandedCard}>
                        {row}

                        <Text style={[fonts.p700, styles.sampleTitle]}>
                          대표 메뉴
                        </Text>

                        {sampleMenus(cafe, option).map(item => (
                          <View
                            style={styles.sampleRow}
                            key={item.id}
                          >
                            <Text
                              numberOfLines={1}
                              style={[fonts.p600, styles.sampleName]}
                            >
                              {optionName(item.name, item.temperature)}

                              <Text style={styles.sampleSize}>
                                {' '}{sizeLabel(item.size)}
                              </Text>
                            </Text>

                            <PriceText
                              amount={item.price}
                              size={20}
                              unitSize={10}
                            />
                          </View>
                        ))}

                        <View style={styles.actions}>
                          <Button
                            label="카페 보기"
                            accessibilityLabel={
                              cafe.name + ' 상세 보기'
                            }
                            variant="outline"
                            onPress={() => openCafe(cafe)}
                            style={[
                              styles.action,
                              styles.actionOutline,
                            ]}
                            textStyle={[
                              styles.actionText,
                              styles.actionOutlineText,
                            ]}
                          />

                          <Button
                            label="주문하기"
                            onPress={() => openCafe(cafe, option.id)}
                            style={styles.action}
                            textStyle={styles.actionText}
                          />
                        </View>
                      </View>
                    );
                  })}

                  {!rows.length &&
                    !response.loading &&
                    !response.error && (
                      <View style={styles.empty}>
                        <Text style={[fonts.p400, styles.emptyText]}>
                          {!availableMenu
                            ? '이 메뉴의 지도 가격 조회는 준비 중이에요.'
                            : !hasMapKey
                            ? '설정에서 지도 JavaScript 키를 입력해 주세요.'
                            : driveThrough || openOnly || priceLimit
                            ? '선택한 조건이 확인된 카페가 없습니다.'
                            : '선택한 메뉴·온도·사이즈에 등록된 매장 가격이 없습니다.'}
                        </Text>

                        {!hasMapKey && (
                          <Button
                            label="지도 설정"
                            variant="outline"
                            onPress={() =>
                              navigation.navigate('Settings')
                            }
                          />
                        )}

                        <Button
                          label="메뉴 가격 비교하기"
                          variant="quiet"
                          onPress={openCompare}
                        />
                      </View>
                    )}
                </ScrollView>
              </>
            )}
          </View>
        </View>
      </View>

      <Modal
        visible={chooser !== null}
        transparent
        animationType="slide"
        onRequestClose={closeChooser}
      >
        <Pressable
          style={styles.scrim}
          accessibilityLabel="선택 창 닫기"
          onPress={closeChooser}
        />

        <View style={styles.choiceSheet} accessibilityViewIsModal>
          <View style={styles.grab} />

          <View style={styles.choiceHeader}>
            <Text style={[fonts.p800, styles.choiceTitle]}>
              {chooser === 'conditions'
                ? '비교 조건'
                : chooser === 'menu'
                ? '지도에 표시할 메뉴'
                : chooser === 'size'
                ? '사이즈 선택'
                : '카페 정렬'}
            </Text>

            {chooser === 'conditions' && (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="초기화"
                hitSlop={8}
                onPress={resetFilters}
                style={styles.reset}
              >
                <RefreshCw
                  size={16}
                  color={tokens.v2.muted}
                  strokeWidth={2}
                />

                <Text style={[fonts.p700, styles.resetText]}>
                  초기화
                </Text>
              </Pressable>
            )}
          </View>

          {chooser === 'conditions' ? (
            <>
              <ScrollView
                keyboardShouldPersistTaps="handled"
                contentContainerStyle={styles.conditionBody}
              >
                <View style={styles.conditionSection}>
                  <Text style={[fonts.p700, styles.sectionLabel]}>
                    메뉴
                  </Text>

                  <View style={styles.chipWrap}>
                    {conditionMenus.map(label => (
                      <FilterChip
                        key={label}
                        label={menuLabel(label)}
                        selected={
                          menuLabel(menu) === menuLabel(label)
                        }
                        onPress={() => {
                          if (menuLabel(menu) !== menuLabel(label)) {
                            setMenu(label);
                          }

                          setExpandedId(null);
                        }}
                      />
                    ))}

                    <FilterChip
                      label="다른 메뉴"
                      icon={Plus}
                      onPress={() => {
                        setMenuFromConditions(true);
                        setChooser('menu');
                      }}
                    />
                  </View>
                </View>

                <View style={styles.conditionSection}>
                  <Text style={[fonts.p700, styles.sectionLabel]}>
                    온도
                  </Text>

                  <ChoiceSegment
                    items={TEMPERATURE_CHOICES}
                    value={temperature}
                    onChange={setTemperature}
                  />
                </View>

                <View style={styles.conditionSection}>
                  <Text style={[fonts.p700, styles.sectionLabel]}>
                    사이즈
                  </Text>

                  {sizes.length ? (
                    <ChoiceSegment
                      items={sizeChoices(sizes)}
                      value={
                        size === null
                          ? null
                          : sizeChoiceValue(size)
                      }
                      onChange={setSize}
                    />
                  ) : (
                    <Text style={[fonts.p400, styles.sheetSubtitle]}>
                      등록된 사이즈를 불러오고 있어요.
                    </Text>
                  )}
                </View>

                <View style={styles.conditionSection}>
                  <View style={styles.choiceHeader}>
                    <Text style={[fonts.p700, styles.sectionLabel]}>
                      추가 조건
                    </Text>

                    <Text style={[fonts.p500, styles.sheetSubtitle]}>
                      여러 개 고를 수 있어요
                    </Text>
                  </View>

                  <View style={styles.chipWrap}>
                    <FilterChip
                      label="드라이브스루"
                      icon={Car}
                      tone="check"
                      selected={driveThrough}
                      onPress={() =>
                        setDriveThrough(value => !value)
                      }
                    />

                    <FilterChip
                      label="영업 중"
                      tone="check"
                      selected={openOnly}
                      onPress={() => setOpenOnly(value => !value)}
                    />

                    <FilterChip
                      label="3천원 이하"
                      tone="check"
                      selected={priceLimit}
                      onPress={() => setPriceLimit(value => !value)}
                    />
                  </View>
                </View>
              </ScrollView>

              <Button
                label={
                  response.loading
                    ? '카페 찾는 중'
                    : '카페 ' + visible.length + '곳 보기'
                }
                onPress={closeChooser}
                style={styles.inkButton}
                textStyle={styles.inkButtonText}
              />
            </>
          ) : chooser === 'size' ? (
            sizes.length ? (
              <ScrollView
                keyboardShouldPersistTaps="handled"
                style={styles.sizeList}
              >
                {sizeChoices(sizes).map(item => {
                  const selected =
                    (size === null ? null : sizeChoiceValue(size)) ===
                    item.value;

                  return (
                    <Pressable
                      key={item.label}
                      accessibilityRole="button"
                      accessibilityLabel={item.label}
                      accessibilityState={{ selected }}
                      onPress={() => {
                        setSize(item.value);
                        closeChooser();
                      }}
                      style={styles.choiceRow}
                    >
                      <Text
                        style={[
                          fonts.p600,
                          styles.choiceText,
                          selected && styles.selectedChoice,
                        ]}
                      >
                        {item.label}
                      </Text>

                      {selected && (
                        <Check
                          size={18}
                          color={tokens.green}
                          strokeWidth={2}
                        />
                      )}
                    </Pressable>
                  );
                })}
              </ScrollView>
            ) : (
              <Text style={[fonts.p400, styles.sheetSubtitle]}>
                등록된 사이즈를 불러오고 있어요.
              </Text>
            )
          ) : (
            <ScrollView keyboardShouldPersistTaps="handled">
              {chooser === 'menu'
                ? [...new Set([...MENU_CHOICES, menu])].map(label => (
                    <Pressable
                      key={label}
                      accessibilityRole="button"
                      accessibilityState={{
                        selected: menu === label,
                      }}
                      onPress={() => selectMenu(label)}
                      style={styles.choiceRow}
                    >
                      <Text
                        style={[
                          fonts.p600,
                          styles.choiceText,
                          menu === label && styles.selectedChoice,
                        ]}
                      >
                        {menuLabel(label)}
                      </Text>

                      {menu === label && (
                        <Check
                          size={18}
                          color={tokens.green}
                          strokeWidth={2}
                        />
                      )}
                    </Pressable>
                  ))
                : SORTS.map(item => (
                    <Pressable
                      key={item.value}
                      accessibilityRole="button"
                      accessibilityState={{
                        selected: sort === item.value,
                      }}
                      onPress={() => {
                        setSort(item.value);
                        closeChooser();
                      }}
                      style={styles.choiceRow}
                    >
                      <Text
                        style={[
                          fonts.p600,
                          styles.choiceText,
                          sort === item.value && styles.selectedChoice,
                        ]}
                      >
                        {item.label}
                      </Text>

                      {sort === item.value && (
                        <Check
                          size={18}
                          color={tokens.green}
                          strokeWidth={2}
                        />
                      )}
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
  elevation: 2,
  shadowColor: tokens.ink,
  shadowOffset: { width: 0, height: 4 },
  shadowOpacity: 0.06,
  shadowRadius: 14,
} as const;

const styles = StyleSheet.create({
  canvas: {
    padding: 0,
    paddingHorizontal: 0,
    paddingTop: 0,
    paddingBottom: 0,
    gap: 0,
  },
  map: {
    flex: 1,
    overflow: 'hidden',
    backgroundColor: tokens.v2.map,
  },
  topControls: {
    position: 'absolute',
    top: 8,
    left: 0,
    right: 0,
    gap: 4,
  },
  searchBar: {
    height: 54,
    marginHorizontal: 16,
    paddingHorizontal: 16,
    borderRadius: 18,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 16,
    backgroundColor: tokens.white,
    elevation: 6,
    shadowColor: tokens.ink,
    shadowOffset: { width: 0, height: 12 },
    shadowOpacity: 0.12,
    shadowRadius: 32,
  },
  searchField: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  searchText: {
    flex: 1,
    fontSize: 16,
    letterSpacing: -0.18,
    color: tokens.v2.faint,
  },
  searchValue: {
    color: tokens.ink,
  },
  clear: {
    width: 28,
    height: 28,
    marginRight: -8,
    borderRadius: 14,
    backgroundColor: tokens.v2.pale,
    alignItems: 'center',
    justifyContent: 'center',
  },
  filters: {
    gap: 8,
    paddingHorizontal: 16,
    paddingVertical: 6,
    alignItems: 'center',
  },
  mapChip: {
    height: 38,
    paddingHorizontal: 15,
    borderRadius: 19,
    backgroundColor: tokens.white,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    ...chipShadow,
  },
  mapChipDark: {
    backgroundColor: tokens.ink,
  },
  mapChipText: {
    fontSize: 15,
    letterSpacing: -0.18,
  },
  temperatureChip: {
    height: 38,
    padding: 4,
    borderRadius: 19,
    backgroundColor: tokens.white,
    flexDirection: 'row',
    ...chipShadow,
  },
  temperatureItem: {
    height: 30,
    paddingHorizontal: 11,
    borderRadius: 15,
    alignItems: 'center',
    justifyContent: 'center',
  },
  temperatureItemActive: {
    backgroundColor: tokens.ink,
  },
  temperatureText: {
    fontSize: 14,
    letterSpacing: -0.18,
    color: tokens.v2.muted,
  },
  temperatureTextActive: {
    color: tokens.white,
  },
  sheetDock: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    maxHeight: '55%',
  },
  sheetDockExpanded: {
    maxHeight: '68%',
  },
  sheetControls: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'flex-end',
    gap: 8,
    marginHorizontal: 16,
    marginBottom: 4,
  },
  locate: {
    width: 46,
    height: 46,
    borderRadius: 14,
    backgroundColor: tokens.white,
    alignItems: 'center',
    justifyContent: 'center',
    ...chipShadow,
  },
  locatePill: {
    height: 40,
    paddingHorizontal: 14,
    borderRadius: 20,
    backgroundColor: tokens.white,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    ...chipShadow,
  },
  locateText: {
    fontSize: 14,
    letterSpacing: -0.18,
    color: tokens.ink,
  },
  message: {
    flex: 1,
    backgroundColor: tokens.white,
    padding: 12,
    borderRadius: 14,
    ...chipShadow,
  },
  messageText: {
    color: tokens.sale,
    fontSize: 12,
    lineHeight: 18,
  },
  bottomSheet: {
    flexShrink: 1,
    paddingBottom: 4,
    paddingHorizontal: 20,
    backgroundColor: tokens.white,
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    elevation: 10,
    shadowColor: tokens.ink,
    shadowOffset: { width: 0, height: -6 },
    shadowOpacity: 0.14,
    shadowRadius: 30,
  },
  handleTarget: {
    alignSelf: 'center',
    width: 88,
  },
  handleButton: {
    height: 25,
    alignItems: 'center',
    justifyContent: 'center',
  },
  handle: {
    width: 40,
    height: 5,
    borderRadius: 2.5,
    backgroundColor: tokens.v2.stroke,
  },
  sheetHeading: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    marginTop: 3,
  },
  headingMain: {
    flex: 1,
    gap: 2,
  },
  headingInline: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: 8,
  },
  sheetTitle: {
    flexShrink: 0,
    fontSize: 18,
    lineHeight: 24,
    letterSpacing: -0.36,
    color: tokens.ink,
  },
  sheetSubtitle: {
    fontSize: 13,
    lineHeight: 19,
    letterSpacing: -0.18,
    color: tokens.v2.muted,
  },
  inlineSubtitle: {
    flexShrink: 1,
  },
  sort: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
    paddingVertical: 4,
  },
  sortText: {
    fontSize: 14,
    letterSpacing: -0.18,
    color: tokens.v2.label,
  },
  board: {
    marginTop: 12,
  },
  cafeList: {
    flexGrow: 0,
    flexShrink: 1,
    marginTop: 4,
  },
  cafeListContent: {
    paddingBottom: 8,
  },
  expandedCard: {
    marginHorizontal: -12,
    paddingHorizontal: 12,
    paddingBottom: 14,
    borderRadius: 18,
    backgroundColor: tokens.bg,
  },
  sampleTitle: {
    fontSize: 14,
    lineHeight: 20,
    letterSpacing: -0.18,
    color: tokens.v2.label,
    marginBottom: 8,
  },
  sampleRow: {
    minHeight: 22,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    marginBottom: 10,
  },
  sampleName: {
    flex: 1,
    fontSize: 15,
    letterSpacing: -0.18,
    color: tokens.ink,
  },
  sampleSize: {
    fontSize: 13,
    color: tokens.v2.muted,
  },
  actions: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 6,
  },
  action: {
    flex: 1,
    minHeight: 50,
    paddingVertical: 0,
    borderRadius: 14,
  },
  actionOutline: {
    borderWidth: 1.5,
    borderColor: tokens.v2.stroke,
  },
  actionText: {
    fontSize: 16,
    letterSpacing: -0.32,
  },
  actionOutlineText: {
    color: tokens.ink,
  },
  empty: {
    paddingVertical: 12,
    gap: 4,
    alignItems: 'center',
  },
  emptyText: {
    fontSize: 13,
    lineHeight: 20,
    textAlign: 'center',
    color: tokens.v2.muted,
  },
  scrim: {
    flex: 1,
    backgroundColor: tokens.explore.sheetScrim,
  },
  choiceSheet: {
    backgroundColor: tokens.white,
    paddingHorizontal: 20,
    paddingTop: 10,
    paddingBottom: 0,
    gap: 14,
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    maxHeight: '80%',
  },
  grab: {
    alignSelf: 'center',
    width: 40,
    height: 5,
    borderRadius: 2.5,
    backgroundColor: tokens.v2.stroke,
  },
  choiceHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 6,
  },
  choiceTitle: {
    fontSize: 22,
    lineHeight: 29,
    letterSpacing: -0.55,
    color: tokens.ink,
  },
  reset: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  resetText: {
    fontSize: 14,
    letterSpacing: -0.18,
    color: tokens.v2.muted,
  },
  conditionBody: {
    gap: 20,
    paddingTop: 6,
    paddingBottom: 4,
  },
  conditionSection: {
    gap: 8,
  },
  sectionLabel: {
    fontSize: 14,
    lineHeight: 20,
    letterSpacing: -0.18,
    color: tokens.v2.label,
  },
  chipWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  filterChip: {
    height: 38,
    paddingHorizontal: 13.5,
    borderRadius: 19,
    borderWidth: 1.5,
    borderColor: tokens.v2.stroke,
    backgroundColor: tokens.white,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  filterChipInk: {
    backgroundColor: tokens.ink,
    borderColor: tokens.ink,
  },
  filterChipCheck: {
    backgroundColor: tokens.greenLight,
    borderColor: tokens.greenBright,
  },
  filterChipText: {
    fontSize: 15,
    letterSpacing: -0.18,
  },
  inkButton: {
    backgroundColor: tokens.ink,
    marginTop: 6,
  },
  inkButtonText: {
    letterSpacing: -0.34,
  },
  sizeList: {
    flexGrow: 0,
    flexShrink: 1,
  },
  choiceRow: {
    minHeight: 52,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderBottomWidth: 1,
    borderBottomColor: tokens.v2.pale,
  },
  choiceText: {
    fontSize: 16,
    letterSpacing: -0.18,
    color: tokens.ink,
  },
  selectedChoice: {
    color: tokens.green,
  },
});