import type { NotificationList } from '../notifications';

// 모의 모드 미리보기용 알림. 실제 서버 모드에서는 쓰지 않습니다.
export const mockNotifications: NotificationList = {
  unreadCount: 2,
  items: [
    { id: 'm3', type: 'CAFFEINE_LATE', title: '오후 5시 이후 카페인이에요', body: '잠들기 전이라면 다음 잔은 디카페인을 고려해 보세요.',
      targetId: null, createdAt: '2026-12-07T08:41:00.000Z', readAt: null, muted: false },
    { id: 'm2', type: 'CAFFEINE_LIMIT', title: '오늘 기준 400mg을 넘었어요', body: '지금까지 558mg 마셨어요. 오늘은 카페인을 쉬거나 디카페인을 골라 보세요.',
      targetId: null, createdAt: '2026-12-07T05:11:00.000Z', readAt: null, muted: false },
    { id: 'm1', type: 'CAFFEINE_REPORT', title: '지난주 카페인 리포트가 도착했어요', body: '하루 평균 588mg · 기준을 넘은 날 5일',
      targetId: '1', createdAt: '2026-12-07T00:00:00.000Z', readAt: '2026-12-07T00:10:00.000Z', muted: false },
  ],
};
