import { api } from '../app/api';
import { queryClient } from '../app/queryClient';

// 기록을 바꾸면 이 기록으로 계산하는 화면(구매 캘린더 카페인 보기, 코치 조언·리포트, 알림)만 다시 불러옵니다.
// useResource 키는 ['coffee-api', baseUrl, account, path, query]라 네 번째 값(경로)으로 고릅니다.
export const affectsCaffeine = (queryKey: readonly unknown[]) =>
  queryKey[0] === 'coffee-api' && typeof queryKey[3] === 'string'
  && (queryKey[3].startsWith('/api/caffeine') || queryKey[3].startsWith('/api/notifications'));
const refreshCaffeineViews = <T,>(value: T) => {
  queryClient.invalidateQueries({ predicate: query => affectsCaffeine(query.queryKey) }).catch(() => undefined);
  return value;
};

const path = '/api/caffeine';
export const caffeineDailyPath = path + '/daily';

type Summary = {
  date: string;
  knownCaffeineMg: number;
  adultReferenceMg: number;
  remainingCaffeineMg: number;
  overReferenceMg: number;
  unknownCount: number;
};

export type IntakeInput = {
  source: 'naturalLanguage' | 'manual';
  menuName: string;
  menuId?: string;
  labelCaffeineMg?: number;
  quantity: number;
  consumedAt: string;
};

type Intake = Omit<IntakeInput, 'labelCaffeineMg'> & {
  id: string;
  totalCaffeineMg: number | null;
};

export type CaffeineDay = Summary & { items: Intake[] };

type Preview = {
  items: Array<Partial<IntakeInput> & Pick<IntakeInput, 'source' | 'menuName'>>;
  unresolved: string[];
};

export type CaffeineAssessment = Summary & {
  projectedCaffeineMg: number | null;
  status: 'BELOW_REFERENCE' | 'AT_REFERENCE' | 'ABOVE_REFERENCE' | 'UNKNOWN';
  recommendationConditions: { tastes: ['DECAF'] } | null;
};

export const previewIntakes = (message: string) =>
  api.post<Preview>(path + '/intakes/preview', { message });

export const saveIntakes = (idempotencyKey: string, items: IntakeInput[]) =>
  api.post<Intake[]>(path + '/intakes/batch', { idempotencyKey, items }).then(refreshCaffeineViews);

export const deleteIntake = (intakeId: string) =>
  api.delete<null>(`${path}/intakes/${encodeURIComponent(intakeId)}`).then(refreshCaffeineViews);

export const assessMenuCaffeine = (menuId: string) =>
  api.get<CaffeineAssessment>(path + '/assessment', { menuId });

export const caffeineMonthlyPath = path + '/monthly';

export type CaffeineMonth = {
  month: string;
  limitMg: number;
  stats: {
    recordedDays: number; averageMg: number; overLimitDays: number; unknownCount: number; peakHour: number | null;
    overDays: Array<{ date: string; mg: number }>;
    dailyMg: Array<{ date: string; mg: number }>;
  };
  // 리포트 화면의 코치 분석(서버 계산값으로 만든 문장)
  analysis: Array<{ kind: 'EMPTY' | 'OVER' | 'UNDER' | 'PEAK' | 'UNKNOWN' | 'TIP'; title: string; note: string }>;
  days: Array<{
    date: string;
    totalMg: number;
    unknownCount: number;
    items: Array<{ id: string; menuName: string; quantity: number; consumedAt: string; totalCaffeineMg: number | null }>;
  }>;
};
