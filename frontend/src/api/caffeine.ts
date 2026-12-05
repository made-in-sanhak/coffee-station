import { api } from '../app/api';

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
  api.post<Intake[]>(path + '/intakes/batch', { idempotencyKey, items });

export const deleteIntake = (intakeId: string) =>
  api.delete<null>(`${path}/intakes/${encodeURIComponent(intakeId)}`);

export const assessMenuCaffeine = (menuId: string) =>
  api.get<CaffeineAssessment>(path + '/assessment', { menuId });
