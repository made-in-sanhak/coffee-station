import { useEffect, useRef, useState } from 'react';
import { Alert } from 'react-native';
import { apiFetch } from '../api/client';
import { useAuthStore } from '../store/authStore';
import { useSessionStore } from '../store/sessionStore';

// 설정·기록 화면이 함께 쓰는 로그아웃 처리. 확인 창을 띄우고, 기기 세션을 지운 뒤
// refresh 토큰 폐기 요청을 기다린다(실패해도 로그아웃은 유지).
export function useLogout() {
  const user = useSessionStore(state => state.user);
  const hasKakaoSession = useAuthStore(state => state.accessToken !== null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const mounted = useRef(true);
  const operating = useRef(false);
  const confirmingLogout = useRef(false);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  const logout = () => {
    if (operating.current || confirmingLogout.current || !mounted.current)
      return;

    confirmingLogout.current = true;

    Alert.alert(
      user ? '로그아웃' : '미리보기 종료',
      user
        ? '카카오 서비스에서 로그아웃할까요? 기기에 저장한 개인 기록은 유지됩니다.'
        : '미리보기를 종료할까요? 기기에 저장한 개인 기록은 유지됩니다.',
      [
        {
          text: '취소',
          style: 'cancel',
          onPress: () => {
            confirmingLogout.current = false;
          },
        },
        {
          text: user ? '로그아웃' : '종료',
          onPress: async () => {
            confirmingLogout.current = false;
            if (operating.current || !mounted.current) return;

            operating.current = true;
            setBusy(true);

            const refreshToken = useSessionStore.getState().refreshToken;

            const revoke = refreshToken
              ? apiFetch('/api/auth/logout', {
                  method: 'POST',
                  authentication: 'none',
                  body: JSON.stringify({ refreshToken }),
                }).catch(() => undefined)
              : Promise.resolve();

            try {
              await useSessionStore.getState().logout();
              await revoke;
              if (mounted.current) setMessage('로그아웃했습니다.');
            } catch (reason) {
              if (mounted.current) {
                setMessage(
                  reason instanceof Error
                    ? reason.message
                    : '로그아웃 상태를 저장하지 못했습니다.',
                );
              }
            } finally {
              operating.current = false;
              if (mounted.current) setBusy(false);
            }
          },
        },
      ],
      {
        onDismiss: () => {
          confirmingLogout.current = false;
        },
      },
    );
  };

  return { user, hasKakaoSession, busy, message, logout };
}
