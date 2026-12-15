import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  StyleSheet,
  Text,
  View,
  type StyleProp,
  type TextStyle,
  type ViewStyle,
} from 'react-native';
import { Pressable } from '../../components/common/Pressable';
import { useDelayedBusy } from '../../components/common/useDelayedBusy';
import Svg, { Line, Path } from 'react-native-svg';
import { Check, Timer, X } from 'lucide-react-native';
import { tokens } from '../../app/ui';
import { remainingTime } from './orderFlow';

// 주문·결제 화면 공용 부품. 피그마 v2(16~19, 21-6·21-7)의 글꼴·간격을 그대로 옮긴다.
type FontWeight = 400 | 500 | 600 | 700 | 800;
type NumberWeight = 600 | 700 | 800;

// 안드로이드는 굵기가 따로 있는 글꼴 파일(예: Pretendard-ExtraBold)에 fontWeight를 함께 주면
// 시스템 글꼴로 바뀐다. 굵은 Pretendard(700)만 fontWeight를 쓰고 나머지는 파일 이름으로 고른다.
const faces: Record<FontWeight, TextStyle> = {
  400: { fontFamily: tokens.font },
  500: { fontFamily: tokens.fontMedium },
  600: { fontFamily: tokens.fontSemibold },
  700: { fontFamily: tokens.font, fontWeight: '700' },
  800: { fontFamily: tokens.fontExtrabold },
};
const numberFaces: Record<NumberWeight, TextStyle> = {
  600: { fontFamily: tokens.fontNumbersSemibold },
  700: { fontFamily: tokens.fontNumbers },
  800: { fontFamily: tokens.fontNumbersStrong },
};

export function OText({
  children,
  size = 15,
  weight = 400,
  digits,
  color = tokens.ink,
  lineHeight,
  tracking,
  align,
  numberOfLines,
  adjust,
  style,
}: {
  children: React.ReactNode;
  size?: number;
  weight?: FontWeight;
  // 숫자판 글꼴(Barlow Condensed) 굵기. 주면 weight 대신 쓴다.
  digits?: NumberWeight;
  color?: string;
  lineHeight?: number;
  tracking?: number;
  align?: 'left' | 'center' | 'right';
  numberOfLines?: number;
  adjust?: boolean;
  style?: StyleProp<TextStyle>;
}) {
  return (
    <Text
      numberOfLines={numberOfLines ?? (adjust ? 1 : undefined)}
      adjustsFontSizeToFit={adjust}
      style={[
        digits ? numberFaces[digits] : faces[weight],
        styles.text,
        {
          color,
          fontSize: size,
          lineHeight: lineHeight ?? (digits ? size : size * 1.45),
          letterSpacing: tracking ?? (digits ? 0 : -0.18),
        },
        align && { textAlign: align },
        style,
      ]}
    >
      {children}
    </Text>
  );
}

// 버튼 글자 안의 금액(예: 8,200원 카카오페이로 결제)만 숫자판 글꼴로 크게 쓴다.
function LabelText({ label, color, size, plain }: { label: string; color: string; size: number; plain?: boolean }) {
  const parts = plain ? [label] : label.split(/(\d[\d,]*)/);
  return (
    <Text style={[styles.labelBase, { color, fontSize: size }]}>
      {parts.map((part, index) =>
        index % 2 === 1 ? (
          <Text key={index} style={[numberFaces[700], { fontSize: size + 5 }]}>{part}</Text>
        ) : part ? (
          <Text key={index} style={[faces[700], { letterSpacing: size >= 17 ? -0.34 : -0.32 }]}>{part}</Text>
        ) : null,
      )}
    </Text>
  );
}

export function OrderButton({
  label,
  onPress,
  tone = 'green',
  icon: Icon,
  iconSize = 18,
  plain,
  disabled,
  loading,
  testID,
  accessibilityLabel,
  style,
}: {
  label: string;
  onPress: () => void | Promise<void>;
  tone?: 'kakao' | 'green' | 'ink' | 'outline' | 'quiet';
  icon?: React.ComponentType<{ size?: number; color?: string }>;
  iconSize?: number;
  // 금액이 아닌 숫자(잔 수·mg)는 숫자판 글꼴로 바꾸지 않는다.
  plain?: boolean;
  disabled?: boolean;
  loading?: boolean;
  testID?: string;
  accessibilityLabel?: string;
  style?: StyleProp<ViewStyle>;
}) {
  const showProgress = useDelayedBusy(!!loading);
  const ink =
    tone === 'kakao'
      ? tokens.kakaoInk
      : tone === 'green' || tone === 'ink'
      ? tokens.white
      : tone === 'quiet'
      ? tokens.textSecondary
      : tokens.ink;
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityState={{ disabled: !!disabled || !!loading, busy: !!loading }}
      disabled={disabled || loading}
      onPress={onPress}
      style={[
        styles.button,
        tone === 'kakao' && styles.kakao,
        tone === 'green' && styles.green,
        tone === 'ink' && styles.ink,
        tone === 'outline' && styles.outline,
        tone === 'quiet' && styles.quiet,
        (loading ? showProgress : disabled) && styles.dim,
        style,
      ]}
    >
      <View style={[styles.buttonContent, showProgress && styles.hiddenLabel]}>
        {Icon && <Icon size={iconSize} color={ink} />}
        <LabelText label={label} color={ink} size={tone === 'quiet' ? 16 : 17} plain={plain} />
      </View>
      {showProgress && <ActivityIndicator style={StyleSheet.absoluteFill} color={ink} />}
    </Pressable>
  );
}

// 닫기(X) 머리. 결제 대기(17)·결제 실패(19)는 뒤로 가기 대신 닫기 아이콘을 쓴다.
export function OrderHeader({ title, onClose }: { title?: string; onClose: () => void }) {
  return (
    <View style={styles.header}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="닫기"
        hitSlop={12}
        onPress={onClose}
        style={styles.headerIcon}
      >
        <X size={24} color={tokens.ink} />
      </Pressable>
      <OText size={17} weight={700} align="center" numberOfLines={1} style={styles.grow}>
        {title ?? ''}
      </OText>
      <View style={styles.headerIcon} />
    </View>
  );
}

export function OrderTimer({ endsAt, label, suffix = '남음', banner = false, note }: {
  endsAt?: string; label: string; suffix?: string; banner?: boolean; note?: string;
}) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const interval = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(interval);
  }, []);
  const color = banner ? tokens.ink : tokens.amberInk;
  return (
    <View style={[styles.timer, banner && styles.banner]}>
      <Timer size={banner ? 18 : 16} color={color} style={banner ? styles.bannerIcon : styles.timerIcon} />
      <OText size={banner ? 14 : 13} weight={700} color={color}>{label}</OText>
      <OText digits={700} size={banner ? 20 : 16} color={color} style={banner && styles.bannerDigits}>
        {remainingTime(endsAt, now)}
      </OText>
      {!!suffix && <OText size={13} weight={700} color={color}>{suffix}</OText>}
      {!!note && (
        <OText size={12} weight={700} color={color} align="right" numberOfLines={1} style={styles.grow}>
          {note}
        </OText>
      )}
    </View>
  );
}

// 금액 줄: 작게(결제 금액 8,200원) 또는 크게(최종 결제 금액, 영수증 카드).
export function OrderAmount({ label, amount, large = false }: {
  label: string; amount?: number; large?: boolean;
}) {
  return (
    <View style={styles.amount}>
      <OText size={large ? 16 : 14} weight={large ? 800 : 400} color={large ? tokens.ink : tokens.muted}>
        {label}
      </OText>
      <View style={styles.grow} />
      <OText digits={700} size={large ? 36 : 32}>{amount?.toLocaleString('ko-KR') ?? '—'}</OText>
      {typeof amount === 'number' && (
        <OText size={large ? 18 : 16} weight={700} tracking={large ? -0.36 : -0.32} style={styles.unit}>원</OText>
      )}
    </View>
  );
}

// 영수증 금액 값: 숫자는 숫자판 글꼴, '원'은 Pretendard.
export function Money({ amount, sign = '', color = tokens.ink }: {
  amount?: number; sign?: string; color?: string;
}) {
  if (typeof amount !== 'number' || !Number.isFinite(amount))
    return <OText size={15} color={tokens.muted}>—</OText>;
  return (
    <View style={styles.money}>
      <OText digits={600} size={18} color={color}>{(Math.round(amount) === 0 ? '' : sign) + Math.round(amount).toLocaleString('ko-KR')}</OText>
      <OText size={18} weight={600} color={color} tracking={0}>원</OText>
    </View>
  );
}

export function InfoRow({ label, children, digits = false, style }: {
  label: string; children: React.ReactNode; digits?: boolean; style?: StyleProp<ViewStyle>;
}) {
  return (
    <View style={[styles.infoRow, style]}>
      <OText size={15} color={tokens.muted}>{label}</OText>
      <OText
        size={digits ? 16 : 15}
        weight={600}
        digits={digits ? 600 : undefined}
        adjust={digits && typeof children === 'string' && children.length > 24}
        lineHeight={digits ? 21.75 : undefined}
        align="right"
        style={styles.grow}
      >
        {children}
      </OText>
    </View>
  );
}

export function SectionLabel({ children, style }: { children: React.ReactNode; style?: StyleProp<TextStyle> }) {
  return <OText size={14} weight={700} color={tokens.textSecondary} style={style}>{children}</OText>;
}

export function Pill({ children, tone = 'green', small = false }: {
  children: React.ReactNode; tone?: 'green' | 'neutral' | 'deal'; small?: boolean;
}) {
  const [backgroundColor, color] =
    tone === 'green'
      ? [tokens.greenLight, tokens.green]
      : tone === 'deal'
      ? [tokens.dealSoft, tokens.amberInk]
      : [tokens.surfaceTint, tokens.textSecondary];
  return (
    <View style={[styles.pill, small && styles.pillSmall, { backgroundColor }]}>
      <OText size={small ? 12 : 13} weight={700} color={color} tracking={small ? -0.12 : -0.13}>
        {children}
      </OText>
    </View>
  );
}

export function StoreMark({ name }: { name: string }) {
  return (
    <View style={styles.storeMark}>
      <OText size={18} weight={800} color={tokens.white} lineHeight={26}>{name.trim().charAt(0)}</OText>
    </View>
  );
}

// 픽업 시간 같은 세그먼트 한 칸. 고른 칸만 흰 알약에 진한 글씨.
export function SegmentOption({ label, selected, disabled = false, onPress }: {
  label: string; selected: boolean; disabled?: boolean; onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ selected, disabled }}
      disabled={disabled}
      onPress={onPress}
      style={[styles.segmentItem, selected && styles.segmentItemOn]}
    >
      <OText size={15} weight={700} color={selected ? tokens.ink : tokens.muted} numberOfLines={1}>
        {label}
      </OText>
    </Pressable>
  );
}

export function OrderCheck({ checked, label, onPress, strong = false, disabled = false }: {
  checked: boolean; label: string; onPress: () => void; strong?: boolean; disabled?: boolean;
}) {
  return (
    <Pressable
      accessibilityRole="checkbox"
      disabled={disabled}
      accessibilityState={{ checked, disabled }}
      accessibilityLabel={label}
      onPress={onPress}
      hitSlop={6}
      style={styles.checkRow}
    >
      <View style={[styles.checkBox, strong && styles.checkBoxStrong, checked && styles.checkBoxOn]}>
        {checked && <Check size={strong ? 16 : 14} color={tokens.white} strokeWidth={3} />}
      </View>
      <OText size={strong ? 15 : 13} weight={strong ? 700 : 400} color={strong ? tokens.ink : tokens.textSecondary} style={styles.grow}>
        {label}
      </OText>
    </Pressable>
  );
}

// 영수증 아래 가장자리의 반원 톱니. 폭에 맞춰 지름 14 안팎의 반원을 빈틈없이 놓는다.
export function ReceiptEdge() {
  const [width, setWidth] = useState(0);
  const count = Math.max(1, Math.round(width / 14));
  const step = width / count;
  const path = Array.from({ length: count }, (_, index) => {
    const start = index * step;
    return `M${start} 0 A${step / 2} ${step / 2} 0 0 0 ${start + step} 0 Z`;
  }).join(' ');
  return (
    <View
      pointerEvents="none"
      style={styles.edge}
      onLayout={event => setWidth(event.nativeEvent.layout.width)}
    >
      {width > 0 && (
        <Svg width={width} height={9}>
          <Path d={path} fill={tokens.white} />
        </Svg>
      )}
    </View>
  );
}

export function DashedRule({ style }: { style?: StyleProp<ViewStyle> }) {
  return (
    <View style={[styles.dash, style]} pointerEvents="none">
      <Svg width="100%" height={1}>
        <Line x1="0" y1="0.5" x2="100%" y2="0.5" stroke={tokens.line} strokeWidth={1} strokeDasharray="4 3" />
      </Svg>
    </View>
  );
}

// 결제 일시 같은 시각을 한국 시간으로 '11.02 (월) 14:22'처럼 쓴다.
export function formatOrderTime(value?: string) {
  const time = value ? Date.parse(value) : NaN;
  if (!Number.isFinite(time)) return undefined;
  const korea = new Date(time + 9 * 3600_000);
  const pad = (n: number) => n.toString().padStart(2, '0');
  const weekday = ['일', '월', '화', '수', '목', '금', '토'][korea.getUTCDay()];
  return `${pad(korea.getUTCMonth() + 1)}.${pad(korea.getUTCDate())} (${weekday}) ${pad(korea.getUTCHours())}:${pad(korea.getUTCMinutes())}`;
}

export const orderStyles = StyleSheet.create({
  footer: { paddingHorizontal: tokens.space.page, paddingTop: tokens.space.md, paddingBottom: tokens.space.card, gap: tokens.space.xs, backgroundColor: tokens.sand },
  card: { backgroundColor: tokens.white, borderRadius: tokens.radius.card },
  segment: { flexDirection: 'row', height: 48, padding: 4, gap: 2, borderRadius: 14, backgroundColor: tokens.surfaceTint },
});

const styles = StyleSheet.create({
  grow: { flex: 1 },
  text: { includeFontPadding: false },
  labelBase: { flexShrink: 1, fontFamily: tokens.font, includeFontPadding: false, textAlign: 'center' },
  button: { minHeight: tokens.size.action, borderRadius: tokens.radius.control, paddingHorizontal: tokens.space.page, alignItems: 'center', justifyContent: 'center' },
  hiddenLabel: { opacity: 0 },
  buttonContent: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: tokens.space.sm },
  kakao: { backgroundColor: tokens.kakao },
  green: { backgroundColor: tokens.green },
  ink: { backgroundColor: tokens.ink },
  outline: { backgroundColor: tokens.white, borderWidth: 1.5, borderColor: tokens.line },
  quiet: { minHeight: 50, backgroundColor: 'transparent' },
  dim: { opacity: 0.5 },
  header: { height: tokens.size.header, flexDirection: 'row', alignItems: 'center', paddingHorizontal: tokens.space.card, gap: tokens.space.xs },
  headerIcon: { width: 24, height: 24, alignItems: 'center', justifyContent: 'center' },
  timer: { flexDirection: 'row', alignItems: 'center', gap: tokens.space.xs, minHeight: 39, borderRadius: tokens.space.md, paddingHorizontal: tokens.space.md, backgroundColor: tokens.dealSoft },
  timerIcon: { marginRight: 2 },
  banner: { height: 44, minHeight: 44, borderRadius: 0, gap: 0, paddingHorizontal: tokens.space.page, marginHorizontal: -tokens.space.page, backgroundColor: tokens.deal },
  bannerIcon: { marginRight: tokens.space.sm },
  bannerDigits: { marginLeft: 7, marginRight: tokens.space.sm },
  amount: { flexDirection: 'row', alignItems: 'baseline' },
  unit: { marginLeft: 3 },
  money: { flexDirection: 'row', alignItems: 'baseline' },
  infoRow: { flexDirection: 'row', alignItems: 'center', gap: tokens.space.md },
  pill: { height: 26, justifyContent: 'center', borderRadius: 8, paddingHorizontal: 9 },
  pillSmall: { height: 22, borderRadius: 6, paddingHorizontal: 7 },
  storeMark: { width: 44, height: 44, borderRadius: 13, alignItems: 'center', justifyContent: 'center', backgroundColor: tokens.order.storeMark },
  segmentItem: { flex: 1, height: 40, borderRadius: 11, alignItems: 'center', justifyContent: 'center', paddingHorizontal: tokens.space.xs },
  segmentItemOn: { backgroundColor: tokens.white },
  checkRow: { flexDirection: 'row', alignItems: 'center', gap: tokens.space.compact, paddingVertical: 2 },
  checkBox: { width: 20, height: 20, borderRadius: 6, borderWidth: 1.5, borderColor: tokens.textFaint, backgroundColor: tokens.white, alignItems: 'center', justifyContent: 'center' },
  checkBoxStrong: { width: 24, height: 24, borderRadius: 8, borderWidth: 1.8 },
  checkBoxOn: { backgroundColor: tokens.green, borderColor: tokens.green },
  edge: { height: 9, alignSelf: 'stretch' },
  dash: { height: 1, alignSelf: 'stretch' },
});
