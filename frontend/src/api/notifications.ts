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

export const readNotification = (id: string) => api.post<null>(`${notificationsPath}/${encodeURIComponent(id)}/read`);
export const dismissNotification = (id: string) => api.post<null>(`${notificationsPath}/${encodeURIComponent(id)}/dismiss`);
export const muteNotification = (id: string) =>
  api.post<{ type: string; setting: string | null }>(`${notificationsPath}/${encodeURIComponent(id)}/mute`);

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

// 카페인 코치 알림만 "그만 받기"를 지원합니다(코치 설정과 연결).
export const canMute = (type: string) => type.startsWith('CAFFEINE_');
