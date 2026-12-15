import type { PoolConnection, ResultSetHeader, RowDataPacket } from 'mysql2/promise';
import { push } from '../../common/push';
import { pool } from '../../config/db';

// 주문 알림(ORDER_*)은 target_id(BIGINT)에 주문 UUID를 담을 수 없어 dedupe_key "<type>:<주문 id>"로 주문을 가리킵니다.
export const ORDER_READY = 'ORDER_READY';
export const orderNotificationKey = (type: string, orderId: string) => `${type}:${orderId}`;

export function orderIdOf(type: string, dedupeKey: unknown) {
  if (!type.startsWith('ORDER_') || typeof dedupeKey !== 'string') return null;
  const prefix = `${type}:`;
  return dedupeKey.startsWith(prefix) && dedupeKey.length > prefix.length ? dedupeKey.slice(prefix.length) : null;
}

// VARCHAR 길이는 글자 수이므로 코드 포인트 단위로 자릅니다.
const cut = (text: string, max: number) => {
  const chars = Array.from(text);
  return chars.length > max ? chars.slice(0, max - 1).join('') + '…' : text;
};

export interface OrderReadyNotice {
  notificationId: number;
  userId: number;
  title: string;
  body: string;
}

// 픽업 준비 완료 알림을 상태 변경과 같은 트랜잭션에서 저장합니다. 이미 있으면(같은 주문) 새로 만들지 않습니다.
export async function insertOrderReady(conn: PoolConnection, order: RowDataPacket): Promise<OrderReadyNotice | null> {
  const userId = Number(order.user_id);
  const title = '픽업 준비가 끝났어요';
  const quantity = Number(order.quantity) > 1 ? ` ${Number(order.quantity)}잔` : '';
  const body = cut(`${order.cafe_name} · ${order.menu_name}${quantity} · 픽업 번호 ${order.pickup_code}`, 255);
  try {
    const [result] = await conn.query<ResultSetHeader>(
      'INSERT INTO notifications (user_id, type, title, body, target_id, dedupe_key) VALUES (?, ?, ?, ?, NULL, ?)',
      [userId, ORDER_READY, title, body, orderNotificationKey(ORDER_READY, String(order.id))],
    );
    return { notificationId: Number(result.insertId), userId, title, body };
  } catch (error) {
    // 중복 알림만 허용하고, 다른 저장 오류는 READY 트랜잭션으로 전달한다.
    if ((error as { code?: string } | null)?.code === 'ER_DUP_ENTRY') return null;
    throw error;
  }
}

// 커밋한 뒤에 보냅니다. 푸시가 실패해도 앱 안 알림은 남아 있으므로 오류는 무시합니다.
export async function pushOrderReady(notice: OrderReadyNotice) {
  try {
    const sent = await push.sender.send(notice.userId, {
      notificationId: notice.notificationId, type: ORDER_READY, title: notice.title, body: notice.body, targetId: null,
    });
    if (sent) await pool.query('UPDATE notifications SET pushed_at = CURRENT_TIMESTAMP WHERE notification_id = ?', [notice.notificationId]);
  } catch {
    // 앱 안 알림 목록이 주 전달 경로입니다.
  }
}
