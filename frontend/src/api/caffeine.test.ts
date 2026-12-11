import { affectsCaffeine } from './caffeine';

test('카페인 기록을 바꾸면 카페인·알림 쿼리만 다시 불러온다', () => {
  const key = (path: string) => ['coffee-api', 'http://10.0.2.2:8080', '1', path, {}];
  expect(affectsCaffeine(key('/api/caffeine/monthly'))).toBe(true);
  expect(affectsCaffeine(key('/api/caffeine/coach/advice'))).toBe(true);
  expect(affectsCaffeine(key('/api/notifications'))).toBe(true);
  for (const path of ['/api/cafes', '/api/purchases', '/api/menus/compare', '/stores']) {
    expect(affectsCaffeine(key(path))).toBe(false);
  }
  expect(affectsCaffeine(['other', 'x', '1', '/api/caffeine/daily'])).toBe(false);
});
