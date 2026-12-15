import type { ProductConditions, ProductProposal } from '../../screens/recommend/recommendContract';
import type { RecommendationFeature } from '../../app/domain';
import { mockExploreRecommendation } from './explore';

const proposalLife = 5 * 60_000;
const proposals = new Map<string, { session: number; expires: number; conditions: ProductConditions }>();
let previewSequence = 0;

export function mockPrepareRecommendation({
  message,
  selectedConditions,
  location,
}: {
  message: string;
  selectedConditions: ProductConditions;
  location?: { lat: number; lng: number };
}, session: number): ProductProposal {
  const compact = message.replace(/\s/g, '');
  const simpleBudget = compact.match(/([0-9,]+)(천|만)?원?(이하|미만|까지|안쪽)/);
  const base = simpleBudget ? Number(simpleBudget[1].replace(/,/g, '')) : null;
  const multiplier = simpleBudget?.[2] === '만' ? 10000 : simpleBudget?.[2] === '천' ? 1000 : 1;
  const numericBudget = base != null && Number.isSafeInteger(base * multiplier)
    ? base * multiplier - (simpleBudget?.[3] === '미만' ? 1 : 0) : null;
  const evidence: Record<string, string> = {};
  const conditions: ProductConditions = { ...selectedConditions, ...location, tastes: [...selectedConditions.tastes] };
  if (numericBudget !== null && numericBudget >= 0 && simpleBudget) {
    conditions.maxPrice = numericBudget;
    evidence.maxPrice = simpleBudget[0];
  }
  if (/드라이브스루/.test(compact)) {
    conditions.purpose = 'DRIVE_THRU';
    evidence.purpose = '드라이브스루';
  }
  if (/디카페인/.test(compact)) {
    if (!conditions.tastes.includes('DECAF')) conditions.tastes.push('DECAF');
    evidence.decaf = '디카페인';
  }
  // 매장 특징은 서버 특징 사전의 대표 표현만 시연한다(부정 표현 판정은 서버에서만 한다).
  const featureWords: Array<[RecommendationFeature, RegExp]> = [
    ['OUTLET', /콘센트|충전/], ['QUIET', /조용|한적|차분/], ['WORK', /작업|공부|카공|노트북/],
    ['WIFI', /와이파이|wifi/i], ['SPACIOUS', /넓|자리가?많|쾌적/], ['PARKING', /주차/],
  ];
  const features = featureWords.filter(([, pattern]) => pattern.test(compact)).map(([feature]) => feature);
  if (features.length) {
    conditions.features = [...new Set([...(conditions.features ?? []), ...features])];
    evidence.features = features.join(', ');
  }
  if (/우유|카페라떼/.test(compact)) {
    if (!conditions.tastes.includes('MILK')) conditions.tastes.push('MILK');
    evidence.milk = compact.includes('우유') ? '우유' : '카페라떼';
  }
  const now = Date.now();
  for (const [id, proposal] of proposals) {
    if (proposal.expires <= now || proposal.session !== session) proposals.delete(id);
  }
  if (!Object.keys(evidence).length) {
    return {
      status: 'NEEDS_CLARIFICATION', proposalId: '',
      conditions, evidence, extractionMode: 'mock',
      unresolved: ['모의 모드에서는 예산, 드라이브스루, 디카페인, 우유, 매장 특징(콘센트·조용한 등) 조건을 문장으로 확인할 수 있어요.'],
    };
  }
  const proposalId = 'mock-recommendation-' + ++previewSequence;
  proposals.set(proposalId, { session, expires: now + proposalLife, conditions });
  return { status: 'AWAITING_CONFIRMATION', proposalId, conditions, evidence, extractionMode: 'mock', unresolved: [] };
}

export async function mockConfirmRecommendation(proposalId: string, session: number) {
  const proposal = proposals.get(proposalId);
  if (!proposal || proposal.session !== session || proposal.expires <= Date.now()) {
    throw new Error('모의 조건 확인이 만료됐어요. 조건을 다시 확인해 주세요.');
  }
  return mockExploreRecommendation(proposal.conditions);
}
