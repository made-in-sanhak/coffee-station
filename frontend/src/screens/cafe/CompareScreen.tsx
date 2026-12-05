import React, { useMemo, useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useResource } from '../../app/api';
import type { Comparison, ComparisonItem } from '../../app/domain';
import { Chip, Empty, Notice, Screen, V2PriceBoard, V2PriceRow, V2Segment, formatMoney, tokens } from '../../app/ui';
import ExploreIcon from '../../components/map/ExploreIcon';
import type { RootStackScreenProps } from '../../navigation/types';
import { usePersonalStore } from '../../store/personalStore';
import { cafePrice, distanceLabel, MENU_CHOICES, priceSummary, sizeLabel, temperatureLabel, type CafeSort } from '../map/exploreLogic';
import { useExploreSession } from '../map/exploreSession';

const SORTS: { value: CafeSort; label: string }[] = [
  { value: 'price', label: '가격순' },
  { value: 'distance', label: '거리순' },
  { value: 'rating', label: '평점순' },
];
const TEMPERATURES = [
  { value: 'ICE', label: '아이스' },
  { value: 'HOT', label: '핫' },
] as const;

export default function CompareScreen({ navigation, route }: RootStackScreenProps<'Compare'>) {
  const preferences = usePersonalStore(state => state.preferences);
  const center = useExploreSession(state => state.center);
  const cafes = useExploreSession(state => state.cafes);
  const [menu, setMenu] = useState(route.params?.menu ?? preferences.menus[0] ?? '아이스 아메리카노');
  const [size, setSize] = useState(route.params?.size ?? (preferences.sizes[0] === 'Large' ? 'Large' : 'Regular'));
  const [sort, setSort] = useState<CafeSort>('price');
  const [chooser, setChooser] = useState<'menu' | 'sort' | null>(null);
  const [selectedTemperature, setSelectedTemperature] = useState<string | undefined>(route.params?.temperature);
  const temperature = selectedTemperature ?? (menu.trim().startsWith('아이스 ') ? 'ICE' : preferences.temperatures[0] ?? 'ICE');
  const result = useResource<Comparison>('/api/menus/compare', { menu, size, temperature, ...center, radius: 1000, sort });
  const items = useMemo<ComparisonItem[]>(() => {
    const actual = result.data?.items ?? cafes.flatMap(cafe => {
      const price = cafePrice(cafe, menu, size, temperature);
      return price === null ? [] : [{
        cafeId: cafe.id, cafeName: cafe.name, rating: cafe.rating, distance: cafe.distance, price, size, temperature,
      }];
    });
    return [...actual].filter(item => Number.isFinite(item.price) && item.price >= 0).sort((left, right) =>
      sort === 'price' ? left.price - right.price
        : sort === 'rating' ? (right.rating ?? -1) - (left.rating ?? -1) ||
            (left.distance ?? Infinity) - (right.distance ?? Infinity) || left.price - right.price
          : (left.distance ?? Infinity) - (right.distance ?? Infinity),
    );
  }, [result.data, cafes, menu, size, temperature, sort]);
  const prices = items.map(item => item.price).sort((a, b) => a - b);
  const summary = priceSummary(prices);
  const unknown = cafes.filter(cafe => !items.some(item => item.cafeId === cafe.id));
  const sizes = [...new Set(['Regular', 'Large', size, ...cafes.flatMap(cafe => (cafe.menus ?? []).map(item => item.size))])];
  const today = new Date().toLocaleDateString('en-CA');
  const todayCount = items.filter(item => item.checkedAt && new Date(item.checkedAt).toLocaleDateString('en-CA') === today).length;
  const openCafe = (id: string) => navigation.navigate('CafeDetail', { cafeId: id, cafe: cafes.find(cafe => cafe.id === id) });
  const horizontalPosition = (price: number) => {
    const range = (summary.max ?? 0) - (summary.min ?? 0);
    return 4 + (range > 0 ? ((price - (summary.min ?? 0)) / range) * 92 : 46);
  };

  return (
    <Screen navigation={navigation} title="메뉴 가격 비교" contentStyle={styles.content}>
      <View style={styles.heading}>
        <View style={styles.headingInfo}>
          <Text style={styles.menuName}>{menu.replace(/^아이스\s+/, '')}</Text>
          <View style={styles.criteria}>
            <Text style={styles.tag}>{temperatureLabel(temperature)}</Text>
            <Text style={styles.tag}>{sizeLabel(size)}</Text>
            <Text style={styles.meta}>· 내 주변 {items.length + unknown.length}곳</Text>
          </View>
        </View>
        <Chip testID="compare-menu" label="조건 변경" onPress={() => setChooser('menu')} />
      </View>
      <V2PriceBoard summary={summary} averageTestID="comparison-average">
        {summary.average !== null && (
          <View style={styles.priceGraph} accessibilityLabel={'가격 범위 ' + formatMoney(summary.min) + '부터 ' + formatMoney(summary.max)}>
            <View style={styles.rangeTrack} />
            <View style={[styles.averageLine, { left: horizontalPosition(summary.average) + '%' }]}>
              <Text style={styles.averageLabel}>평균</Text>
            </View>
            {items.map((item, index) => (
              <Pressable key={item.cafeId} onPress={() => openCafe(item.cafeId)} accessibilityRole="button"
                accessibilityLabel={item.cafeName + ' 가격판에서 보기'}
                style={[styles.graphPoint, { left: horizontalPosition(item.price) + '%' },
                  index % 2 === 0 ? styles.graphPointUpper : styles.graphPointLower,
                  item.price === summary.min && styles.graphPointLowest]}>
                <Text numberOfLines={1} style={styles.graphPointText}>{item.cafeName.charAt(0)}</Text>
              </Pressable>
            ))}
          </View>
        )}
      </V2PriceBoard>
      <View style={styles.heading}>
        <Text style={styles.sectionTitle}>매장별 가격</Text>
        <Pressable accessibilityLabel="매장별 가격 정렬" accessibilityRole="button" onPress={() => setChooser('sort')} style={styles.sort}>
          <Text style={styles.meta}>{SORTS.find(item => item.value === sort)?.label}</Text><ExploreIcon name="chevronDown" />
        </Pressable>
      </View>
      <View>
        {items.map(item => (
          <V2PriceRow key={item.cafeId} name={item.cafeName} meta={distanceLabel(item.distance)}
            badge={item.source === 'OWNER' ? '점주 확인' : item.source === 'DEMO' ? '시연 가격' : undefined}
            price={item.price} average={summary.average} lowest={item.price === summary.min}
            rank={sort === 'price' ? prices.indexOf(item.price) + 1 : undefined}
            accessibilityLabel={item.cafeName + ' ' + formatMoney(item.price) + ' 상세'} onPress={() => openCafe(item.cafeId)} />
        ))}
        {unknown.map(cafe => (
          <V2PriceRow key={cafe.id} name={cafe.name} meta={distanceLabel(cafe.distance)} price={null}
            accessibilityLabel={cafe.name + ' 가격 미등록 상세'} onPress={() => openCafe(cafe.id)} />
        ))}
        {!items.length && !unknown.length && (
          <Empty message={result.loading ? '메뉴 가격을 불러오는 중입니다.' : '아직 비교할 메뉴 가격이 없습니다.'} onRetry={result.reload} />
        )}
      </View>
      <View style={styles.source}>
        <ExploreIcon name="shield" />
        <Text style={styles.sourceText}>가격은 지점마다 다를 수 있어요. 출처와 확인일은 카페 상세에서 볼 수 있어요.
          {todayCount > 0 ? ' · 오늘 확인 ' + todayCount + '곳' : ''}
        </Text>
      </View>
      {result.error && !items.length ? <Notice>{result.error}</Notice> : null}
      <Modal visible={chooser !== null} transparent animationType="slide" onRequestClose={() => setChooser(null)}>
        <Pressable style={styles.scrim} accessibilityLabel="선택 창 닫기" onPress={() => setChooser(null)} />
        <View style={styles.menuSheet} accessibilityViewIsModal>
          <Text style={styles.sectionTitle}>{chooser === 'menu' ? '비교 조건' : '매장별 가격 정렬'}</Text>
          <ScrollView keyboardShouldPersistTaps="handled">
            {chooser === 'menu' && (
              <>
                <Text style={styles.meta}>온도</Text>
                <V2Segment items={TEMPERATURES} value={temperature} onChange={setSelectedTemperature} />
                <Text style={styles.meta}>사이즈</Text>
                <V2Segment items={sizes.map(value => ({ value, label: sizeLabel(value) }))} value={size} onChange={setSize} />
                <Text style={styles.meta}>메뉴</Text>
                {[...new Set([...MENU_CHOICES, menu])].map(label => (
                  <Pressable key={label} accessibilityRole="button" accessibilityState={{ selected: menu === label }}
                    onPress={() => {
                      setMenu(label);
                      setSelectedTemperature(current => current === undefined || !label.startsWith('아이스 ') ? current : 'ICE');
                      setChooser(null);
                    }}
                    style={styles.menuOption}>
                    <Text style={[styles.optionLabel, menu === label && styles.selected]}>{label}</Text>
                  </Pressable>
                ))}
              </>
            )}
            {chooser === 'sort' && SORTS.map(item => (
              <Pressable key={item.value} accessibilityRole="button" accessibilityLabel={item.label}
                accessibilityState={{ selected: sort === item.value }}
                onPress={() => { setSort(item.value); setChooser(null); }} style={styles.menuOption}>
                <Text style={[styles.optionLabel, item.value === sort && styles.selected]}>{item.label}</Text>
              </Pressable>
            ))}
          </ScrollView>
        </View>
      </Modal>
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: { gap: 14 },
  heading: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  headingInfo: { flex: 1, gap: 6 },
  menuName: { fontFamily: tokens.font, fontSize: 22, fontWeight: '800', color: tokens.ink },
  criteria: { flexDirection: 'row', alignItems: 'center', gap: 5, flexWrap: 'wrap' },
  tag: { backgroundColor: tokens.v2.pale, paddingHorizontal: 8, paddingVertical: 4, borderRadius: 10, fontFamily: tokens.font, color: tokens.v2.label, fontWeight: '700', fontSize: 13 },
  meta: { fontFamily: tokens.font, color: tokens.v2.muted, fontSize: 13, lineHeight: 22 },
  sectionTitle: { fontFamily: tokens.font, color: tokens.ink, fontWeight: '800', fontSize: 19 },
  sort: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  priceGraph: { height: 68, marginHorizontal: 7 },
  rangeTrack: { position: 'absolute', height: 4, top: 35, left: 0, right: 0, borderRadius: 2, backgroundColor: tokens.onDarkMuted },
  averageLine: { position: 'absolute', width: 1, height: 45, top: 15, backgroundColor: tokens.onDarkMuted },
  averageLabel: { position: 'absolute', width: 32, left: -16, top: -15, textAlign: 'center', color: tokens.white, fontFamily: tokens.font, fontWeight: '700', fontSize: 11 },
  graphPoint: { width: 20, height: 20, marginLeft: -10, position: 'absolute', borderRadius: 10, backgroundColor: tokens.white, alignItems: 'center', justifyContent: 'center' },
  graphPointUpper: { top: 18 },
  graphPointLower: { top: 40 },
  graphPointLowest: { backgroundColor: tokens.deal },
  graphPointText: { color: tokens.ink, fontFamily: tokens.font, fontWeight: '800', fontSize: 10 },
  source: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  sourceText: { flex: 1, fontFamily: tokens.font, fontSize: 12, color: tokens.v2.muted },
  scrim: { flex: 1, backgroundColor: tokens.scrim },
  menuSheet: { backgroundColor: tokens.white, padding: 20, paddingBottom: 30, gap: 10, borderTopLeftRadius: 24, borderTopRightRadius: 24, maxHeight: '74%' },
  menuOption: { paddingVertical: 13, borderBottomWidth: 1, borderBottomColor: tokens.v2.stroke },
  optionLabel: { fontFamily: tokens.font, fontSize: 15, color: tokens.ink },
  selected: { color: tokens.green, fontWeight: '700' },
});
