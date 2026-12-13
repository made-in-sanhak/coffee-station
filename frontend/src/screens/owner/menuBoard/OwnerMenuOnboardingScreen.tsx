import React, { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { ArrowRight, Camera, Images, Pencil } from 'lucide-react-native';
import { Screen, tokens } from '../../../app/ui';
import type { RootStackScreenProps } from '../../../navigation/types';
import { useOwnerBoardStore, useOwnerDemo } from '../ownerDemoScope';
import {
  ActionButton,
  CenterTitle,
  IllustrationBackdrop,
  MenuBoardIllustration,
  OwnerStoreCard,
  RecognizedMenuIllustration,
  menuBoardText as mb,
} from './MenuBoardParts';
import { pickMenuBoardImage } from './pickMenuBoardImage';
import { useNoBackUntilReset } from './useNoBackUntilReset';

const STEPS = [
  '메뉴판 촬영', '결과 확인', '등록 완료',
];

// 14-1 점주 첫 로그인 · 메뉴판 등록 안내. 등록된 메뉴가 0개면 반드시 이 흐름을 거칩니다. (뒤로 가기 없음)
export default function OwnerMenuOnboardingScreen({
  navigation,
  route,
}: RootStackScreenProps<'OwnerMenuOnboarding'>) {
  const board = useOwnerBoardStore();
  const demo = useOwnerDemo();
  useNoBackUntilReset(navigation, !demo);
  const { cafe } = route.params;
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const pick = async (camera: boolean) => {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      const image = await pickMenuBoardImage(camera);
      if (!image) return;
      const store = board.getState();
      store.start('register', cafe);
      store.addImage(image);
      navigation.navigate('MenuBoardCapture', { mode: 'register', cafe });
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : '사진을 가져오지 못했어요.');
    } finally {
      setBusy(false);
    }
  };
  const manual = () => {
    const store = board.getState();
    store.start('register', cafe);
    store.setScanItems([]);
    navigation.navigate('MenuBoardReview');
  };
  return (
    <Screen navigation={navigation} header={false} headerTone="dark" contentStyle={styles.content}
      footer={<View style={mb.footer}>
        {demo && <ActionButton label="예시 메뉴판 사용" tone="green" onPress={() => {
          board.getState().start('register', cafe);
          navigation.navigate('MenuBoardCapture', { mode: 'register', cafe });
        }} />}
        <ActionButton testID="menu-onboarding-camera" label="촬영하기" disabled={busy}
          icon={Camera} onPress={() => pick(true)} />
        <View style={styles.buttons}>
          <ActionButton testID="menu-onboarding-album" label="앨범에서 고르기" tone="white" size="medium" disabled={busy}
            icon={Images} onPress={() => pick(false)} style={styles.flex} />
          <ActionButton testID="menu-onboarding-manual" label="직접 입력" tone="white" size="medium" disabled={busy}
            icon={Pencil} onPress={manual} style={styles.flex} />
        </View>
      </View>}
    >
      <CenterTitle title="점주 센터 시작하기" />
      <View style={styles.titleBlock}>
        <Text style={mb.pageTitle}>메뉴판을 찍어{'\n'}메뉴를 등록해 주세요</Text>
        <Text style={mb.pageSubtitle}>
          처음 한 번만 하면 돼요. 등록한 메뉴는 지도와 가격 비교에 바로 보여요.
        </Text>
      </View>
      <View style={styles.illust}>
        <IllustrationBackdrop />
        <MenuBoardIllustration width={168} rows={6} style={styles.illustBoard} />
        <RecognizedMenuIllustration style={styles.illustResult} />
        <View style={styles.illustArrow}>
          <ArrowRight size={20} color={tokens.deal} />
        </View>
      </View>
      <View style={styles.steps}>
        {STEPS.map((step, index) => (
          <View key={step} style={styles.step}>
            <View style={[styles.stepNumber, index === 0 && styles.stepNumberActive]}>
              <Text style={[styles.stepNumberText, index === 0 && styles.stepNumberTextActive]}>{index + 1}</Text>
            </View>
            <Text style={[styles.stepTitle, index === 0 && styles.stepTitleActive]}>{step}</Text>
          </View>
        ))}
      </View>
      <OwnerStoreCard cafe={cafe} badge="승인 완료" description="점주 인증이 끝났어요 · 등록된 메뉴 0개" />
      {error && (
        <Text accessibilityRole="alert" style={mb.error}>
          {error}
        </Text>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: { flexGrow: 1, gap: tokens.space.card, paddingBottom: tokens.space.wide },
  titleBlock: { gap: tokens.space.sm, marginTop: tokens.space.sm },
  flex: { flex: 1 },
  buttons: { flexDirection: 'row', gap: tokens.space.compact },
  illust: {
    height: 236,
    marginTop: tokens.space.xs,
    overflow: 'hidden',
    borderRadius: 24,
  },
  illustBoard: { position: 'absolute', left: 18, top: 22 },
  illustResult: { position: 'absolute', left: 192, top: 44 },
  illustArrow: {
    position: 'absolute',
    left: 183,
    top: 100,
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: tokens.ink,
  },
  steps: { flexDirection: 'row', gap: 6 },
  step: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 6 },
  stepNumber: {
    width: 22,
    height: 22,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: tokens.line,
  },
  stepNumberActive: { backgroundColor: tokens.ink },
  stepNumberText: {
    fontFamily: tokens.fontNumbers,
    fontSize: 14,
    lineHeight: 14,
    color: tokens.textSecondary,
    includeFontPadding: false,
  },
  stepNumberTextActive: { color: tokens.white },
  stepTitle: {
    fontFamily: tokens.font,
    fontSize: 13,
    lineHeight: 18.85,
    fontWeight: '700',
    letterSpacing: -0.18,
    color: tokens.muted,
  },
  stepTitleActive: { color: tokens.ink },
});
