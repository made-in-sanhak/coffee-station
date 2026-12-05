import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { BadgeCheck, Check, ChevronRight, RefreshCw } from 'lucide-react-native';
import Svg, { Path } from 'react-native-svg';
import { Board, Button, Screen, tokens } from '../../../app/ui';
import type { RootStackScreenProps } from '../../../navigation/types';
import { ownerOnboardingStyles as o } from '../invite/ownerOnboardingStyles';
import { CenterTitle } from './MenuBoardParts';
import { MENU_BOARD_CATEGORIES } from './menuBoardLogic';
import { useNoBackUntilReset } from './useNoBackUntilReset';

// 14-5 메뉴 등록 완료
export default function MenuRegisterDoneScreen({
  navigation,
  route,
}: RootStackScreenProps<'MenuRegisterDone'>) {
  useNoBackUntilReset(navigation);
  const { count, counts, preview } = route.params;
  const toOwner = () => navigation.reset({ index: 1, routes: [{ name: 'Map' }, { name: 'Owner' }] });
  const toMenus = () =>
    navigation.reset({ index: 2, routes: [{ name: 'Map' }, { name: 'Owner' }, { name: 'OwnerMenus' }] });
  return (
    <Screen navigation={navigation} header={false} headerTone="dark" contentStyle={o.content}
      footer={<View style={styles.footer}>
        <Button testID="menu-done-menus" label="메뉴 더 고치기" variant="outline" onPress={toMenus}
          style={[styles.flex, o.whiteButton]} textStyle={o.darkLabel} />
        <Button testID="menu-done-owner" label="점주 센터로" onPress={toOwner} style={[styles.flex, o.darkButton]} />
      </View>}
    >
      <CenterTitle title="메뉴 등록 완료" />
      <View style={styles.hero}>
        <View style={styles.check}>
          <Check size={30} color={tokens.white} strokeWidth={3} />
        </View>
        <Text style={styles.heroTitle}>메뉴 {count}개를 등록했어요</Text>
        <Text style={o.pageSubtitle}>지금부터 지도와 가격 비교에 우리 매장 메뉴가 보여요</Text>
      </View>
      <Board style={styles.board}>
        <Text style={styles.statsTitle}>분류별 등록 메뉴</Text>
        <View style={styles.stats}>
          {MENU_BOARD_CATEGORIES.map(category => (
            <View key={category.code} style={styles.stat}>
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
            <View style={styles.pin}>
              <View style={styles.pinInitial}><Text style={styles.pinInitialText}>{preview.initial}</Text></View>
              <Text style={styles.pinPrice}>{preview.price.toLocaleString('ko-KR')}</Text>
            </View>
            <View style={styles.pinTip} />
            <View style={styles.confirmed}><BadgeCheck size={16} color={tokens.green} /><Text style={o.badgeText}>점주 확인</Text></View>
          </View>
        </View>
      </View>}
      <Pressable
        accessibilityRole="button"
        testID="menu-done-tip"
        onPress={toMenus}
        style={({ pressed }) => [o.linkRow, styles.tip, pressed && o.pressed]}
      >
        <RefreshCw size={18} color={tokens.textSecondary} strokeWidth={1.8} />
        <Text style={[o.body, styles.flex]}>가격이 바뀌면 메뉴 관리에서 메뉴판으로 한 번에 갱신할 수 있어요</Text>
        <ChevronRight size={18} color={tokens.muted} />
      </Pressable>
    </Screen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  hero: { alignItems: 'flex-start', gap: tokens.space.sm, paddingTop: tokens.space.sm },
  check: {
    width: 60,
    height: 60,
    borderRadius: tokens.radius.tile,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: tokens.green,
    marginBottom: 8,
  },
  heroTitle: {
    fontFamily: tokens.fontExtrabold,
    fontSize: 28,
    lineHeight: 36,
    color: tokens.text,
  },
  board: { backgroundColor: tokens.board, paddingHorizontal: tokens.space.board, paddingVertical: tokens.space.card, gap: tokens.space.sm },
  statsTitle: { fontFamily: tokens.fontSemibold, fontSize: 13, color: tokens.onDarkMuted },
  stats: { flexDirection: 'row', gap: tokens.space.sm },
  stat: {
    flex: 1,
    gap: 2,
    paddingRight: tokens.space.sm,
    borderRightWidth: StyleSheet.hairlineWidth,
    borderRightColor: tokens.onDarkLine,
  },
  statLabel: { fontFamily: tokens.font, fontSize: 12, color: tokens.onDarkMuted },
  statValue: { fontFamily: tokens.fontNumbersStrong, fontSize: 36, lineHeight: 37, color: tokens.deal },
  mapSection: { gap: tokens.space.sm },
  mapTitle: { fontFamily: tokens.fontSemibold, fontSize: 14, color: tokens.textSecondary },
  map: { height: 120, borderRadius: tokens.radius.control, overflow: 'hidden', backgroundColor: tokens.v2.map },
  pinArea: { position: 'absolute', top: 31, left: '38%', flexDirection: 'row', gap: tokens.space.xs, alignItems: 'flex-start' },
  pin: { minHeight: 30, borderRadius: 8, paddingHorizontal: 6, gap: 5, flexDirection: 'row', alignItems: 'center', backgroundColor: tokens.ink },
  pinInitial: { width: 20, height: 20, borderRadius: 5, alignItems: 'center', justifyContent: 'center', backgroundColor: tokens.inkSoft },
  pinInitialText: { fontFamily: tokens.fontExtrabold, fontSize: 8, color: tokens.white },
  pinPrice: { fontFamily: tokens.fontNumbersStrong, fontSize: 19, color: tokens.white },
  pinTip: { position: 'absolute', width: 12, height: 12, top: 22, left: 26, backgroundColor: tokens.ink, transform: [{ rotate: '45deg' }] },
  confirmed: { flexDirection: 'row', alignItems: 'center', gap: 3, borderRadius: 9, paddingHorizontal: 7, paddingVertical: 3, backgroundColor: tokens.greenLight },
  tip: { backgroundColor: tokens.surfaceTint },
  footer: { flexDirection: 'row', gap: tokens.space.sm, paddingHorizontal: tokens.space.page, paddingVertical: tokens.space.md, backgroundColor: tokens.sand },
});
