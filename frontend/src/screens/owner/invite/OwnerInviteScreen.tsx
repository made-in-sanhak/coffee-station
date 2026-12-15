import React, { useEffect, useRef, useState } from 'react';
import { Keyboard, Platform, StyleSheet, Text, TextInput, useWindowDimensions, View } from 'react-native';
import { Pressable } from '../../../components/common/Pressable';
import { ChevronRight, CircleAlert, MessageCircle } from 'lucide-react-native';
import { getOwnerLinkStatus, verifyOwnerInvite } from '../../../api/endpoints/ownerInvite';
import { Button, Screen, tokens } from '../../../app/ui';
import type { RootStackScreenProps } from '../../../navigation/types';
import { useOwnerInviteStore } from '../../../store/ownerInviteStore';
import {
  INVITE_CODE_LENGTH,
  inviteCodeFrom,
  inviteErrorMessage,
} from './inviteCode';
import { ownerOnboardingStyles as o } from './ownerOnboardingStyles';

// 14-0-2 초대 코드 입력 / 14-0-3 코드 오류
export default function OwnerInviteScreen({
  navigation,
  route,
}: RootStackScreenProps<'OwnerInvite'>) {
  const compact = useWindowDimensions().height < 700;
  const [code, setCode] = useState(() =>
    inviteCodeFrom(
      route.params?.code ?? useOwnerInviteStore.getState().takePendingCode(),
    ),
  );
  const [error, setError] = useState<string | null>(null);
  const [remaining, setRemaining] = useState<number | null>(null);
  const [invalid, setInvalid] = useState(false);
  const [focused, setFocused] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const input = useRef<React.ComponentRef<typeof TextInput>>(null);
  const inputWidth = useRef(0);
  const complete = code.length === INVITE_CODE_LENGTH;

  // 딥링크로 이 화면이 다시 열리면 새 코드로 바꿉니다.
  const linkedCode = route.params?.code;
  useEffect(() => {
    if (linkedCode) {
      setCode(inviteCodeFrom(linkedCode));
      setError(null);
      setInvalid(false);
      setRemaining(null);
    }
  }, [linkedCode]);

  // 이미 점주로 연결된 계정이면 바로 점주 센터로 보냅니다.
  useEffect(() => {
    let active = true;
    getOwnerLinkStatus()
      .then(status => {
        if (!active || !status.linked) return;
        if (status.menuCount === 0 && status.cafe) {
          navigation.replace('OwnerMenuOnboarding', { cafe: status.cafe });
        } else {
          navigation.replace('Owner');
        }
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [navigation]);

  const change = (text: string) => {
    setCode(inviteCodeFrom(text));
    setError(null);
    setInvalid(false);
  };
  const selectDigit = (x: number) => {
    if (!inputWidth.current) return;
    const index = Math.max(0, Math.min(Math.floor(x * INVITE_CODE_LENGTH / inputWidth.current), code.length));
    input.current?.setSelection(index, Math.min(index + 1, code.length));
  };
  const submit = async () => {
    if (!complete || busy) return;
    Keyboard.dismiss();
    setBusy(true);
    setError(null);
    try {
      const result = await verifyOwnerInvite(code);
      if (result.valid && result.cafe) {
        navigation.navigate('OwnerStoreConfirm', { code, cafe: result.cafe, ...(result.development ? { development: true } : {}) });
      } else {
        setInvalid(true);
        setRemaining(result.remainingAttempts);
        setError(inviteErrorMessage({ message: result.message, remainingAttempts: null }));
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : '코드를 확인하지 못했어요. 다시 시도해 주세요.');
    } finally {
      setBusy(false);
    }
  };

  const missing = INVITE_CODE_LENGTH - code.length;
  const clear = () => {
    change('');
    input.current?.focus();
  };
  return (
    // 작은 화면에서는 인증 신청 링크도 본문과 함께 움직이고 확인 버튼만 키보드 위에 둔다.
    <Screen avoidKeyboard navigation={navigation} title="초대 코드 입력" headerTone="dark" contentStyle={styles.content}
      footer={<View style={styles.footer}>
        <Button testID="owner-invite-submit"
          label={invalid ? '다시 입력하기' : complete ? '확인' : missing + '자리 더 입력해 주세요'}
          disabled={!complete}
          loading={busy} onPress={invalid ? clear : submit}
          style={[o.darkButton, !complete && styles.lockedButton]}
          textStyle={!complete && styles.lockedLabel}
        />
      </View>}
    >
      <View style={!compact && styles.titleBlock}>
        <Text style={styles.title}>초대 코드를 입력해 주세요</Text>
      </View>
      <View style={styles.code}>
        {/* 네이티브 입력은 하나로 유지해 칸 이동 중 빠르게 들어온 글자를 잃지 않는다. */}
        {Array.from({ length: INVITE_CODE_LENGTH }, (_, index) => (
          <View key={index} accessible={false} pointerEvents="none"
            style={[styles.digit, focused === index && styles.focusedDigit, invalid && styles.errorDigit]}>
            <Text accessible={false} style={[styles.character, invalid && styles.errorCharacter]}>{code[index]}</Text>
          </View>
        ))}
        <TextInput ref={input} value={code} testID="owner-invite-code" accessibilityLabel="초대 코드 영문 대문자와 숫자 6자리"
          onLayout={event => { inputWidth.current = event.nativeEvent.layout.width; }}
          onPress={event => selectDigit(event.nativeEvent.locationX)}
          onFocus={() => setFocused(Math.min(code.length, INVITE_CODE_LENGTH - 1))}
          onSelectionChange={event => {
            if (input.current?.isFocused())
              setFocused(Math.min(event.nativeEvent.selection.start, INVITE_CODE_LENGTH - 1));
          }}
          onBlur={() => setFocused(null)}
          onChangeText={change}
          autoCapitalize="characters" autoCorrect={false} autoComplete="off"
          caretHidden selectionColor="transparent" style={styles.input}
        />
      </View>
      {error ? (
        <View style={styles.errorRow}>
          <CircleAlert size={18} color={tokens.sale} style={styles.errorIcon} />
          <View style={styles.flex}>
            <Text accessibilityRole="alert" testID="owner-invite-error" style={styles.error}>{error}</Text>
            {invalid && remaining != null && remaining > 0 && (
              <Text style={styles.attempts}>
                {'남은 시도 '}<Text style={styles.attemptsCount}>{remaining}</Text>{'회'}
              </Text>
            )}
          </View>
        </View>
      ) : (
        <Text style={styles.hint}>영문 대문자와 숫자 6자리</Text>
      )}
      <Pressable accessibilityRole="button" testID="owner-invite-inquiry"
        onPress={() => navigation.navigate('OwnerVerification')}
        style={styles.linkRow}>
        <MessageCircle size={18} color={tokens.ink} />
        <Text style={[styles.linkLabel, styles.flex]}>코드가 없나요? 점주 인증 신청하기</Text>
        <ChevronRight size={18} color={tokens.muted} />
      </Pressable>
    </Screen>
  );
}

// 14-0-2 · 14-0-3 치수: 제목 P800 22, 코드 칸 64 높이·모서리 14, 링크 줄 52 높이, 링크와 버튼 사이 26.
const styles = StyleSheet.create({
  content: { paddingTop: 24, gap: 12, paddingBottom: 14 },
  titleBlock: { marginBottom: 16 },
  title: { fontFamily: tokens.fontExtrabold, fontSize: 22, lineHeight: 29, letterSpacing: -0.55, color: tokens.ink },
  footer: { paddingHorizontal: 20, paddingTop: 12, paddingBottom: 16, backgroundColor: tokens.sand },
  linkRow: {
    marginTop: 'auto',
    minHeight: 52,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 15,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: tokens.border,
    backgroundColor: tokens.white,
  },
  linkLabel: { fontFamily: tokens.fontSemibold, fontSize: 14, lineHeight: 20, letterSpacing: -0.18, color: tokens.ink },
  // 6자리를 다 채우기 전 버튼: 흐린 검정 대신 디자인의 옅은 회색 판과 흐린 글씨.
  lockedButton: { backgroundColor: tokens.line, opacity: 1 },
  lockedLabel: { color: tokens.textFaint },
  hint: { fontFamily: tokens.font, fontSize: 13, lineHeight: 19, letterSpacing: -0.18, color: tokens.muted },
  errorRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 6 },
  errorIcon: { marginTop: 1 },
  error: { fontFamily: tokens.font, fontWeight: '700', fontSize: 14, lineHeight: 20, letterSpacing: -0.18, color: tokens.sale },
  attempts: { fontFamily: tokens.font, fontSize: 13, lineHeight: 19, letterSpacing: -0.18, color: tokens.muted, marginTop: 4 },
  attemptsCount: { fontFamily: tokens.fontNumbers, fontSize: 16, letterSpacing: 0, color: tokens.sale },
  flex: { flex: 1 },
  code: { flexDirection: 'row', gap: 8 },
  // Android 키보드가 조합 중인 글자를 자체 색으로 다시 그리지 않게 한다.
  input: { ...StyleSheet.absoluteFill, color: 'transparent', opacity: Platform.OS === 'android' ? 0 : 1, padding: 0 },
  digit: {
    flex: 1, justifyContent: 'center', alignItems: 'center',
    height: 64,
    borderRadius: 14,
    borderWidth: 1.5,
    borderColor: tokens.border,
    backgroundColor: tokens.white,
  },
  character: {
    fontFamily: tokens.fontNumbersStrong,
    fontSize: 34,
    color: tokens.text,
    padding: 0,
  },
  focusedDigit: { borderWidth: 2.5, borderColor: tokens.ink },
  errorDigit: { borderWidth: 2, borderColor: tokens.sale, backgroundColor: tokens.errorTint },
  errorCharacter: { color: tokens.sale },
});
