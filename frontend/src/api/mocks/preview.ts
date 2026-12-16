import type { Cafe, Deal, Event, Menu, OwnerDashboard } from '../../app/domain';
import { mockCommunityResponse } from './community';
import { mockExploreResponse } from './explore';

// 모의 모드(env.useMockApi)에서 미리보기 세션(mock 토큰)이 읽는 화면용 가짜 데이터입니다.
// 서버 없이 폰에서 점주 홈과 타임딜(15-A·15-B)을 보기 위한 것이며, 결제·주문 같은 쓰기는 흉내 내지 않습니다.
const CAFE: Cafe = {
  id: 'mock-owner-cafe-1',
  name: '커피 주유소 시범점',
  address: '서울 중구 세종대로 110',
  latitude: 37.5663,
  longitude: 126.9779,
  verified: true,
  canOrder: true,
};
const MENUS: Menu[] = [
  { id: 'mock-menu-americano', cafeId: CAFE.id, name: '아메리카노', category: '커피', size: 'Regular', temperature: 'ICE', price: 3000, caffeineMg: null, isDemo: true, available: true, canOrder: true },
  { id: 'mock-menu-latte', cafeId: CAFE.id, name: '카페라떼', category: '커피', size: 'Regular', temperature: 'HOT', price: 3500, caffeineMg: null, isDemo: true, available: true, canOrder: true },
];
const DEAL_LENGTH_MS = 2 * 60 * 60 * 1000;
let deal: Deal | null = null;

// 기기 시각 기준 약 2시간 뒤에 끝나는 진행 중 딜. 끝나면 다음 조회 때 새로 만듭니다.
export function mockPreviewDeal(now = Date.now()): Deal {
  if (!deal || Date.parse(deal.endsAt) <= now) {
    deal = {
      revision: 1,
      id: 'mock-deal-1',
      cafeId: CAFE.id,
      cafeName: CAFE.name,
      menuId: 'mock-menu-latte',
      menuName: '카페라떼',
      originalPrice: 3500,
      price: 2800,
      stock: 10,
      startsAt: new Date(now - 60 * 1000).toISOString(),
      endsAt: new Date(now + DEAL_LENGTH_MS).toISOString(),
      active: true,
      size: 'Regular',
      temperature: 'HOT',
    };
  }
  return deal;
}

export function resetMockPreview() {
  deal = null;
}

function mockEvents(): Event[] {
  const current = mockPreviewDeal();
  return [{
    id: 'mock-event-1',
    title: '오늘의 타임딜',
    description: '마감 전에 주문하면 20% 할인돼요 · 매장 픽업',
    cafeId: CAFE.id,
    dealId: current.id,
    endsAt: current.endsAt,
  }];
}

function mockDashboard(): OwnerDashboard {
  return {
    selectedCafeId: CAFE.id,
    cafes: [CAFE],
    todaySales: 0,
    todayOrders: 0,
    waitingOrders: 0,
    reviewCount: 0,
    detailViews: 0,
    directions: 0,
    verifiedReceipts: 0,
    detailViewsChange: null,
    directionsChange: null,
    verifiedReceiptsChange: null,
    weeklyViews: [],
    priceRequestCount: 0,
    priceRequests: [],
    menus: MENUS,
    deals: [mockPreviewDeal()],
  };
}

// 처리하는 경로면 { data }를, 아니면 undefined를 돌려줍니다.
export function mockPreviewResponse(method: string, path: string): { data: unknown } | undefined {
  if (method !== 'GET') return undefined;
  const route = path.split('?')[0];
  switch (route) {
    case '/api/events': return { data: mockEvents() };
    case '/api/deals': return { data: [mockPreviewDeal()] };
    case `/api/deals/${mockPreviewDeal().id}`: return { data: mockPreviewDeal() };
    case '/api/owner/dashboard': return { data: mockDashboard() };
    case '/api/owner/deals': return { data: [mockPreviewDeal()] };
    case '/api/owner/orders': return { data: [] };
    case `/api/cafes/${CAFE.id}`: return { data: { ...CAFE, menus: MENUS } };
    case `/api/cafes/${CAFE.id}/menus`: return { data: MENUS };
    default: return mockCommunityResponse(method, path) ?? mockExploreResponse(path);
  }
}
