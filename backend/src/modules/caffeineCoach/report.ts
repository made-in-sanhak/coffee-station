import type { RowDataPacket } from 'mysql2/promise';
import { pool } from '../../config/db';
import { addDays, kst, readRecords, type Db, type IntakeRecord } from './snapshot';

// 주간 리포트. 숫자는 서버가 계산하고 stats JSON으로 저장합니다.
// 문장은 아직 템플릿이며(model = NULL), Claude 문장화와 숫자 검증은 다음 단계(P2)에서 붙입니다.
export interface PeriodStats {
  periodType: 'WEEK' | 'MONTH';
  periodStart: string;
  periodEnd: string;
  limitMg: number;
  recordedDays: number;
  averageMg: number;
  overLimitDays: number;
  overDays: Array<{ date: string; mg: number }>;
  unknownCount: number;
  dailyMg: Array<{ date: string; mg: number }>;
  // 함량을 아는 섭취량이 가장 많은 시(0~23). 기록이 없으면 null
  peakHour: number | null;
}

export interface WeeklyReport {
  id: number;
  stats: PeriodStats;
  summaryText: string;
  model: string | null;
  generatedAt: string;
}

// now가 속한 주의 바로 전 주 월요일(한국 날짜)
export function lastWeekStart(now: Date): string {
  const { date, weekday } = kst(now);
  return addDays(date, -((weekday + 6) % 7) - 7);
}

export function periodStats(records: IntakeRecord[], start: string, days: number, limitMg: number,
  periodType: PeriodStats['periodType'] = 'WEEK'): PeriodStats {
  const end = addDays(start, days - 1);
  const totals = new Map<string, number>();
  const hours = Array<number>(24).fill(0);
  let unknownCount = 0;
  for (const record of records) {
    const time = new Date(record.consumedAt);
    if (!Number.isFinite(time.getTime())) continue;
    const { date, hour } = kst(time);
    if (date < start || date > end) continue;
    // 함량을 모르는 기록은 0mg으로 세지 않고 건수만 셉니다. 그런 기록만 있는 날은 기록한 날·평균·초과일에서 뺍니다.
    if (record.totalCaffeineMg === null) { unknownCount++; continue; }
    totals.set(date, (totals.get(date) ?? 0) + record.totalCaffeineMg);
    hours[hour] += record.totalCaffeineMg;
  }
  const dailyMg = Array.from({ length: days }, (_, i) => addDays(start, i))
    .map(date => ({ date, mg: Math.round(totals.get(date) ?? 0) }));
  const recorded = dailyMg.filter(day => totals.has(day.date));
  const overDays = recorded.filter(day => day.mg > limitMg);
  const peak = Math.max(...hours);
  return {
    periodType, periodStart: start, periodEnd: end, limitMg,
    recordedDays: recorded.length,
    averageMg: recorded.length ? Math.round(recorded.reduce((sum, day) => sum + day.mg, 0) / recorded.length) : 0,
    overLimitDays: overDays.length,
    overDays,
    unknownCount,
    dailyMg,
    peakHour: peak > 0 ? hours.indexOf(peak) : null,
  };
}

const weekdays = ['일', '월', '화', '수', '목', '금', '토'];
const dayLabel = (date: string) => `${Number(date.slice(5, 7))}/${Number(date.slice(8, 10))}(${weekdays[new Date(date + 'T00:00:00Z').getUTCDay()]})`;

export function weeklyReportText(stats: PeriodStats): string {
  const range = `${dayLabel(stats.periodStart)}~${dayLabel(stats.periodEnd)}`;
  if (!stats.recordedDays) return `지난주(${range})에는 카페인 기록이 없어요.`;
  const over = stats.overLimitDays
    ? `기준 ${stats.limitMg}mg을 넘은 날은 ${stats.overLimitDays}일(${stats.overDays.map(day => dayLabel(day.date)).join(', ')})이에요.`
    : `기준 ${stats.limitMg}mg을 넘은 날은 없어요.`;
  const peak = stats.peakHour === null ? '' : ` ${stats.peakHour}시대에 가장 많이 마셨어요.`;
  const unknown = stats.unknownCount ? ` 함량을 모르는 ${stats.unknownCount}건은 계산에서 빠졌어요.` : '';
  return `지난주(${range}) ${stats.recordedDays}일 기록했고 하루 평균 ${stats.averageMg}mg이에요. ${over}${peak}${unknown}`;
}

// 지난주 리포트를 만들어 저장하고 돌려줍니다. 이미 있으면(다른 서버가 먼저 만든 경우 포함) 저장된 것을 씁니다.
export async function weeklyReport(userId: number, now: Date, limitMg: number, db: Db = pool): Promise<WeeklyReport & { created: boolean }> {
  const start = lastWeekStart(now);
  const stats = periodStats(await readRecords(userId, start, addDays(start, 6), db), start, 7, limitMg);
  const [result] = await db.execute(
    `INSERT IGNORE INTO caffeine_reports (user_id, period_type, period_start, stats, summary_text, model)
     VALUES (?, 'WEEK', ?, ?, ?, NULL)`,
    [userId, start, JSON.stringify(stats), weeklyReportText(stats)],
  );
  const [rows] = await db.execute<RowDataPacket[]>(
    `SELECT report_id, stats, summary_text, model, UNIX_TIMESTAMP(generated_at) AS generated_at
     FROM caffeine_reports WHERE user_id = ? AND period_type = 'WEEK' AND period_start = ?`,
    [userId, start],
  );
  const row = rows[0];
  return {
    id: Number(row.report_id),
    stats: row.stats as PeriodStats,
    summaryText: String(row.summary_text),
    model: row.model ?? null,
    generatedAt: new Date(Number(row.generated_at) * 1000).toISOString(),
    created: (result as { affectedRows?: number }).affectedRows === 1,
  };
}

// 구매 캘린더의 카페인 보기(한 달). 날짜별 합계와 기록, 달 요약을 서버가 계산합니다.
export function monthDays(month: string) {
  const [year, value] = month.split('-').map(Number);
  return new Date(Date.UTC(year, value, 0)).getUTCDate();
}

export function monthlyView(records: IntakeRecord[], month: string, limitMg: number) {
  const start = month + '-01', days = monthDays(month);
  const stats = periodStats(records, start, days, limitMg, 'MONTH');
  const byDate = new Map<string, IntakeRecord[]>();
  for (const record of records) {
    const time = new Date(record.consumedAt);
    if (!Number.isFinite(time.getTime())) continue;
    const date = kst(time).date;
    if (!date.startsWith(month)) continue;
    byDate.set(date, [...(byDate.get(date) ?? []), record]);
  }
  return {
    month, limitMg, stats,
    days: stats.dailyMg.filter(day => byDate.has(day.date)).map(day => {
      const items = byDate.get(day.date)!.sort((a, b) => Date.parse(a.consumedAt) - Date.parse(b.consumedAt));
      return { date: day.date, totalMg: day.mg, unknownCount: items.filter(item => item.totalCaffeineMg === null).length, items };
    }),
  };
}

export type AnalysisKind = 'EMPTY' | 'OVER' | 'UNDER' | 'PEAK' | 'UNKNOWN' | 'TIP';
export interface AnalysisLine { kind: AnalysisKind; title: string; note: string }

const hourName = (hour: number) => `${hour < 12 ? '오전' : '오후'} ${hour % 12 === 0 ? 12 : hour % 12}시`;
const weekdayOf = (date: string) => new Date(date + 'T00:00:00Z').getUTCDay();

// 리포트 화면의 "코치 분석". 서버가 계산한 숫자만으로 만든 템플릿 문장입니다.
export function monthlyAnalysis(stats: PeriodStats): AnalysisLine[] {
  if (!stats.recordedDays) {
    return [{ kind: 'EMPTY', title: '이번 달 기록이 아직 없어요', note: '마신 음료를 기록하면 코치가 분석해 드려요' }];
  }
  const lines: AnalysisLine[] = [];
  const over = stats.overDays;
  const counts = new Map<number, number>();
  for (const day of over) counts.set(weekdayOf(day.date), (counts.get(weekdayOf(day.date)) ?? 0) + 1);
  const [busyDay, busyCount] = [...counts.entries()].sort((a, b) => b[1] - a[1] || a[0] - b[0])[0] ?? [null, 0];
  if (over.length) {
    const sameDay = counts.size === 1 && over.length > 1;
    lines.push({
      kind: 'OVER',
      title: sameDay
        ? `기준을 넘은 ${over.length}일이 모두 ${weekdays[busyDay!]}요일이에요`
        : `기준 ${stats.limitMg}mg을 넘은 날이 ${over.length}일이에요`,
      note: over.slice(0, 4).map(day => `${Number(day.date.slice(8, 10))}일 ${day.mg}mg`).join(' · ') + (over.length > 4 ? ' 외' : ''),
    });
  } else {
    lines.push({ kind: 'UNDER', title: `기준 ${stats.limitMg}mg을 넘은 날이 없어요`, note: `기록한 ${stats.recordedDays}일 하루 평균 ${stats.averageMg}mg이에요` });
  }
  if (stats.peakHour !== null) {
    lines.push({ kind: 'PEAK', title: `${hourName(stats.peakHour)}대에 가장 많이 마셔요`, note: '이 시간대 섭취량이 가장 많아요' });
  }
  if (stats.unknownCount) {
    lines.push({ kind: 'UNKNOWN', title: `함량 미확인 ${stats.unknownCount}건은 계산에서 빠졌어요`, note: '제품 표기를 넣으면 리포트가 더 정확해져요' });
  }
  if (busyDay !== null && busyCount >= 2) {
    lines.push({ kind: 'TIP', title: `${weekdays[busyDay]}요일엔 두 번째 잔부터 디카페인을 추천할게요`, note: '' });
  } else if (stats.peakHour !== null && stats.peakHour >= 14) {
    lines.push({ kind: 'TIP', title: '오후에는 디카페인으로 바꿔 보는 건 어때요?', note: '' });
  }
  return lines;
}

export async function monthlyCaffeine(userId: number, month: string, limitMg: number) {
  const start = month + '-01';
  const view = monthlyView(await readRecords(userId, start, addDays(start, monthDays(month) - 1)), month, limitMg);
  return { ...view, analysis: monthlyAnalysis(view.stats) };
}
