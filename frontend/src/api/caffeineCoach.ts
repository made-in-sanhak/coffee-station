import { api } from '../app/api';

// 카페인 코치(/api/caffeine/coach). 숫자는 모두 서버가 계산한 값입니다.
const path = '/api/caffeine/coach';
export const coachAdvicePath = path + '/advice';
export const coachSettingsPath = path + '/settings';
export const coachMessagesPath = path + '/messages';

export type CoachToday = {
  date: string;
  todayMg: number;
  limitMg: number;
  remainingMg: number;
  overMg: number;
  // 서버가 본문과 같게 만든 남은 양 표시('49.6mg', 실제로 남았지만 0.1mg보다 작으면 '0.1mg 미만')
  remainingText: string;
  unknownCount: number;
};

export type CoachAdvice = CoachToday & { advice: string };

export type CoachMenu = {
  priceId: string;
  cafeId: string;
  cafeName: string;
  name: string;
  size: string;
  temperature: string;
  price: number;
  caffeineMg: number | null;
  distance?: number;
  isDemo: boolean;
};

export type CoachIntent = 'CAN_DRINK_MORE' | 'WEEK_SUMMARY' | 'TODAY_LOG' | 'SYMPTOM' | 'OTHER';

export type CoachReply = {
  intent: CoachIntent;
  reply: string;
  model: string | null;
  today: CoachToday;
  menus: {
    recommended: CoachMenu[];
    excluded: Array<CoachMenu & { reason: string }>;
    notice: string | null;
  };
  recommendationConditions: { tastes: ['DECAF'] } | null;
};

export type CoachMessage = {
  id: string;
  role: 'USER' | 'COACH';
  content: string;
  createdAt: string;
};

export type CoachSettings = {
  dailyLimitMg: 200 | 300 | 400;
  remainingAlert: boolean;
  lateAlert: boolean;
  lateAlertTime: string;
  logHelper: boolean;
  weeklyReport: boolean;
  quietStart: string;
  quietEnd: string;
  maxAlertsPerDay: number;
};

export const sendCoachChat = (message: string, location?: { lat: number; lng: number }) =>
  api.post<CoachReply>(path + '/chat', { message, ...location });

export const updateCoachSettings = (patch: Partial<CoachSettings>) =>
  api.patch<CoachSettings>(coachSettingsPath, patch);
