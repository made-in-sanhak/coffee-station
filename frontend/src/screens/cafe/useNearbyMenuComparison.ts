import { useResource } from '../../app/api';
import type { Comparison, Menu } from '../../app/domain';
import type { ComparedMenuOption } from '../../navigation/types';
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

export function useNearbyMenuComparison(
  menu: string | undefined,
  size: string | undefined,
  temperature: string | undefined,
  sort: CafeSort = 'price',
) {
  const center = useExploreSession(state => state.center);
  const enabled = !!menu && !!size && (temperature === 'ICE' || temperature === 'HOT');
  const result = useResource<Comparison>(
    '/api/menus/compare',
    { menu, size, temperature, ...center, radius: 1000, sort },
    enabled,
  );
  const items = result.data?.items;
  const summary = items ? priceSummary(items.map(item => item.price)) : null;
  return { ...result, summary };
}
