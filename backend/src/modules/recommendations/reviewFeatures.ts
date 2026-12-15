// 매장 특징 사전. 추천 조건(features)과 리뷰 판정이 같은 표를 씁니다.
// 리뷰를 문장·절로 나눠 특징마다 긍정/부정을 판정합니다. 순수 함수라 DB나 AI 없이 테스트할 수 있습니다.
//
// 특징 표현은 두 가지입니다.
// - 상태 표현(조용, 넓, 쾌적, 카공, 충전 가능 …): 그 자체가 평가입니다. 바로 뒤 서술부에서만 부정어를 봅니다.
// - 명사 표현(콘센트, 주차, 노트북, 와이파이, 작업, 공부 …): 뒤따르는 서술부가 긍정(있다·많다·좋다·가능)이어야 긍정,
//   부정(없다·금지·고장·안 된다)이면 부정입니다. 둘 다 없으면 판정이 불분명하므로 리뷰 집계에서 뺍니다.

export const FEATURES = ['OUTLET', 'QUIET', 'WORK', 'WIFI', 'SPACIOUS', 'PARKING'] as const;
export type Feature = typeof FEATURES[number];
export const isFeature = (value: unknown): value is Feature => FEATURES.includes(value as Feature);

interface FeatureDefinition {
  label: string;
  // 리뷰에서 확인하지 못했을 때 쓰는 문구의 주어 부분("조용한지는 …").
  unconfirmed: string;
  // 띄어쓰기를 지우고 소문자로 바꾼 문장에서 찾습니다. 활용형은 어간으로 적습니다.
  states: string[];
  nouns: string[];
  // 그 자체로 부정인 상태(시끄럽다, 좁다 등).
  negative: string[];
}

export const FEATURE_DEFINITIONS: Record<Feature, FeatureDefinition> = {
  OUTLET: {
    label: '콘센트', unconfirmed: '콘센트가 있는지는',
    states: ['충전가능', '충전할수있', '충전돼', '충전되'],
    nouns: ['콘센트', '플러그', '멀티탭', '전원'],
    negative: [],
  },
  QUIET: {
    label: '조용한', unconfirmed: '조용한지는',
    states: ['조용', '한적', '차분'],
    nouns: [],
    negative: ['시끄', '시끌', '소란'],
  },
  WORK: {
    label: '공부·작업', unconfirmed: '공부·작업하기 좋은지는',
    states: ['카공'],
    nouns: ['작업', '공부', '노트북'],
    negative: [],
  },
  WIFI: {
    label: '와이파이', unconfirmed: '와이파이가 있는지는',
    states: [],
    nouns: ['와이파이', 'wifi', 'wi-fi', '인터넷'],
    negative: [],
  },
  SPACIOUS: {
    label: '넓은', unconfirmed: '넓은지는',
    states: ['넓', '쾌적', '자리가많', '자리많', '좌석이많', '좌석많', '자리가넉넉', '자리넉넉'],
    nouns: [],
    negative: ['좁', '협소', '자리가없', '자리없', '좌석이없', '좌석없', '자리가부족', '자리부족'],
  },
  PARKING: {
    label: '주차', unconfirmed: '주차가 되는지는',
    states: [],
    nouns: ['주차'],
    negative: [],
  },
};

// 특징 표현 뒤 서술부에 오면 그 특징을 부정하는 말.
const NEGATION = ['없', '않', '안되', '안돼', '안됨', '안잡', '안터', '안보', '못', '부족', '모자라', '별로', '어렵', '어려',
  '불편', '힘들', '힘드', '불가', '느리', '느려', '느림', '끊기', '끊겨', '끊김', '금지', '고장', '망가', '막아', '막혀',
  '제한', '아니'];
// 명사 표현 뒤 서술부에 오면 그 특징이 있다고 보는 말.
const AFFIRMATION = ['있', '많', '좋', '가능', '편하', '편해', '편리', '넉넉', '충분', '빠르', '빨라', '빠름', '잘', '괜찮',
  '최고', '짱', '쾌적', '딱', '되', '돼', '됨', '터지', '터져', '무료', '완비', '구비', '곳곳', '넓'];
// 상태 표현의 서술부는 연결어미에서 끝납니다("조용해서 / 사람도 없어요").
const STATE_PREDICATE_END = ['서', '니까', '며', '고', '는데', '지만'];
// 상태 표현 바로 앞에 붙는 부정("안 조용해요").
const NEGATION_BEFORE = ['안', '못'];

type Polarity = 1 | -1;
type Mode = 'review' | 'request';
interface Mention { feature: Feature; polarity: Polarity; start: number; end: number }

// 문장 경계와 대조·나열 연결어("~한데", "~지만", "~고 ")에서 절을 나눕니다. 위치는 원문 기준입니다.
function clauses(text: string) {
  const parts: Array<{ text: string; start: number }> = [];
  const boundary = /[.!?。\n,;~·]+|(?<=[가-힣])(?:데|지만|고)(?=\s)/g;
  let start = 0;
  for (const match of text.matchAll(boundary)) {
    const end = match.index ?? 0;
    if (end > start) parts.push({ text: text.slice(start, end), start });
    start = end + match[0].length;
  }
  if (start < text.length) parts.push({ text: text.slice(start), start });
  return parts.filter(part => part.text.trim());
}

// 띄어쓰기를 지운 소문자 문자열과, 그 글자마다 원문 위치를 돌려줍니다.
function compact(text: string) {
  let value = '';
  const index: number[] = [];
  for (let i = 0; i < text.length; i++) {
    if (/\s/.test(text[i])) continue;
    value += text[i].toLowerCase();
    index.push(i);
  }
  return { value, index };
}

type Kind = 'state' | 'noun' | 'negative';
interface Occurrence { feature: Feature; kind: Kind; at: number; end: number }

// 절 안의 특징 표현을 모두 찾습니다. 같은 자리에 겹치면 긴 표현 하나만 남깁니다.
function occurrences(value: string): Occurrence[] {
  const found: Occurrence[] = [];
  for (const feature of FEATURES) {
    const definition = FEATURE_DEFINITIONS[feature];
    for (const [kind, terms] of [['state', definition.states], ['noun', definition.nouns], ['negative', definition.negative]] as const)
      for (const term of terms)
        for (let at = value.indexOf(term); at >= 0; at = value.indexOf(term, at + 1))
          found.push({ feature, kind, at, end: at + term.length });
  }
  found.sort((a, b) => a.at - b.at || b.end - a.end);
  return found.filter((item, i) => !found.slice(0, i).some(other => other.at <= item.at && item.end <= other.end));
}

function judge(item: Occurrence, scope: string, before: string, mode: Mode): Polarity | 0 {
  const has = (cues: string[], text: string) => cues.some(cue => text.includes(cue));
  if (item.kind === 'noun') {
    if (has(NEGATION, scope)) return -1;
    if (has(AFFIRMATION, scope)) return 1;
    // 사용자가 "공부할 곳"처럼 말하면 원하는 특징이지만, 리뷰에서는 판정할 수 없는 언급입니다.
    return mode === 'request' ? 1 : 0;
  }
  const ends = STATE_PREDICATE_END.map(cue => scope.indexOf(cue)).filter(at => at >= 0);
  const predicate = ends.length ? scope.slice(0, Math.min(...ends)) : scope;
  const negated = has(NEGATION, predicate) || NEGATION_BEFORE.some(cue => before.endsWith(cue));
  const base: Polarity = item.kind === 'negative' ? -1 : 1;
  return negated ? (-base as Polarity) : base;
}

function mentionsIn(clause: string, offset: number, mode: Mode): Mention[] {
  const { value, index } = compact(clause);
  const found = occurrences(value);
  const mentions: Mention[] = [];
  found.forEach((item, i) => {
    // 서술부는 다음 특징 표현 전까지입니다("콘센트 있어서 | 작업하기 좋은 곳").
    const next = found.slice(i + 1).find(other => other.at >= item.end);
    const scope = value.slice(item.end, next ? next.at : value.length);
    const polarity = judge(item, scope, value.slice(0, item.at), mode);
    if (polarity) mentions.push({ feature: item.feature, polarity, start: offset + index[item.at], end: offset + index[item.end - 1] + 1 });
  });
  return mentions;
}

// 절마다 특징의 긍정/부정을 정합니다. 한 절에 같은 특징이 여러 번 나오면 합의 부호를 쓰고, 비기면 처음 것을 따릅니다.
function clauseMentions(text: string, mode: Mode) {
  return clauses(text).map(part => {
    const byFeature = new Map<Feature, Mention[]>();
    for (const mention of mentionsIn(part.text, part.start, mode))
      byFeature.set(mention.feature, [...(byFeature.get(mention.feature) ?? []), mention]);
    return [...byFeature.entries()].map(([feature, list]) => {
      const sum = list.reduce((total, mention) => total + mention.polarity, 0);
      const polarity: Polarity = sum === 0 ? list[0].polarity : (Math.sign(sum) as Polarity);
      return { feature, polarity, start: Math.min(...list.map(m => m.start)), end: Math.max(...list.map(m => m.end)) };
    });
  });
}

export interface ReviewJudgement {
  // 리뷰 하나에서 특징별 판정(긍정 절이 많으면 1, 부정 절이 많으면 -1, 같거나 불분명하면 없음).
  features: Partial<Record<Feature, Polarity>>;
  // 특징별로 긍정으로 판정된 첫 문장(원문 그대로).
  sentences: Partial<Record<Feature, string>>;
}

export function judgeReview(text: string): ReviewJudgement {
  const counts = new Map<Feature, number>();
  const sentences: Partial<Record<Feature, string>> = {};
  for (const raw of text.split(/(?<=[.!?。])\s+|\n+/)) {
    const line = raw.trim();
    if (!line) continue;
    for (const clause of clauseMentions(line, 'review')) {
      for (const mention of clause) {
        counts.set(mention.feature, (counts.get(mention.feature) ?? 0) + mention.polarity);
        if (mention.polarity === 1 && !sentences[mention.feature]) sentences[mention.feature] = line;
      }
    }
  }
  const features: Partial<Record<Feature, Polarity>> = {};
  for (const [feature, total] of counts) if (total !== 0) features[feature] = Math.sign(total) as Polarity;
  return { features, sentences };
}

// 사용자 요청에서 원하는 특징(부정하지 않고 말한 것)과 그 표현을 모두 덮는 원문 구간을 찾습니다.
export function extractFeatures(message: string): { features: Feature[]; evidence: string | null } {
  const wanted = new Map<Feature, { start: number; end: number }>();
  for (const clause of clauseMentions(message, 'request'))
    for (const mention of clause)
      if (mention.polarity === 1 && !wanted.has(mention.feature)) wanted.set(mention.feature, mention);
  if (!wanted.size) return { features: [], evidence: null };
  const spans = [...wanted.values()];
  const start = Math.min(...spans.map(span => span.start)), end = Math.max(...spans.map(span => span.end));
  return { features: FEATURES.filter(feature => wanted.has(feature)), evidence: message.slice(start, end) };
}
