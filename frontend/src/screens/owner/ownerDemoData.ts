import AsyncStorage from '@react-native-async-storage/async-storage';
import { createStore } from 'zustand/vanilla';
import { mockMenuBoardScan } from '../../api/mocks/menuBoard';
import type { Cafe, Deal, DealInput, Menu, MenuInput, Order, OwnerDashboard } from '../../app/domain';
import type { ApplyMenuDiffRequest, MenuBulkItem } from '../../types/menuBoard';
import { createMenuBoardStore } from '../../store/menuBoardStore';
import { diffMenuOptions, menuOptionKey, MENU_BOARD_CATEGORIES, type ExistingMenuOption } from './menuBoard/menuBoardLogic';

export const DEMO_CAFE_ID = '990101';
export const DEMO_CAFE_NAME = 'Made_In_Sanhak';
const storageKey = 'coffee-station:owner-demo:990101:v2';
const orderChanges = {
  accept: ['PAID', 'ACCEPTED'], reject: ['PAID', 'CANCELLED'],
  ready: ['ACCEPTED', 'READY'], complete: ['READY', 'PICKED_UP'],
} as const;

type Catalog = { menus: Menu[]; deals: Deal[] };
type State = Catalog & { orders: Order[]; accepting: boolean };

function boardOption(menu: Menu): ExistingMenuOption {
  return { menuId: menu.id, name: menu.name, size: menu.size, price: menu.price,
    category: MENU_BOARD_CATEGORIES.find(category => category.code === menu.category)?.code ?? null,
    temperature: menu.temperature === 'HOT' || menu.temperature === 'ICE' ? menu.temperature : null };
}

export async function loadOwnerDemo(cafe: Cafe): Promise<Catalog> {
  const stored = await AsyncStorage.getItem(storageKey);
  if (stored) return JSON.parse(stored) as Catalog;
  const publicMenus = cafe.menus?.filter(menu => menu.cafeId === DEMO_CAFE_ID) ?? [];
  const examples = mockMenuBoardScan().items.slice(0, 2).map((item, index): Menu => ({
    id: `demo-example-${index}`, cafeId: DEMO_CAFE_ID, name: item.name, category: 'COFFEE',
    size: 'Regular', temperature: 'ICE', price: item.price!, caffeineMg: null, isDemo: true, available: true,
  }));
  const legacy = await AsyncStorage.getItem('coffee-station:owner-demo:990101:v1');
  const previous = legacy ? JSON.parse(legacy) as {
    menus: Array<Pick<Menu, 'id' | 'name' | 'price'>>;
    deals: Array<Pick<Deal, 'id' | 'menuName' | 'price' | 'stock' | 'startsAt' | 'endsAt'>>;
  } : null;
  const menus = new Map((publicMenus.length ? publicMenus : examples).map(menu => [menu.id, menu]));
  for (const menu of previous?.menus ?? []) {
    menus.set(menu.id, { cafeId: DEMO_CAFE_ID, category: 'COFFEE', size: 'Regular', temperature: 'ICE',
      caffeineMg: null, isDemo: true, available: true, ...menus.get(menu.id), ...menu });
  }
  const deals = (previous?.deals ?? []).flatMap(deal => {
    const menu = [...menus.values()].find(option => option.name === deal.menuName);
    return menu ? [{ ...deal, cafeId: DEMO_CAFE_ID, cafeName: cafe.name, menuId: menu.id,
      originalPrice: menu.price, active: true, revision: 1 }] : [];
  });
  return { menus: [...menus.values()], deals };
}

export function createOwnerDemo(cafe: Cafe, catalog: Catalog) {
  if (cafe.id !== DEMO_CAFE_ID || cafe.name !== DEMO_CAFE_NAME) throw new Error('시연 전용 매장을 확인해 주세요.');
  let sequence = 0;
  const id = () => `demo-${Date.now()}-${++sequence}`;
  const sampleOrder = (): Order => {
    const now = new Date().toISOString();
    return { id: id(), cafeId: DEMO_CAFE_ID, cafeName: cafe.name, menuName: '아이스 아메리카노',
      status: 'PAID', pickupCode: `A-${141 + sequence}`, dealId: '', quantity: 1,
      unitPrice: 2000, subtotal: 2000, discount: 0, total: 2000, createdAt: now, paidAt: now,
      pickupMinutes: 10, requestNote: '얼음 적게 부탁드려요.' };
  };
  const store = createStore<State>(() => ({ ...catalog, orders: [sampleOrder()], accepting: true }));
  const board = createMenuBoardStore();
  let pending = Promise.resolve();
  function save<T>(update: (state: State) => Catalog & { result: T }): Promise<T> {
    const work = pending.then(async () => {
      const { menus, deals, result } = update(store.getState());
      await AsyncStorage.setItem(storageKey, JSON.stringify({ menus, deals }));
      store.setState({ menus, deals });
      return result;
    });
    pending = work.then(() => undefined, () => undefined);
    return work;
  }

  function checkCafe(cafeId?: string | number | boolean | null) {
    if (cafeId != null && cafeId !== DEMO_CAFE_ID) throw new Error('시연 매장만 이용할 수 있어요.');
  }

  function normalizeMenu(input: MenuInput | MenuBulkItem, menuId: string): Menu {
    const name = input.name.trim();
    if (!name || !Number.isSafeInteger(input.price) || input.price < 1) throw new Error('메뉴 이름과 가격을 확인해 주세요.');
    return { ...input, name, id: menuId, cafeId: DEMO_CAFE_ID, temperature: input.temperature ?? '',
      caffeineMg: 'caffeinePresent' in input && input.caffeinePresent === false ? 0
        : 'caffeineMg' in input ? input.caffeineMg : null, isDemo: true,
      available: 'available' in input ? input.available !== false : true };
  }

  function read(path: string, cafeId?: string | number | boolean | null) {
    checkCafe(cafeId);
    const { menus, orders, deals } = store.getState();
    switch (path) {
      case '/api/owner/dashboard':
        return { cafes: [cafe], selectedCafeId: cafe.id, menus, deals, reviewCount: 0,
          todayOrders: orders.length, waitingOrders: orders.filter(order => order.status === 'PAID').length,
          todaySales: orders.filter(order => order.status !== 'CANCELLED').reduce((sum, order) => sum + order.total, 0),
          detailViews: 1284, directions: 86, verifiedReceipts: 142, priceRequests: [],
          weeklyViews: [120, 165, 140, 180, 210, 230, 239].map((count, index) => ({
            date: new Date(Date.now() - (6 - index) * 86_400_000).toISOString().slice(0, 10), count,
          })),
        } satisfies OwnerDashboard;
      case `/api/cafes/${DEMO_CAFE_ID}/menus`: return menus;
      case '/api/owner/deals': return deals;
      case '/api/owner/orders': return orders;
      default: throw new Error('시연에서 지원하지 않는 조회예요.');
    }
  }

  async function request(method: 'POST' | 'PATCH' | 'DELETE', path: string, input?: unknown): Promise<unknown> {
    if (method === 'POST' && path === `/api/owner/cafes/${DEMO_CAFE_ID}/menus`) {
      return save(({ menus, deals }) => {
        const menu = normalizeMenu(input as MenuInput, id());
        return { menus: [...menus, menu], deals, result: menu };
      });
    }
    const menuMatch = /^\/api\/owner\/menus\/([^/]+)$/.exec(path);
    if (menuMatch && method !== 'POST') return save(({ menus, deals }) => {
      const menu = menus.find(option => option.id === decodeURIComponent(menuMatch[1]));
      if (!menu) throw new Error('시연 메뉴를 찾을 수 없어요.');
      if (method === 'DELETE') return { menus: menus.filter(option => option.id !== menu.id), deals: deals.filter(deal => deal.menuId !== menu.id), result: null };
      const updated = normalizeMenu({ ...menu, ...Object.fromEntries(Object.entries(input as Partial<MenuInput>).filter(([, value]) => value !== undefined)) }, menu.id);
      return { menus: menus.map(option => option.id === menu.id ? updated : option), deals, result: updated };
    });
    const dealMatch = /^\/api\/owner\/deals\/([^/]+)$/.exec(path);
    if ((method === 'POST' && path === '/api/owner/deals') || (dealMatch && method !== 'POST')) {
      return save(({ menus, deals }) => {
        const previous = dealMatch ? deals.find(deal => deal.id === decodeURIComponent(dealMatch[1])) : undefined;
        if (dealMatch && !previous) throw new Error('시연 핫딜을 찾을 수 없어요.');
        if (method === 'DELETE') return { menus, deals: deals.filter(deal => deal.id !== previous?.id), result: null };
        const values = input as DealInput;
        checkCafe(values.cafeId);
        const menu = menus.find(option => option.id === values.menuId);
        if (!menu || menu.available === false) throw new Error('판매 중인 시연 메뉴를 선택해 주세요.');
        const originalPrice = previous?.originalPrice ?? menu.price;
        if (!Number.isSafeInteger(values.price) || values.price < 1 || values.price > originalPrice) {
          throw new Error('핫딜 가격은 메뉴 정가 이하여야 합니다.');
        }
        const deal: Deal = { ...values, id: previous?.id ?? id(), cafeId: DEMO_CAFE_ID, cafeName: cafe.name,
          menuName: menu.name, size: menu.size, temperature: menu.temperature, originalPrice, revision: (previous?.revision ?? 0) + 1 };
        return { menus, deals: [...deals.filter(item => item.id !== deal.id), deal], result: deal };
      });
    }
    const orderMatch = /^\/api\/owner\/orders\/([^/]+)\/(accept|reject|ready|complete)$/.exec(path);
    if (method === 'POST' && orderMatch) {
      const { orders } = store.getState();
      const order = orders.find(item => item.id === decodeURIComponent(orderMatch[1]));
      const [from, status] = orderChanges[orderMatch[2] as keyof typeof orderChanges];
      if (!order || order.status !== from) throw new Error('시연 주문의 상태를 확인해 주세요.');
      const updated = { ...order, status };
      store.setState({ orders: orders.map(item => item.id === order.id ? updated : item) });
      return updated;
    }
    throw new Error('시연에서 지원하지 않는 변경이에요.');
  }

  function registerMenus(cafeId: string, items: MenuBulkItem[]) {
    checkCafe(cafeId);
    return save(({ menus, deals }) => {
      const next = new Map(menus.map(menu => [menuOptionKey(boardOption(menu)), menu]));
      for (const item of items) {
        const key = menuOptionKey(item);
        next.set(key, normalizeMenu(item, next.get(key)?.id ?? id()));
      }
      return { menus: [...next.values()], deals, result: { count: items.length } };
    });
  }

  function applyDiff(cafeId: string, { changes }: ApplyMenuDiffRequest) {
    checkCafe(cafeId);
    return save(({ menus, deals }) => {
      const next = [...menus];
      for (const item of changes) {
        if (item.kind === 'NEW') {
          const { name, category, size, temperature, price } = item;
          if (!category || !size || price == null) throw new Error('새 메뉴 정보를 확인해 주세요.');
          next.push(normalizeMenu({ name, category, size, temperature, price }, id()));
        } else {
          const index = next.findIndex(menu => menu.id === item.menuId);
          if (index < 0) throw new Error('시연 메뉴를 찾을 수 없어요.');
          const menu = next[index];
          next[index] = item.kind === 'MISSING' ? { ...menu, available: false } : { ...menu, price: item.price ?? menu.price };
        }
      }
      return { menus: next, deals, result: { applied: changes.length } };
    });
  }

  return {
    store, board, read, request, registerMenus, applyDiff,
    scan: (cafeId: string) => { checkCafe(cafeId); return mockMenuBoardScan(); },
    diff: (cafeId: string) => {
      checkCafe(cafeId);
      const existing = store.getState().menus.map(boardOption);
      const sample = mockMenuBoardScan().items.map((item, index) => index === 0 && item.price != null ? { ...item, price: item.price + 200 } : item);
      return diffMenuOptions(existing, sample);
    },
    toggleReception: () => store.setState(state => ({ accepting: !state.accepting })),
    addOrder: () => store.setState(state => state.accepting ? { orders: [sampleOrder(), ...state.orders] } : state),
  };
}
