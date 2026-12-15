import type { Cafe, Menu } from '../../app/domain';
import { sizeChoiceValue } from '../../utils/sizeGroups';

export type CafeSort = 'price' | 'distance' | 'rating';
// 사이즈 조건: null 은 전체, 문자열은 그 이름 하나, 배열은 묶음에 속한 이름들(utils/sizeGroups). 이름은 그대로 비교합니다.
export type SizeFilter = string | readonly string[] | null;
export interface CafeFilters {
  menu: string;
  size: SizeFilter;
  temperature: string;
  driveThrough?: boolean;
  openOnly?: boolean;
  maxPrice?: number | null;
  sort: CafeSort;
}

export const canonicalMenu = (value: string) =>
  value
    .trim().replace(/^(아이스|ICE)\s*/i, '')
    .replace(/\s/g, '')
    .replace(/^카라멜마끼아또$/, '카라멜마키아또')
    .toLowerCase();
export function mergeCafeSources(
  sdkCafes: Cafe[],
  serverCafes: Cafe[],
): Cafe[] {
  const merged = new Map(sdkCafes.map(cafe => [cafe.id, cafe]));
  for (const cafe of serverCafes) {
    const match = [...merged.values()].find(
      item =>
        (!item.placeUrl && item.id === cafe.id) ||
        (!!cafe.placeUrl && item.placeUrl === cafe.placeUrl),
    );
    if (match) merged.delete(match.id);
    else if (merged.has(cafe.id)) {
      // A Kakao place ID can numerically equal an unrelated internal DB ID.
      const sdk = merged.get(cafe.id)!;
      merged.delete(cafe.id);
      const sdkId = `kakao:${sdk.id}`;
      merged.set(sdkId, {...sdk, id:sdkId});
    }
    merged.set(cafe.id, {
      ...match,
      ...cafe,
      distance: cafe.distance ?? match?.distance,
    });
  }
  return [...merged.values()];
}

export function cheapestMenu(
  cafe: Cafe,
  menu: string,
  size: SizeFilter,
  temperature: string,
) {
  return (cafe.menus ?? [])
    .filter(
      item =>
        item.available !== false &&
        canonicalMenu(item.name) === canonicalMenu(menu) &&
        (size === null || (typeof size === 'string' ? item.size === size : size.includes(item.size))) &&
        item.temperature === temperature &&
        Number.isFinite(item.price) &&
        item.price >= 0,
    )
    .sort((a,b) => a.price-b.price || a.id.localeCompare(b.id))[0] ?? null;
}

export function cafePrice(cafe: Cafe, menu: string, size: SizeFilter, temperature: string): number | null {
  return cheapestMenu(cafe,menu,size,temperature)?.price ?? null;
}

export function filterCafes(cafes: Cafe[], filters: CafeFilters): Cafe[] {
  const price = (cafe: Cafe) =>
    cafePrice(cafe, filters.menu, filters.size, filters.temperature);
  return cafes
    .filter(cafe => {
      const tags = cafe.tags ?? [];
      if (
        filters.driveThrough &&
        !tags.some(tag => ['DT', '드라이브스루'].includes(tag))
      )
        return false;
      if (
        filters.openOnly &&
        !tags.some(tag => ['OPEN', '영업 중'].includes(tag))
      )
        return false;
      const value = price(cafe);
      return (
        filters.maxPrice == null ||
        (value !== null && value <= filters.maxPrice)
      );
    })
    .sort((left, right) => {
      if (filters.sort === 'price')
        return (
          (price(left) ?? Infinity) - (price(right) ?? Infinity) ||
          (left.distance ?? Infinity) - (right.distance ?? Infinity)
        );
      if (filters.sort === 'rating')
        return (
          (right.rating ?? -1) - (left.rating ?? -1) ||
          (left.distance ?? Infinity) - (right.distance ?? Infinity)
        );
      return (left.distance ?? Infinity) - (right.distance ?? Infinity);
    });
}

export function priceSummary(values: number[]) {
  const prices = values.filter(price => Number.isFinite(price) && price >= 0);
  return {
    average: prices.length
      ? Math.round(
          prices.reduce((sum, price) => sum + price, 0) / prices.length,
        )
      : null,
    min: prices.length ? Math.min(...prices) : null,
    max: prices.length ? Math.max(...prices) : null,
    count: prices.length,
  };
}

export const distanceLabel = (distance?: number) =>
  distance == null
    ? '거리 정보 없음'
    : distance >= 1000
    ? `${(distance / 1000).toFixed(1)}km`
    : `${Math.round(distance)}m`;

// 걷는 속도를 분당 70m(시속 4.2km)로 어림합니다. 거리를 모르면 시간을 적지 않습니다.
export const walkLabel = (distance?: number) =>
  distance == null || !Number.isFinite(distance) || distance < 0
    ? ''
    : `도보 ${Math.max(1, Math.ceil(distance / 70))}분`;

// 취향 화면에서 저장하던 옛 표기(아이스 접두사, 마끼아또)도 같은 선택지로 복원한다.
export const MAP_MENUS = [
  '아메리카노', '카페라떼', '바닐라라떼', '콜드브루', '카푸치노',
  '디카페인 아메리카노', '카라멜 마키아또', '아인슈페너',
] as const;
export const MENU_CHOICES = ['아이스 아메리카노', ...MAP_MENUS.slice(1)];

export function mapMenuChoices(saved: readonly string[]) {
  const matches = saved.map(value =>
    MAP_MENUS.find(menu => canonicalMenu(value) === canonicalMenu(menu)),
  );
  return [...new Set(matches.filter(value => value !== undefined))];
}

// 매장 목록은 판매 종료 옵션과 다른 메뉴까지 포함한다. 지도와 비교 화면에 선택한 가격만 넘긴다.
export function directoryPrices(cafes: Cafe[], menu: string, temperature: string): Cafe[] {
  const name = canonicalMenu(menu);
  return cafes.flatMap(cafe => {
    const menus = (cafe.menus ?? []).filter(item =>
      item.available !== false && item.temperature === temperature &&
      canonicalMenu(item.name) === name && Number.isFinite(item.price) && item.price >= 0);
    if (!menus.length) return [];
    return [{ ...cafe, menus, minPrice: Math.min(...menus.map(item => item.price)) }];
  });
}

export const temperatureLabel = (value: string) =>
  value === 'ICE' ? '아이스' : value === 'HOT' ? '핫' : value;

// 메뉴 옵션은 이름+사이즈+온도로 구분합니다. 이름에 온도가 없으면 앞에 붙여
// '아메리카노 라지'가 아이스·핫 두 줄로 똑같이 보이지 않게 합니다. 확인되지 않은 온도는 붙이지 않습니다.
export function optionName(name: string, temperature?: string | null) {
  const trimmed = name.trim();
  if (temperature === 'ICE')
    return /^(아이스|ice(?:\s|$))/i.test(trimmed) ? trimmed : '아이스 ' + trimmed;
  if (temperature === 'HOT')
    return /^(핫|따뜻한|뜨거운|hot(?:\s|$))/i.test(trimmed) ? trimmed : '핫 ' + trimmed;
  return trimmed;
}

export const sizeLabel = (value: string) =>
  value === 'Regular' ? '레귤러' : value === 'Large' ? '라지' : value;

// 서버 비교 응답은 시연 가격 출처를 문장('시연 데이터 …')으로 줍니다. 두 표기를 모두 시연으로 봅니다.
export const isDemoSource = (source?: string | null) =>
  source === 'DEMO' || (typeof source === 'string' && source.startsWith('시연'));

// 가격 확인일을 디자인 표기(2026.10.11 · 10.11)로 바꿉니다. 날짜가 아니면 그대로 둡니다.
export function dottedDate(value: string, withYear = true) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return (withYear ? date.getFullYear() + '.' : '') + month + '.' + day;
}

// 가격판의 순위와 평균은 한 사이즈 묶음(지도 사이즈 칩과 같은 규칙) 안에서만 비교해요.
// 묶음을 먼저 정한 뒤 매장마다 그 묶음의 최저가를 다시 찾습니다. 매장 전체 최저가를 먼저 고르면
// 그 매장의 다른 사이즈 가격이 비교에서 빠지기 때문이에요. 레귤러 묶음이 있으면 레귤러로 비교합니다.
export function homePriceBoard(cafes: Cafe[], menuName: string, temperature = 'ICE'): { cafe: Cafe; menu: Menu }[] {
  const options = cafes.flatMap(cafe => (cafe.menus ?? []).filter(item =>
    cheapestMenu({ ...cafe, menus: [item] }, menuName, null, temperature) !== null));
  if (!options.length) return [];
  const groups = new Set(options.map(item => sizeChoiceValue(item.size)));
  const cheapestOverall = [...options].sort((a, b) => a.price - b.price || a.id.localeCompare(b.id))[0];
  const group = groups.has('Regular') ? 'Regular' : sizeChoiceValue(cheapestOverall.size);
  return cafes.flatMap(cafe => {
    const sizes = [...new Set((cafe.menus ?? []).map(item => item.size)
      .filter(value => sizeChoiceValue(value) === group))];
    const menu = sizes.length ? cheapestMenu(cafe, menuName, sizes, temperature) : null;
    return menu ? [{ cafe, menu }] : [];
  }).sort((a, b) => a.menu.price - b.menu.price || a.cafe.id.localeCompare(b.cafe.id));
}
