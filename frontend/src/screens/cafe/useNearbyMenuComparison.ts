import { useResources } from '../../app/api';
import type { Cafe, Comparison, ComparisonItem, Menu } from '../../app/domain';
import type { ComparedMenuOption } from '../../navigation/types';
import { sizeGroupMembers } from '../../utils/sizeGroups';
import { priceSummary, type CafeSort } from '../map/exploreLogic';
import { useExploreSession } from '../map/exploreSession';

const normalizeName = (name: string) => name.replace(/\s/g, '').toLowerCase();
const normalizeSize = (size: string) => size === '기본' ? 'regular' : size.toLowerCase();

export function findComparedMenu(menus: Menu[], option: ComparedMenuOption) {
  // 비교 API는 아이스 접두사와 디카페인 여부를 메뉴명에서 분리하고 기본/Regular를 같은 사이즈로 봅니다.
  const name = normalizeName(option.menu.trim().replace(/^아이스\s+/, '').replace(/^디카페인\s*/, ''));
  const decaf = option.menu.includes('디카페인');
  const size = normalizeSize(option.size);
  return menus.filter(menu =>
    normalizeName(menu.name.replace(/^아이스\s+/, '').replace(/디카페인/g, '')) === name &&
    menu.name.includes('디카페인') === decaf &&
    normalizeSize(menu.size) === size &&
    menu.temperature === option.temperature &&
    Number.isFinite(menu.price) &&
    menu.price >= 0,
  ).sort((left, right) => left.price - right.price)[0];
}

// 비교 화면이 사이즈 칩을 만들고 묶음을 펼칠 때 쓰는 사이즈 이름들. 지도에서 받은 매장 메뉴의 사이즈를 함께 봅니다.
export function knownComparisonSizes(size: string | undefined, cafes: Cafe[]) {
  return [...new Set([
    'Regular', 'Large', ...(size ? [size] : []),
    ...cafes.flatMap(cafe => (cafe.menus ?? []).map(item => item.size)),
  ])];
}

// 묶음에 속한 사이즈마다 서버에 한 번씩 묻습니다. 서버가 같게 보는 이름(대소문자, 기본/Regular)은 한 번만 묻습니다.
export function comparisonRequestSizes(size: string, known: string[]) {
  const seen = new Set<string>();
  return sizeGroupMembers(size, known).filter(value => {
    const key = normalizeSize(value);
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

// 사이즈별 응답을 합쳐 매장마다 가장 싼 옵션 하나만 남깁니다.
export function mergeComparisons(menu: string, results: (Comparison | undefined)[]): Comparison | undefined {
  const loaded = results.filter((result): result is Comparison => !!result);
  if (!loaded.length) return undefined;
  const cheapest = new Map<string, ComparisonItem>();
  for (const item of loaded.flatMap(result => result.items ?? [])) {
    const current = cheapest.get(item.cafeId);
    if (!current || item.price < current.price) cheapest.set(item.cafeId, item);
  }
  const items = [...cheapest.values()];
  return { menuName: loaded[0].menuName ?? menu, ...priceSummary(items.map(item => item.price)), items };
}

export function useNearbyMenuComparison(
  menu: string | undefined,
  size: string | undefined,
  temperature: string | undefined,
  sort: CafeSort = 'price',
) {
  const center = useExploreSession(state => state.center);
  const cafes = useExploreSession(state => state.cafes);
  const enabled = !!menu && !!size && (temperature === 'ICE' || temperature === 'HOT');
  const sizes = size ? comparisonRequestSizes(size, knownComparisonSizes(size, cafes)) : [undefined];
  const result = useResources<Comparison>(
    '/api/menus/compare',
    sizes.map(value => ({ menu, size: value, temperature, ...center, radius: 1000, sort })),
    enabled,
  );
  const data = menu ? mergeComparisons(menu, result.data) : undefined;
  const summary = data ? priceSummary(data.items.map(item => item.price)) : null;
  return { ...result, data, summary };
}
