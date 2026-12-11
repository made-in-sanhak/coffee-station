import { create } from 'zustand';
import { setTokenGetter } from '../api/client';
import { resolveApiBaseUrl } from '../config/buildEnvironment';
import { useConfigStore } from './configStore';
import { classifyParkSession, isParkMockToken } from '../integration/parkSession';
import { env } from '../utils/env';
import type { LoginReturnTarget } from '../navigation/types';
import type { LoginResponse, User } from '../types/auth';

interface AuthState {
  accessToken: string | null;
  refreshToken: string | null;
  user: User | null;
  sessionRevision: number;
  loginReturn: LoginReturnTarget | null;
  setSession: (session: LoginResponse, returnTo?: LoginReturnTarget) => void;
  takeLoginReturn: () => LoginReturnTarget | null;
  logout: () => void;
}

// 지금은 메모리에만 보관합니다. (앱을 다시 켜면 로그아웃 상태)
export const useAuthStore = create<AuthState>((set, get) => ({
  accessToken: null,
  refreshToken: null,
  user: null,
  sessionRevision: 0,
  loginReturn: null,
  setSession: (session, returnTo) => {
    const { accessToken, refreshToken, user } = session;
    set(state => ({
      accessToken,
      refreshToken,
      user,
      sessionRevision: state.sessionRevision + 1,
      loginReturn: returnTo && (classifyParkSession(session) ||
        (env.useMockApi && returnTo.name === 'Owner' && isParkMockToken(accessToken))) ? returnTo : null,
    }));
  },
  takeLoginReturn: () => {
    const { loginReturn } = get();
    if (loginReturn) set({ loginReturn: null });
    return loginReturn;
  },
  logout: () => set({ accessToken: null, refreshToken: null, user: null, loginReturn: null }),
}));

setTokenGetter(() => useAuthStore.getState().accessToken);

if (__DEV__) {
  // 개발 빌드에서 서버 주소가 바뀌면 이전 서버가 발급한 실제 로그인을 끝냅니다.
  // 이전 서버의 Bearer 토큰을 새 서버로 보내지 않고, 새 주소에서 다시 로그인하게 합니다.
  // 화면 미리보기(mock 토큰)는 서버에 토큰을 보내지 않으므로 그대로 둡니다. 릴리스 빌드는 주소를 바꿀 수 없습니다.
  useConfigStore.subscribe(({ backendUrl }, previous) => {
    if (resolveApiBaseUrl(true, backendUrl) === resolveApiBaseUrl(true, previous.backendUrl)) return;
    const { accessToken } = useAuthStore.getState();
    if (accessToken && !isParkMockToken(accessToken)) useAuthStore.getState().logout();
  });
}
