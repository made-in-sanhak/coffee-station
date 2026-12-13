import React from 'react';
import { Alert, Pressable, ScrollView, StatusBar, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Coffee, MapPin, MessageCircle, Receipt, Sparkles } from 'lucide-react-native';
import { Board, BoardDigits, tokens } from '../../app/ui';
import type { RootStackScreenProps } from '../../navigation/types';
import { env } from '../../utils/env';

const features = [
  { Icon: MapPin, name: '가격 비교', note: '지도에서 메뉴 가격을 바로 비교해요' },
  { Icon: Receipt, name: '영수증 기록', note: '찍기만 하면 지출과 카페인이 쌓여요' },
  { Icon: Sparkles, name: 'AI 추천', note: '예산과 취향에 맞는 카페를 골라 줘요' },
];

const { space, radius } = tokens;

export default function LoginScreen({ navigation, route }: RootStackScreenProps<'Login'>) {
  function handleKakaoLogin() {
    if (env.useMockApi && !env.kakaoRestApiKey) {
      Alert.alert('카카오 로그인 연결 오류', '카카오 로그인을 시작할 수 없습니다.');
      return;
    }

    const returnTo = route.params?.returnTo;

    if (returnTo) navigation.navigate('KakaoLogin', { returnTo });
    else navigation.navigate('KakaoLogin');
  }

  return (
    <SafeAreaView style={s.container}>
      <StatusBar barStyle="light-content" />

      <ScrollView contentContainerStyle={s.main} showsVerticalScrollIndicator={false}>
        <View style={[s.row, s.brandRow]}>
          <View style={s.logo}>
            <Coffee size={22} color={tokens.ink} />
          </View>
          <Text style={s.brand}>커피 주유소</Text>
        </View>

        <Text style={s.headline}>
          {'커피도 이제\n최저가로 주유하세요'}
        </Text>

        <Text style={s.subtitle}>
          {'내 주변 카페 가격을 한눈에 비교하고,\n영수증 한 장으로 기록과 쿠폰까지 챙겨요.'}
        </Text>

        <Board style={s.priceBoard}>
          <View style={[s.row, s.between, s.boardHead]}>
            <Text style={[s.boardCaption, s.boardTitle]}>
              주변 가격 예시 · 아이스 아메리카노
            </Text>
            <Text style={s.priceTag}>최저</Text>
          </View>

          <BoardDigits value={1800} />

          <View style={[s.row, s.between]}>
            <Text style={s.boardCaption}>
              컴포즈커피 · 260m
            </Text>

            <Text style={s.boardCaption}>
              평균 <Text style={s.boardNumber}>2,720</Text>원 · 최고 <Text style={s.boardNumber}>4,700</Text>원
            </Text>
          </View>
        </Board>

        <View style={s.features}>
          {features.map(({ Icon, name, note }) => (
            <View key={name} style={s.row}>
              <View style={s.featureIcon}>
                <Icon size={20} color={tokens.deal} />
              </View>

              <View style={s.featureBody}>
                <Text style={s.featureLabel}>{name}</Text>
                <Text style={s.boardCaption}>{note}</Text>
              </View>
            </View>
          ))}
        </View>
      </ScrollView>

      <View style={s.footer}>
        <Pressable
          accessibilityRole="button"
          onPress={handleKakaoLogin}
          style={({ pressed }) => [s.kakao, pressed && s.pressed]}
        >
          <MessageCircle size={22} color={tokens.kakaoInk} />
          <Text style={s.kakaoLabel}>카카오로 시작하기</Text>
        </Pressable>

        <View style={s.footerLinks}>
          <Pressable
            testID="login-owner"
            accessibilityRole="button"
            accessibilityLabel="점주 계정으로 로그인"
            onPress={() => navigation.navigate('OwnerLogin')}
            hitSlop={8}
          >
            <Text style={s.ownerLogin}>
              점주이신가요?{' '}
              <Text style={s.ownerLink}>점주 계정으로 로그인</Text>
            </Text>
          </Pressable>

          <Text style={s.legal}>
            시작하면 서비스 이용약관, 개인정보 처리방침, 위치기반서비스 이용약관에 동의하게 돼요
          </Text>
        </View>
      </View>
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: tokens.board,
  },
  main: {
    paddingHorizontal: space.wide,
    paddingVertical: space.wide,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
  },
  between: {
    justifyContent: 'space-between',
    gap: space.xs,
  },
  brandRow: {
    gap: space.compact,
  },
  logo: {
    width: 44,
    height: 44,
    borderRadius: 14,
    backgroundColor: tokens.deal,
    alignItems: 'center',
    justifyContent: 'center',
  },
  brand: {
    fontFamily: tokens.fontExtrabold,
    color: tokens.white,
    fontSize: 20,
    letterSpacing: -0.6,
  },
  headline: {
    fontFamily: tokens.fontExtrabold,
    color: tokens.white,
    fontSize: 32,
    lineHeight: 41,
    letterSpacing: -0.96,
    marginTop: 28,
  },
  subtitle: {
    fontFamily: tokens.font,
    color: tokens.onDarkBody,
    fontSize: 15,
    lineHeight: 23,
    letterSpacing: -0.18,
    marginTop: space.compact,
  },
  priceBoard: {
    marginTop: space.wide,
    backgroundColor: tokens.boardDark,
  },
  boardHead: {
    marginBottom: 2,
  },
  boardCaption: {
    fontFamily: tokens.font,
    color: tokens.onDarkMuted,
    fontSize: 13,
    lineHeight: 19,
    letterSpacing: -0.18,
    flexShrink: 1,
  },
  boardTitle: {
    fontFamily: tokens.fontSemibold,
  },
  boardNumber: {
    fontFamily: tokens.fontNumbers,
    fontSize: 16,
    color: tokens.white,
    letterSpacing: 0,
  },
  priceTag: {
    fontFamily: tokens.font,
    fontWeight: '700',
    fontSize: 12,
    lineHeight: 16,
    letterSpacing: -0.12,
    color: tokens.deal,
    backgroundColor: tokens.board,
    paddingHorizontal: 7,
    paddingVertical: 3,
    borderRadius: 6,
    overflow: 'hidden',
  },
  features: {
    marginTop: space.wide,
    gap: space.card,
  },
  featureIcon: {
    width: 36,
    height: 36,
    borderRadius: 11,
    backgroundColor: tokens.onDarkFill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  featureBody: {
    flex: 1,
  },
  featureLabel: {
    fontFamily: tokens.font,
    fontWeight: '700',
    color: tokens.white,
    fontSize: 15,
    lineHeight: 22,
    letterSpacing: -0.18,
  },
  footer: {
    paddingHorizontal: space.page,
    paddingTop: space.md,
    paddingBottom: space.md,
    gap: 14,
  },
  footerLinks: {
    gap: space.sm,
  },
  kakao: {
    minHeight: tokens.size.action,
    flexDirection: 'row',
    gap: space.sm,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radius.control,
    backgroundColor: tokens.kakao,
  },
  kakaoLabel: {
    fontFamily: tokens.font,
    fontWeight: '700',
    fontSize: 17,
    letterSpacing: -0.34,
    color: tokens.kakaoInk,
  },
  pressed: {
    opacity: 0.8,
  },
  ownerLogin: {
    fontFamily: tokens.font,
    fontSize: 14,
    lineHeight: 20,
    letterSpacing: -0.18,
    color: tokens.onDarkStrong,
    textAlign: 'center',
  },
  ownerLink: {
    fontFamily: tokens.font,
    fontWeight: '700',
    color: tokens.white,
    textDecorationLine: 'underline',
  },
  legal: {
    fontFamily: tokens.font,
    fontSize: 11,
    lineHeight: 16,
    letterSpacing: -0.18,
    color: tokens.onDarkFaint,
    textAlign: 'center',
  },
});