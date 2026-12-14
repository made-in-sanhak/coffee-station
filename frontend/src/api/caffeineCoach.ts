import { api } from '../app/api';
import { queryClient } from '../app/queryClient';
import { caffeineMonthlyPath } from './caffeine';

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

export type CoachIntent =
  | 'CAN_DRINK_MORE' | 'CHECK_MENU' | 'MENU_CAFFEINE' | 'LOG_INTAKE' | 'TODAY_LOG' | 'WEEK_SUMMARY'
  | 'TIMING' | 'MY_PATTERN' | 'CHANGE_SETTING' | 'FAQ' | 'SYMPTOM' | 'OTHER';

// 코치는 기록 저장·설정 변경을 직접 하지 않고 확인 버튼으로 돌려줍니다. 앱이 확인하면 기존 저장 API를 부릅니다.
export type CoachIntakePreview = {
  source: 'naturalLanguage';
  menuName: string;
  quantity: number;
  consumedAt: string;
  menuId?: string;
  size?: string;
  caffeineMg: number | null;
  totalCaffeineMg: number | null;
};

export type CoachAction =
  | { type: 'CONFIRM_INTAKE'; preview: CoachIntakePreview }
  | { type: 'CONFIRM_SETTING'; change: { dailyLimitMg: 200 | 300 | 400 } }
  | { type: 'CLARIFY'; question: string; options: Array<{ label: string; message: string }> };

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
  // 예전 서버 응답에는 없을 수 있습니다.
  intents?: CoachIntent[];
  actions?: CoachAction[];
  suggestions?: string[];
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

export async function updateCoachSettings(patch: Partial<CoachSettings>) {
  const saved = await api.patch<CoachSettings>(coachSettingsPath, patch);
  // 개인 기준은 월간 기록과 조언에만 적용된다. 일일 계기판은 일반 성인 기준을 사용한다.
  const paths = patch.dailyLimitMg === undefined
    ? [coachSettingsPath]
    : [coachSettingsPath, coachAdvicePath, caffeineMonthlyPath];
  queryClient.invalidateQueries({
    predicate: ({ queryKey }) => queryKey[0] === 'coffee-api' && typeof queryKey[3] === 'string' && paths.includes(queryKey[3]),
  }).catch(() => undefined);
  return saved;
}
