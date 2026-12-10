import type { ResultSetHeader, RowDataPacket } from 'mysql2/promise';
import { push } from '../../common/push';
import { pool } from '../../config/db';
import { decide, type AlertHistory, type AlertType, type Trigger } from './decide';
import { weeklyReport } from './report';
import { settingsStore } from './settings';
import { buildSnapshot, kst } from './snapshot';
import { alertMessage } from './templates';

// 행동 단계. 판단 결과를 notifications에 저장하고, 실제로 새로 저장된 알림만 발송합니다.
// 서버가 두 대여도 UNIQUE(user_id, dedupe_key) + INSERT IGNORE라 같은 알림은 한 번만 만들어집니다.
const alertTypes: AlertType[] = ['CAFFEINE_LIMIT', 'CAFFEINE_LATE', 'CAFFEINE_LOG', 'CAFFEINE_REPORT'];
const dayMs = 86_400_000;

export async function readHistory(userId: number, now: Date): Promise<AlertHistory> {
  const midnight = Date.parse(kst(now).date + 'T00:00:00+09:00') / 1000;
  const placeholders = alertTypes.map(() => '?').join(',');
  const [rows] = await pool.execute<RowDataPacket[]>(
    `SELECT type, dedupe_key, UNIX_TIMESTAMP(created_at) AS created, muted_type_at IS NOT NULL AS muted,
       dismissed_at IS NOT NULL AND read_at IS NULL AND UNIX_TIMESTAMP(dismissed_at) >= ? AS ignored
     FROM notifications WHERE user_id = ? AND type IN (${placeholders})
       AND (created_at >= FROM_UNIXTIME(?) OR muted_type_at IS NOT NULL)`,
    [Math.floor((now.getTime() - 7 * dayMs) / 1000), userId, ...alertTypes, Math.floor((now.getTime() - 7 * dayMs) / 1000)],
  );
  const recentDismissals: Partial<Record<AlertType, number>> = {};
  for (const row of rows) if (Number(row.ignored)) recentDismissals[row.type as AlertType] = (recentDismissals[row.type as AlertType] ?? 0) + 1;
  return {
    sentToday: rows.filter(row => Number(row.created) >= midnight).length,
    sentKeys: rows.map(row => String(row.dedupe_key)),
    mutedTypes: [...new Set(rows.filter(row => Number(row.muted)).map(row => row.type as AlertType))],
    recentDismissals,
  };
}

export async function runAlerts(userId: number, now: Date, trigger: Trigger) {
  const settings = await settingsStore.read(userId);
  const snapshot = await buildSnapshot(userId, now, settings.dailyLimitMg);
  const alerts = decide(snapshot, settings, await readHistory(userId, now), now, trigger);
  const created: Array<{ id: number; type: AlertType; title: string; body: string }> = [];
  for (const alert of alerts) {
    const report = alert.type === 'CAFFEINE_REPORT' ? await weeklyReport(userId, now, settings.dailyLimitMg) : undefined;
    const message = alertMessage(alert.type, snapshot, { lateAlertTime: settings.lateAlertTime, report: report?.stats });
    const [result] = await pool.execute<ResultSetHeader>(
      'INSERT IGNORE INTO notifications (user_id, type, title, body, target_id, dedupe_key) VALUES (?, ?, ?, ?, ?, ?)',
      [userId, alert.type, message.title, message.body, report?.id ?? null, alert.dedupeKey],
    );
    if (result.affectedRows !== 1) continue;
    const id = Number(result.insertId);
    created.push({ id, type: alert.type, ...message });
    try {
      const sent = await push.sender.send(userId, { notificationId: id, type: alert.type, ...message, targetId: report?.id ?? null });
      if (sent) await pool.execute('UPDATE notifications SET pushed_at = CURRENT_TIMESTAMP WHERE notification_id = ?', [id]);
    } catch {
      // 발송 실패는 앱 안 알림에 영향을 주지 않습니다.
    }
  }
  return created;
}

// 섭취 기록을 저장한 직후 호출합니다. 알림 처리에 실패해도 기록 저장은 그대로 성공입니다.
export async function afterIntakesSaved(userId: number, consumedAt: string[], now = new Date()) {
  const latest = consumedAt.filter(value => !Number.isNaN(Date.parse(value))).sort((x, y) => Date.parse(x) - Date.parse(y)).at(-1);
  if (!latest) return [];
  try {
    return await runAlerts(userId, now, { kind: 'INTAKE', consumedAt: latest });
  } catch {
    console.warn(`[coach] user ${userId} 섭취 알림 판단 실패`);
    return [];
  }
}
