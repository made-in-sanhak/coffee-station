import { ruleIntents, type Intent } from './language';
import type { CoachSettings } from './settings';
import { kst, type CaffeineSnapshot } from './snapshot';

// 상황별 질문 칩 3개. 서버가 오늘 상태와 시각으로 고르고, 방금 답한 의도와 같은 질문은 빼서 대화가 이어지게 합니다.
// '근처 디카페인 카페'는 앱이 추천 화면(디카페인 선택)을 여는 칩이고, 질문으로 보내도 디카페인 메뉴를 찾습니다.
export const decafCafeChip = '근처 디카페인 카페';

export function suggestionsFor(snapshot: CaffeineSnapshot, settings: CoachSettings, now: Date, answered: Intent[]): string[] {
  const local = kst(now);
  const late = Number(settings.lateAlertTime.slice(0, 2)) * 60 + Number(settings.lateAlertTime.slice(3, 5));
  const evening = local.hour * 60 + local.minute >= Math.min(late, 17 * 60);
  const atLimit = snapshot.remainingExactMg <= 0;
  const candidates = [
    evening && '지금 마시면 잠에 영향 있어?',
    atLimit && decafCafeChip,
    !snapshot.todayItems.length && '방금 마신 거 기록할래',
    !atLimit && '한 잔 더 마셔도 돼?',
    '이번 주 어땠어?',
    '나 보통 언제 많이 마셔?',
    '디카페인도 카페인 있어?',
    '오늘 기록 보기',
  ].filter((item): item is string => typeof item === 'string');
  const picked = candidates.filter(question => question === decafCafeChip || !ruleIntents(question).some(intent => answered.includes(intent)));
  return picked.slice(0, 3);
}
