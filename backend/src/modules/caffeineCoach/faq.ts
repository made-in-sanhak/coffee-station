// 카페인 상식. 출처가 있는 짧은 항목만 두고, 맞는 항목이 없으면 정확한 정보를 드리기 어렵다고 답합니다.
// 숫자는 이 문장에 적힌 값만 쓰며, ⑦ 검증도 이 문장의 숫자를 허용 목록에 넣습니다.
export interface FaqItem { id: string; pattern: RegExp; text: string; source: string }

const mfds = '식품의약품안전처';

export const faqItems: FaqItem[] = [
  {
    id: 'DAILY_LIMIT',
    pattern: /권장량|권고량|하루\s*(?:최대|권장|적정)|임산부|임신|어린이|청소년|아이들|자녀|얼마나.*(?:마셔도|괜찮)|몇\s*mg.*(?:괜찮|돼|되)/,
    text: '식약처 카페인 최대 일일섭취권고량은 성인 400mg 이하, 임산부 300mg 이하, 어린이·청소년은 체중 1kg당 2.5mg 이하예요.',
    source: mfds,
  },
  {
    id: 'DECAF',
    pattern: /디카페인|디카(?!페)|decaf/i,
    text: '디카페인 음료에도 카페인이 소량 들어 있을 수 있어요.',
    source: mfds,
  },
  {
    id: 'OTHER_SOURCES',
    pattern: /차|초콜릿|에너지\s*음료|탄산|콜라|커피\s*(?:말고|외)|(?:든|들어|있는)\s*(?:음료|것)/,
    text: '커피 말고도 차, 초콜릿, 에너지음료, 탄산음료에 카페인이 들어 있어요.',
    source: mfds,
  },
  {
    id: 'SENSITIVITY',
    pattern: /민감|사람마다|체질|부작용/,
    text: '카페인 민감도는 사람마다 달라서, 권고량 이내라도 두근거림·두통·수면 장애가 있으면 줄이거나 중단하는 게 좋아요.',
    source: mfds,
  },
];

export const faqUnknown = '그 질문은 정확한 정보를 드리기 어려워요. 하루 권고량, 디카페인, 카페인이 든 음료처럼 물어봐 주세요.';

// 질문에 맞는 항목을 앞에서부터 최대 두 개 고릅니다.
export function faqLookup(message: string): FaqItem[] {
  return faqItems.filter(item => item.pattern.test(message)).slice(0, 2);
}
