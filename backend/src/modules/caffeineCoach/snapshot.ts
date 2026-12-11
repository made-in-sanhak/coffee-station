import type { RowDataPacket } from 'mysql2/promise';
import { pool } from '../../config/db';

// 분석 단계. 최근 30일 섭취 기록에서 서버가 숫자를 계산합니다.
// 기존 caffeine_intakes는 기록을 intake JSON에 저장하고 삭제하면 행을 지우므로, 남아 있는 행만 읽습니다.
export interface IntakeRecord {
  id?: string;
  menuName: string;
  quantity: number;
  consumedAt: string;
  totalCaffeineMg: number | null;
}

export interface CaffeineSnapshot {
  date: string;
  limitMg: number;
  // 실제(반올림 전) 오늘 합계. 기준에 닿았는지·넘었는지는 이 값으로 판단합니다.
  exactTodayMg: number;
  todayMg: number;
  todayUnknownCount: number;
  remainingMg: number;
  overMg: number;
  // 반올림 전 남은 양. 메뉴 검색 상한에는 이 값을 씁니다(350.4mg이면 49.6mg).
  remainingExactMg: number;
  todayItems: IntakeRecord[];
  periodDays: number;
  recordedDays: number;
  averageMg: number;
  overLimitDays: number;
  unknownCount: number;
  // 일요일(0)부터 토요일(6)까지, 기록한 날의 평균
  weekdayAverageMg: number[];
  // 0~23시 시간대별 합계와, 그 시간대에 기록이 있던 날 수
  hourlyMg: number[];
  hourlyDays: number[];
  // 함량을 아는 섭취량 중 오후 2시 이후 비율(0~1)
  afternoonShare: number;
  week: { recordedDays: number; averageMg: number; overLimitDays: number };
}

export const periodDays = 30;
const hourMs = 3_600_000;
// 백만분의 1mg
const micro = 1_000_000;

// 한국은 서머타임이 없어 UTC+9로 계산합니다.
export function kst(time: Date) {
  const shifted = new Date(time.getTime() + 9 * hourMs);
  return {
    date: shifted.toISOString().slice(0, 10),
    hour: shifted.getUTCHours(),
    minute: shifted.getUTCMinutes(),
    weekday: shifted.getUTCDay(),
  };
}

export function addDays(date: string, days: number) {
  return new Date(Date.parse(date + 'T00:00:00Z') + days * 24 * hourMs).toISOString().slice(0, 10);
}

const weekdayOf = (date: string) => new Date(date + 'T00:00:00Z').getUTCDay();
const average = (values: number[]) => (values.length ? Math.round(values.reduce((a, b) => a + b, 0) / values.length) : 0);

export function summarize(records: IntakeRecord[], now: Date, limitMg: number): CaffeineSnapshot {
  const today = kst(now).date;
  const first = addDays(today, -(periodDays - 1));
  const weekStart = addDays(today, -6);
  const days = new Map<string, number>();
  const hourlyMg = Array<number>(24).fill(0);
  const hourDays = Array.from({ length: 24 }, () => new Set<string>());
  let unknownCount = 0, knownTotal = 0, afternoon = 0, todayMicro = 0;
  const todayItems: IntakeRecord[] = [];
  for (const record of records) {
    const time = new Date(record.consumedAt);
    // 기준 시각 이후로 적은 기록(미래 시각)은 아직 마신 것이 아니므로 세지 않습니다.
    if (!Number.isFinite(time.getTime()) || time > now) continue;
    const { date, hour } = kst(time);
    if (date < first || date > today) continue;
    const mg = record.totalCaffeineMg;
    // 마신 시간대 습관(기록 도우미)은 함량과 관계없이 셉니다.
    hourDays[hour].add(date);
    if (date === today) todayItems.push(record);
    // 함량을 모르는 기록은 0mg으로 세지 않고 건수만 셉니다(그런 기록만 있는 날은 기록한 날·평균에서 빠짐).
    if (mg === null) { unknownCount++; continue; }
    days.set(date, (days.get(date) ?? 0) + mg);
    if (date === today) todayMicro += Math.round(mg * micro);
    hourlyMg[hour] += mg;
    knownTotal += mg;
    if (hour >= 14) afternoon += mg;
  }
  const totals = [...days.entries()];
  // 오늘 합계와 남은 양은 백만분의 1mg 단위 정수로 계산합니다. 저장된 함량(소수 6자리·DECIMAL(8,3))과 같은
  // 정밀도라, 399.8mg이면 남은 양이 0.19999…가 아니라 정확히 0.2mg이 되어 0.2mg 메뉴 비교가 맞습니다.
  const remainingMicro = Math.max(0, limitMg * micro - todayMicro);
  const exactToday = todayMicro / micro;
  // 보여 주는 값은 소수 첫째 자리입니다. 오늘 합계는 올림, 남은 양은 내림이라 둘을 더하면 기준과 같고
  // 남은 양을 실제보다 크게 말하지 않습니다(185.81mg → 185.9mg, 남은 214.1mg).
  const todayMg = Math.ceil(todayMicro / (micro / 10)) / 10;
  const remainingExactMg = remainingMicro / micro;
  const weekTotals = totals.filter(([date]) => date >= weekStart).map(([, mg]) => mg);
  todayItems.sort((a, b) => a.consumedAt.localeCompare(b.consumedAt));
  return {
    date: today,
    limitMg,
    todayMg,
    todayUnknownCount: todayItems.filter(item => item.totalCaffeineMg === null).length,
    remainingMg: Math.floor(remainingMicro / (micro / 10)) / 10,
    overMg: Math.max(0, Math.round((todayMg - limitMg) * 10) / 10),
    exactTodayMg: exactToday,
    remainingExactMg,
    todayItems,
    periodDays,
    recordedDays: totals.length,
    averageMg: average(totals.map(([, mg]) => mg)),
    overLimitDays: totals.filter(([, mg]) => Math.round(mg) > limitMg).length,
    unknownCount,
    weekdayAverageMg: [0, 1, 2, 3, 4, 5, 6].map(day =>
      average(totals.filter(([date]) => weekdayOf(date) === day).map(([, mg]) => mg))),
    hourlyMg: hourlyMg.map(Math.round),
    hourlyDays: hourDays.map(set => set.size),
    afternoonShare: knownTotal ? Math.round((afternoon / knownTotal) * 100) / 100 : 0,
    week: {
      recordedDays: weekTotals.length,
      averageMg: average(weekTotals),
      overLimitDays: weekTotals.filter(mg => Math.round(mg) > limitMg).length,
    },
  };
}

// 한국 날짜 from~to(포함)의 섭취 기록
// 트랜잭션 안에서 부를 때는 그 연결(db)을 넘겨, 연결을 하나 더 빌리지 않게 합니다.
export type Db = Pick<typeof pool, 'execute'>;

export async function readRecords(userId: number, from: string, to: string, db: Db = pool): Promise<IntakeRecord[]> {
  const [rows] = await db.execute<RowDataPacket[]>(
    'SELECT id, intake FROM caffeine_intakes WHERE user_id = ? AND consumed_on BETWEEN ? AND ?',
    [userId, from, to],
  );
  return rows.map(row => {
    const intake = row.intake as Record<string, unknown>;
    return {
      id: String(row.id),
      menuName: String(intake.menuName ?? ''),
      quantity: Number(intake.quantity ?? 1),
      consumedAt: String(intake.consumedAt ?? ''),
      totalCaffeineMg: typeof intake.totalCaffeineMg === 'number' ? intake.totalCaffeineMg : null,
    };
  });
}

export async function buildSnapshot(userId: number, now: Date, limitMg: number, db: Db = pool): Promise<CaffeineSnapshot> {
  const today = kst(now).date;
  return summarize(await readRecords(userId, addDays(today, -(periodDays - 1)), today, db), now, limitMg);
}
