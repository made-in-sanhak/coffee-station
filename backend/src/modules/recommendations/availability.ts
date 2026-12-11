import { env } from '../../config/env';
import { productionDemoEnabled } from '../../config/productionDemo';

// 추천 라우터(assertProductionDemo('recommendations'))와 같은 조건입니다. 운영에서는
// PRODUCTION_DEMO_RECOMMENDATIONS_ENABLED와 DB 인증서가 모두 있을 때만 열리고, 개발·테스트에서는 항상 열립니다.
// 카페인 코치는 추천 검색을 직접 부르므로, 막혀 있으면 메뉴 후보 없이 남은 양만 안내합니다.
export function recommendationsAvailable(): boolean {
  if (env.nodeEnv !== 'production') return true;
  return productionDemoEnabled('recommendations') && !!env.db.sslCaFile;
}
