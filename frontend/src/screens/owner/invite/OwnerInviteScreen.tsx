import React, { useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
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
    <Screen navigation={navigation} title="초대 코드 입력" headerTone="dark" contentStyle={styles.content}
      footer={<View style={styles.footer}>
        <Pressable accessibilityRole="button" testID="owner-invite-inquiry"
          onPress={() => navigation.navigate('OwnerVerification')}
          style={({ pressed }) => [o.linkRow, pressed && o.pressed]}>
          <MessageCircle size={18} color={tokens.ink} strokeWidth={1.8} />
          <Text style={[o.body, styles.flex]}>코드가 없나요? 점주 인증 신청하기</Text>
          <ChevronRight size={18} color={tokens.muted} />
        </Pressable>
        <Button testID="owner-invite-submit"
          label={invalid ? '다시 입력하기' : complete ? '확인' : missing + '자리 더 입력해 주세요'}
          disabled={!complete}
          loading={busy} onPress={invalid ? clear : submit} style={o.darkButton}
        />
      </View>}
    >
      <View style={styles.titleBlock}>
        <Text style={o.pageTitle}>초대 코드를 입력해 주세요</Text>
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
            style={[styles.digit, focused === index && styles.focusedDigit, invalid && styles.errorDigit]}
          />
        ))}
      </View>
      {error ? (
        <View style={o.row}>
          <CircleAlert size={18} color={tokens.sale} />
          <View style={styles.flex}>
            <Text accessibilityRole="alert" testID="owner-invite-error" style={o.error}>{error}</Text>
            {invalid && remaining != null && remaining > 0 && <Text style={styles.attempts}>{'남은 시도 ' + remaining + '회'}</Text>}
          </View>
        </View>
      ) : (
        <Text style={o.muted}>영문 대문자와 숫자 6자리</Text>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: { paddingTop: 24, gap: 12 },
  titleBlock: { marginBottom: 14 },
  footer: { paddingHorizontal: 20, paddingTop: 12, paddingBottom: 16, gap: 14, backgroundColor: tokens.sand },
  attempts: { fontFamily: tokens.font, color: tokens.muted, fontSize: 13, marginTop: 4 },
  flex: { flex: 1 },
  code: { flexDirection: 'row', gap: 8 },
  digit: {
    flex: 1,
    height: 64,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: tokens.border,
    backgroundColor: tokens.white,
    fontFamily: tokens.fontNumbersStrong,
    fontSize: 34,
    color: tokens.text,
    padding: 0,
  },
  focusedDigit: { borderWidth: 2, borderColor: tokens.ink },
  errorDigit: { borderWidth: 2, borderColor: tokens.sale, color: tokens.sale, backgroundColor: tokens.errorTint },
});
