import { env } from '../../config/env';

// 운영에서는 공유 호출 한도와 사용자 연결이 준비될 때까지 추천을 막습니다(AGENTS.md).
// 추천 라우터와, 추천 검색을 직접 부르는 카페인 코치가 같은 조건을 씁니다.
// develop에 합칠 때 #72의 PRODUCTION_DEMO_RECOMMENDATIONS_ENABLED 조건을 이 함수 하나에만 맞추면 됩니다.
export function recommendationsAvailable(): boolean {
  return env.nodeEnv !== 'production';
}
