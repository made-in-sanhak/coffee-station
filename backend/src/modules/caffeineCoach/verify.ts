// ⑦ 검증. Claude가 쓴 답에서 숫자를 모두 뽑아(소수·천 단위 쉼표 포함) 이번 요청의 사실·권고 문장에 나온 숫자와 비교하고,
// 섭취를 권하면 안 되는 상태에서 권유 표현이 있으면 버립니다. 하나라도 걸리면 템플릿 문장을 씁니다.
export type VerifyReason = 'EMPTY' | 'TOO_LONG' | 'UNKNOWN_NUMBER' | 'ENCOURAGES_DRINKING';

const numberPattern = /\d[\d,]*(?:\.\d+)?/g;
export function numbersIn(text: string): number[] {
  return [...text.matchAll(numberPattern)]
    .map(match => Number(match[0].replace(/,(?=\d{3}(?!\d))/g, '').replace(/,/g, '')))
    .filter(Number.isFinite);
}

// "마셔도 돼요", "괜찮아요", "한 잔 더" 같은 권유. 남은 양이 없거나 메뉴가 기준을 넘을 때 쓰면 안 됩니다.
const encouraging = /마셔도\s*(?:돼|되|괜찮)|드셔도\s*(?:돼|되|괜찮)|괜찮(?:아요|습니다|을\s*거)|한\s*잔\s*더|더\s*마셔도|마셔\s*보세요/;

export function verifyReply(text: string, allowed: string[], noDrinking: boolean): { ok: true } | { ok: false; reason: VerifyReason } {
  const reply = text.trim();
  if (!reply) return { ok: false, reason: 'EMPTY' };
  if (reply.length > 400) return { ok: false, reason: 'TOO_LONG' };
  const known = new Set(allowed.flatMap(numbersIn));
  if (numbersIn(reply).some(value => !known.has(value))) return { ok: false, reason: 'UNKNOWN_NUMBER' };
  if (noDrinking && encouraging.test(reply)) return { ok: false, reason: 'ENCOURAGES_DRINKING' };
  return { ok: true };
}
