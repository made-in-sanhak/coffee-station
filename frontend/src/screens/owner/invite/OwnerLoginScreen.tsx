import React, { useState } from 'react';
import {
  Alert,
  Pressable,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Camera, ChartColumn, Pencil, Store } from 'lucide-react-native';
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

const STEPS = [
  { title: '카카오로 로그인', note: '지금 이 화면' },
  { title: '초대 코드 6자리', note: '팀에서 받은 코드' },
  { title: '매장 확인', note: '맞으면 바로 연결' },
];
const FEATURES = [
  { title: '메뉴판 등록', note: '메뉴판 사진 한 장으로 메뉴와 가격이 정리돼요', Icon: Camera },
  { title: '가격 관리', note: '바뀐 가격을 손님 지도와 비교에 바로 보여 줘요', Icon: Pencil },
  { title: '방문 통계', note: '매장 페이지 조회와 길찾기 수를 세어 줘요', Icon: ChartColumn },
];

// 14-0-1 점주 로그인(리디자인 v2): 01 로그인과 같은 틀에 점주용 검은 바탕.
// 카카오로 로그인한 뒤 초대 코드 화면으로 이어집니다.
export default function OwnerLoginScreen({
  navigation,
}: RootStackScreenProps<'OwnerLogin'>) {
  const pendingCode = useOwnerInviteStore(state => state.pendingCode);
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
    if (!env.kakaoRestApiKey) {
      Alert.alert('카카오 로그인 연결 오류', '카카오 로그인을 시작할 수 없습니다.');
      return;
    }
    navigation.navigate('KakaoLogin', {
      returnTo: {
        name: 'OwnerInvite',
        params: pendingCode ? { code: pendingCode } : undefined,
      },
    });
  };
  return (
    <SafeAreaView style={styles.container}>
      <StatusBar barStyle="light-content" />
      <ScrollView contentContainerStyle={styles.main} showsVerticalScrollIndicator={false}>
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
          카카오로 로그인하고 초대 코드를 넣으면{'\n'}커피 주유소 팀이 확인한 매장에 연결돼요.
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
        {canUseDevelopmentOwner() && <View style={styles.fullWidth}>
          <Text style={styles.notice}>개발용 점주 코드 · 사진 인증 없이 테스트 매장 연결</Text>
          <TextInput testID="owner-dev-code" accessibilityLabel="개발용 점주 코드"
            value={developerCode} onChangeText={value => setDeveloperCode(value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6))}
            autoCapitalize="characters" autoCorrect={false} maxLength={6} secureTextEntry
            placeholder="개발용 6자리 코드" placeholderTextColor={tokens.onDarkFaint} style={styles.devInput} />
          <Button testID="owner-dev-login" label="개발용 점주로 시작" variant="soft" disabled={developerCode.length !== 6}
            loading={busy} onPress={developmentLogin} />
        </View>}
        <Button
          testID="owner-login-kakao"
          label="카카오로 시작하기"
          variant="kakao"
          onPress={startKakao}
          style={styles.kakao}
        />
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
    </SafeAreaView>
  );
}

const font = { fontFamily: tokens.font };
const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: tokens.ink },
  main: { paddingHorizontal: 24, paddingTop: 26, paddingBottom: 16 },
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
  brandName: { ...font, fontSize: 20, fontWeight: '800', color: tokens.white, letterSpacing: -0.6 },
  badge: {
    borderRadius: 6,
    paddingHorizontal: 8,
    paddingVertical: 3,
    backgroundColor: tokens.onDarkLine,
  },
  badgeText: { ...font, fontSize: 12, fontWeight: '700', color: tokens.deal },
  headline: {
    ...font,
    marginTop: 28,
    fontSize: 30,
    lineHeight: 40,
    fontWeight: '800',
    color: tokens.white,
    letterSpacing: -0.9,
  },
  subtitle: { ...font, marginTop: 14, fontSize: 15, lineHeight: 22, color: tokens.onDarkMuted },
  board: {
    marginTop: 24,
    padding: 18,
    gap: 10,
    borderRadius: 22,
    borderWidth: 1,
    borderColor: tokens.onDarkLine,
    backgroundColor: tokens.onDarkFill,
  },
  boardTitle: { ...font, fontSize: 13, fontWeight: '600', color: tokens.onDarkMuted, marginBottom: 2 },
  step: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  stepNumber: {
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: tokens.deal,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepNumberText: { ...font, fontSize: 13, fontWeight: '800', color: tokens.ink },
  stepTitle: { ...font, flex: 1, fontSize: 15, fontWeight: '700', color: tokens.white },
  stepNote: { ...font, fontSize: 12, color: tokens.onDarkFaint },
  features: { marginTop: 22, gap: 16 },
  feature: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  featureIcon: {
    width: 36,
    height: 36,
    borderRadius: 11,
    backgroundColor: tokens.onDarkFill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  featureTitle: { ...font, fontSize: 15, fontWeight: '700', color: tokens.white },
  featureNote: { ...font, marginTop: 2, fontSize: 13, color: tokens.onDarkMuted },
  footer: { alignItems: 'center', gap: 14, paddingHorizontal: 20, paddingTop: 12, paddingBottom: 24 },
  fullWidth: { alignSelf: 'stretch' },
  devInput: {
    ...font,
    borderWidth: 1,
    borderColor: tokens.onDarkLine,
    borderRadius: 12,
    padding: 12,
    color: tokens.white,
    marginVertical: 8,
  },
  kakao: { alignSelf: 'stretch', height: 56, borderRadius: 16 },
  userLogin: { ...font, fontSize: 14, color: tokens.onDarkMuted },
  userLoginLink: { fontWeight: '700', color: tokens.white, textDecorationLine: 'underline' },
  notice: { ...font, fontSize: 11, lineHeight: 16, color: tokens.onDarkFaint, textAlign: 'center' },
});
