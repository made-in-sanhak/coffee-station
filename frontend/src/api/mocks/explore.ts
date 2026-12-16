import type { Cafe, ComparisonItem, Menu, RecommendationResult } from '../../app/domain';
import type { CaffeineAssessment } from '../caffeine';
import type { ProductConditions } from '../../screens/recommend/recommendContract';
import { cheapestMenu, filterCafes, priceSummary } from '../../screens/map/exploreLogic';
import { koreanLocalDateTime } from '../../screens/purchase/caffeineDraft';
import { sampleCaffeineItems, summarizeCaffeineSample, useMockCaffeine } from './caffeine';

// 시연 세션의 행신역 주변 자료입니다. 가격과 출처는 모두 시연으로 표시합니다.
const cafeRows = [
  { id: 'compose', name: '컴포즈커피 행신역점', short: '컴포즈커피', metres: 260, price: 1800, lat: 37.6112, lng: 126.8325 },
  { id: 'venti', name: '더벤티 행신역점', short: '더벤티', metres: 420, price: 1900, lat: 37.6101, lng: 126.8362 },
  { id: 'mega', name: '메가MGC커피 행신역점', short: '메가MGC커피', metres: 180, price: 2000, lat: 37.613, lng: 126.8347 },
  { id: 'ediya', name: '이디야커피 행신역점', short: '이디야커피', metres: 540, price: 3200, lat: 37.6093, lng: 126.8309 },
  { id: 'starbucks', name: '스타벅스 행신역점', short: '스타벅스', metres: 720, price: 4700, lat: 37.6151, lng: 126.8391 },
];
const cafeMenus: ReadonlyArray<{ name: string; category: string; price: number }> = [
  { name: '카페라떼', category: '커피', price: 2900 },
  { name: '바닐라라떼', category: '커피', price: 3400 },
  { name: '카푸치노', category: '커피', price: 2900 },
  { name: '헤이즐넛 아메리카노', category: '커피', price: 2500 },
  { name: '콜드브루', category: '커피', price: 3500 },
  { name: '카라멜 마키아또', category: '커피', price: 3700 },
  { name: '연유라떼', category: '커피', price: 3900 },
  { name: '아인슈페너', category: '커피', price: 3900 },
  { name: '디카페인 아메리카노', category: '디카페인', price: 2500 },
  { name: '자몽 에이드', category: '음료', price: 3500 },
  { name: '얼그레이', category: '차', price: 3000 },
];
function makeMenu(cafeId: string, key: string, props: Pick<Menu, 'name' | 'price' | 'size' | 'temperature' | 'category' | 'caffeineMg'>): Menu {
  return { id: cafeId + '-' + key, cafeId, available: true, canOrder: true, source: 'DEMO', isDemo: true, ...props };
}

const cafes: Cafe[] = cafeRows.map((row, index) => {
  const id = 'mock-map-' + row.id;
  const mainMenus = ['Large', 'Regular', '기본'].flatMap(size => (['HOT', 'ICE'] as const).map(temperature =>
    makeMenu(id, 'americano-' + size + '-' + temperature, {
      name: '아메리카노', category: '커피', price: row.price, size, temperature,
      caffeineMg: row.id === 'mega' ? 200 : null,
    }),
  ));
  const otherMenus = cafeMenus.map((menu, menuIndex) =>
    makeMenu(id, 'menu-' + menuIndex, {
      ...menu, size: 'Regular', temperature: menu.category === '차' ? 'HOT' : 'ICE',
      caffeineMg: menu.category === '디카페인' ? 5 : null,
    }),
  );
  return {
    id, name: row.name, brand: row.short, latitude: row.lat, longitude: row.lng,
    address: '경기도 고양시 덕양구 행신동', distance: row.metres,
    rating: 4.3 + index * 0.1, reviewCount: 30 + index * 24,
    closesAt: '22:00', tags: ['영업 중', ...(index === 4 ? ['드라이브스루'] : [])],
    canOrder: true, menus: [...mainMenus, ...otherMenus],
  };
});

function readQuery(path: string) {
  const query: Record<string, string> = {};
  for (const param of (path.split('?')[1] ?? '').split('&')) {
    const [name, value] = param.split('=');
    if (name && value !== undefined) query[decodeURIComponent(name)] = decodeURIComponent(value);
  }
  return query;
}

export function mockExploreResponse(path: string): { data: unknown } | undefined {
  const route = path.split('?')[0];
  if (route === '/api/cafes/options') return { data: ['Regular', 'Large', '기본'] };
  if (route === '/api/cafes' && readQuery(path).radius === '1000') return { data: cafes };
  if (route === '/api/caffeine/assessment') {
    const { menuId } = readQuery(path);
    const menu = cafes.flatMap(cafe => cafe.menus ?? []).find(item => item.id === menuId);
    const date = koreanLocalDateTime().slice(0, 10);
    const summary = summarizeCaffeineSample(date, [
      ...sampleCaffeineItems(date),
      ...useMockCaffeine.getState().items.filter(item => koreanLocalDateTime(Date.parse(item.consumedAt)).startsWith(date)),
    ]);
    const projected = menu?.caffeineMg == null ? null : summary.knownCaffeineMg + menu.caffeineMg;
    const data: CaffeineAssessment = {
      ...summary, projectedCaffeineMg: projected,
      status: projected === null ? 'UNKNOWN'
        : projected > summary.adultReferenceMg ? 'ABOVE_REFERENCE'
          : projected === summary.adultReferenceMg ? 'AT_REFERENCE' : 'BELOW_REFERENCE',
      recommendationConditions: projected !== null && projected > summary.adultReferenceMg
        ? { tastes: ['DECAF'] } : null,
    };
    return { data };
  }
  for (const cafe of cafes) {
    if (route === '/api/cafes/' + cafe.id) return { data: cafe };
    if (route === '/api/cafes/' + cafe.id + '/menus') return { data: cafe.menus };
  }
  if (route === '/api/menus/compare') {
    const { menu = '아메리카노', size = 'Regular', temperature = 'ICE' } = readQuery(path);
    const items = cafes.flatMap<ComparisonItem>(cafe => {
      const option = cheapestMenu(cafe, menu, size, temperature);
      return option ? [{
        cafeId: cafe.id, cafeName: cafe.name, distance: cafe.distance, rating: cafe.rating,
        price: option.price, size: option.size, temperature: option.temperature, source: option.source,
      }] : [];
    });
    return { data: { menuName: menu, ...priceSummary(items.map(item => item.price)), items } };
  }
  return undefined;
}

export async function mockExploreRecommendation(conditions: ProductConditions): Promise<RecommendationResult> {
  await new Promise<void>(resolve => setTimeout(resolve, 1100));
  return {
      mode: 'rules',
      items: filterCafes(cafes, {
        menu: '아메리카노', size: null, temperature: 'ICE',
        driveThrough: conditions.purpose === 'DRIVE_THRU', maxPrice: null, sort: 'distance',
      }).flatMap((cafe, index) => {
        const option = cafe.menus?.find(menu => (
          menu.temperature === 'ICE' &&
          (!conditions.knownCaffeineOnly || menu.caffeineMg !== null) &&
          (conditions.maxPrice === null || menu.price <= conditions.maxPrice) &&
          (!conditions.tastes.includes('DECAF') || menu.category === '디카페인') &&
          (!conditions.tastes.includes('MILK') || menu.name.includes('라떼'))
        ));
        return option ? [{
          cafe, matchedMenu: option, score: cafes.length - index,
          reasons: ['선택한 조건에 맞는 시연 메뉴가 있어요.',
            ...(conditions.features?.length ? ['시연 데이터라 매장 특징은 리뷰로 확인하지 않았어요.'] : [])],
        }] : [];
      }).slice(0, 3),
  };
}
