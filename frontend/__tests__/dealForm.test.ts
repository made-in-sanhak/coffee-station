import { koreanDealTime, parseDealTime } from '../src/screens/owner/dealForm';
test('event fields display and parse Korean time independent of the device timezone', () => {
  expect(koreanDealTime('2026-11-30T10:45:00Z')).toBe('2026-11-30 19:45');
  expect(parseDealTime('2026-11-30 19:45')).toBe('2026-11-30T10:45:00.000Z');
  expect(parseDealTime('2026-12-01 00:15')).toBe('2026-11-30T15:15:00.000Z');
  expect(parseDealTime('2026-11-30T19:45:00+09:00')).toBe(
    '2026-11-30T10:45:00.000Z',
  );
  for (const input of ['2026-02-30 19:45', '2026-11-30 25:00', 'invalid'])
    expect(() => parseDealTime(input)).toThrow();
});
