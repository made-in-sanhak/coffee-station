import dotenv from 'dotenv';
import path from 'path';

// 저장소 최상위의 .env 를 읽습니다. (backend/src/config → ../../../.env)
// 배포 환경에서는 파일 없이 환경변수로 직접 주입되므로 없어도 오류가 나지 않습니다.
// Tests use only explicit environment values, never a developer's secret file.
if (process.env.NODE_ENV !== 'test') {
  dotenv.config({ path: path.resolve(__dirname, '../../../.env'), quiet: true });
}

export function loadSettings(values: NodeJS.ProcessEnv) {
  const flag = (key: string) => {
    if (values[key] !== undefined && !['true', 'false'].includes(values[key]!)) throw new Error(`Invalid setting: ${key}`);
    return values[key] === 'true';
  };
  const number = (key: string, fallback: number, max: number) => {
    const value = values[key] ?? String(fallback);
    if (!/^\d+$/.test(value) || Number(value) < 1 || Number(value) > max) {
      throw new Error(`Invalid setting: ${key}`);
    }
    return Number(value);
  };
  const nodeEnv = values.NODE_ENV ?? 'development';
  const anthropicKey = values.ANTHROPIC_API_KEY?.trim() ?? '';
  let extractionMode = values.EXTRACTION_MODE ?? 'mock';
  // AI 제공자가 Gemini에서 Claude로 바뀌었습니다. 예전 설정값 gemini는 키가 있으면 claude로 바꿉니다.
  // 키가 없을 때 개발에서는 mock으로 바꾸고 알리지만, 운영에서는 설정 실수가 드러나도록 예전처럼 시작을 막습니다.
  if (extractionMode === 'gemini') {
    if (!anthropicKey && nodeEnv === 'production') {
      throw new Error('EXTRACTION_MODE=gemini is no longer supported: set EXTRACTION_MODE=claude and ANTHROPIC_API_KEY');
    }
    extractionMode = anthropicKey ? 'claude' : 'mock';
    console.warn(`EXTRACTION_MODE=gemini는 더 이상 쓰지 않습니다. ${extractionMode} 모드로 실행합니다. EXTRACTION_MODE=claude와 ANTHROPIC_API_KEY를 설정해 주세요.`);
  }
  const catalogMode = values.MVP_CATALOG_MODE ?? 'mock';
  if (!['mock', 'mysql-seed'].includes(catalogMode)) { throw new Error('Invalid setting: MVP_CATALOG_MODE'); }
  if (!['development', 'test', 'production'].includes(nodeEnv)) { throw new Error('Invalid setting: NODE_ENV'); }
  if (!['mock', 'claude'].includes(extractionMode)) { throw new Error('Invalid setting: EXTRACTION_MODE'); }
  if (extractionMode === 'claude' && !anthropicKey) {
    throw new Error('Claude mode requires ANTHROPIC_API_KEY');
  }
  const anthropicModel = values.ANTHROPIC_MODEL?.trim() || 'claude-haiku-5-5';
  if (!/^[a-z0-9.-]+$/.test(anthropicModel)) { throw new Error('Invalid setting: ANTHROPIC_MODEL'); }
  return {
    port: number('PORT', 8080, 65535),
    host: values.HOST ?? '0.0.0.0',
    nodeEnv,
    db: {
      host: values.DB_HOST ?? 'localhost',
      port: number('DB_PORT', 3306, 65535),
      name: values.DB_NAME ?? 'coffee_station',
      user: values.DB_USER ?? 'coffee',
      password: values.DB_PASSWORD ?? '',
      ...(values.DB_SSL_CA_FILE ? { sslCaFile: values.DB_SSL_CA_FILE } : {}),
    },
    productionDemo: {
      map: flag('PRODUCTION_DEMO_MAP_ENABLED'),
      recommendations: flag('PRODUCTION_DEMO_RECOMMENDATIONS_ENABLED'),
      ocr: flag('PRODUCTION_DEMO_OCR_ENABLED'),
    },
    devDbAutoSetup: nodeEnv === 'development' && values.DEV_DB_AUTO_SETUP !== 'false',
    devSeedHaengsin: values.DEV_SEED_HAENGSIN !== 'false',
    jwtSecret: values.JWT_SECRET ?? '',
    kakao: {
      restApiKey: values.KAKAO_REST_API_KEY ?? '',
      clientSecret: values.KAKAO_CLIENT_SECRET ?? '',
      redirectUri: values.KAKAO_REDIRECT_URI ?? '',
    },
    extractionMode: extractionMode as 'mock' | 'claude',
    catalogMode,
    // 서버에서만 씁니다. 카페인 코치는 키가 없으면 Claude를 부르지 않고 템플릿 문장으로 동작합니다.
    anthropic: { apiKey: anthropicKey, model: anthropicModel },
    reviewSummaryFile: values.MOCK_REVIEW_SUMMARY_FILE ?? path.resolve(__dirname, '../../artifacts/mock-review-summary.json'),
  };
}

export const env = loadSettings(process.env);
