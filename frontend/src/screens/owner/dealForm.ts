export function koreanDealTime(value: string | number = Date.now()): string {
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return '';
  return new Date(date.getTime() + 9 * 60 * 60 * 1000)
    .toISOString()
    .slice(0, 16)
    .replace('T', ' ');
}
export function parseDealTime(value: string): string {
  const input = value.trim();
  const match = /^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})$/.exec(input);
  const normalized = match ? input.replace(' ', 'T') + ':00+09:00' : input;
  if (
    !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d{1,3})?)?(?:Z|[+-]\d{2}:\d{2})$/.test(
      normalized,
    ) ||
    !Number.isFinite(Date.parse(normalized))
  )
    throw new Error(
      '시간은 한국 시간으로 2026-11-30 19:45 형식으로 입력해 주세요.',
    );
  const [year, month, day] = normalized.slice(0, 10).split('-').map(Number),
    check = new Date(Date.UTC(year, month - 1, day));
  if (check.getUTCMonth() + 1 !== month || check.getUTCDate() !== day)
    throw new Error('존재하는 날짜를 입력해 주세요.');
  return new Date(normalized).toISOString();
}
