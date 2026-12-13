import React, { useEffect, useState } from 'react';
import {
  Alert,
  Keyboard,
  KeyboardAvoidingView,
  Pressable,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Camera, ChartColumn, MessageCircle, Pencil, Store } from 'lucide-react-native';
import { Button, tokens } from '../../../app/ui';
import type { RootStackScreenProps } from '../../../navigation/types';
import { useOwnerInviteStore } from '../../../store/ownerInviteStore';
import { env } from '../../../utils/env';
import {
  DEVELOPMENT_OWNER_CODE,
  canUseDevelopmentOwner,
  loginDevelopmentOwner,
  usesMockDevelopmentOwner,
} from '../../../api/endpoints/developmentOwner';
import { useAuthStore } from '../../../store/authStore';
import { INVITE_CODE_LENGTH, sanitizeInviteCode } from './inviteCode';

const OWNER_PREVIEW_CODE = 'DEVOWN';

const STEPS = [
  { title: '초대 코드 6자리', note: '팀에서 받은 코드' },
  { title: '카카오로 로그인', note: '점주 계정 확인' },
  { title: '매장 확인', note: '맞으면 바로 연결' },
];
const FEATURES = [
  { title: '메뉴판 등록', note: '메뉴판 사진 한 장으로 메뉴와 가격이 정리돼요', Icon: Camera },
  { title: '가격 관리', note: '바뀐 가격을 손님 지도와 비교에 바로 보여 줘요', Icon: Pencil },
  { title: '방문 통계', note: '매장 페이지 조회와 길찾기 수를 세어 줘요', Icon: ChartColumn },
];

// 14-0-1 점주 로그인(리디자인 v2): 01 로그인과 같은 틀에 점주용 검은 바탕.
export default function OwnerLoginScreen({
  navigation,
}: RootStackScreenProps<'OwnerLogin'>) {
  const pendingCode = useOwnerInviteStore(state => state.pendingCode);
  const [inviteCode, setInviteCode] = useState(pendingCode ?? '');
  useEffect(() => {
    if (pendingCode) setInviteCode(pendingCode);
  }, [pendingCode]);
  // 모의 모드에서는 서버 없이 바로 시작할 수 있게 코드를 미리 채웁니다.
  const [developerCode, setDeveloperCode] = useState(() =>
    usesMockDevelopmentOwner() ? DEVELOPMENT_OWNER_CODE : '');
  const [busy, setBusy] = useState(false);
  const developmentLogin = async () => {
    if (busy || developerCode.length !== 6) return;
    setBusy(true);
    try {
      const code = developerCode.trim().toUpperCase();
      const session = await loginDevelopmentOwner(code);
      useAuthStore.getState().setSession(session, usesMockDevelopmentOwner()
        ? { name: 'Owner', params: undefined }
        : { name: 'OwnerInvite', params: { code } });
    } catch (error) {
      Alert.alert('개발용 점주 로그인', error instanceof Error ? error.message : '로그인하지 못했습니다.');
    } finally { setBusy(false); }
  };
  const startKakao = () => {
    if (inviteCode && inviteCode.length !== INVITE_CODE_LENGTH) {
      Alert.alert('초대 코드 확인', '영문과 숫자로 된 초대 코드 6자리를 입력해 주세요.');
      return;
    }
    if (env.useMockApi && !env.kakaoRestApiKey) {
      Alert.alert('카카오 로그인 연결 오류', '카카오 로그인을 시작할 수 없습니다.');
      return;
    }
    useOwnerInviteStore.getState().takePendingCode();
    navigation.navigate('KakaoLogin', {
      returnTo: {
        name: 'OwnerInvite',
        params: inviteCode ? { code: inviteCode } : undefined,
      },
    });
  };
  const confirmInviteCode = () => {
    if (inviteCode === OWNER_PREVIEW_CODE) {
      Keyboard.dismiss();
      navigation.navigate('OwnerPreview');
      return;
    }
    startKakao();
  };
  return (
    // 코드 입력 중에도 아래 버튼이 가려지지 않게 화면을 줄입니다.
    <KeyboardAvoidingView style={styles.keyboard} behavior="padding">
      <SafeAreaView style={styles.container}>
        <StatusBar barStyle="light-content" />
        <ScrollView contentContainerStyle={styles.main} showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled">
          <View style={styles.brand}>
            <View style={styles.logo}>
              <Store size={22} color={tokens.ink} strokeWidth={2.5} />
            </View>
            <Text style={styles.brandName}>커피 주유소</Text>
            <View style={styles.badge}>
              <Text style={styles.badgeText}>점주 센터</Text>
            </View>
          </View>
          <Text style={styles.headline}>메뉴판 한 장으로{'\n'}우리 매장 가격을 관리해요</Text>
          <Text style={styles.subtitle}>
            초대 코드를 입력하고 카카오로 로그인하면{'\n'}커피 주유소 팀이 확인한 매장에 연결돼요.
          </Text>
          <View style={styles.board}>
            <Text style={styles.boardTitle}>점주 연결은 이렇게 해요</Text>
            {STEPS.map((step, index) => (
              <View key={step.title} style={styles.step}>
                <View style={styles.stepNumber}>
                  <Text style={styles.stepNumberText}>{index + 1}</Text>
                </View>
                <Text style={styles.stepTitle}>{step.title}</Text>
                <Text style={styles.stepNote}>{step.note}</Text>
              </View>
            ))}
          </View>
          <View style={styles.features}>
            {FEATURES.map(({ title, note, Icon }) => (
              <View key={title} style={styles.feature}>
                <View style={styles.featureIcon}>
                  <Icon size={20} color={tokens.deal} strokeWidth={2.5} />
                </View>
                <View style={styles.grow}>
                  <Text style={styles.featureTitle}>{title}</Text>
                  <Text style={styles.featureNote}>{note}</Text>
                </View>
              </View>
            ))}
          </View>
        </ScrollView>
        <View style={styles.footer}>
          {/* 로컬 개발 전용: 기능 목록을 가리지 않게 한 줄로 줄여 카카오 버튼 위에 둡니다. */}
          {canUseDevelopmentOwner() && <View style={styles.codeRow}>
            <TextInput testID="owner-dev-code" accessibilityLabel="개발용 점주 코드"
              accessibilityHint="사진 인증 없이 테스트 매장에 연결해요"
              value={developerCode} onChangeText={value => setDeveloperCode(value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6))}
              autoCapitalize="characters" autoCorrect={false} maxLength={6} secureTextEntry
              placeholder="개발용 6자리 코드" placeholderTextColor={tokens.onDarkFaint} style={[styles.codeInput, styles.grow]} />
            <Button testID="owner-dev-login" label="개발용 점주로 시작" variant="soft" disabled={developerCode.length !== 6}
              loading={busy} onPress={developmentLogin} style={styles.devButton} textStyle={styles.devButtonLabel} />
          </View>}
          <View style={styles.codeRow}>
            <TextInput
              testID="owner-invite-code"
              accessibilityLabel="점주 초대 코드"
              accessibilityHint="이미 연결된 점주는 비워 두고 로그인할 수 있어요"
              value={inviteCode}
              onChangeText={value => setInviteCode(sanitizeInviteCode(value).slice(0, INVITE_CODE_LENGTH))}
              autoCapitalize="characters"
              autoCorrect={false}
              placeholder="점주 초대 코드 6자리"
              placeholderTextColor={tokens.onDarkFaint}
              style={[styles.codeInput, styles.grow]}
            />
            <Button
              testID="owner-invite-confirm"
              label="확인"
              variant="soft"
              disabled={inviteCode.length !== INVITE_CODE_LENGTH || busy}
              onPress={confirmInviteCode}
              style={styles.devButton}
              textStyle={styles.devButtonLabel}
            />
          </View>
          <Pressable
            testID="owner-login-kakao"
            accessibilityRole="button"
            accessibilityLabel="카카오로 시작하기"
            onPress={startKakao}
            style={({ pressed }) => [styles.kakao, pressed && styles.pressed]}
          >
            <MessageCircle size={22} color={tokens.kakaoInk} />
            <Text style={styles.kakaoLabel}>카카오로 시작하기</Text>
          </Pressable>
          <View style={styles.links}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="사용자로 로그인"
              testID="owner-login-user"
              hitSlop={8}
              onPress={() =>
                navigation.canGoBack() ? navigation.goBack() : navigation.replace('Login')
              }
            >
              <Text style={styles.userLogin}>
                일반 사용자이신가요?{'  '}
                <Text style={styles.userLoginLink}>사용자로 로그인</Text>
              </Text>
            </Pressable>
            <Text style={styles.notice}>
              점주 계정은 커피 주유소 팀이 확인한 매장에만 연결돼요
            </Text>
          </View>
        </View>
      </SafeAreaView>
    </KeyboardAvoidingView>
  );
}

const text = { fontFamily: tokens.font, letterSpacing: -0.18 };
// 14-0-1 치수: 위 여백 24, 판 위 18·아래 12, 기능 목록은 판 아래 23에서 16 간격.
const styles = StyleSheet.create({
  keyboard: { flex: 1, backgroundColor: tokens.ink },
  container: { flex: 1, backgroundColor: tokens.ink },
  main: { paddingHorizontal: 24, paddingTop: 24, paddingBottom: 16 },
  grow: { flex: 1 },
  brand: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  logo: {
    width: 44,
    height: 44,
    borderRadius: 14,
    backgroundColor: tokens.deal,
    alignItems: 'center',
    justifyContent: 'center',
  },
  brandName: { fontFamily: tokens.fontExtrabold, fontSize: 20, lineHeight: 29, color: tokens.white, letterSpacing: -0.6 },
  badge: {
    minWidth: 66,
    alignItems: 'center',
    borderRadius: 6,
    paddingHorizontal: 9,
    paddingVertical: 3.5,
    backgroundColor: tokens.v2.whiteAlpha,
  },
  badgeText: { fontFamily: tokens.font, fontSize: 12, lineHeight: 17, fontWeight: '700', letterSpacing: -0.12, color: tokens.deal },
  headline: {
    fontFamily: tokens.fontExtrabold,
    marginTop: 28,
    fontSize: 32,
    lineHeight: 41,
    color: tokens.white,
    letterSpacing: -0.96,
  },
  subtitle: { ...text, marginTop: 9, fontSize: 15, lineHeight: 21.75, color: tokens.onDarkBody },
  board: {
    marginTop: 28,
    paddingHorizontal: 18,
    paddingTop: 18,
    paddingBottom: 12,
    gap: 10,
    borderRadius: 22,
    borderWidth: 1,
    borderColor: tokens.onDarkLine,
    backgroundColor: tokens.onDarkPanel,
  },
  boardTitle: { ...text, fontFamily: tokens.fontSemibold, fontSize: 13, lineHeight: 19, color: tokens.onDarkMuted, marginBottom: 1 },
  step: { minHeight: 26, flexDirection: 'row', alignItems: 'center', gap: 12 },
  stepNumber: {
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: tokens.deal,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepNumberText: { fontFamily: tokens.fontExtrabold, fontSize: 13, lineHeight: 19, color: tokens.ink },
  stepTitle: { ...text, flex: 1, fontSize: 15, lineHeight: 22, fontWeight: '700', color: tokens.white },
  stepNote: { ...text, fontSize: 12, lineHeight: 17, color: tokens.onDarkHint, textAlign: 'right' },
  features: { marginTop: 23, gap: 16 },
  feature: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  featureIcon: {
    width: 36,
    height: 36,
    borderRadius: 11,
    backgroundColor: tokens.onDarkFill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  featureTitle: { ...text, fontSize: 15, lineHeight: 22, fontWeight: '700', color: tokens.white },
  featureNote: { ...text, fontSize: 13, lineHeight: 19, color: tokens.onDarkMuted },
  footer: { gap: 14, paddingHorizontal: 20, paddingTop: 12, paddingBottom: 12 },
  codeRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  codeInput: {
    height: 48,
    fontFamily: tokens.font,
    fontSize: 15,
    borderWidth: 1,
    borderColor: tokens.onDarkLine,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 0,
    color: tokens.white,
  },
  devButton: { minHeight: 48, paddingHorizontal: 16, paddingVertical: 0, borderRadius: 12 },
  devButtonLabel: { fontSize: 15 },
  kakao: {
    minHeight: tokens.size.action,
    flexDirection: 'row',
    gap: 8,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: tokens.radius.control,
    backgroundColor: tokens.kakao,
  },
  kakaoLabel: { fontFamily: tokens.font, fontWeight: '700', fontSize: 17, letterSpacing: -0.34, color: tokens.kakaoInk },
  pressed: { opacity: 0.8 },
  links: { alignItems: 'center', gap: 8 },
  userLogin: { ...text, fontSize: 14, lineHeight: 20, color: tokens.onDarkStrong },
  userLoginLink: { fontWeight: '700', color: tokens.white, textDecorationLine: 'underline' },
  notice: { ...text, fontSize: 11, lineHeight: 16, color: tokens.onDarkFaint, textAlign: 'center' },
});
