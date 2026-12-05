import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { tokens } from '../../../app/ui';
import type { OwnerInviteCafe } from '../../../types/owner';
import { Asset } from '../ownerUi';
import { ownerOnboardingStyles as o } from '../invite/ownerOnboardingStyles';

// Figma Illust/MenuBoard: 촬영 안내·인식 중 화면의 메뉴판 그림 (사진 대신 보여 주는 일러스트라 색을 그대로 씁니다)
const SAMPLE = [
  ['아메리카노', '2,000'],
  ['카페라떼', '2,900'],
  ['바닐라라떼', '3,400'],
  ['콜드브루', '3,500'],
  ['디카페인 아메리카노', '2,500'],
  ['자몽에이드', '3,800'],
  ['캐모마일티', '3,000'],
];
export function MenuBoardIllustration({ compact = false, updated = false }: { compact?: boolean; updated?: boolean }) {
  const entries = updated
    ? [SAMPLE[0], ['카페라떼', '3,000'], ['바닐라라떼', '3,600'], ['단호박 라떼', '3,800'], SAMPLE[3], SAMPLE[4], SAMPLE[5]]
    : SAMPLE;
  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={[styles.board, compact && styles.compactBoard]}
    >
      <Text style={styles.boardTitle}>MENU</Text>
      <View style={styles.boardLine} />
      {(compact ? entries.slice(0, 6) : entries).map(([name, price]) => (
        <View key={name} style={styles.boardRow}>
          <Text style={styles.boardText}>{name}</Text>
          <Text style={[styles.boardText, styles.boardPrice]}>{price}</Text>
        </View>
      ))}
    </View>
  );
}

export function RecognizedMenuIllustration() {
  return (
    <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={styles.recognizedBoard}>
      {SAMPLE.slice(0, 4).map(([name, price]) => (
        <View key={name} style={styles.recognizedRow}>
          <Text style={styles.recognizedText}>{name}</Text>
          <Text style={styles.recognizedPrice}>{price}</Text>
        </View>
      ))}
      <Text style={styles.recognizedSuffix}>7개 읽음</Text>
    </View>
  );
}

// 점주 매장 카드 (사진 자리 + 이름 + 배지 + 한 줄 설명)
export function OwnerStoreCard({
  cafe,
  badge,
  description,
}: {
  cafe: OwnerInviteCafe;
  badge: string;
  description: string;
}) {
  return (
    <View style={[o.card, o.row, styles.storeCard]}>
      <View style={styles.storeMark}>
        <Text style={styles.initial}>{cafe.name.charAt(0)}</Text>
      </View>
      <View style={styles.storeText}>
        <View style={styles.nameRow}>
          <Text style={o.storeName}>{cafe.name}</Text>
          <View style={o.badge}>
            <Text style={o.badgeText}>{badge}</Text>
          </View>
        </View>
        <Text style={o.muted}>{description}</Text>
      </View>
    </View>
  );
}

// 켜짐/꺼짐 스위치 (점주 화면 공통 Figma 에셋)
export function MenuToggle({
  value,
  onChange,
  label,
  testID,
}: {
  value: boolean;
  onChange: (value: boolean) => void;
  label: string;
  testID?: string;
}) {
  return (
    <Pressable
      accessibilityRole="switch"
      accessibilityLabel={label}
      accessibilityState={{ checked: value }}
      testID={testID}
      hitSlop={8}
      onPress={() => onChange(!value)}
    >
      <Asset name={value ? 'toggleOn' : 'toggleOff'} />
    </Pressable>
  );
}

// 화면 위 가운데 제목 (뒤로 가기가 없는 화면용)
export function CenterTitle({ title }: { title: string }) {
  return (
    <View style={styles.centerTitle}>
      <Text accessibilityRole="header" style={styles.centerTitleText}>
        {title}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  board: {
    width: '100%',
    maxWidth: 290,
    paddingHorizontal: 11.5,
    paddingTop: 11.5,
    paddingBottom: 13,
    gap: tokens.space.sm,
    borderRadius: tokens.space.sm,
    borderWidth: 3,
    borderColor: tokens.brown,
    backgroundColor: tokens.inkSoft,
  },
  compactBoard: { flex: 1, gap: tokens.space.xs, transform: [{ rotate: '-5deg' }] },
  boardTitle: {
    fontFamily: tokens.font,
    fontSize: 15,
    textAlign: 'center',
    fontWeight: '700',
    letterSpacing: 2.2,
    color: tokens.sand,
  },
  boardLine: { height: 1, backgroundColor: tokens.onDarkLine },
  boardRow: { flexDirection: 'row', justifyContent: 'space-between', gap: 4 },
  boardText: { fontFamily: tokens.font, fontSize: 12, color: tokens.sand },
  boardPrice: { fontFamily: tokens.fontNumbers },
  recognizedBoard: { flex: 1, padding: tokens.space.md, borderRadius: tokens.radius.control, backgroundColor: tokens.white, gap: tokens.space.sm },
  recognizedRow: { flexDirection: 'row', justifyContent: 'space-between', gap: tokens.space.xs, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: tokens.line, paddingBottom: tokens.space.sm },
  recognizedText: { fontFamily: tokens.font, color: tokens.ink, fontSize: 10 },
  recognizedPrice: { fontFamily: tokens.fontNumbers, color: tokens.ink, fontSize: 12 },
  recognizedSuffix: { fontFamily: tokens.fontSemibold, color: tokens.green, textAlign: 'center', fontSize: 12 },
  storeCard: { padding: 14, gap: 12 },
  storeText: { flex: 1, gap: 2 },
  nameRow: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 6 },
  storeMark: { width: 48, height: 48, borderRadius: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: tokens.inkSoft },
  initial: { fontFamily: tokens.fontExtrabold, fontSize: 19, color: tokens.white },
  centerTitle: { height: tokens.size.header, marginHorizontal: -tokens.space.page, marginTop: -tokens.space.sm, backgroundColor: tokens.ink, alignItems: 'center', justifyContent: 'center' },
  centerTitleText: {
    fontFamily: tokens.font,
    fontSize: 17,
    lineHeight: 24,
    fontWeight: '700',
    color: tokens.white,
  },
});
