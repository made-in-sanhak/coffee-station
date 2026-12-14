import { api } from '../app/api';
import { queryClient } from '../app/queryClient';
import { affectsCaffeine, caffeineDailyPath, caffeineMonthlyPath } from './caffeine';
import { coachAdvicePath, coachMessagesPath, coachSettingsPath, updateCoachSettings } from './caffeineCoach';

test('카페인 기록을 바꾸면 카페인·알림 쿼리만 다시 불러온다', () => {
  const key = (path: string) => ['coffee-api', 'http://10.0.2.2:8080', '1', path, {}];
  expect(affectsCaffeine(key(caffeineDailyPath))).toBe(true);
  expect(affectsCaffeine(key(caffeineMonthlyPath))).toBe(true);
  expect(affectsCaffeine(key('/api/caffeine/assessment'))).toBe(true);
  expect(affectsCaffeine(key('/api/caffeine/coach/advice'))).toBe(true);
  expect(affectsCaffeine(key('/api/notifications'))).toBe(true);
  for (const path of [coachMessagesPath, coachSettingsPath, '/api/cafes', '/api/purchases', '/api/menus/compare', '/stores']) {
    expect(affectsCaffeine(key(path))).toBe(false);
  }
  expect(affectsCaffeine(['other', 'x', '1', '/api/caffeine/daily'])).toBe(false);
});

test('개인 기준 저장 후 월간·조언·설정만 갱신하고 일반 기준과 대화 이력은 유지한다', async () => {
  const paths = [caffeineDailyPath, caffeineMonthlyPath, coachAdvicePath, coachSettingsPath, coachMessagesPath];
  const key = (path: string) => ['coffee-api', 'test', '1', path, {}];
  const seed = () => paths.forEach(path => queryClient.setQueryData(key(path), {}));
  const stale = () => paths.filter(path => queryClient.getQueryState(key(path))?.isInvalidated);
  const patch = jest.spyOn(api, 'patch').mockResolvedValue({ dailyLimitMg: 300 });
  try {
    seed();
    await updateCoachSettings({ dailyLimitMg: 300 });
    expect(stale()).toEqual([caffeineMonthlyPath, coachAdvicePath, coachSettingsPath]);
    seed();
    await updateCoachSettings({ lateAlert: true });
    expect(stale()).toEqual([coachSettingsPath]);
    seed();
    patch.mockRejectedValueOnce(new Error('저장 실패'));
    await expect(updateCoachSettings({ dailyLimitMg: 400 })).rejects.toThrow('저장 실패');
    expect(stale()).toHaveLength(0);
  } finally {
    patch.mockRestore();
    queryClient.clear();
  }
});
