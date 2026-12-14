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

// 새 딜의 시작을 기본 종료 시각 뒤로 옮기면 기존 소요 시간을 유지한다.
// 이미 등록된 딜의 종료 시각은 점주가 직접 바꾼 경우에만 변경한다.
export function moveDealStart<T extends { id?: string; startsAt: string; endsAt: string }>(
  deal: T, startsAt: string,
): T {
  const next = Date.parse(parseDealTime(startsAt));
  const end = Date.parse(parseDealTime(deal.endsAt));
  const duration = end - Date.parse(parseDealTime(deal.startsAt));
  const endsAt = !deal.id && next >= end && duration > 0
    ? koreanDealTime(next + duration)
    : deal.endsAt;
  return { ...deal, startsAt, endsAt };
}
