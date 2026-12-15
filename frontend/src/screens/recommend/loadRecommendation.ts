import { api } from '../../app/api';
import { mockExploreRecommendation } from '../../api/mocks/explore';
import { mockConfirmRecommendation } from '../../api/mocks/recommendationChat';
import type { RecommendationRequest, RecommendationResult } from '../../app/domain';
import { toProductConditions } from './recommendContract';

// 첫 검색과 결과 화면의 재검색에서 같은 검증·확인 절차를 사용한다.
export async function loadRecommendation(
  request: RecommendationRequest,
  proposalId: string | undefined,
  previewSession: number | undefined,
): Promise<RecommendationResult> {
  let result: RecommendationResult;
  if (proposalId) {
    result = previewSession !== undefined
      ? await mockConfirmRecommendation(proposalId, previewSession)
      : await api.post<RecommendationResult>('/api/recommendations/chat/confirm', { proposalId, confirmed: true });
  } else {
    if (request.query.trim()) throw new Error('자연어 조건을 먼저 확인해 주세요.');
    const conditions = toProductConditions(request);
    result = previewSession !== undefined
      ? await mockExploreRecommendation(conditions)
      : await api.post<RecommendationResult>('/api/recommendations/search', { conditions });
  }
  if (!result || !Array.isArray(result.items) || !['ai', 'rules'].includes(result.mode)) {
    throw new Error('추천 응답을 확인하지 못했습니다. 다시 시도해 주세요.');
  }
  return result;
}
