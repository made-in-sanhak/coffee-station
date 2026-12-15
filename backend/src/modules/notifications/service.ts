import type { PoolConnection } from 'mysql2/promise';

// 상태 변경과 같은 트랜잭션에서 기록합니다. 여러 EC2/재시도에서도 한 번만 생성됩니다.
export async function notify(conn: PoolConnection, userId: number, kind: 'ORDER_READY' | 'COUPON_ISSUED', targetId: string, title: string, body: string) {
  const flag = kind === 'ORDER_READY' ? 'order_alert' : 'coupon_alert';
  await conn.query(`INSERT INTO notifications(user_id,type,title,body,target_id,dedupe_key)
    SELECT ?,?,?,?,?,? WHERE COALESCE((SELECT ${flag} FROM notification_settings WHERE user_id=?),TRUE)
    ON DUPLICATE KEY UPDATE notification_id=notification_id`,
  [userId, kind, title, body, kind === 'ORDER_READY' ? null : targetId, `${kind}:${targetId}`, userId]);
}
