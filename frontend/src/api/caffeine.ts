import { api } from '../app/api';
import { queryClient } from '../app/queryClient';

const path = '/api/caffeine';
export const caffeineDailyPath = path + '/daily';
export const caffeineMonthlyPath = path + '/monthly';

// 조회 키는 ['coffee-api', baseUrl, account, path, query].
// 코치의 대화 이력까지 다시 읽으면 현재 화면에서 작성한 대화가 두 번 나타난다.
const intakeViews = new Set([caffeineDailyPath, caffeineMonthlyPath, path + '/assessment', path + '/coach/advice']);
export const affectsCaffeine = (queryKey: readonly unknown[]) =>
  queryKey[0] === 'coffee-api' && typeof queryKey[3] === 'string'
  && (intakeViews.has(queryKey[3]) || queryKey[3].startsWith('/api/notifications'));

const refreshCaffeineViews = <T,>(value: T) => {
  queryClient.invalidateQueries({ predicate: query => affectsCaffeine(query.queryKey) }).catch(() => undefined);
  return value;
};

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
