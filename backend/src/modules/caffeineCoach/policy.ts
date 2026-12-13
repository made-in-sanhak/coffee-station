import { faqUnknown } from './faq';
import type { Intent } from './language';
import type { CoachSettings } from './settings';
import { kst, type CaffeineSnapshot } from './snapshot';
import type { IntakePreview, MenuInfo, Outcome } from './steps';
import {
  canDrinkMoreText, clockText, hourText, otherReply, overLimit, reachedLimit, remainingLabel, symptomReply,
  tipVariants, todayLogText, weekSummaryText, type TipKey,
} from './templates';

// ⑤ 정책. 실행 결과를 "허용된 사실"과 "허용된 권고" 목록으로 바꿉니다. ⑥ 표현은 이 목록만 받습니다.
// - 남은 양이 0 이하이면 섭취를 권하지 않고, 카페인 없는 음료 안내만 허용합니다.
// - 메뉴 함량이 남은 양보다 크면 "기준을 넘는다"는 사실만 허용합니다.
// - 설정 변경은 사용자가 요청한 값(200/300/400)만 확인 버튼으로 돌려주고, 400mg보다 높게 제안하지 않습니다.
// - 함량을 모르는 메뉴는 "함량을 확인할 수 없어요"로만 답하고 추측하지 않습니다.
export const adultLimitMg = 400;
// 오후 2시 이후 섭취 비율이 이 이상이면 디카페인을 함께 제안합니다.
export const afternoonDecafShare = 0.5;

export type CoachAction =
  | { type: 'CONFIRM_INTAKE'; preview: IntakePreview }
  | { type: 'CONFIRM_SETTING'; change: { dailyLimitMg: number } }
  | { type: 'CLARIFY'; question: string; options: Array<{ label: string; message: string }> };

export interface PolicyResult {
  facts: string[];
  advice: string[];
  actions: CoachAction[];
  // 기준에 닿았거나 넘었거나, 메뉴가 남은 양을 넘어 섭취를 권하면 안 되는 상태
  noDrinking: boolean;
  suggestDecaf: boolean;
  // 고정 안내(증상·기타·되묻기)는 Claude가 다시 쓰지 않습니다.
  expressible: boolean;
  suggestion: string | null;
}

const tip = (key: TipKey) => tipVariants[key][0];
const menuLabel = (menu: MenuInfo) => `${menu.cafeName ? menu.cafeName + '의 ' : ''}${menu.name} ${menu.size}`;

export function todayFact(s: CaffeineSnapshot): string {
  if (overLimit(s)) return `오늘 ${s.todayMg}mg으로 기준 ${s.limitMg}mg을 넘었어요.`;
  if (reachedLimit(s)) return `오늘 ${s.todayMg}mg으로 기준 ${s.limitMg}mg에 닿았어요.`;
  return `오늘 ${s.todayMg}mg 마셨고 기준 ${s.limitMg}mg까지 ${remainingLabel(s)} 남았어요.`;
}

export function applyPolicy(
  intents: Intent[], outcome: Outcome, snapshot: CaffeineSnapshot, settings: CoachSettings, now: Date,
  bestMenu: { name: string; caffeineMg: number } | null, decafOnly = false,
): PolicyResult {
  const facts: string[] = [];
  const tips: TipKey[] = [];
  const advice: string[] = [];
  const actions: CoachAction[] = [];
  const atLimit = snapshot.remainingExactMg <= 0;
  let noDrinking = atLimit;
  let suggestDecaf = false;
  let expressible = true;
  const result = (): PolicyResult => {
    // 남은 양이 없으면 섭취 권유는 모두 빼고, 카페인 없는 음료 안내 하나만 남깁니다.
    const keys = noDrinking ? [...new Set(tips.filter(key => key === 'NO_CAFFEINE' || key === 'NONE_FOUND'))] : [...new Set(tips)];
    const extra = noDrinking ? [] : advice;
    return {
      facts, advice: [...keys.map(tip), ...extra], actions, noDrinking, suggestDecaf, expressible,
      suggestion: suggestDecaf ? 'DECAF' : keys.includes('NO_CAFFEINE') ? 'NO_CAFFEINE' : null,
    };
  };

  if (outcome.symptom) { facts.push(symptomReply); expressible = false; return result(); }
  if (outcome.other && facts.length === 0 && intents.every(intent => intent === 'OTHER')) {
    facts.push(otherReply); expressible = false; return result();
  }
  const late = Number(settings.lateAlertTime.slice(0, 2)) * 60 + Number(settings.lateAlertTime.slice(3, 5));
  const local = kst(now);
  const afterLate = local.hour * 60 + local.minute >= late;

  // 오늘 섭취 상태와 남은 양 안의 메뉴(CAN_DRINK_MORE)는 기존 문장 규칙을 그대로 씁니다.
  if (outcome.menus) {
    // 디카페인만 찾아 달라고 했으면 추천 화면도 디카페인 조건으로 엽니다.
    suggestDecaf = atLimit || snapshot.afternoonShare >= afternoonDecafShare || decafOnly;
    const reply = canDrinkMoreText(snapshot, bestMenu, !atLimit && snapshot.afternoonShare >= afternoonDecafShare);
    facts.push(reply.facts);
    tips.push(...reply.tips);
  } else if (outcome.today) {
    facts.push(todayFact(snapshot));
    if (atLimit) tips.push('NO_CAFFEINE');
  }

  const menu = outcome.menu;
  // 기록 미리보기는 아래에서 함량을 함께 안내하므로 여기서는 빼냅니다.
  if (menu && !outcome.clarify && !outcome.intake) {
    if (menu.status === 'UNAVAILABLE') facts.push('메뉴 함량은 지금 확인할 수 없어요.');
    else if (menu.status === 'NOT_FOUND') facts.push('그 메뉴는 찾지 못했어요. 메뉴 이름을 다시 확인해 주세요.');
    else if (menu.status === 'FOUND') {
      const found = menu.menu;
      if (found.caffeineMg === null) {
        // 함량을 모르면 추측하지 않고, 마셔도 되는지도 말하지 않습니다.
        facts.push(`${menuLabel(found)}의 카페인 함량은 확인할 수 없어요.`);
        noDrinking = true;
      } else if (outcome.compare) {
        const { fits, totalMg, afterMg, quantity } = outcome.compare;
        const amount = quantity > 1 ? ` ${quantity}잔(${totalMg}mg)` : `(${totalMg}mg)`;
        if (fits) facts.push(`${menuLabel(found)}${amount}을 마시면 오늘 합계가 ${afterMg}mg으로 기준 ${snapshot.limitMg}mg 안이에요.`);
        else {
          facts.push(`${menuLabel(found)}${amount}을 마시면 기준 ${snapshot.limitMg}mg을 넘어요.`);
          noDrinking = true;
        }
      } else if (!outcome.intake) {
        const mg = Math.round(found.caffeineMg * 10) / 10;
        facts.push(`${menuLabel(found)}의 카페인은 ${mg}mg이에요.`);
      }
    }
  }

  if (outcome.intake) {
    const intake = outcome.intake;
    facts.push(`${intake.menuName}${intake.size ? ' ' + intake.size : ''} ${intake.quantity}잔 기록을 준비했어요. 아래 버튼을 누르면 저장돼요.`);
    facts.push(intake.totalCaffeineMg === null
      ? '이 음료는 카페인 함량을 확인할 수 없어 합계에서 빠져요.'
      : `카페인은 ${intake.totalCaffeineMg}mg으로 계산돼요.`);
    actions.push({ type: 'CONFIRM_INTAKE', preview: intake });
  }

  if (outcome.todayLog) facts.push(todayLogText(snapshot));
  if (outcome.weekSummary) facts.push(weekSummaryText(snapshot));

  if (outcome.settings && intents.includes('TIMING')) {
    const clock = clockText(settings.lateAlertTime);
    if (afterLate) {
      facts.push(`지금은 늦은 시간 기준(${clock}) 이후예요.`);
      advice.push('잠들기 전이라면 디카페인이나 카페인이 없는 음료를 골라 보세요.');
      suggestDecaf = true;
    } else {
      facts.push(`늦은 시간 기준은 ${clock}이에요.`);
      advice.push(`카페인 음료는 ${clock} 전에 마시는 걸 추천해요.`);
    }
  }
  if (outcome.pattern) {
    const p = outcome.pattern;
    if (!p.recordedDays) facts.push('최근 30일 기록이 없어 마시는 시간대를 알 수 없어요.');
    else {
      if (p.peakHour !== null && intents.includes('MY_PATTERN')) facts.push(`최근 30일 동안 ${hourText(p.peakHour)}대에 가장 많이 마셨어요.`);
      if (p.peakWeekday !== null && intents.includes('MY_PATTERN')) facts.push(`요일별로는 ${'일월화수목금토'[p.peakWeekday]}요일 평균이 가장 높아요.`);
      facts.push(`최근 30일 섭취량의 ${p.afternoonPercent}%를 오후 2시 이후에 마셨어요.`);
    }
  }

  if (outcome.settingChange) {
    const { from, to } = outcome.settingChange;
    if (to > adultLimitMg) facts.push(`하루 기준은 성인 권고량 ${adultLimitMg}mg보다 높게 바꿀 수 없어요.`);
    else if (from === to) facts.push(`이미 하루 기준이 ${to}mg이에요.`);
    else {
      facts.push(`하루 기준을 ${from}mg에서 ${to}mg으로 바꿀까요? 아래 버튼을 누르면 바뀌어요.`);
      actions.push({ type: 'CONFIRM_SETTING', change: { dailyLimitMg: to } });
    }
  }

  if (outcome.faq) {
    if (outcome.faq.length) facts.push(...outcome.faq.map(item => item.text));
    else { facts.push(faqUnknown); expressible = false; }
  }

  if (outcome.clarify) {
    facts.push(outcome.clarify.question);
    actions.push({
      type: 'CLARIFY', question: outcome.clarify.question,
      options: outcome.clarify.options.map(option => ({ label: option.message, message: option.message })),
    });
    expressible = false;
  }
  if (!facts.length) { facts.push(otherReply); expressible = false; }
  return result();
}

export const templateReply = (policy: PolicyResult) => [...policy.facts, ...policy.advice].join(' ');
