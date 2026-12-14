import React, { useEffect, useRef, useState } from 'react';
import { KeyboardAvoidingView, StyleSheet, Text, TextInput, View } from 'react-native';
import { Pressable } from '../../../components/common/Pressable';
import { ChevronRight, CircleAlert, MessageCircle } from 'lucide-react-native';
import { getOwnerLinkStatus, verifyOwnerInvite } from '../../../api/endpoints/ownerInvite';
import { Button, Screen, tokens } from '../../../app/ui';
import type { RootStackScreenProps } from '../../../navigation/types';
import { useOwnerInviteStore } from '../../../store/ownerInviteStore';
import {
  applyInviteCodeInput,
  emptyInviteCode,
  INVITE_CODE_LENGTH,
  inviteCodeFrom,
  inviteErrorMessage,
  isCompleteInviteCode,
} from './inviteCode';
import { ownerOnboardingStyles as o } from './ownerOnboardingStyles';

// 14-0-2 초대 코드 입력 / 14-0-3 코드 오류
export default function OwnerInviteScreen({
  navigation,
  route,
}: RootStackScreenProps<'OwnerInvite'>) {
  const [digits, setDigits] = useState(() =>
    inviteCodeFrom(
      route.params?.code ?? useOwnerInviteStore.getState().takePendingCode(),
    ),
  );
  const [error, setError] = useState<string | null>(null);
  const [remaining, setRemaining] = useState<number | null>(null);
  const [invalid, setInvalid] = useState(false);
  const [focused, setFocused] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const inputs = useRef<Array<React.ComponentRef<typeof TextInput> | null>>([]);
  const complete = isCompleteInviteCode(digits);

  // 딥링크로 이 화면이 다시 열리면 새 코드로 바꿉니다.
  const linkedCode = route.params?.code;
  useEffect(() => {
    if (linkedCode) {
      setDigits(inviteCodeFrom(linkedCode));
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

  const change = (index: number, text: string) => {
    const result = applyInviteCodeInput(digits, index, text);
    setDigits(result.digits);
    setError(null);
    setInvalid(false);
    if (result.focusIndex !== index || text.length > 0) {
      inputs.current[result.focusIndex]?.focus();
    }
  };
  const backspace = (index: number) => {
    if (digits[index] === '' && index > 0) {
      const next = [...digits];
      next[index - 1] = '';
      setDigits(next);
      inputs.current[index - 1]?.focus();
    }
  };
  const submit = async () => {
    if (!complete || busy) return;
    const code = digits.join('');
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

  const missing = digits.filter(digit => !digit).length;
  const clear = () => {
    setDigits(emptyInviteCode());
    setError(null);
    setInvalid(false);
    inputs.current[0]?.focus();
  };
  return (
    // 키보드가 열려도 아래 확인 버튼이 가려지지 않게 화면을 키보드 위까지 줄입니다.
    <KeyboardAvoidingView style={styles.keyboard} behavior="padding">
      <Screen navigation={navigation} title="초대 코드 입력" headerTone="dark" contentStyle={styles.content}
        footer={<View style={styles.footer}>
          <Pressable accessibilityRole="button" testID="owner-invite-inquiry"
            onPress={() => navigation.navigate('OwnerVerification')}
            style={styles.linkRow}>
            <MessageCircle size={18} color={tokens.ink} />
            <Text style={[styles.linkLabel, styles.flex]}>코드가 없나요? 점주 인증 신청하기</Text>
            <ChevronRight size={18} color={tokens.muted} />
          </Pressable>
          <Button testID="owner-invite-submit"
            label={invalid ? '다시 입력하기' : complete ? '확인' : missing + '자리 더 입력해 주세요'}
            disabled={!complete}
            loading={busy} onPress={invalid ? clear : submit}
            style={[o.darkButton, !complete && styles.lockedButton]}
            textStyle={!complete && styles.lockedLabel}
          />
        </View>}
      >
        <View style={styles.titleBlock}>
          <Text style={styles.title}>초대 코드를 입력해 주세요</Text>
        </View>
        <View style={styles.code}>
          {digits.map((digit, index) => (
            <TextInput
              key={index}
              ref={input => {
                inputs.current[index] = input;
              }}
              testID={`owner-invite-digit-${index}`}
              accessibilityLabel={`초대 코드 ${index + 1}번째 자리`}
              value={digit}
              onChangeText={text => change(index, text)}
              onFocus={() => setFocused(index)}
              onBlur={() => setFocused(current => current === index ? null : current)}
              onKeyPress={event => {
                if (event.nativeEvent.key === 'Backspace') backspace(index);
              }}
              autoCapitalize="characters"
              autoCorrect={false}
              autoComplete="off"
              maxLength={INVITE_CODE_LENGTH}
              selectTextOnFocus
              textAlign="center"
              cursorColor={tokens.ink}
              style={[styles.digit, focused === index && styles.focusedDigit, invalid && styles.errorDigit]}
            />
          ))}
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
      </Screen>
    </KeyboardAvoidingView>
  );
}

// 14-0-2 · 14-0-3 치수: 제목 P800 22, 코드 칸 64 높이·모서리 14, 링크 줄 52 높이, 링크와 버튼 사이 26.
const styles = StyleSheet.create({
  keyboard: { flex: 1, backgroundColor: tokens.ink },
  content: { paddingTop: 24, gap: 12 },
  titleBlock: { marginBottom: 16 },
  title: { fontFamily: tokens.fontExtrabold, fontSize: 22, lineHeight: 29, letterSpacing: -0.55, color: tokens.ink },
  footer: { paddingHorizontal: 20, paddingTop: 12, paddingBottom: 16, gap: 26, backgroundColor: tokens.sand },
  linkRow: {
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
  digit: {
    flex: 1,
    height: 64,
    borderRadius: 14,
    borderWidth: 1.5,
    borderColor: tokens.border,
    backgroundColor: tokens.white,
    fontFamily: tokens.fontNumbersStrong,
    fontSize: 34,
    color: tokens.text,
    padding: 0,
  },
  focusedDigit: { borderWidth: 2.5, borderColor: tokens.ink },
  errorDigit: { borderWidth: 2, borderColor: tokens.sale, color: tokens.sale, backgroundColor: tokens.errorTint },
});
