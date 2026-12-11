import type { ResultSetHeader, RowDataPacket } from 'mysql2/promise';
import { push } from '../../common/push';
import { pool } from '../../config/db';
import { transaction } from '../../config/transaction';
import { decide, type AlertHistory, type AlertType, type Trigger } from './decide';
import { weeklyReport } from './report';
import { settingsStore } from './settings';
import { buildSnapshot, kst, type Db } from './snapshot';
import { alertMessage } from './templates';

// 행동 단계. 판단 결과를 notifications에 저장하고, 실제로 새로 저장된 알림만 발송합니다.
// 서버가 두 대여도 UNIQUE(user_id, dedupe_key) + INSERT IGNORE라 같은 알림은 한 번만 만들어집니다.
const alertTypes: AlertType[] = ['CAFFEINE_LIMIT', 'CAFFEINE_LATE', 'CAFFEINE_LOG', 'CAFFEINE_REPORT'];
const dayMs = 86_400_000;

export async function readHistory(userId: number, now: Date, db: Db = pool): Promise<AlertHistory> {
  const today = kst(now).date;
  const placeholders = alertTypes.map(() => '?').join(',');
  const [rows] = await db.execute<RowDataPacket[]>(
    `SELECT type, dedupe_key, muted_type_at IS NOT NULL AS muted,
       dismissed_at IS NOT NULL AND read_at IS NULL AND UNIX_TIMESTAMP(dismissed_at) >= ? AS ignored
     FROM notifications WHERE user_id = ? AND type IN (${placeholders})
       AND (created_at >= FROM_UNIXTIME(?) OR muted_type_at IS NOT NULL)`,
    [Math.floor((now.getTime() - 7 * dayMs) / 1000), userId, ...alertTypes, Math.floor((now.getTime() - 7 * dayMs) / 1000)],
  );
  const recentDismissals: Partial<Record<AlertType, number>> = {};
  for (const row of rows) if (Number(row.ignored)) recentDismissals[row.type as AlertType] = (recentDismissals[row.type as AlertType] ?? 0) + 1;
  return {
    // 오늘 보낸 수는 알림 키에 든 한국 날짜로 셉니다(LIMIT:2026-12-07, REPORT:W:2026-12-07, LOG:2026-12-07:09).
    // DB 시계나 시간대와 관계없이, 판단한 날의 알림만 셉니다.
    sentToday: rows.filter(row => /\d{4}-\d{2}-\d{2}/.exec(String(row.dedupe_key))?.[0] === today).length,
    sentKeys: rows.map(row => String(row.dedupe_key)),
    mutedTypes: [...new Set(rows.filter(row => Number(row.muted)).map(row => row.type as AlertType))],
    recentDismissals,
  };
}

export async function runAlerts(userId: number, now: Date, trigger: Trigger) {
  // 같은 사용자의 판단을 사용자 행 잠금으로 한 번에 하나씩 처리합니다. 한도 확인(오늘 보낸 수)과 저장이
  // 한 트랜잭션이라, 동시에 다른 키(예: LIMIT:날짜와 LIMIT:OVER:날짜)를 판단해도 하루 최대 알림 수를 넘지 않습니다.
  // 트랜잭션 안의 조회·저장은 모두 이 연결 하나로 해서 연결을 더 빌리지 않습니다.
  const created = await transaction(async conn => {
    await conn.execute('SELECT user_id FROM users WHERE user_id = ? FOR UPDATE', [userId]);
    const settings = await settingsStore.read(userId, conn);
    const snapshot = await buildSnapshot(userId, now, settings.dailyLimitMg, conn);
    const alerts = decide(snapshot, settings, await readHistory(userId, now, conn), now, trigger);
    const rows: Array<{ id: number; type: AlertType; title: string; body: string; targetId: number | null }> = [];
    for (const alert of alerts) {
      const report = alert.type === 'CAFFEINE_REPORT' ? await weeklyReport(userId, now, settings.dailyLimitMg, conn) : undefined;
      const message = alertMessage(alert.type, snapshot, { lateAlertTime: settings.lateAlertTime, report: report?.stats });
      const [result] = await conn.execute<ResultSetHeader>(
        'INSERT IGNORE INTO notifications (user_id, type, title, body, target_id, dedupe_key) VALUES (?, ?, ?, ?, ?, ?)',
        [userId, alert.type, message.title, message.body, report?.id ?? null, alert.dedupeKey],
      );
      if (result.affectedRows === 1) rows.push({ id: Number(result.insertId), type: alert.type, ...message, targetId: report?.id ?? null });
    }
    return rows;
  });
  // 발송은 커밋한 뒤에, 트랜잭션 연결을 돌려준 다음 합니다.
  for (const row of created) {
    try {
      const sent = await push.sender.send(userId, { notificationId: row.id, type: row.type, title: row.title, body: row.body, targetId: row.targetId });
      if (sent) await pool.execute('UPDATE notifications SET pushed_at = CURRENT_TIMESTAMP WHERE notification_id = ?', [row.id]);
    } catch {
      // 발송 실패는 앱 안 알림에 영향을 주지 않습니다.
    }
  }
  return created.map(({ targetId: _targetId, ...row }) => row);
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
