import type { CaffeineSnapshot } from './snapshot';

// AI를 쓰지 못하거나 검증에 실패했을 때 쓰는 문장입니다. 숫자는 모두 서버 계산값입니다.
export const symptomReply =
  '두근거림이나 불면 같은 증상이 있다면 카페인 음료를 멈추고 의사나 약사와 상담해 주세요. 카페인 코치는 진단이나 의학적 조언을 드릴 수 없어요.';
export const otherReply =
  '카페인 관련 질문만 도와드려요. "지금 한 잔 더 마셔도 돼?", "이번 주 어땠어?"처럼 물어봐 주세요.';

const unknownNote = (count: number) => (count ? ` 함량을 모르는 ${count}건은 합계에서 빠졌어요.` : '');

export function adviceText(s: CaffeineSnapshot): string {
  if (!s.todayItems.length) return `오늘은 아직 기록이 없어요. 내 하루 기준은 ${s.limitMg}mg이에요.`;
  if (s.overMg > 0) {
    return `오늘 ${s.todayMg}mg 마셔서 기준 ${s.limitMg}mg보다 ${s.overMg}mg 많아요. 오늘은 카페인을 쉬어 가요.${unknownNote(s.todayUnknownCount)}`;
  }
  return `오늘 ${s.todayMg}mg 마셨어요. 기준 ${s.limitMg}mg까지 ${s.remainingMg}mg 남았어요.${unknownNote(s.todayUnknownCount)}`;
}

export function canDrinkMoreText(s: CaffeineSnapshot, best: { name: string; caffeineMg: number } | null, suggestDecaf: boolean): string {
  const decaf = suggestDecaf ? ' 오후에 마시는 양이 많은 편이라 디카페인도 생각해 보세요.' : '';
  if (s.remainingMg <= 0) {
    const reached = s.overMg > 0 ? '을 넘었어요' : '에 닿았어요';
    return `오늘 ${s.todayMg}mg으로 기준 ${s.limitMg}mg${reached}. 더 마신다면 디카페인을 추천해요.`;
  }
  const head = `오늘 ${s.todayMg}mg 마셨고 기준 ${s.limitMg}mg까지 ${s.remainingMg}mg 남았어요.`;
  if (!best) return `${head} 남은 양 안에서 고를 수 있는 메뉴를 찾지 못했어요.${decaf}`;
  return `${head} ${best.name}(${best.caffeineMg}mg)까지는 기준 안이에요.${decaf}`;
}

export function weekSummaryText(s: CaffeineSnapshot): string {
  const { recordedDays, averageMg, overLimitDays } = s.week;
  if (!recordedDays) return '최근 7일 동안 카페인 기록이 없어요.';
  const over = overLimitDays ? `기준 ${s.limitMg}mg을 넘은 날은 ${overLimitDays}일이에요.` : `기준 ${s.limitMg}mg을 넘은 날은 없어요.`;
  return `최근 7일 중 ${recordedDays}일 기록했고 하루 평균 ${averageMg}mg이에요. ${over}`;
}

export function todayLogText(s: CaffeineSnapshot): string {
  if (!s.todayItems.length) return '오늘은 아직 기록이 없어요.';
  return `오늘 ${s.todayItems.length}건, 합계 ${s.todayMg}mg 기록했어요.${unknownNote(s.todayUnknownCount)}`;
}
