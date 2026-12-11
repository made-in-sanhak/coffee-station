import type { RowDataPacket } from 'mysql2/promise';
import { AppError } from '../../common/AppError';
import { pool } from '../../config/db';
import { transaction } from '../../config/transaction';

export const dailyLimits = [200, 300, 400] as const;
export type DailyLimit = (typeof dailyLimits)[number];

export interface CoachSettings {
  dailyLimitMg: DailyLimit;
  remainingAlert: boolean;
  lateAlert: boolean;
  lateAlertTime: string;
  logHelper: boolean;
  weeklyReport: boolean;
  // 시작과 끝이 같으면 방해 금지 시간을 쓰지 않는다는 뜻입니다.
  quietStart: string;
  quietEnd: string;
  maxAlertsPerDay: number;
}

// 설정 행이 없는 사용자는 이 값으로 동작합니다(caffeine_coach_settings 기본값과 같음).
export const defaultSettings: Readonly<CoachSettings> = Object.freeze({
  dailyLimitMg: 400,
  remainingAlert: true,
  lateAlert: true,
  lateAlertTime: '17:00',
  logHelper: false,
  weeklyReport: true,
  quietStart: '22:00',
  quietEnd: '08:00',
  maxAlertsPerDay: 3,
});

// 알림 설정과 알림 유형의 짝
const alertTypeOf = {
  remainingAlert: 'CAFFEINE_LIMIT', lateAlert: 'CAFFEINE_LATE', logHelper: 'CAFFEINE_LOG', weeklyReport: 'CAFFEINE_REPORT',
} as const;

const time = /^(?:[01]\d|2[0-3]):[0-5]\d$/;
const flags = ['remainingAlert', 'lateAlert', 'logHelper', 'weeklyReport'] as const;
const times = ['lateAlertTime', 'quietStart', 'quietEnd'] as const;

export function parseSettingsPatch(value: unknown): Partial<CoachSettings> {
  const invalid = () => new AppError(400, '코치 설정 값을 확인해 주세요.');
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw invalid();
  const input = value as Record<string, unknown>;
  const keys = Object.keys(input);
  if (!keys.length || keys.some(key => !(key in defaultSettings))) throw invalid();
  const patch: Partial<CoachSettings> = {};
  if ('dailyLimitMg' in input) {
    if (!dailyLimits.includes(input.dailyLimitMg as DailyLimit)) throw invalid();
    patch.dailyLimitMg = input.dailyLimitMg as DailyLimit;
  }
  for (const key of flags) {
    if (!(key in input)) continue;
    if (typeof input[key] !== 'boolean') throw invalid();
    patch[key] = input[key];
  }
  for (const key of times) {
    if (!(key in input)) continue;
    if (typeof input[key] !== 'string' || !time.test(input[key])) throw invalid();
    patch[key] = input[key];
  }
  if ('maxAlertsPerDay' in input) {
    const count = input.maxAlertsPerDay;
    if (typeof count !== 'number' || !Number.isSafeInteger(count) || count < 0 || count > 10) throw invalid();
    patch.maxAlertsPerDay = count;
  }
  return patch;
}

const columns = `daily_limit_mg, remaining_alert, late_alert, TIME_FORMAT(late_alert_time, '%H:%i') AS late_alert_time,
  log_helper, weekly_report, TIME_FORMAT(quiet_start, '%H:%i') AS quiet_start,
  TIME_FORMAT(quiet_end, '%H:%i') AS quiet_end, max_alerts_per_day`;

function fromRow(row: RowDataPacket): CoachSettings {
  return {
    dailyLimitMg: Number(row.daily_limit_mg) as DailyLimit,
    remainingAlert: Boolean(row.remaining_alert),
    lateAlert: Boolean(row.late_alert),
    lateAlertTime: String(row.late_alert_time),
    logHelper: Boolean(row.log_helper),
    weeklyReport: Boolean(row.weekly_report),
    quietStart: String(row.quiet_start),
    quietEnd: String(row.quiet_end),
    maxAlertsPerDay: Number(row.max_alerts_per_day),
  };
}

type Db = Pick<typeof pool, 'execute'>;

export const settingsStore = {
  async read(userId: number, db: Db = pool): Promise<CoachSettings> {
    const [rows] = await db.execute<RowDataPacket[]>(
      `SELECT ${columns} FROM caffeine_coach_settings WHERE user_id = ?`, [userId],
    );
    return rows[0] ? fromRow(rows[0]) : { ...defaultSettings };
  },
  // 부분 변경을 합칩니다. 사용자 행을 잠가 동시에 바꿔도 한쪽 변경이 사라지지 않습니다.
  update: (userId: number, patch: Partial<CoachSettings>) => transaction(async conn => {
    await conn.execute('SELECT user_id FROM users WHERE user_id = ? FOR UPDATE', [userId]);
    const next = { ...(await settingsStore.read(userId, conn)), ...patch };
    await conn.execute(
      `INSERT INTO caffeine_coach_settings (user_id, daily_limit_mg, remaining_alert, late_alert, late_alert_time,
         log_helper, weekly_report, quiet_start, quiet_end, max_alerts_per_day)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?) AS incoming
       ON DUPLICATE KEY UPDATE daily_limit_mg = incoming.daily_limit_mg, remaining_alert = incoming.remaining_alert,
         late_alert = incoming.late_alert, late_alert_time = incoming.late_alert_time, log_helper = incoming.log_helper,
         weekly_report = incoming.weekly_report, quiet_start = incoming.quiet_start, quiet_end = incoming.quiet_end,
         max_alerts_per_day = incoming.max_alerts_per_day`,
      [userId, next.dailyLimitMg, next.remainingAlert ? 1 : 0, next.lateAlert ? 1 : 0, next.lateAlertTime,
        next.logHelper ? 1 : 0, next.weeklyReport ? 1 : 0, next.quietStart, next.quietEnd, next.maxAlertsPerDay],
    );
    // 설정에서 알림을 다시 켜면 그 유형의 "그만 받기"를 풉니다.
    const enabled = (Object.keys(alertTypeOf) as Array<keyof typeof alertTypeOf>).filter(key => patch[key] === true);
    if (enabled.length) {
      await conn.execute(
        `UPDATE notifications SET muted_type_at = NULL WHERE user_id = ? AND type IN (${enabled.map(() => '?').join(',')})`,
        [userId, ...enabled.map(key => alertTypeOf[key])],
      );
    }
    return next;
  }),
};
