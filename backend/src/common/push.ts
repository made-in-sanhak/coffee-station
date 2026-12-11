// 푸시 발송 인터페이스. FCM은 Firebase 프로젝트를 연결한 뒤 이 인터페이스로 구현을 바꿔 끼웁니다.
// 지금은 앱 안 알림 목록(notifications 테이블)이 주 전달 경로이고, 발송부는 로그만 남깁니다.
export interface PushMessage {
  notificationId: number;
  type: string;
  title: string;
  body: string | null;
  targetId: number | null;
}

export interface PushSender {
  // 실제로 보냈으면 true(그때만 pushed_at을 기록합니다).
  send(userId: number, message: PushMessage): Promise<boolean>;
}

export const logPushSender: PushSender = {
  async send(userId, message) {
    // 내용은 남기지 않고 어떤 알림이었는지만 남깁니다.
    console.log(`[push] FCM 미연결: user ${userId} 알림 ${message.notificationId}(${message.type})은 앱 안 알림으로만 전달합니다.`);
    return false;
  },
};

export const push = { sender: logPushSender as PushSender };
