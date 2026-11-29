import { apiFetch, getApiBaseUrl } from '../client';
import type { LoginResponse } from '../../types/auth';

export function canUseDevelopmentOwner(): boolean {
  return __DEV__ && /^http:\/\/(?:localhost|127\.0\.0\.1|10\.0\.2\.2)(?::\d+)?$/.test(getApiBaseUrl());
}

export async function loginDevelopmentOwner(code: string): Promise<LoginResponse> {
  if (!canUseDevelopmentOwner()) throw new Error('로컬 개발 빌드에서만 이용할 수 있습니다.');
  return apiFetch<LoginResponse>('/auth/dev/owner', {
    method: 'POST', authentication: 'none', body: JSON.stringify({ code: code.trim().toUpperCase() }),
  });
}
