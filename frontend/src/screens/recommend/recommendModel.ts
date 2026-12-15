import type {
  RecommendationRequest,
  RecommendationResult,
} from '../../app/domain';
import { featureLabels } from './recommendContract';

export function makeRecommendationRequest(
  input: RecommendationRequest,
): RecommendationRequest {
  return {
    ...input,
    purposes: [...input.purposes],
    tastes: [...input.tastes],
    ...(input.features?.length ? { features: [...input.features] } : {}),
    query: input.query.trim(),
  };
}

export function recommendationHeading(mode: RecommendationResult['mode']) {
  return mode === 'ai' ? 'AI 추천 결과' : '조건 기반 추천 결과';
}

// 디자인 문장처럼 '5천 원', '1만 원'으로 줄여 읽는다. 딱 떨어지지 않으면 그대로 쓴다.
export function shortWon(value: number) {
  if (value > 0 && value % 10000 === 0) return `${value / 10000}만 원`;
  if (value > 0 && value < 10000 && value % 1000 === 0) return `${value / 1000}천 원`;
  return `${value.toLocaleString('ko-KR')}원`;
}

export function requestLabels(request: RecommendationRequest) {
  return [
    request.budget === null
      ? '예산 상관없음'
      : `${shortWon(request.budget)} 이하`,
    ...request.purposes,
    ...request.tastes,
    ...featureLabels(request.features),
  ];
}
