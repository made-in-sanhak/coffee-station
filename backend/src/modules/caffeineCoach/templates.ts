import type { AlertType } from './decide';
import type { PeriodStats } from './report';
import type { CaffeineSnapshot } from './snapshot';

// AI를 쓰지 못하거나 검증에 실패했을 때 쓰는 문장입니다. 숫자는 모두 서버 계산값입니다.
export const symptomReply =
  '두근거림이나 불면 같은 증상이 있다면 카페인 음료를 멈추고 의사나 약사와 상담해 주세요. 카페인 코치는 진단이나 의학적 조언을 드릴 수 없어요.';
export const otherReply =
  '카페인 관련 질문만 도와드려요. 아래 질문을 눌러 보거나 "바닐라라떼 마셔도 돼?", "아메리카노 카페인 얼마야?"처럼 물어봐 주세요.';

const unknownNote = (count: number) => (count ? ` 함량을 모르는 ${count}건은 합계에서 빠졌어요.` : '');

// 남은 양 표시. 실제로는 남아 있는데 표시 정밀도(0.1mg)보다 작으면 0이라고 하지 않습니다.
export const remainingLabel = (s: CaffeineSnapshot) => (s.remainingMg > 0 || s.remainingExactMg === 0 ? `${s.remainingMg}mg` : '0.1mg 미만');
// 기준에 닿았는지·넘었는지는 표시값이 아니라 실제 합계로 판단합니다.
export const overLimit = (s: CaffeineSnapshot) => s.exactTodayMg > s.limitMg;
export const reachedLimit = (s: CaffeineSnapshot) => s.remainingExactMg === 0;

export function adviceText(s: CaffeineSnapshot): string {
  if (!s.todayItems.length) return `오늘은 아직 기록이 없어요. 내 하루 기준은 ${s.limitMg}mg이에요.`;
  if (overLimit(s)) {
    return `오늘 ${s.todayMg}mg 마셔서 기준 ${s.limitMg}mg보다 ${s.overMg}mg 많아요. 오늘은 카페인을 쉬어 가요.${unknownNote(s.todayUnknownCount)}`;
  }
  if (reachedLimit(s)) return `오늘 ${s.todayMg}mg 마셔서 기준 ${s.limitMg}mg에 닿았어요.${unknownNote(s.todayUnknownCount)}`;
  return `오늘 ${s.todayMg}mg 마셨어요. 기준 ${s.limitMg}mg까지 ${remainingLabel(s)} 남았어요.${unknownNote(s.todayUnknownCount)}`;
}

// 코치 답변은 두 부분입니다. facts는 섭취량·기준·잔여량·메뉴 함량을 서버가 고정 문구에 넣은 문장이고,
// tips는 서버가 정한 권고입니다. Claude가 문장을 쓰지 못하거나 검증(⑦)에 실패하면 첫 문장으로 이은 템플릿을 씁니다.
export const tipVariants = {
  NO_CAFFEINE: [
    '더 마신다면 카페인이 없는 음료를 골라 보세요.',
    '오늘은 카페인이 없는 음료로 바꿔 보는 건 어때요?',
    '한 잔 더 원하시면 카페인이 없는 음료를 추천해요.',
  ],
  NONE_FOUND: [
    '남은 양 안에서 고를 수 있는 메뉴를 찾지 못했어요.',
    '남은 양에 맞는 메뉴를 찾지 못했어요.',
  ],
  DECAF_AFTERNOON: [
    '오후에 마시는 양이 많은 편이라 디카페인도 생각해 보세요.',
    '오후에 자주 마시는 편이니 디카페인을 골라 보는 것도 좋아요.',
    '오후 섭취가 많은 편이에요. 디카페인도 좋은 선택이에요.',
  ],
} as const;
export type TipKey = keyof typeof tipVariants;
export interface CoachReply { facts: string; tips: TipKey[] }

// choices[i]는 tips[i]의 동의 문장 번호입니다. 없거나 범위를 벗어나면 첫 문장을 씁니다.
export function joinReply({ facts, tips }: CoachReply, choices: number[] = []): string {
  const sentences = tips.map((key, index) => {
    const options: readonly string[] = tipVariants[key];
    const choice = choices[index];
    return options[Number.isInteger(choice) && choice >= 0 && choice < options.length ? choice : 0];
  });
  return [facts, ...sentences].join(' ');
}

export function canDrinkMoreText(s: CaffeineSnapshot, best: { name: string; caffeineMg: number } | null, suggestDecaf: boolean): CoachReply {
  const decaf: TipKey[] = suggestDecaf ? ['DECAF_AFTERNOON'] : [];
  if (reachedLimit(s)) {
    const reached = overLimit(s) ? '을 넘었어요' : '에 닿았어요';
    return { facts: `오늘 ${s.todayMg}mg으로 기준 ${s.limitMg}mg${reached}.`, tips: ['NO_CAFFEINE'] };
  }
  const head = `오늘 ${s.todayMg}mg 마셨고 기준 ${s.limitMg}mg까지 ${remainingLabel(s)} 남았어요.`;
  if (!best) return { facts: head, tips: ['NONE_FOUND', ...decaf] };
  return { facts: `${head} ${best.name}(${best.caffeineMg}mg)까지는 기준 안이에요.`, tips: decaf };
}

export function weekSummaryText(s: CaffeineSnapshot): string {
  const { recordedDays, averageMg, overLimitDays } = s.week;
  if (!recordedDays) return '최근 7일 동안 카페인 기록이 없어요.';
  const over = overLimitDays ? `기준 ${s.limitMg}mg을 넘은 날은 ${overLimitDays}일이에요.` : `기준 ${s.limitMg}mg을 넘은 날은 없어요.`;
  return `최근 7일 중 ${recordedDays}일 기록했고 하루 평균 ${averageMg}mg이에요. ${over}`;
}

const clock = (value: string) => {
  const hour = Number(value.slice(0, 2)), minute = Number(value.slice(3, 5));
  return `${hour < 12 ? '오전' : '오후'} ${hour % 12 === 0 ? 12 : hour % 12}시${minute ? ` ${minute}분` : ''}`;
};
// 'HH:MM' → '오후 5시', 시(0~23) → '오후 3시'
export const clockText = clock;
export const hourText = (hour: number) => clock(`${String(hour).padStart(2, '0')}:00`);

// 알림 제목·본문. 판단(decide)이 고른 유형과 서버 계산값으로 만듭니다(P1 발송부에서 사용).
export function alertMessage(
  type: AlertType, s: CaffeineSnapshot,
  extra: { lateAlertTime?: string; report?: PeriodStats } = {},
): { title: string; body: string } {
  if (type === 'CAFFEINE_LIMIT') {
    if (overLimit(s)) return { title: `오늘 기준 ${s.limitMg}mg을 넘었어요`, body: `지금까지 ${s.todayMg}mg 마셨어요. 오늘은 카페인을 쉬거나 디카페인을 골라 보세요.` };
    if (reachedLimit(s)) return { title: `오늘 기준 ${s.limitMg}mg에 닿았어요`, body: `지금까지 ${s.todayMg}mg 마셨어요. 더 마신다면 디카페인을 추천해요.` };
    return { title: '오늘 기준의 80%를 넘었어요', body: `지금까지 ${s.todayMg}mg, 기준 ${s.limitMg}mg까지 ${remainingLabel(s)} 남았어요.` };
  }
  if (type === 'CAFFEINE_LATE') {
    const after = extra.lateAlertTime ? `${clock(extra.lateAlertTime)} 이후` : '설정한 시각 이후';
    return { title: `${after} 카페인이에요`, body: '잠들기 전이라면 다음 잔은 디카페인을 고려해 보세요.' };
  }
  if (type === 'CAFFEINE_REPORT') {
    const r = extra.report;
    return {
      title: '지난주 카페인 리포트가 도착했어요',
      body: !r || !r.recordedDays ? '지난주에는 카페인 기록이 없어요.' : `하루 평균 ${r.averageMg}mg · 기준을 넘은 날 ${r.overLimitDays}일`,
    };
  }
  return { title: '평소 커피를 마시는 시간이에요', body: '마신 음료가 있다면 기록해 두세요.' };
}

export function todayLogText(s: CaffeineSnapshot): string {
  if (!s.todayItems.length) return '오늘은 아직 기록이 없어요.';
  return `오늘 ${s.todayItems.length}건, 합계 ${s.todayMg}mg 기록했어요.${unknownNote(s.todayUnknownCount)}`;
}
