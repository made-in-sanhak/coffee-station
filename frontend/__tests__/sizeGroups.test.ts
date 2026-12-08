import {
  sizeChoiceLabel,
  sizeChoices,
  sizeChoiceValue,
  sizeGroupMembers,
  sizeGroupOf,
} from '../src/utils/sizeGroups';
import { comparisonRequestSizes, mergeComparisons } from '../src/screens/cafe/useNearbyMenuComparison';
import { cheapestMenu } from '../src/screens/map/exploreLogic';
import type { Cafe } from '../src/app/domain';

// 행신 시드와 모의 자료에 있는 사이즈 이름들
const seedSizes = [
  '기본', 'Large', 'Jumbo', 'Regular', 'Tall', 'Venti', 'Grande', '빽사이즈', '1리터', '빅포즈', '왕메가', 'Max',
  'Short', '10oz', 'Medium', '아메리터 1L',
];

test('매장마다 다른 사이즈 이름을 레귤러·라지·점보 세 묶음으로 모은다', () => {
  expect(sizeChoices(seedSizes)).toEqual([
    { value: 'Regular', label: '레귤러' },
    { value: 'Large', label: '라지' },
    { value: 'Jumbo', label: '점보' },
  ]);
  for (const size of ['Regular', '기본', 'Tall', 'tall', ' 레귤러 ', 'Short', 'Small', 'Medium', '10oz'])
    expect(sizeGroupOf(size)?.value).toBe('Regular');
  for (const size of ['Large', 'Grande', '라지', 'L'])
    expect(sizeGroupOf(size)?.value).toBe('Large');
  for (const size of ['Jumbo', 'Venti', 'Max', '왕메가', '빅포즈', '빽사이즈', '1리터', '아메리터 1L'])
    expect(sizeGroupOf(size)?.value).toBe('Jumbo');
});

test('모르는 사이즈는 짐작해서 묶지 않고 원래 이름으로 한 칸을 차지한다', () => {
  expect(sizeGroupOf('반반')).toBeUndefined();
  expect(sizeChoiceValue('반반')).toBe('반반');
  expect(sizeChoiceLabel('반반')).toBe('반반');
  expect(sizeChoices(['반반', 'Tall', '기본', '반반', '', null, undefined])).toEqual([
    { value: 'Regular', label: '레귤러' },
    { value: '반반', label: '반반' },
  ]);
  expect(sizeGroupMembers('반반', seedSizes)).toEqual(['반반']);
});

test('묶음을 고르면 같은 묶음의 실제 이름을 그대로 돌려주고 고른 이름이 맨 앞에 온다', () => {
  expect(sizeChoiceValue('기본')).toBe('Regular');
  expect(sizeChoiceLabel('Tall')).toBe('레귤러');
  expect(sizeGroupMembers('기본', seedSizes)).toEqual(['기본', 'Regular', 'Tall', 'Short', '10oz', 'Medium']);
  expect(sizeGroupMembers('Large', seedSizes)).toEqual(['Large', 'Grande']);
  expect(sizeGroupMembers('Jumbo', seedSizes))
    .toEqual(['Jumbo', 'Venti', '빽사이즈', '1리터', '빅포즈', '왕메가', 'Max', '아메리터 1L']);
});

test('묶음 안에서 가장 싼 실제 옵션을 고르고 다른 묶음 가격은 섞지 않는다', () => {
  const menu = (id: string, size: string, price: number) => ({
    id, cafeId: '1', name: '아메리카노', size, temperature: 'ICE', price, caffeineMg: null,
  });
  const cafe: Cafe = { id: '1', name: '스타벅스', address: '', latitude: 37, longitude: 126, menus: [
    menu('tall', 'Tall', 4700), menu('grande', 'Grande', 5300), menu('venti', 'Venti', 6100),
  ] };
  expect(cheapestMenu(cafe, '아메리카노', sizeGroupMembers('Regular', ['Tall', 'Grande', 'Venti']), 'ICE')?.id).toBe('tall');
  expect(cheapestMenu(cafe, '아메리카노', sizeGroupMembers('Large', ['Tall', 'Grande', 'Venti']), 'ICE')?.id).toBe('grande');
  expect(cheapestMenu(cafe, '아메리카노', sizeGroupMembers('Jumbo', ['Tall', 'Grande', 'Venti']), 'ICE')?.id).toBe('venti');
  // 문자열 하나로 물으면 전처럼 이름이 정확히 같아야 합니다.
  expect(cheapestMenu(cafe, '아메리카노', 'Regular', 'ICE')).toBeNull();
});

test('가격 비교는 묶음의 사이즈마다 한 번씩 묻고, 서버가 같게 보는 이름은 한 번만 묻는다', () => {
  expect(comparisonRequestSizes('기본', ['Regular', 'Large', 'Tall', 'tall', 'Grande'])).toEqual(['기본', 'Tall']);
  expect(comparisonRequestSizes('Large', ['Regular', 'Large', 'Grande'])).toEqual(['Large', 'Grande']);
  const item = (cafeId: string, size: string, price: number) => ({
    cafeId, cafeName: cafeId, price, size, temperature: 'ICE',
  });
  const merged = mergeComparisons('아메리카노', [
    { menuName: '아메리카노', average: null, min: null, max: null, items: [item('a', 'Regular', 2000), item('b', 'Regular', 3000)] },
    undefined,
    { menuName: '아메리카노', average: null, min: null, max: null, items: [item('b', 'Tall', 2500), item('c', 'Tall', 4700)] },
  ]);
  expect(merged?.items.map(value => [value.cafeId, value.size, value.price])).toEqual([
    ['a', 'Regular', 2000], ['b', 'Tall', 2500], ['c', 'Tall', 4700],
  ]);
  expect(merged).toMatchObject({ average: 3067, min: 2000, max: 4700 });
  expect(mergeComparisons('아메리카노', [undefined])).toBeUndefined();
});
