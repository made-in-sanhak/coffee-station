import {
  KAKAO_MAP_JS_KEY,
  KAKAO_REDIRECT_URI,
  KAKAO_REST_API_KEY,
  SHOW_DEV_SETTINGS,
  USE_MOCK_API,
} from '@env';

export const env = {
  kakaoRestApiKey: KAKAO_REST_API_KEY ?? '',
  // 카카오 개발자 콘솔에 등록한 Redirect URI 와 글자 하나까지 같아야 합니다.
  kakaoRedirectUri:
    KAKAO_REDIRECT_URI || 'http://localhost:8080/auth/kakao/callback',
  kakaoMapJsKey: KAKAO_MAP_JS_KEY ?? '',
  // 서버 주소를 직접 바꿔야 하는 로컬 개발 빌드에서만 명시적으로 켭니다.
  showDevSettings: __DEV__ && SHOW_DEV_SETTINGS === 'true',
  useMockApi: __DEV__ && USE_MOCK_API !== 'false',
};
