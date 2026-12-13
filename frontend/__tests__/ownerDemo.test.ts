import AsyncStorage from '@react-native-async-storage/async-storage';
import type { Cafe, Deal, Menu, Order } from '../src/app/domain';
import { createOwnerDemo, loadOwnerDemo } from '../src/screens/owner/ownerDemoData';
import { useMenuBoardStore } from '../src/store/menuBoardStore';

const cafe: Cafe = { id: '990101', name: 'Made_In_Sanhak', address: '행신역 앞', latitude: 37.61255, longitude: 126.83415 };
const storageKey = 'coffee-station:owner-demo:990101:v2';

afterEach(async () => {
  await AsyncStorage.removeItem(storageKey);
  jest.restoreAllMocks();
});

test('the demo saves menus, manual prices, deals and sample OCR changes only on the device', async () => {
  const fetch = jest.spyOn(globalThis, 'fetch');
  const demo = createOwnerDemo(cafe, await loadOwnerDemo(cafe));
  const menu = await demo.request('POST', '/api/owner/cafes/990101/menus', {
    name: '발표용 라떼', category: 'COFFEE', size: 'Regular', temperature: 'HOT', price: 4000,
  }) as Menu;
  await demo.request('PATCH', `/api/owner/menus/${menu.id}`, { price: 4500 });
  const deal = await demo.request('POST', '/api/owner/deals', {
    cafeId: cafe.id, menuId: menu.id, price: 3500, stock: 3, active: true,
    startsAt: '2026-12-13T01:00:00Z', endsAt: '2026-12-13T02:00:00Z',
  }) as Deal;
  expect(deal).toMatchObject({ cafeId: cafe.id, originalPrice: 4500, price: 3500 });
  const sample = demo.scan(cafe.id).items[0];
  await demo.registerMenus(cafe.id, [{ name: sample.name, category: 'COFFEE', size: 'Regular', temperature: 'ICE', price: 2000 }]);
  const difference = demo.diff(cafe.id).changes.find(change => change.kind === 'PRICE_CHANGED')!;
  await demo.applyDiff(cafe.id, { changes: [difference] });

  const reopened = await loadOwnerDemo(cafe);
  expect(reopened.menus).toEqual(expect.arrayContaining([
    expect.objectContaining({ id: menu.id, price: 4500 }),
    expect.objectContaining({ id: difference.menuId, price: difference.price }),
  ]));
  expect(reopened.deals).toContainEqual(deal);
  await expect(demo.request('POST', '/api/owner/cafes/9003/menus', {})).rejects.toThrow('시연');
  expect(() => demo.read('/api/owner/orders', '9003')).toThrow('시연 매장만');
  expect(fetch).not.toHaveBeenCalled();
});

test('the demo board and sample orders are isolated from the live board, checkout and request transport', async () => {
  const fetch = jest.spyOn(globalThis, 'fetch');
  const liveBoard = useMenuBoardStore.getState();
  const demo = createOwnerDemo(cafe, await loadOwnerDemo(cafe));
  demo.board.getState().start('register', cafe);
  demo.board.getState().setScanItems(demo.scan(cafe.id).items);
  expect(useMenuBoardStore.getState()).toBe(liveBoard);

  const [first] = demo.read('/api/owner/orders', cafe.id) as Order[];
  const path = `/api/owner/orders/${first.id}`;
  await expect(demo.request('POST', `${path}/complete`)).rejects.toThrow('상태');
  for (const [action, status] of [['accept', 'ACCEPTED'], ['ready', 'READY'], ['complete', 'PICKED_UP']]) {
    await expect(demo.request('POST', `${path}/${action}`)).resolves.toMatchObject({ status });
  }
  demo.toggleReception();
  demo.addOrder();
  expect(demo.store.getState().orders).toHaveLength(1);
  demo.toggleReception();
  demo.addOrder();
  const [fresh] = demo.store.getState().orders;
  await expect(demo.request('POST', `/api/owner/orders/${fresh.id}/reject`)).resolves.toMatchObject({ status: 'CANCELLED' });
  expect(fetch).not.toHaveBeenCalled();
});
