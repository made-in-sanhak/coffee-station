import { useResources } from '../../app/api';
import type { Cafe, Comparison, ComparisonItem, Menu } from '../../app/domain';
import type { ComparedMenuOption } from '../../navigation/types';
import { sizeGroupServerNames } from '../../utils/sizeGroups';
import { canonicalMenu, priceSummary, type CafeSort } from '../map/exploreLogic';
import { useExploreSession } from '../map/exploreSession';

const normalizeSize = (size: string) => size === '기본' ? 'regular' : size.toLowerCase();

export function findComparedMenu(menus: Menu[], option: ComparedMenuOption) {
  // 비교 API는 아이스 접두사와 디카페인 여부를 메뉴명에서 분리하고 기본/Regular를 같은 사이즈로 봅니다.
  const name = canonicalMenu(option.menu.replace(/디카페인/g, ''));
  const decaf = option.menu.includes('디카페인');
  const size = normalizeSize(option.size);
  return menus.filter(menu =>
    menu.available !== false && canonicalMenu(menu.name.replace(/디카페인/g, '')) === name &&
    menu.name.includes('디카페인') === decaf &&
    normalizeSize(menu.size) === size &&
    menu.temperature === option.temperature &&
    Number.isFinite(menu.price) &&
    menu.price >= 0,
  ).sort((left, right) => left.price - right.price)[0];
}

// 비교 화면이 사이즈 칩을 만들 때 쓰는 사이즈 이름들. 지도에서 받은 매장 메뉴의 사이즈를 함께 봅니다.
// 칩 목록에만 쓰고, 서버에 묻는 사이즈는 comparisonRequestSizes가 지도와 상관없이 정합니다.
export function knownComparisonSizes(size: string | undefined, cafes: Cafe[]) {
  return [...new Set([
    'Regular', 'Large', ...(size ? [size] : []),
    ...cafes.flatMap(cafe => (cafe.menus ?? []).map(item => item.size)),
  ])];
}

// 묶음에 속한 사이즈마다 서버에 한 번씩 묻습니다. 목록은 sizeGroups의 고정 표기라서
// 홈에서 바로 열든 지도를 거쳐 열든 같은 요청을 보냅니다. 서버가 같게 보는 이름(대소문자, 기본/Regular)은 한 번만 묻습니다.
export function comparisonRequestSizes(size: string) {
  const seen = new Set<string>();
  return sizeGroupServerNames(size).filter(value => {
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

// 사이즈별 요청이 모두 성공했을 때만 합친 통계를 돌려줍니다. 일부만 받은 채로 최저가·평균을 내면
// 빠진 매장이 있는 통계를 전체 결과처럼 보이게 되므로, 하나라도 실패하면 결과를 비우고 오류를 알립니다.
export function settleComparisons(
  menu: string | undefined,
  results: (Comparison | undefined)[],
  error: string | null,
): { data: Comparison | undefined; error: string | null } {
  if (error) {
    const partial = results.some(result => result !== undefined);
    return { data: undefined, error: partial ? PARTIAL_COMPARISON_ERROR : error };
  }
  if (!menu || results.some(result => result === undefined)) return { data: undefined, error: null };
  return { data: mergeComparisons(menu, results), error: null };
}

export const PARTIAL_COMPARISON_ERROR = '일부 사이즈의 가격을 불러오지 못해 비교 통계를 만들지 않았어요. 다시 불러와 주세요.';

export function useNearbyMenuComparison(
  menu: string | undefined,
  size: string | undefined,
  temperature: string | undefined,
  sort: CafeSort = 'price',
) {
  const center = useExploreSession(state => state.center);
  const enabled = !!menu && !!size && (temperature === 'ICE' || temperature === 'HOT');
  const sizes = size ? comparisonRequestSizes(size) : [undefined];
  // 비교 API는 공백만 없애므로, 두 표기가 모두 등록된 경우 매장별 최저가로 합친다.
  const names = menu && canonicalMenu(menu) === '카라멜마키아또'
    ? ['카라멜 마키아또', '카라멜 마끼아또'] : [menu];
  const result = useResources<Comparison>(
    '/api/menus/compare',
    names.flatMap(name => sizes.map(value => ({ menu: name, size: value, temperature, ...center, radius: 1000, sort }))),
    enabled,
  );
  const { data, error } = settleComparisons(menu, result.data, result.error);
  const summary = data ? priceSummary(data.items.map(item => item.price)) : null;
  return { ...result, data, error, summary };
}
