// 매장 특징 사전. 추천 조건(features)과 리뷰 판정이 같은 표를 씁니다.
// 리뷰를 문장·절로 나눠 특징마다 긍정/부정을 판정합니다. 순수 함수라 DB나 AI 없이 테스트할 수 있습니다.

export const FEATURES = ['OUTLET', 'QUIET', 'WORK', 'WIFI', 'SPACIOUS', 'PARKING'] as const;
export type Feature = typeof FEATURES[number];
export const isFeature = (value: unknown): value is Feature => FEATURES.includes(value as Feature);

interface FeatureDefinition {
  label: string;
  // 리뷰에서 확인하지 못했을 때 쓰는 문구의 주어 부분("조용한지는 …").
  unconfirmed: string;
  // 띄어쓰기를 지우고 소문자로 바꾼 문장에서 찾습니다. 활용형은 어간으로 적습니다.
  positive: string[];
  // 그 자체로 부정인 표현(시끄럽다, 좁다 등).
  negative: string[];
}

export const FEATURE_DEFINITIONS: Record<Feature, FeatureDefinition> = {
  OUTLET: {
    label: '콘센트', unconfirmed: '콘센트가 있는지는',
    positive: ['콘센트', '플러그', '멀티탭', '충전가능', '충전할수있', '충전돼', '충전되'],
    negative: [],
  },
  QUIET: {
    label: '조용한', unconfirmed: '조용한지는',
    positive: ['조용', '한적', '차분'],
    negative: ['시끄', '시끌', '소란'],
  },
  WORK: {
    label: '공부·작업', unconfirmed: '공부·작업하기 좋은지는',
    positive: ['작업', '공부', '카공', '노트북'],
    negative: [],
  },
  WIFI: {
    label: '와이파이', unconfirmed: '와이파이가 있는지는',
    positive: ['와이파이', 'wifi', 'wi-fi', '인터넷'],
    negative: [],
  },
  SPACIOUS: {
    label: '넓은', unconfirmed: '넓은지는',
    positive: ['넓', '쾌적', '자리가많', '자리많', '좌석이많', '좌석많', '자리가넉넉', '자리넉넉'],
    negative: ['좁', '협소', '자리가없', '자리없', '좌석이없', '좌석없', '자리가부족', '자리부족'],
  },
  PARKING: {
    label: '주차', unconfirmed: '주차가 되는지는',
    positive: ['주차'],
    negative: [],
  },
};

// 특징 표현 뒤에 오면 그 표현을 부정하는 말(같은 절 안에서만 봅니다).
const NEGATION_AFTER = ['없', '않', '안되', '안돼', '안됨', '안잡', '안터', '못', '부족', '모자라', '별로', '어렵', '어려',
  '불편', '힘들', '힘드', '불가', '느리', '느려', '느림', '끊기', '끊겨', '끊김'];
// 특징 표현 바로 앞에 붙는 부정("안 조용해요").
const NEGATION_BEFORE = ['안', '못'];

type Polarity = 1 | -1;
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

function mentionsIn(clause: string, offset: number): Mention[] {
  const { value, index } = compact(clause);
  const found: Mention[] = [];
  for (const feature of FEATURES) {
    const definition = FEATURE_DEFINITIONS[feature];
    for (const [terms, base] of [[definition.positive, 1], [definition.negative, -1]] as const) {
      for (const term of terms) {
        for (let at = value.indexOf(term); at >= 0; at = value.indexOf(term, at + term.length)) {
          const end = at + term.length;
          // 더 긴 표현이 이미 같은 자리를 잡았으면 건너뜁니다("자리가없" 안의 "없"처럼 겹치는 경우).
          if (found.some(m => m.feature === feature && offset + index[at] >= m.start && offset + index[end - 1] < m.end)) continue;
          const negated = NEGATION_AFTER.some(cue => value.includes(cue, end))
            || NEGATION_BEFORE.some(cue => value.slice(Math.max(0, at - cue.length), at) === cue);
          found.push({ feature, polarity: (negated ? -base : base) as Polarity, start: offset + index[at], end: offset + index[end - 1] + 1 });
        }
      }
    }
  }
  return found;
}

// 절마다 특징의 긍정/부정을 정합니다. 한 절에 같은 특징이 여러 번 나오면 합의 부호를 쓰고, 비기면 처음 것을 따릅니다.
function clauseMentions(text: string) {
  return clauses(text).map(part => {
    const mentions = mentionsIn(part.text, part.start);
    const byFeature = new Map<Feature, Mention[]>();
    for (const mention of mentions) byFeature.set(mention.feature, [...(byFeature.get(mention.feature) ?? []), mention]);
    return [...byFeature.entries()].map(([feature, list]) => {
      const sum = list.reduce((total, mention) => total + mention.polarity, 0);
      const polarity: Polarity = sum === 0 ? list[0].polarity : (Math.sign(sum) as Polarity);
      return { feature, polarity, start: Math.min(...list.map(m => m.start)), end: Math.max(...list.map(m => m.end)) };
    });
  });
}

export interface ReviewJudgement {
  // 리뷰 하나에서 특징별 판정(긍정 절이 많으면 1, 부정 절이 많으면 -1, 같으면 없음).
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
    for (const clause of clauseMentions(line)) {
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

// 사용자 요청에서 원하는 특징(긍정으로 말한 것)과 그 표현을 모두 덮는 원문 구간을 찾습니다.
export function extractFeatures(message: string): { features: Feature[]; evidence: string | null } {
  const wanted = new Map<Feature, { start: number; end: number }>();
  for (const clause of clauseMentions(message))
    for (const mention of clause)
      if (mention.polarity === 1 && !wanted.has(mention.feature)) wanted.set(mention.feature, mention);
  if (!wanted.size) return { features: [], evidence: null };
  const spans = [...wanted.values()];
  const start = Math.min(...spans.map(span => span.start)), end = Math.max(...spans.map(span => span.end));
  return { features: FEATURES.filter(feature => wanted.has(feature)), evidence: message.slice(start, end) };
}
