import type { Intent, Slots } from './language';

// ③ 계획. 의도와 슬롯을 실행 단계 목록으로 바꾸는 계획표입니다(순수 함수).
// 무엇을 실행할지는 Claude가 아니라 이 표가 정합니다. 같은 입력이면 모델이 있든 없든 같은 계획이 나옵니다.
export type StepName =
  | 'todayStatus' | 'menusUnderRemaining' | 'menuCaffeine' | 'compareWithRemaining' | 'intakePreview'
  | 'settings' | 'pattern' | 'proposeSettingChange' | 'faqLookup' | 'todayLog' | 'weekSummary'
  | 'symptom' | 'other' | 'clarify';
// 되묻기 종류: 메뉴 이름, 기록할 음료, 기록의 잔 수·시각, 바꿀 하루 기준
export type ClarifyNeed = 'MENU' | 'INTAKE_MENU' | 'INTAKE_DETAIL' | 'LIMIT';
export interface PlanStep { name: StepName; need?: ClarifyNeed }

const table: Record<Intent, (slots: Slots) => PlanStep[]> = {
  CAN_DRINK_MORE: () => [{ name: 'todayStatus' }, { name: 'menusUnderRemaining' }],
  CHECK_MENU: slots => slots.menuName
    ? [{ name: 'todayStatus' }, { name: 'menuCaffeine' }, { name: 'compareWithRemaining' }]
    : [{ name: 'todayStatus' }, { name: 'clarify', need: 'MENU' }],
  MENU_CAFFEINE: slots => slots.menuName ? [{ name: 'menuCaffeine' }] : [{ name: 'clarify', need: 'MENU' }],
  LOG_INTAKE: slots => !slots.menuName ? [{ name: 'clarify', need: 'INTAKE_MENU' }]
    : slots.quantity === null || slots.time === null ? [{ name: 'clarify', need: 'INTAKE_DETAIL' }]
    : [{ name: 'intakePreview' }],
  TODAY_LOG: () => [{ name: 'todayLog' }],
  WEEK_SUMMARY: () => [{ name: 'weekSummary' }],
  TIMING: () => [{ name: 'todayStatus' }, { name: 'settings' }, { name: 'pattern' }],
  MY_PATTERN: () => [{ name: 'pattern' }],
  CHANGE_SETTING: slots => slots.dailyLimitMg === null
    ? [{ name: 'settings' }, { name: 'clarify', need: 'LIMIT' }]
    : [{ name: 'settings' }, { name: 'proposeSettingChange' }],
  FAQ: () => [{ name: 'faqLookup' }],
  SYMPTOM: () => [{ name: 'symptom' }],
  OTHER: () => [{ name: 'other' }],
};

const key = (step: PlanStep) => step.need ? `${step.name}:${step.need}` : step.name;

export function planFor(list: Intent[], slots: Slots): PlanStep[] {
  // 증상은 다른 의도와 함께 와도 고정 안내만 합니다. OTHER는 다른 의도가 있으면 뺍니다.
  if (list.includes('SYMPTOM')) return [{ name: 'symptom' }];
  const chosen = list.length > 1 ? list.filter(intent => intent !== 'OTHER') : list;
  const steps: PlanStep[] = [];
  const seen = new Set<string>();
  for (const intent of chosen.slice(0, 2)) {
    for (const step of table[intent](slots)) {
      if (seen.has(key(step))) continue;
      seen.add(key(step));
      steps.push(step);
    }
  }
  // 되묻기는 한 번만, 맨 뒤에 둡니다.
  const clarify = steps.filter(step => step.name === 'clarify');
  return [...steps.filter(step => step.name !== 'clarify'), ...clarify.slice(0, 1)];
}

export const planNames = (steps: PlanStep[]) => steps.map(key);
