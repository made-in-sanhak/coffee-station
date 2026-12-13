import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { BadgeCheck, Check, RefreshCw } from 'lucide-react-native';
import Svg, { Path } from 'react-native-svg';
import { Board, Screen, tokens } from '../../../app/ui';
import type { RootStackScreenProps } from '../../../navigation/types';
import { ActionButton, CenterTitle, menuBoardText as mb } from './MenuBoardParts';
import { MENU_BOARD_CATEGORIES } from './menuBoardLogic';
import { useNoBackUntilReset } from './useNoBackUntilReset';
import { useOwnerDemo } from '../ownerDemoScope';

// 14-5 메뉴 등록 완료
export default function MenuRegisterDoneScreen({
  navigation,
  route,
}: RootStackScreenProps<'MenuRegisterDone'>) {
  const demo = useOwnerDemo();
  useNoBackUntilReset(navigation, !demo);
  const { count, counts, preview } = route.params;
  const toOwner = () => navigation.reset(demo ? { index: 0, routes: [{ name: 'Owner' }] } : { index: 1, routes: [{ name: 'Map' }, { name: 'Owner' }] });
  const toMenus = () =>
    navigation.reset(demo ? { index: 1, routes: [{ name: 'Owner' }, { name: 'OwnerMenus' }] } : { index: 2, routes: [{ name: 'Map' }, { name: 'Owner' }, { name: 'OwnerMenus' }] });
  return (
    <Screen navigation={navigation} header={false} headerTone="dark" contentStyle={styles.content}
      footer={<View style={[mb.footer, styles.footer]}>
        <ActionButton testID="menu-done-menus" label="메뉴 더 고치기" tone="white" onPress={toMenus} style={styles.flex} />
        <ActionButton testID="menu-done-owner" label="점주 센터로" onPress={toOwner} style={styles.flex} />
      </View>}
    >
      <CenterTitle title="메뉴 등록 완료" />
      <View style={styles.hero}>
        <View style={styles.check}>
          <Check size={28} color={tokens.white} strokeWidth={3} />
        </View>
        <Text style={styles.heroTitle}>메뉴 {count}개를 등록했어요</Text>
        <Text style={mb.pageSubtitle}>{demo ? '등록한 메뉴는 이 기기의 시연 매장에 저장돼요' : '지금부터 지도와 가격 비교에 우리 매장 메뉴가 보여요'}</Text>
      </View>
      <Board style={styles.board}>
        <Text style={styles.statsTitle}>분류별 등록 메뉴</Text>
        <View style={styles.stats}>
          {MENU_BOARD_CATEGORIES.map((category, index) => (
            <View key={category.code} style={[styles.stat, index > 0 && styles.statDivided]}>
              <Text style={styles.statLabel}>{category.label}</Text>
              <Text accessibilityLabel={`${counts[category.code] ?? 0}개`} style={styles.statValue}>{counts[category.code] ?? 0}</Text>
            </View>
          ))}
        </View>
      </Board>
      {preview && <View style={styles.mapSection}>
        <Text style={styles.mapTitle}>손님 지도에는 이렇게 보여요</Text>
        <View style={styles.map}>
          <Svg width="100%" height="120" viewBox="0 0 350 120" preserveAspectRatio="none" accessibilityElementsHidden>
            <Path d="M0 70H350" stroke={tokens.white} strokeWidth={14} />
            <Path d="M120 0V120" stroke={tokens.white} strokeWidth={10} />
            <Path d="M260 0V120" stroke={tokens.white} strokeWidth={6} />
          </Svg>
          <View style={styles.pinArea}>
            <View style={styles.pinTip} />
            <View style={styles.pin}>
              <View style={styles.pinInitial}><Text style={styles.pinInitialText}>{preview.initial}</Text></View>
              <Text style={styles.pinPrice}>{preview.price.toLocaleString('ko-KR')}</Text>
            </View>
            <View style={styles.confirmed}>
              <BadgeCheck size={16} color={tokens.green} />
              <Text style={styles.confirmedText}>점주 확인</Text>
            </View>
          </View>
        </View>
      </View>}
      <Pressable
        accessibilityRole="button"
        testID="menu-done-tip"
        onPress={toMenus}
        style={({ pressed }) => [styles.tip, pressed && styles.pressed]}
      >
        <RefreshCw size={18} color={tokens.textSecondary} strokeWidth={1.8} style={styles.tipIcon} />
        <Text style={styles.tipText}>가격이 바뀌면 메뉴 관리에서 메뉴판으로 한 번에 갱신할 수 있어요</Text>
      </Pressable>
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: { flexGrow: 1, gap: tokens.space.md, paddingBottom: tokens.space.wide },
  flex: { flex: 1 },
  pressed: { opacity: 0.75 },
  footer: { flexDirection: 'row', gap: tokens.space.compact },
  hero: { alignItems: 'flex-start', marginTop: tokens.space.md },
  check: {
    width: 60,
    height: 60,
    borderRadius: 30,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: tokens.green,
    marginBottom: 15,
  },
  heroTitle: {
    marginBottom: tokens.space.sm,
    fontFamily: tokens.fontExtrabold,
    fontSize: 28,
    lineHeight: 35.84,
    letterSpacing: -0.84,
    color: tokens.ink,
  },
  board: {
    marginTop: tokens.space.sm,
    borderRadius: tokens.radius.board,
    paddingHorizontal: tokens.space.board,
    paddingTop: 15,
    paddingBottom: tokens.space.card,
    gap: 10,
  },
  statsTitle: { fontFamily: tokens.fontSemibold, fontSize: 13, lineHeight: 18.85, letterSpacing: -0.18, color: tokens.onDarkMuted },
  stats: { flexDirection: 'row' },
  stat: { flex: 1, gap: 4 },
  statDivided: { paddingLeft: tokens.space.md, borderLeftWidth: 1, borderLeftColor: tokens.onDarkLine },
  statLabel: { fontFamily: tokens.font, fontSize: 12, lineHeight: 17.4, letterSpacing: -0.18, color: tokens.onDarkMuted },
  statValue: { fontFamily: tokens.fontNumbersStrong, fontSize: 36, lineHeight: 36, letterSpacing: 0.36, color: tokens.deal },
  mapSection: { gap: tokens.space.sm, marginTop: tokens.space.sm },
  mapTitle: { fontFamily: tokens.font, fontSize: 14, lineHeight: 20.3, fontWeight: '700', letterSpacing: -0.18, color: tokens.textSecondary },
  map: { height: 120, borderRadius: tokens.radius.card, overflow: 'hidden', backgroundColor: tokens.v2.map },
  pinArea: { position: 'absolute', top: 28, left: 0, right: 0, alignItems: 'center' },
  pin: {
    height: 30,
    marginTop: 3,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 6,
    borderRadius: 12,
    backgroundColor: tokens.ink,
  },
  pinInitial: { width: 20, height: 20, borderRadius: 6, alignItems: 'center', justifyContent: 'center', backgroundColor: tokens.inkSoft },
  pinInitialText: { fontFamily: tokens.fontExtrabold, fontSize: 8, lineHeight: 11.6, color: tokens.white },
  pinPrice: { fontFamily: tokens.fontNumbersStrong, fontSize: 19, lineHeight: 19, color: tokens.white },
  // 12×12 마름모가 말풍선 아래로 반쯤 나옵니다 (중심이 지도 위에서 60).
  pinTip: {
    position: 'absolute',
    top: 26,
    left: '50%',
    marginLeft: -6,
    width: 12,
    height: 12,
    borderBottomRightRadius: 3,
    backgroundColor: tokens.ink,
    transform: [{ rotate: '45deg' }],
  },
  confirmed: {
    position: 'absolute',
    top: 0,
    left: '50%',
    marginLeft: 37,
    height: 22,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    paddingHorizontal: 7,
    borderRadius: 6,
    backgroundColor: tokens.greenLight,
  },
  confirmedText: { fontFamily: tokens.font, fontSize: 12, lineHeight: 17.4, fontWeight: '700', letterSpacing: -0.12, color: tokens.green },
  tip: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: tokens.space.compact,
    paddingHorizontal: tokens.space.card,
    paddingVertical: 14,
    borderRadius: 16,
    backgroundColor: tokens.surfaceTint,
  },
  tipIcon: { marginTop: 1.5 },
  tipText: { flex: 1, fontFamily: tokens.font, fontSize: 14, lineHeight: 21, letterSpacing: -0.18, color: tokens.textSecondary },
});
