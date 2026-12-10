// 문장 검증. AI 문장 안의 숫자가 서버가 계산한 숫자와 하나라도 다르면 그 문장을 쓰지 않습니다.
export function numbersIn(text: string): number[] {
  return (text.match(/\d[\d,]*(?:\.\d+)?/g) ?? []).map(value => Number(value.replace(/,/g, '')));
}

export function onlyKnownNumbers(text: string, allowed: Iterable<number>): boolean {
  const known = new Set(allowed);
  return numbersIn(text).every(value => known.has(value));
}
