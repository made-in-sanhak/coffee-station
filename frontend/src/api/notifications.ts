import { api } from '../app/api';
import type { RootStackParamList } from '../navigation/types';

// 앱 안 알림(/api/notifications). 카페인 코치 알림은 서버가 섭취 기록 직후 판단해 만듭니다.
export const notificationsPath = '/api/notifications';

export type AppNotification = {
  id: string;
  type: string;
  title: string;
  body: string | null;
  targetId: string | null;
  createdAt: string;
  readAt: string | null;
  muted: boolean;
};

export type NotificationList = { items: AppNotification[]; unreadCount: number };

// 목록에 남아 있는 알림만 한 번 반영한다. 이미 반영된 응답은 개수를 또 빼지 않는다.
export function applyNotificationChange(
  list: NotificationList, id: string, change: { hidden?: boolean; readAt?: string | null },
): NotificationList {
  const current = list.items.find(item => item.id === id);
  if (!current) return list;
  const items = change.hidden
    ? list.items.filter(item => item.id !== id)
    : list.items.map(item => item.id === id ? { ...item, readAt: item.readAt ?? change.readAt ?? null } : item);
  const removedUnread = !current.readAt && (change.hidden || change.readAt);
  return { items, unreadCount: Math.max(0, list.unreadCount - (removedUnread ? 1 : 0)) };
}

export const readNotification = (id: string) => api.post<null>(`${notificationsPath}/${encodeURIComponent(id)}/read`);
export const dismissNotification = (id: string) => api.post<null>(`${notificationsPath}/${encodeURIComponent(id)}/dismiss`);

type Target = { [K in keyof RootStackParamList]: { name: K; params: RootStackParamList[K] } }[keyof RootStackParamList];

// 알림을 눌렀을 때 갈 화면. 푸시 딥링크도 같은 표를 씁니다(type, targetId).
export function notificationTarget(type: string): Target | null {
  switch (type) {
    case 'CAFFEINE_LIMIT': return { name: 'CaffeineCoach', params: { view: 'chat' } };
    case 'CAFFEINE_LATE':
    case 'CAFFEINE_LOG': return { name: 'Caffeine', params: undefined };
    case 'CAFFEINE_REPORT': return { name: 'CaffeineCoach', params: { view: 'report' } };
    default: return null;
  }
}
