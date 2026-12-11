import { apiFetch, getApiBaseUrl } from '../client';
import type { LoginResponse } from '../../types/auth';
import { env } from '../../utils/env';

export const DEVELOPMENT_OWNER_CODE = 'DEVOWN';

// 모의 모드(디버그 빌드 전용)에서는 서버 없이 모의 점주 세션으로 시작합니다.
export function usesMockDevelopmentOwner(): boolean {
  return __DEV__ && env.useMockApi;
}

export function canUseDevelopmentOwner(): boolean {
  return usesMockDevelopmentOwner() ||
    (__DEV__ && /^http:\/\/(?:localhost|127\.0\.0\.1|10\.0\.2\.2)(?::\d+)?$/.test(getApiBaseUrl()));
}

export async function loginDevelopmentOwner(code: string): Promise<LoginResponse> {
  if (!canUseDevelopmentOwner()) throw new Error('로컬 개발 빌드에서만 이용할 수 있습니다.');
  const normalized = code.trim().toUpperCase();
  if (usesMockDevelopmentOwner()) {
    if (normalized !== DEVELOPMENT_OWNER_CODE) throw new Error('코드를 다시 확인해 주세요.');
    return {
      accessToken: 'mock-owner-access-token',
      refreshToken: 'mock-owner-refresh-token',
      user: { id: 2, nickname: '개발용 점주', profileImageUrl: null },
    };
  }
  return apiFetch<LoginResponse>('/auth/dev/owner', {
    method: 'POST', authentication: 'none', body: JSON.stringify({ code: normalized }),
  });
}
