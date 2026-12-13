import React, { useEffect, useRef, useState } from 'react';
import { Alert, Modal, ScrollView, StyleSheet, Text, View } from 'react-native';
import { apiFetch, getApiBaseUrl } from '../../api/client';
import { canUseDevelopmentOwner } from '../../api/endpoints/developmentOwner';
import { Button, Card, Field, Screen, tokens } from '../../app/ui';
import type { RootStackScreenProps } from '../../navigation/types';
import { useAuthStore } from '../../store/authStore';
import { normalizeBackendUrl, useConfigStore } from '../../store/configStore';
import { resolveApiBaseUrl } from '../../config/buildEnvironment';
import { useSessionStore } from '../../store/sessionStore';
import { env } from '../../utils/env';
import { CODE128_LICENSE } from '../coupon/barcode';

function DevelopmentServerSettings({ onOwnerLogin }: { onOwnerLogin: () => void }) {
  const currentUrl = useConfigStore(getApiBaseUrl);
  const signedIn = useSessionStore(state => state.user !== null);
  const [draft, setDraft] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const pending = useRef(false);
  const input = draft ?? currentUrl;

  const save = async (url: string) => {
    if (pending.current) return;
    pending.current = true;
    setSaving(true);
    setError(null);
    try {
      // 주소가 바뀌면 로그인을 끝냅니다. 주소를 바꾸기 전에 이전 서버에서 refresh 토큰을 폐기하고(실패해도 진행),
      // 기기의 세션을 지운 뒤 새 주소를 저장합니다. authStore도 주소 변경을 보고 남은 세션을 지웁니다.
      const next = resolveApiBaseUrl(true, normalizeBackendUrl(url));
      const { refreshToken } = useSessionStore.getState();
      if (refreshToken && next !== getApiBaseUrl()) {
        await apiFetch('/api/auth/logout', {
          method: 'POST',
          authentication: 'none',
          body: JSON.stringify({ refreshToken }),
        }).catch(() => undefined);
        await useSessionStore.getState().logout();
      }
      await useConfigStore.getState().setBackendUrl(url);
      setDraft(null);
    } catch (reason) {
      setError(
        reason instanceof Error ? reason.message : '서버 주소를 저장하지 못했습니다.',
      );
    } finally {
      pending.current = false;
      setSaving(false);
    }
  };

  return (
    <Card>
      <Text accessibilityRole="header" style={styles.serverTitle}>
        서버 주소(개발용)
      </Text>
      <Text accessibilityLiveRegion="polite" style={styles.serverText}>
        현재 주소 · {currentUrl}
      </Text>
      <Text style={styles.serverHint}>
        USB로 연결한 폰은 PC에서 adb reverse tcp:8080 tcp:8080 실행 후 USB 주소를 선택하세요.
      </Text>
      {signedIn ? (
        <Text style={styles.serverHint}>
          주소를 바꾸면 로그아웃돼요. 새 서버에서 다시 로그인해 주세요.
        </Text>
      ) : null}
      <Button
        label="에뮬레이터 10.0.2.2:8080"
        variant="outline"
        disabled={saving}
        onPress={() => save('http://10.0.2.2:8080')}
      />
      <Button
        label="USB 127.0.0.1:8080"
        variant="outline"
        disabled={saving}
        onPress={() => save('http://127.0.0.1:8080')}
      />
      <Field
        label="서버 주소 직접 입력"
        value={input}
        onChangeText={setDraft}
        editable={!saving}
        autoCapitalize="none"
        autoCorrect={false}
        keyboardType="url"
      />
      {error ? (
        <Text accessibilityRole="alert" style={styles.error}>
          {error}
        </Text>
      ) : null}
      <Button label="저장" disabled={saving} onPress={() => save(input)} />
      <Button
        label="기본값으로 되돌리기"
        variant="quiet"
        disabled={saving}
        onPress={() => save('')}
      />
      {canUseDevelopmentOwner() && (
        <Button
          label="개발용 점주 로그인"
          variant="outline"
          disabled={saving}
          onPress={onOwnerLogin}
        />
      )}
    </Card>
  );
}

export default function SettingsScreen({
  navigation,
}: RootStackScreenProps<'Settings'>) {
  const user = useSessionStore(state => state.user);
  const hasKakaoSession = useAuthStore(state => state.accessToken !== null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [license, setLicense] = useState(false);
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

  return (
    <Screen navigation={navigation} title="설정">
      {message ? (
        <Text accessibilityRole="alert" style={styles.error}>
          {message}
        </Text>
      ) : null}

      {user || hasKakaoSession ? (
        <Button
          label={user ? `${user.nickname} · 로그아웃` : '미리보기 종료'}
          variant="outline"
          disabled={busy}
          onPress={logout}
        />
      ) : (
        <Button
          label="카카오 계정으로 로그인"
          variant="outline"
          disabled={busy}
          onPress={() => navigation.navigate('Login', undefined, { pop: true })}
        />
      )}

      {user && (
        <Button
          label="점주 체험 코드 입력"
          variant="outline"
          disabled={busy}
          onPress={() => navigation.navigate('OwnerLogin')}
        />
      )}

      {__DEV__ && env.showDevSettings && (
        <DevelopmentServerSettings onOwnerLogin={() => navigation.navigate('OwnerLogin')} />
      )}

      <Text style={styles.version}>커피 주유소 1.3</Text>

      <Button
        label="오픈소스 안내"
        variant="quiet"
        onPress={() => setLicense(true)}
      />

      <Modal
        visible={license}
        animationType="slide"
        onRequestClose={() => setLicense(false)}
      >
        <View style={styles.license}>
          <ScrollView>
            <Text style={styles.licenseText}>{CODE128_LICENSE}</Text>
            <Text style={styles.licenseText}>
              Noto Sans KR · SIL Open Font License 1.1
              {'\n'}
              전체 글꼴 라이선스는 앱에 포함된 fonts/OFL.txt에 보존되어
              있습니다.
            </Text>
          </ScrollView>
          <Button label="닫기" onPress={() => setLicense(false)} />
        </View>
      </Modal>
    </Screen>
  );
}

const styles = StyleSheet.create({
  serverTitle: {
    color: tokens.ink,
    fontFamily: tokens.fontSemibold,
    fontSize: 17,
  },
  serverText: {
    color: tokens.text,
    fontFamily: tokens.font,
    fontSize: 14,
    lineHeight: 22,
  },
  serverHint: {
    color: tokens.muted,
    fontFamily: tokens.font,
    fontSize: 13,
    lineHeight: 20,
  },
  error: {
    color: tokens.red,
    fontFamily: tokens.font,
    fontSize: 14,
    lineHeight: 22,
  },
  version: {
    color: tokens.muted,
    fontFamily: tokens.font,
    textAlign: 'center',
    fontSize: 12,
  },
  license: {
    flex: 1,
    backgroundColor: tokens.bg,
    padding: 24,
    paddingTop: 40,
    gap: 20,
  },
  licenseText: {
    color: tokens.text,
    fontSize: 12,
    lineHeight: 19,
    marginBottom: 24,
  },
});
