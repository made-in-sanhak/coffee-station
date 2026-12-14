import React from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { Pressable } from '../../../components/common/Pressable';
import { useDelayedBusy } from '../../../components/common/useDelayedBusy';
import type { StyleProp, ViewStyle } from 'react-native';
import Svg, { Defs, LinearGradient, RadialGradient, Rect, Stop } from 'react-native-svg';
import { Check, ChevronLeft } from 'lucide-react-native';
import { tokens } from '../../../app/ui';
import type { OwnerInviteCafe } from '../../../types/owner';
import { Tag } from '../ownerUi';

// Figma Illust/MenuBoard: 촬영 안내·인식 중 화면의 메뉴판 그림 (사진 대신 보여 주는 일러스트)
const SAMPLE = [
  ['아메리카노', '2,000'],
  ['카페라떼', '2,900'],
  ['바닐라라떼', '3,400'],
  ['콜드브루', '3,500'],
  ['디카페인 아메리카노', '2,500'],
  ['자몽에이드', '3,800'],
  ['캐모마일티', '3,000'],
];
const UPDATED = [
  SAMPLE[0], ['카페라떼', '3,000'], ['바닐라라떼', '3,600'], ['단호박 라떼', '3,800'], SAMPLE[3], SAMPLE[4], SAMPLE[5],
];
export function MenuBoardIllustration({ width = 254, rows = 7, updated = false, style }: {
  width?: number;
  rows?: number;
  updated?: boolean;
  style?: StyleProp<ViewStyle>;
}) {
  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={[styles.board, { width }, style]}
    >
      <Text style={styles.boardTitle}>MENU</Text>
      {(updated ? UPDATED : SAMPLE).slice(0, rows).map(([name, price]) => (
        <View key={name} style={styles.boardRow}>
          <Text numberOfLines={1} style={styles.boardName}>{name}</Text>
          <Text style={styles.boardPrice}>{price}</Text>
        </View>
      ))}
    </View>
  );
}

// 14-1 메뉴판 사진이 메뉴 목록으로 바뀐 모습
export function RecognizedMenuIllustration({ style }: { style?: StyleProp<ViewStyle> }) {
  return (
    <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={[styles.recognized, style]}>
      {SAMPLE.slice(0, 4).map(([name, price]) => (
        <View key={name} style={styles.recognizedRow}>
          <Text style={styles.recognizedName}>{name}</Text>
          <Text style={styles.recognizedPrice}>{price}</Text>
        </View>
      ))}
      <View style={styles.recognizedRow}>
        <View style={styles.readCount}>
          <Check size={16} color={tokens.green} strokeWidth={2.4} />
          <Text style={styles.readCountText}>7개 읽음</Text>
        </View>
      </View>
    </View>
  );
}

// 점주 매장 카드 (머리글자 + 이름 + 한 줄 설명, 오른쪽 꼬리표)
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
    <View style={styles.storeCard}>
      <View style={styles.storeMark}>
        <Text style={styles.initial}>{cafe.name.charAt(0)}</Text>
      </View>
      <View style={styles.storeText}>
        <Text style={styles.storeName}>{cafe.name}</Text>
        <Text style={styles.storeDescription}>{description}</Text>
      </View>
      <Tag tone="green">{badge}</Tag>
    </View>
  );
}

// 켜짐/꺼짐 스위치 (48×30, 점주 화면 공통)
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
      style={[styles.toggle, value && styles.toggleOn]}
    >
      <View style={styles.toggleThumb} />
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

// 촬영 화면 바탕 (가운데가 밝은 어두운 원형 그러데이션, 영수증 찍기 07 과 같은 색)
export function CameraBackdrop() {
  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      <Svg width="100%" height="100%">
        <Defs>
          <RadialGradient id="menu-board-camera" cx="50%" cy="40.8%" rx="119%" ry="70.4%" fx="50%" fy="40.8%">
            <Stop offset="0" stopColor={tokens.owner.camera} />
            <Stop offset="0.75" stopColor={tokens.owner.cameraEdge} />
          </RadialGradient>
        </Defs>
        <Rect width="100%" height="100%" fill="url(#menu-board-camera)" />
      </Svg>
    </View>
  );
}

// 촬영 화면 머리 (어두운 바탕 위 뒤로 가기 + 가운데 제목)
export function CameraHeader({ title, onBack }: { title: string; onBack: () => void }) {
  return (
    <View style={styles.cameraHeader}>
      <Pressable accessibilityRole="button" accessibilityLabel="이전 화면" hitSlop={12} onPress={onBack} style={styles.cameraBack}>
        <ChevronLeft size={24} color={tokens.white} />
      </Pressable>
      <Text accessibilityRole="header" numberOfLines={1} style={styles.centerTitleText}>
        {title}
      </Text>
      <View style={styles.cameraBack} />
    </View>
  );
}

// 14-1 그림 바탕 (위 밝은 베이지 → 아래 짙은 베이지, 살짝 기운 그러데이션)
export function IllustrationBackdrop() {
  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      <Svg width="100%" height="100%">
        <Defs>
          <LinearGradient id="menu-board-illust" x1="0.18" y1="-0.1" x2="0.82" y2="1.1">
            <Stop offset="0" stopColor={tokens.owner.illustTop} />
            <Stop offset="1" stopColor={tokens.owner.illustBottom} />
          </LinearGradient>
        </Defs>
        <Rect width="100%" height="100%" fill="url(#menu-board-illust)" />
      </Svg>
    </View>
  );
}

// 14-3 읽는 줄: 노란 3px 선과 위아래로 번지는 빛
export function ScanLine() {
  return (
    <View pointerEvents="none" style={styles.scan}>
      <Svg width="100%" height="100%" style={StyleSheet.absoluteFill}>
        <Defs>
          <LinearGradient id="menu-board-scan" x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor={tokens.deal} stopOpacity={0} />
            <Stop offset="0.5" stopColor={tokens.deal} stopOpacity={0.45} />
            <Stop offset="1" stopColor={tokens.deal} stopOpacity={0} />
          </LinearGradient>
        </Defs>
        <Rect width="100%" height="100%" fill="url(#menu-board-scan)" />
      </Svg>
      <View style={styles.scanCore} />
    </View>
  );
}

// 촬영 맞춤 모서리 (노란 꺾쇠 네 개). 부모 상자의 네 모서리에 붙습니다.
export function CornerFrame() {
  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      <View style={[styles.corner, styles.cornerTopLeft]} />
      <View style={[styles.corner, styles.cornerTopRight]} />
      <View style={[styles.corner, styles.cornerBottomLeft]} />
      <View style={[styles.corner, styles.cornerBottomRight]} />
    </View>
  );
}

// 아이콘이 붙는 버튼 (검정·흰색·어두운 바탕 위 반투명·초록·연초록)
export function ActionButton({
  label,
  icon: Icon,
  tone = 'dark',
  size = 'large',
  onPress,
  disabled,
  loading,
  testID,
  accessibilityLabel,
  style,
}: {
  label: string;
  icon?: React.ComponentType<{ size?: number; color?: string }>;
  tone?: 'dark' | 'white' | 'glass' | 'light' | 'green' | 'soft';
  size?: 'large' | 'medium';
  onPress: () => void;
  disabled?: boolean;
  loading?: boolean;
  testID?: string;
  accessibilityLabel?: string;
  style?: StyleProp<ViewStyle>;
}) {
  const color =
    tone === 'soft'
      ? tokens.green
      : tone === 'dark' || tone === 'glass' || tone === 'green'
      ? tokens.white
      : tokens.ink;
  const inactive = !!disabled || !!loading;
  const showProgress = useDelayedBusy(!!loading);
  const labelColor = showProgress ? 'transparent' : color;
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityState={{ disabled: inactive, busy: !!loading }}
      disabled={inactive}
      onPress={onPress}
      style={[
        styles.action,
        size === 'medium' && styles.actionMedium,
        styles[tone],
        (loading ? showProgress : disabled) && styles.dim,
        style,
      ]}
    >
      {Icon && <Icon size={size === 'medium' ? 18 : 20} color={labelColor} />}
      <Text style={[styles.actionLabel, size === 'medium' && styles.actionLabelMedium, { color: labelColor }]}>{label}</Text>
      {showProgress && <ActivityIndicator style={StyleSheet.absoluteFill} color={color} />}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  board: {
    paddingTop: 8,
    paddingBottom: 9,
    paddingLeft: 10,
    paddingRight: 8,
    borderRadius: 10,
    borderWidth: 6,
    borderColor: tokens.owner.boardFrame,
    backgroundColor: tokens.owner.boardFill,
    overflow: 'hidden',
    shadowColor: tokens.owner.shadow,
    shadowOpacity: 0.35,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 8 },
    elevation: 12,
  },
  boardTitle: {
    marginBottom: 7,
    fontFamily: tokens.fontNumbersStrong,
    fontSize: 16,
    lineHeight: 23.2,
    letterSpacing: 3.2,
    textAlign: 'center',
    color: tokens.white,
    includeFontPadding: false,
  },
  boardRow: { height: 26.6, flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', gap: 6 },
  boardName: {
    flexShrink: 1,
    fontFamily: tokens.font,
    fontSize: 11.5,
    lineHeight: 21.85,
    letterSpacing: -0.18,
    color: tokens.owner.boardInk,
    includeFontPadding: false,
  },
  boardPrice: {
    fontFamily: tokens.fontNumbers,
    fontSize: 14,
    lineHeight: 26.6,
    letterSpacing: 0.28,
    color: tokens.owner.boardInk,
    includeFontPadding: false,
  },
  recognized: {
    width: 146,
    paddingTop: 9,
    paddingBottom: 3,
    paddingHorizontal: 12,
    borderRadius: tokens.radius.card,
    backgroundColor: tokens.white,
    shadowColor: tokens.owner.shadow,
    shadowOpacity: 0.12,
    shadowRadius: 14,
    shadowOffset: { width: 0, height: 6 },
    elevation: 6,
  },
  recognizedRow: { height: 27.4, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  recognizedName: {
    fontFamily: tokens.fontSemibold,
    fontSize: 12,
    lineHeight: 17.4,
    letterSpacing: -0.18,
    color: tokens.ink,
    includeFontPadding: false,
  },
  recognizedPrice: { fontFamily: tokens.fontNumbers, fontSize: 15, lineHeight: 15, color: tokens.ink, includeFontPadding: false },
  readCount: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  readCountText: {
    fontFamily: tokens.font,
    fontWeight: '700',
    fontSize: 11,
    lineHeight: 15.95,
    letterSpacing: -0.18,
    color: tokens.green,
    includeFontPadding: false,
  },
  storeCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: tokens.space.card,
    paddingVertical: tokens.space.card,
    borderRadius: tokens.radius.card,
    backgroundColor: tokens.white,
  },
  storeMark: { width: 48, height: 48, borderRadius: 14, alignItems: 'center', justifyContent: 'center', backgroundColor: tokens.inkSoft },
  initial: { fontFamily: tokens.fontExtrabold, fontSize: 19, lineHeight: 27.55, color: tokens.white, includeFontPadding: false },
  storeText: { flex: 1, gap: 1 },
  storeName: {
    fontFamily: tokens.fontExtrabold,
    fontSize: 16,
    lineHeight: 23.2,
    letterSpacing: -0.18,
    color: tokens.ink,
    includeFontPadding: false,
  },
  storeDescription: {
    fontFamily: tokens.font,
    fontSize: 13,
    lineHeight: 18.85,
    letterSpacing: -0.18,
    color: tokens.muted,
    includeFontPadding: false,
  },
  toggle: { width: 48, height: 30, borderRadius: 15, padding: 3, justifyContent: 'center', backgroundColor: tokens.textFaint },
  toggleOn: { alignItems: 'flex-end', backgroundColor: tokens.green },
  toggleThumb: { width: 24, height: 24, borderRadius: 12, backgroundColor: tokens.white },
  centerTitle: { height: tokens.size.header, marginHorizontal: -tokens.space.page, marginTop: -tokens.space.sm, backgroundColor: tokens.ink, alignItems: 'center', justifyContent: 'center' },
  centerTitleText: {
    fontFamily: tokens.font,
    fontSize: 17,
    lineHeight: 24,
    fontWeight: '700',
    color: tokens.white,
  },
  cameraHeader: {
    height: tokens.size.header,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginHorizontal: -4,
  },
  cameraBack: { width: 24, height: 24 },
  scan: { position: 'absolute', left: 0, right: 0, top: 0, height: 24, justifyContent: 'center' },
  scanCore: { height: 3, backgroundColor: tokens.deal },
  corner: { position: 'absolute', width: 34, height: 34, borderColor: tokens.deal },
  cornerTopLeft: { top: 0, left: 0, borderTopWidth: 4, borderLeftWidth: 4, borderTopLeftRadius: 14 },
  cornerTopRight: { top: 0, right: 0, borderTopWidth: 4, borderRightWidth: 4, borderTopRightRadius: 14 },
  cornerBottomLeft: { bottom: 0, left: 0, borderBottomWidth: 4, borderLeftWidth: 4, borderBottomLeftRadius: 14 },
  cornerBottomRight: { bottom: 0, right: 0, borderBottomWidth: 4, borderRightWidth: 4, borderBottomRightRadius: 14 },
  action: {
    minHeight: 56,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingHorizontal: tokens.space.card,
    borderRadius: tokens.radius.control,
  },
  actionMedium: { minHeight: 50, borderRadius: 14 },
  dark: { backgroundColor: tokens.ink },
  white: { backgroundColor: tokens.white, borderWidth: 1.5, borderColor: tokens.line },
  glass: { backgroundColor: tokens.onDarkCard },
  light: { backgroundColor: tokens.white },
  green: { backgroundColor: tokens.green },
  soft: { backgroundColor: tokens.greenLight },
  dim: { opacity: 0.5 },
  actionLabel: {
    fontFamily: tokens.font,
    fontWeight: '700',
    fontSize: 17,
    lineHeight: 24.65,
    letterSpacing: -0.34,
    includeFontPadding: false,
  },
  actionLabelMedium: { fontSize: 16, lineHeight: 23.2, letterSpacing: -0.32 },
});

// 메뉴판 등록·갱신 화면이 함께 쓰는 글자 (디자인 14-1~14-8)
export const menuBoardText = StyleSheet.create({
  pageTitle: {
    fontFamily: tokens.fontExtrabold,
    fontSize: 22,
    lineHeight: 28.6,
    letterSpacing: -0.55,
    color: tokens.ink,
    includeFontPadding: false,
  },
  pageSubtitle: {
    fontFamily: tokens.font,
    fontSize: 15,
    lineHeight: 22.5,
    letterSpacing: -0.18,
    color: tokens.textSecondary,
    includeFontPadding: false,
  },
  error: {
    fontFamily: tokens.font,
    fontSize: 13,
    lineHeight: 18.85,
    fontWeight: '700',
    color: tokens.sale,
  },
  footer: {
    gap: tokens.space.sm,
    paddingHorizontal: tokens.space.page,
    paddingTop: tokens.space.md,
    paddingBottom: tokens.space.sm,
    backgroundColor: tokens.sand,
  },
  footerNote: {
    fontFamily: tokens.font,
    fontSize: 13,
    lineHeight: 18.85,
    letterSpacing: -0.18,
    textAlign: 'center',
    color: tokens.muted,
  },
});
