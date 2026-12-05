import React, { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { ArrowRight } from 'lucide-react-native';
import { Button, Screen, tokens } from '../../../app/ui';
import type { RootStackScreenProps } from '../../../navigation/types';
import { useMenuBoardStore } from '../../../store/menuBoardStore';
import { ownerOnboardingStyles as o } from '../invite/ownerOnboardingStyles';
import { CenterTitle, MenuBoardIllustration, OwnerStoreCard, RecognizedMenuIllustration } from './MenuBoardParts';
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
  useNoBackUntilReset(navigation);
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
      const store = useMenuBoardStore.getState();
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
    const store = useMenuBoardStore.getState();
    store.start('register', cafe);
    store.setScanItems([]);
    navigation.navigate('MenuBoardReview');
  };
  return (
    <Screen navigation={navigation} header={false} headerTone="dark" contentStyle={o.content}
      footer={<View style={styles.footer}>
        <Button testID="menu-onboarding-camera" label="촬영하기" disabled={busy} onPress={() => pick(true)} style={o.darkButton} />
        <View style={styles.buttons}>
          <Button testID="menu-onboarding-album" label="앨범에서 고르기" variant="outline"
            disabled={busy} onPress={() => pick(false)} style={[o.whiteButton, styles.flex]} textStyle={o.darkLabel} />
          <Button testID="menu-onboarding-manual" label="직접 입력" variant="outline"
            disabled={busy} onPress={manual} style={[o.whiteButton, styles.flex]} textStyle={o.darkLabel} />
        </View>
      </View>}
    >
      <CenterTitle title="점주 센터 시작하기" />
      <View style={styles.titleBlock}>
        <Text style={o.pageTitle}>메뉴판을 찍어{'\n'}메뉴를 등록해 주세요</Text>
        <Text style={o.pageSubtitle}>
          처음 한 번만 하면 돼요. 등록한 메뉴는 지도와 가격 비교에 바로 보여요.
        </Text>
      </View>
      <View style={styles.illust}>
        <MenuBoardIllustration compact />
        <ArrowRight size={24} color={tokens.ink} />
        <RecognizedMenuIllustration />
      </View>
      <View style={[o.card, styles.steps]}>
        {STEPS.map((step, index) => (
          <View key={step} style={styles.step}>
            <View style={styles.stepNumber}>
              <Text style={styles.stepNumberText}>{index + 1}</Text>
            </View>
            <Text style={styles.stepTitle}>{step}</Text>
          </View>
        ))}
      </View>
      <OwnerStoreCard cafe={cafe} badge="승인 완료" description="점주 인증이 끝났어요 · 등록된 메뉴 0개" />
      {error && (
        <Text accessibilityRole="alert" style={o.error}>
          {error}
        </Text>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  titleBlock: { gap: 4 },
  flex: { flex: 1 },
  illust: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 236,
    gap: tokens.space.sm,
    padding: tokens.space.card,
    borderRadius: tokens.radius.control,
    backgroundColor: tokens.surfaceTint,
  },
  steps: { flexDirection: 'row', justifyContent: 'space-between', gap: tokens.space.xs, padding: tokens.space.sm },
  step: { flexDirection: 'row', alignItems: 'center', gap: tokens.space.xs },
  stepNumber: {
    width: 22,
    height: 22,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: tokens.ink,
  },
  stepNumberText: {
    fontFamily: tokens.font,
    fontSize: 13,
    fontWeight: '700',
    color: tokens.white,
  },
  stepTitle: { fontFamily: tokens.fontSemibold, fontSize: 13, color: tokens.ink },
  footer: { gap: tokens.space.sm, paddingHorizontal: tokens.space.page, paddingVertical: tokens.space.md, backgroundColor: tokens.sand },
  buttons: { flexDirection: 'row', gap: 8 },
});
