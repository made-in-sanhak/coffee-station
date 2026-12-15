import { Router } from 'express';
import type { ResultSetHeader, RowDataPacket } from 'mysql2/promise';
import { AppError } from '../../common/AppError';
import { ok } from '../../common/response';
import { pool } from '../../config/db';
import { authOf, requireAuth } from '../../middlewares/requireAuth';
import { settingsStore, type CoachSettings } from '../caffeineCoach/settings';

// /api/notifications — 앱 안 알림 목록과 피드백(읽음·닫기·그만 받기). 본인 알림만 다룹니다.
const router = Router();
router.use(requireAuth);

// "그만 받기"를 누르면 코치 설정의 해당 알림도 끕니다. 설정에서 다시 켜면 그만 받기가 풀립니다.
export const coachSettingOf: Record<string, keyof CoachSettings> = {
  CAFFEINE_LIMIT: 'remainingAlert',
  CAFFEINE_LATE: 'lateAlert',
  CAFFEINE_LOG: 'logHelper',
  CAFFEINE_REPORT: 'weeklyReport',
};

const iso = (value: unknown) => (value === null || value === undefined ? null : new Date(Number(value) * 1000).toISOString());

router.get('/', async (_req, res) => {
  const userId = authOf(res).userId;
  // 닫은 알림은 목록에서 빼고 최근 50개만 보여 줍니다.
  const [rows] = await pool.execute<RowDataPacket[]>(
    `SELECT CAST(notification_id AS CHAR) AS id, type, title, body,
       CASE WHEN type='ORDER_READY' THEN SUBSTRING(dedupe_key, CHAR_LENGTH('ORDER_READY:') + 1) ELSE CAST(target_id AS CHAR) END AS target_id,
       UNIX_TIMESTAMP(created_at) AS created_at, UNIX_TIMESTAMP(read_at) AS read_at, muted_type_at IS NOT NULL AS muted
     FROM notifications WHERE user_id = ? AND dismissed_at IS NULL ORDER BY notification_id DESC LIMIT 50`,
    [userId],
  );
  const items = rows.map(row => ({
    id: String(row.id), type: String(row.type), title: String(row.title), body: row.body ?? null,
    targetId: row.target_id ?? null,
    // 주문 알림은 주문 UUID를 orderId로도 내려 줍니다(앱이 OrderComplete로 이동할 때 사용).
    ...(String(row.type) === 'ORDER_READY' ? { orderId: row.target_id ?? null } : {}),
    createdAt: iso(row.created_at), readAt: iso(row.read_at), muted: Boolean(Number(row.muted)),
  }));
  const [[count]] = await pool.execute<RowDataPacket[]>('SELECT COUNT(*) total FROM notifications WHERE user_id=? AND dismissed_at IS NULL AND read_at IS NULL', [userId]);
  res.set('Cache-Control', 'no-store').json(ok({ items, unreadCount: Number(count.total) }));
});

router.get('/settings', async (_req, res) => {
  const [rows] = await pool.execute<RowDataPacket[]>('SELECT order_alert,coupon_alert FROM notification_settings WHERE user_id=?', [authOf(res).userId]);
  res.json(ok({ orderAlert: rows[0] ? !!Number(rows[0].order_alert) : true, couponAlert: rows[0] ? !!Number(rows[0].coupon_alert) : true }));
});
router.patch('/settings', async (req, res) => {
  const body = req.body;
  if (!body || typeof body !== 'object' || Array.isArray(body) || !Object.keys(body).length ||
    Object.keys(body).some(key => !['orderAlert','couponAlert'].includes(key) || typeof body[key] !== 'boolean'))
    throw new AppError(400, '알림 설정 값을 확인해 주세요.');
  await pool.execute(`INSERT INTO notification_settings(user_id,order_alert,coupon_alert) VALUES(?,?,?) AS incoming
    ON DUPLICATE KEY UPDATE order_alert=IF(?,incoming.order_alert,notification_settings.order_alert),coupon_alert=IF(?,incoming.coupon_alert,notification_settings.coupon_alert)`,
  [authOf(res).userId, body.orderAlert ?? true, body.couponAlert ?? true, 'orderAlert' in body, 'couponAlert' in body]);
  res.json(ok(null));
});

function notificationId(value: string) {
  if (!/^[1-9]\d{0,18}$/.test(value)) throw new AppError(400, '알림 번호를 확인해 주세요.');
  return value;
}

async function update(userId: number, id: string, set: string) {
  const [result] = await pool.execute<ResultSetHeader>(
    `UPDATE notifications SET ${set} WHERE notification_id = ? AND user_id = ?`, [id, userId],
  );
  if (result.affectedRows !== 1) throw new AppError(404, '알림을 찾을 수 없어요.');
}

router.post('/:id/read', async (req, res) => {
  await update(authOf(res).userId, notificationId(req.params.id), 'read_at = COALESCE(read_at, CURRENT_TIMESTAMP)');
  res.json(ok(null));
});

router.post('/:id/dismiss', async (req, res) => {
  await update(authOf(res).userId, notificationId(req.params.id), 'dismissed_at = COALESCE(dismissed_at, CURRENT_TIMESTAMP)');
  res.json(ok(null));
});

router.post('/:id/mute', async (req, res) => {
  const userId = authOf(res).userId, id = notificationId(req.params.id);
  const [rows] = await pool.execute<RowDataPacket[]>(
    'SELECT type FROM notifications WHERE notification_id = ? AND user_id = ?', [id, userId],
  );
  if (!rows.length) throw new AppError(404, '알림을 찾을 수 없어요.');
  // 주문·쿠폰은 전용 설정으로 관리합니다. mute 표시만 바꾸면 이후 알림은 계속 생성되므로 거절합니다.
  if (['ORDER_READY', 'COUPON_ISSUED'].includes(String(rows[0].type)))
    throw new AppError(400, '주문·쿠폰 알림은 알림 설정에서 변경해 주세요.');
  await update(userId, id, 'muted_type_at = COALESCE(muted_type_at, CURRENT_TIMESTAMP)');
  const setting = coachSettingOf[String(rows[0].type)];
  if (setting) await settingsStore.update(userId, { [setting]: false });
  res.json(ok({ type: String(rows[0].type), setting: setting ?? null }));
});

export default router;
