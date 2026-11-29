export const koreaDate = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Seoul' });

export function validDate(date: string) {
  const time = Date.parse(date);
  return /^\d{4}-\d{2}-\d{2}$/.test(date) && date >= '1000-01-01'
    && Number.isFinite(time) && new Date(time).toISOString().slice(0, 10) === date;
}

export function parseConsumedAt(consumedAt: unknown): Date | null {
  if (typeof consumedAt !== 'string'
    || !/^\d{4}-\d{2}-\d{2}T(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d{1,3})?(?:Z|[+-]\d{2}:[0-5]\d)$/.test(consumedAt)
    || !validDate(consumedAt.slice(0, 10)) || !Number.isFinite(Date.parse(consumedAt))) return null;
  const time = new Date(consumedAt);
  return validDate(koreaDate.format(time)) ? time : null;
}
