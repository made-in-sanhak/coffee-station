import React, { useMemo, useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';
import { Check, ChevronDown, Flame, Info, SlidersHorizontal, Snowflake } from 'lucide-react-native';
import type { ComparisonItem } from '../../app/domain';
import { Button, Empty, Notice, Screen, SheetBottomInset, formatMoney, tokens } from '../../app/ui';
import { ChoiceSegment, RankedPriceRow, StatsBoard, fonts } from '../../components/map/ExploreParts';
import { storeBrand } from '../../components/map/storeBrand';
import type { RootStackScreenProps } from '../../navigation/types';
import { usePersonalStore } from '../../store/personalStore';
import {
  cheapestMenu, distanceLabel, isDemoSource, MENU_CHOICES, priceSummary, temperatureLabel, walkLabel,
  type CafeSort,
} from '../map/exploreLogic';
import { useExploreSession } from '../map/exploreSession';
import { sizeChoiceLabel, sizeChoices, sizeChoiceValue, sizeGroupMembers } from '../../utils/sizeGroups';
import { knownComparisonSizes, useNearbyMenuComparison } from './useNearbyMenuComparison';

const SORTS: { value: CafeSort; label: string }[] = [
  { value: 'price', label: '가격순' },
  { value: 'distance', label: '거리순' },
  { value: 'rating', label: '평점순' },
];
const TEMPERATURES = [
  { value: 'ICE', label: '아이스', icon: Snowflake },
  { value: 'HOT', label: '핫', icon: Flame },
] as const;
const VERIFIED_SOURCES = ['OWNER', 'RECEIPT'];
// 온도를 고르면 메뉴 이름도 그 온도에 맞춥니다. 핫에서는 '아이스 ' 이름을 빼고, 아이스에서는 목록의 아이스 이름으로 돌립니다.
const menuForTemperature = (label: string, temperature: string) =>
  temperature === 'HOT' ? label.replace(/^아이스\s+/, '')
    : temperature === 'ICE' && MENU_CHOICES.includes('아이스 ' + label) ? '아이스 ' + label : label;

// 가격판 아래 가격 범위 막대(04): 왼쪽이 최저, 오른쪽이 최고입니다. 매장 점은 가격 순서대로 위아래를 번갈아 놓습니다.
function PriceRange({ items, min, max, average, onOpen }: {
  items: ComparisonItem[];
  min: number;
  max: number;
  average: number;
  onOpen: (cafeId: string) => void;
}) {
  const position = (price: number) => (max > min ? ((price - min) / (max - min)) * 100 : 50) + '%';
  const points = [...items].sort((left, right) => left.price - right.price);
  return (
    <View style={styles.range} accessibilityLabel={'가격 범위 ' + formatMoney(min) + '부터 ' + formatMoney(max)}>
      <View style={styles.rangeTrack}>
        <Svg width="100%" height={4}>
          <Defs>
            <LinearGradient id="compare-range" x1="0" y1="0" x2="1" y2="0">
              <Stop offset="0" stopColor={tokens.deal} stopOpacity={1} />
              <Stop offset="1" stopColor={tokens.white} stopOpacity={0.25} />
            </LinearGradient>
          </Defs>
          <Rect width="100%" height={4} rx={2} fill="url(#compare-range)" />
        </Svg>
      </View>
      <View pointerEvents="box-none" style={styles.rangeArea}>
        <View pointerEvents="none" style={[styles.averageMark, { left: position(average) }]}>
          <Text style={[fonts.p700, styles.averageLabel]}>평균</Text>
          <View style={styles.averageLine} />
        </View>
        {points.map((item, index) => (
          <Pressable key={item.cafeId} onPress={() => onOpen(item.cafeId)} accessibilityRole="button"
            accessibilityLabel={item.cafeName + ' 가격판에서 보기'}
            style={[styles.point, { left: position(item.price) }, index % 2 === 0 ? styles.pointUpper : styles.pointLower,
              item.price === min && styles.pointLowest]}>
            <Text numberOfLines={1} style={[fonts.p800, styles.pointText]}>{storeBrand(item.cafeName).letter}</Text>
          </Pressable>
        ))}
      </View>
    </View>
  );
}

export default function CompareScreen({ navigation, route }: RootStackScreenProps<'Compare'>) {
  const preferences = usePersonalStore(state => state.preferences);
  const cafes = useExploreSession(state => state.cafes);
  const [menu, setMenu] = useState(() => {
    const initial = route.params?.menu ?? preferences.menus[0] ?? '아이스 아메리카노';
    return route.params?.temperature ? menuForTemperature(initial, route.params.temperature) : initial;
  });
  const [size, setSize] = useState(route.params?.size ?? (preferences.sizes[0] === 'Large' ? 'Large' : 'Regular'));
  const [sort, setSort] = useState<CafeSort>('price');
  const [chooser, setChooser] = useState<'menu' | 'sort' | null>(null);
  const [selectedTemperature, setSelectedTemperature] = useState<string | undefined>(route.params?.temperature);
  const temperature = selectedTemperature ?? (menu.trim().startsWith('아이스 ') ? 'ICE' : preferences.temperatures[0] ?? 'ICE');
  const result = useNearbyMenuComparison(menu, size, temperature, sort);
  // 사이즈 칩은 비슷한 크기끼리 묶어 보여 주고(utils/sizeGroups), 가격은 묶음에 속한 실제 사이즈 중 가장 싼 것을 씁니다.
  const sizes = useMemo(() => knownComparisonSizes(size, cafes), [size, cafes]);
  const sizeMembers = useMemo(() => sizeGroupMembers(size, sizes), [size, sizes]);
  const items = useMemo<ComparisonItem[]>(() => {
    const actual = result.data?.items ?? cafes.flatMap(cafe => {
      const option = cheapestMenu(cafe, menu, sizeMembers, temperature);
      return option === null ? [] : [{
        cafeId: cafe.id, cafeName: cafe.name, rating: cafe.rating, distance: cafe.distance, price: option.price,
        size: option.size, temperature,
        // 지도에서 받은 시연 가격도 목록에서 '시연 가격'으로 보이게 출처를 함께 넘깁니다.
        source: option.isDemo ? 'DEMO' : option.source,
      }];
    });
    return [...actual].filter(item => Number.isFinite(item.price) && item.price >= 0).sort((left, right) =>
      sort === 'price' ? left.price - right.price
        : sort === 'rating' ? (right.rating ?? -1) - (left.rating ?? -1) ||
            (left.distance ?? Infinity) - (right.distance ?? Infinity) || left.price - right.price
          : (left.distance ?? Infinity) - (right.distance ?? Infinity),
    );
  }, [result.data, cafes, menu, sizeMembers, temperature, sort]);
  const prices = items.map(item => item.price).sort((a, b) => a - b);
  const summary = result.summary ?? priceSummary(prices);
  const unknown = cafes.filter(cafe => !items.some(item => item.cafeId === cafe.id));
  // 상세에는 그 매장에서 실제로 비교한 사이즈를 넘겨, 상세가 같은 메뉴 옵션을 찾게 합니다.
  const openCafe = (id: string, hasPrice = true) => navigation.navigate('CafeDetail', {
    cafeId: id,
    cafe: cafes.find(cafe => cafe.id === id),
    ...(hasPrice && (temperature === 'HOT' || temperature === 'ICE')
      ? { comparedOption: { menu, size: items.find(item => item.cafeId === id)?.size ?? size, temperature } }
      : {}),
  });
  const hasDemo = items.some(item => isDemoSource(item.source));
  // 디자인 문구는 확인된 출처(점주 등록·영수증)만 있을 때 씁니다. 시연 가격을 확인된 가격처럼 말하지 않습니다.
  const sourceNote = hasDemo ? '시연 가격이 섞여 있어요. 확인된 가격만 점주 등록·영수증 인증을 기준으로 해요'
    : items.length && items.every(item => VERIFIED_SOURCES.includes(item.source ?? '')) ? '가격은 점주 등록과 영수증 인증을 기준으로 해요'
      : '가격은 지점마다 다를 수 있어요. 출처와 확인일은 카페 상세에서 볼 수 있어요.';
  const closeChooser = () => setChooser(null);
  // 온도를 직접 고르면 그 온도에 맞는 메뉴만 보여 줍니다. 아직 고르지 않았으면 메뉴 이름이 온도를 정합니다.
  const menuChoices = [...new Set([...MENU_CHOICES, menu].map(label =>
    selectedTemperature ? menuForTemperature(label, temperature) : label))];
  const changeTemperature = (value: string) => {
    setSelectedTemperature(value);
    setMenu(current => menuForTemperature(current, value));
  };

  return (
    <Screen navigation={navigation} title="메뉴 가격 비교" contentStyle={styles.content}>
      <View style={styles.heading}>
        <View style={styles.headingInfo}>
          <Text style={[fonts.p800, styles.menuName]}>{menu.replace(/^아이스\s+/, '')}</Text>
          <View style={styles.criteria}>
            <View style={styles.tag}><Text style={[fonts.p700, styles.tagText]}>{temperatureLabel(temperature)}</Text></View>
            <View style={styles.tag}><Text style={[fonts.p700, styles.tagText]}>{sizeChoiceLabel(size)}</Text></View>
            <Text style={[fonts.p400, styles.meta]}>· 내 주변 {items.length + unknown.length}곳</Text>
          </View>
        </View>
        <Pressable testID="compare-menu" accessibilityRole="button" accessibilityLabel="조건 변경"
          onPress={() => setChooser('menu')} style={styles.change}>
          <SlidersHorizontal size={16} color={tokens.ink} strokeWidth={2} />
          <Text style={[fonts.p700, styles.changeText]}>조건 변경</Text>
        </Pressable>
      </View>
      <StatsBoard summary={summary} variant="compare" averageTestID="comparison-average">
        {summary.average !== null && summary.min !== null && summary.max !== null && (
          <PriceRange items={items} min={summary.min} max={summary.max} average={summary.average} onOpen={openCafe} />
        )}
      </StatsBoard>
      <View style={styles.sectionHeading}>
        <Text style={[fonts.p800, styles.sectionTitle]}>매장별 가격</Text>
        <Pressable accessibilityLabel="매장별 가격 정렬" accessibilityRole="button" onPress={() => setChooser('sort')}
          hitSlop={8} style={styles.sort}>
          <Text style={[fonts.p600, styles.sortText]}>{SORTS.find(item => item.value === sort)?.label}</Text>
          <ChevronDown size={16} color={tokens.v2.muted} strokeWidth={2} />
        </Pressable>
      </View>
      <View style={styles.list}>
        {items.map((item, index) => {
          const lowest = item.price === summary.min;
          return (
            <RankedPriceRow key={item.cafeId} name={item.cafeName}
              meta={[distanceLabel(item.distance), walkLabel(item.distance)].filter(Boolean).join(' · ')}
              note={isDemoSource(item.source) ? '시연 가격 · 확인일 미확인' : undefined}
              pill={lowest ? { label: '최저', tone: 'lowest' } : item.source === 'OWNER' ? { label: '점주 확인', tone: 'owner' } : undefined}
              price={item.price} average={summary.average} lowest={lowest} divider={index > 0}
              rank={sort === 'price' ? prices.indexOf(item.price) + 1 : undefined}
              accessibilityLabel={item.cafeName + ' ' + formatMoney(item.price) + ' 상세'} onPress={() => openCafe(item.cafeId)} />
          );
        })}
        {unknown.map((cafe, index) => (
          <RankedPriceRow key={cafe.id} name={cafe.name} price={null} divider={items.length + index > 0}
            meta={[distanceLabel(cafe.distance), walkLabel(cafe.distance)].filter(Boolean).join(' · ')}
            accessibilityLabel={cafe.name + ' 가격 미등록 상세'} onPress={() => openCafe(cafe.id, false)} />
        ))}
        {!items.length && !unknown.length && (
          <Empty message={result.loading ? '메뉴 가격을 불러오는 중입니다.' : '아직 비교할 메뉴 가격이 없습니다.'} onRetry={result.reload} />
        )}
      </View>
      <View style={styles.source}>
        <Info size={16} color={tokens.v2.muted} strokeWidth={2} />
        <Text style={[fonts.p400, styles.sourceText]}>{sourceNote}</Text>
      </View>
      {result.error ? (
        <View style={styles.failure} accessibilityLiveRegion="polite">
          {/* 실패를 숨기지 않습니다. 지도에서 받은 가격이 보이더라도 서버 비교가 빠졌음을 알리고 다시 묻게 합니다. */}
          <Notice>{items.length ? `${result.error} 지금은 지도에서 받은 가격으로 보여 드려요.` : result.error}</Notice>
          <Button label="다시 불러오기" variant="outline" onPress={result.reload} />
        </View>
      ) : null}
      <Modal visible={chooser !== null} transparent animationType="slide" onRequestClose={closeChooser}>
        <Pressable style={styles.scrim} accessibilityLabel="선택 창 닫기" onPress={closeChooser} />
        <View style={styles.sheet} accessibilityViewIsModal>
          <View style={styles.grab} />
          <Text style={[fonts.p800, styles.sheetTitle]}>{chooser === 'menu' ? '비교 조건' : '매장별 가격 정렬'}</Text>
          <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.sheetBody}>
            {chooser === 'menu' && (
              <>
                <View style={styles.sheetSection}>
                  <Text style={[fonts.p700, styles.sheetLabel]}>온도</Text>
                  <ChoiceSegment items={TEMPERATURES} value={temperature} onChange={changeTemperature} />
                </View>
                <View style={styles.sheetSection}>
                  <Text style={[fonts.p700, styles.sheetLabel]}>사이즈</Text>
                  <ChoiceSegment items={sizeChoices(sizes)} value={sizeChoiceValue(size)} onChange={setSize} />
                </View>
                <View>
                  <Text style={[fonts.p700, styles.sheetLabel]}>메뉴</Text>
                  {menuChoices.map(label => (
                    <Pressable key={label} accessibilityRole="button" accessibilityState={{ selected: menu === label }}
                      onPress={() => {
                        setMenu(label);
                        setSelectedTemperature(current => current === undefined || !label.startsWith('아이스 ') ? current : 'ICE');
                        closeChooser();
                      }}
                      style={styles.option}>
                      <Text style={[fonts.p600, styles.optionText, menu === label && styles.optionSelected]}>{label}</Text>
                      {menu === label && <Check size={18} color={tokens.green} strokeWidth={2} />}
                    </Pressable>
                  ))}
                </View>
              </>
            )}
            {chooser === 'sort' && SORTS.map(item => (
              <Pressable key={item.value} accessibilityRole="button" accessibilityLabel={item.label}
                accessibilityState={{ selected: sort === item.value }}
                onPress={() => { setSort(item.value); closeChooser(); }} style={styles.option}>
                <Text style={[fonts.p600, styles.optionText, item.value === sort && styles.optionSelected]}>{item.label}</Text>
                {item.value === sort && <Check size={18} color={tokens.green} strokeWidth={2} />}
              </Pressable>
            ))}
          </ScrollView>
          <SheetBottomInset />
        </View>
      </Modal>
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: { paddingTop: 0, gap: 0 },
  failure: { gap: 8, marginTop: 12 },
  heading: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', gap: 8, marginBottom: 16 },
  headingInfo: { flex: 1, gap: 6 },
  menuName: { fontSize: 22, lineHeight: 28.6, letterSpacing: -0.55, color: tokens.ink },
  criteria: { flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap' },
  tag: { height: 26, paddingHorizontal: 9, borderRadius: 8, backgroundColor: tokens.v2.pale, justifyContent: 'center' },
  tagText: { fontSize: 13, lineHeight: 18.85, letterSpacing: -0.13, color: tokens.v2.label },
  meta: { fontSize: 13, lineHeight: 18.85, letterSpacing: -0.18, color: tokens.v2.muted },
  change: {
    height: 32, paddingHorizontal: 11, borderRadius: 10, borderWidth: 1.5, borderColor: tokens.v2.stroke,
    backgroundColor: tokens.white, flexDirection: 'row', alignItems: 'center', gap: 4,
  },
  changeText: { fontSize: 13, letterSpacing: -0.26, color: tokens.ink },
  range: { height: 53, marginTop: 3 },
  rangeTrack: { position: 'absolute', top: 28.5, left: 8, right: 8, height: 4 },
  rangeArea: { position: 'absolute', top: 0, bottom: 0, left: 8, right: 8 },
  averageMark: { position: 'absolute', top: 0, width: 40, marginLeft: -20, alignItems: 'center' },
  averageLabel: { fontSize: 11, lineHeight: 16, letterSpacing: -0.18, color: tokens.onDarkStrong },
  averageLine: { width: 2, height: 28, marginTop: 0.5, backgroundColor: tokens.white },
  point: {
    position: 'absolute', width: 22, height: 18, marginLeft: -11, borderRadius: 5,
    backgroundColor: tokens.white, alignItems: 'center', justifyContent: 'center',
  },
  pointUpper: { top: 10.5 },
  pointLower: { top: 34.5 },
  pointLowest: { backgroundColor: tokens.deal },
  pointText: { fontSize: 10, lineHeight: 14.5, letterSpacing: -0.18, color: tokens.ink },
  sectionHeading: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 26, marginBottom: 12,
  },
  sectionTitle: { fontSize: 19, lineHeight: 25.65, letterSpacing: -0.38, color: tokens.ink },
  sort: { flexDirection: 'row', alignItems: 'center', gap: 2 },
  sortText: { fontSize: 14, letterSpacing: -0.18, color: tokens.v2.muted },
  list: { marginBottom: 8 },
  source: { flexDirection: 'row', alignItems: 'flex-start', gap: 4 },
  sourceText: { flex: 1, fontSize: 12, lineHeight: 16.8, letterSpacing: -0.18, color: tokens.v2.muted },
  scrim: { flex: 1, backgroundColor: tokens.explore.sheetScrim },
  sheet: {
    // 아래 여백은 마지막 칸 사이 간격(14)과 SheetBottomInset(제스처 바 높이)이 맡습니다.
    backgroundColor: tokens.white, paddingHorizontal: 20, paddingTop: 10, paddingBottom: 0, gap: 14,
    borderTopLeftRadius: 28, borderTopRightRadius: 28, maxHeight: '80%',
  },
  grab: { alignSelf: 'center', width: 40, height: 5, borderRadius: 2.5, backgroundColor: tokens.v2.stroke },
  sheetTitle: { fontSize: 22, lineHeight: 28.6, letterSpacing: -0.55, color: tokens.ink },
  sheetBody: { gap: 20, paddingTop: 6, paddingBottom: 4 },
  sheetSection: { gap: 8 },
  sheetLabel: { fontSize: 14, lineHeight: 20.3, letterSpacing: -0.18, color: tokens.v2.label },
  option: {
    minHeight: 52, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    borderBottomWidth: 1, borderBottomColor: tokens.v2.pale,
  },
  optionText: { fontSize: 16, letterSpacing: -0.18, color: tokens.ink },
  optionSelected: { color: tokens.green },
});
