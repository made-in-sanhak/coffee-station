import type { Cafe, Menu } from '../src/app/domain';
import { homePriceBoard as board } from '../src/screens/map/exploreLogic';

const homePriceBoard = (cafes: Cafe[]) => board(cafes, '아이스 아메리카노');

const menu = (cafeId: string, size: string, price: number, extra: Partial<Menu> = {}): Menu => ({
  id: `${cafeId}-${size}-${price}`, cafeId, name: '아이스 아메리카노', size, temperature: 'ICE', price,
  caffeineMg: null, available: true, ...extra,
});
const cafe = (id: string, menus: Menu[]): Cafe => ({
  id, name: `${id}점`, address: '행신', latitude: 37.6, longitude: 126.8, menus,
});

test('홈 가격판은 사이즈 묶음을 먼저 정한 뒤 매장마다 그 묶음의 최저가로 순위와 평균을 낸다', () => {
  // B점의 가장 싼 옵션은 라지 묶음(Grande)이지만, 레귤러 묶음 가격(3,000원)도 있으므로 레귤러 비교에 들어가야 합니다.
  const board = homePriceBoard([
    cafe('a', [menu('a', 'Regular', 2000)]),
    cafe('b', [menu('b', 'Grande', 1900), menu('b', 'Regular', 3000)]),
  ]);
  expect(board.map(({ cafe: item, menu: option }) => [item.id, option.size, option.price]))
    .toEqual([['a', 'Regular', 2000], ['b', 'Regular', 3000]]);
});

test('같은 묶음의 다른 표기(Tall)도 그 매장의 레귤러 가격으로 비교한다', () => {
  const board = homePriceBoard([
    cafe('a', [menu('a', '기본', 2000)]),
    cafe('star', [menu('star', 'Short', 4500), menu('star', 'Tall', 4700), menu('star', 'Venti', 5900)]),
  ]);
  expect(board.map(({ cafe: item, menu: option }) => [item.id, option.size, option.price]))
    .toEqual([['a', '기본', 2000], ['star', 'Tall', 4700]]);
});

test('레귤러 묶음이 없으면 가장 싼 옵션의 묶음으로 비교하고 품절·다른 온도는 뺀다', () => {
  const board = homePriceBoard([
    cafe('a', [menu('a', 'Large', 3000), menu('a', 'Jumbo', 2900, { available: false })]),
    cafe('b', [menu('b', 'Grande', 3500), menu('b', 'Jumbo', 4000)]),
    cafe('c', [menu('c', 'Large', 1000, { temperature: 'HOT' })]),
  ]);
  expect(board.map(({ cafe: item, menu: option }) => [item.id, option.size, option.price]))
    .toEqual([['a', 'Large', 3000], ['b', 'Grande', 3500]]);
  expect(homePriceBoard([])).toEqual([]);
});
