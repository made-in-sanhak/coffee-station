import React from 'react';
import {
  StyleSheet,
  Text,
  View,
  type StyleProp,
  type TextStyle,
  type ViewStyle,
} from 'react-native';
import { Pressable } from '../common/Pressable';
import { ChevronUp, type LucideIcon } from 'lucide-react-native';
import { Board, formatMoney, tokens } from '../../app/ui';
import { storeBrand, withAlpha } from './storeBrand';

// 지도·카페 상세·가격 비교(02·03·04)가 함께 쓰는 리디자인 v2 부품입니다.
// Android 는 'Pretendard'+fontWeight 600/800 을 400/700 으로 바꾸므로 굵기마다 글꼴 이름을 따로 씁니다.
export const fonts = StyleSheet.create({
  p400: { fontFamily: tokens.font },
  p500: { fontFamily: tokens.fontMedium },
  p600: { fontFamily: tokens.fontSemibold },
  p700: { fontFamily: tokens.font, fontWeight: '700' },
  p800: { fontFamily: tokens.fontExtrabold },
  n700: { fontFamily: tokens.fontNumbers, includeFontPadding: false },
  n800: { fontFamily: tokens.fontNumbersStrong, includeFontPadding: false },
});

// 가격 숫자(Barlow Condensed)와 작은 '원'(Pretendard 700)을 한 줄 기준선에 맞춥니다.
export function PriceText({
  amount, size, unitSize, color = tokens.ink, strong = false, unit = '원', glow, textTestID, style,
}: {
  amount: number;
  size: number;
  unitSize: number;
  color?: string;
  // N800(가격판) / N700(목록)
  strong?: boolean;
  unit?: string | null;
  // 가격판 숫자의 빛 번짐 색
  glow?: string;
  // 글자(Text)에 붙는 testID. 테스트는 이 노드의 accessibilityLabel(예: '2,300원')로 금액을 읽습니다.
  textTestID?: string;
  style?: StyleProp<TextStyle>;
}) {
  const digits = Math.round(amount).toLocaleString('ko-KR');
  const spacing = strong ? size / 100 : 0;
  return (
    <Text
      testID={textTestID}
      accessibilityLabel={unit ? formatMoney(amount) : digits}
      numberOfLines={1}
      style={[
        strong ? fonts.n800 : fonts.n700,
        // 디자인 줄 높이: 가격판(N800)은 글자 크기의 0.92배, 목록(N700)은 글자 크기와 같습니다.
        { fontSize: size, lineHeight: strong ? Math.round(size * 0.92) : size, color, letterSpacing: spacing },
        glow ? { textShadowColor: glow, textShadowRadius: size / 3, textShadowOffset: { width: 0, height: 0 } } : null,
        style,
      ]}
    >
      {digits}
      {unit ? (
        <Text style={[fonts.p700, parts.unit, { fontSize: unitSize, color, letterSpacing: -unitSize / 50 }]}>
          {' ' + unit}
        </Text>
      ) : null}
    </Text>
  );
}

export function StoreLogo({ name, size = 40, radius = 12 }: { name: string; size?: number; radius?: number }) {
  const brand = storeBrand(name);
  return (
    <View style={[parts.logo, { width: size, height: size, borderRadius: radius, backgroundColor: brand.color }]}>
      <Text style={[fonts.p800, parts.logoText, { fontSize: size * 0.4 }]}>{brand.letter}</Text>
    </View>
  );
}

export type PillTone = 'lowest' | 'owner' | 'deal';
// 이름 옆 작은 표시: 최저·대표(진초록+노랑), 점주 확인(연초록), 타임딜(노랑)
export function Pill({ label, tone }: { label: string; tone: PillTone }) {
  return (
    <View style={[parts.pill, tone === 'owner' ? parts.pillOwner : tone === 'deal' ? parts.pillDeal : parts.pillLowest]}>
      <Text style={[fonts.p700, parts.pillText, tone === 'owner' ? parts.pillTextOwner : tone === 'deal' ? parts.pillTextDeal : parts.pillTextLowest]}>
        {label}
      </Text>
    </View>
  );
}

// 지도 목록·가격 비교의 매장 한 줄(02 · 02-C · 04)
export function RankedPriceRow({
  name, meta, note, pill, price, rank, average, lowest, expanded, divider, onPress, testID, accessibilityLabel,
}: {
  name: string;
  meta: string;
  // 시연 가격·브랜드 기준 가격처럼 가격 성격을 밝히는 줄
  note?: string;
  pill?: { label: string; tone: PillTone };
  price: number | null;
  rank?: number;
  average?: number | null;
  lowest?: boolean;
  expanded?: boolean;
  divider?: boolean;
  onPress: () => void;
  testID?: string;
  accessibilityLabel: string;
}) {
  const delta = average != null && price != null ? price - average : null;
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={expanded === undefined ? undefined : { expanded }}
      onPress={onPress}
      style={[parts.row, divider && parts.rowDivider]}
    >
      {rank != null && <Text style={[fonts.n800, parts.rank, lowest && parts.rankLowest]}>{rank}</Text>}
      <StoreLogo name={name} />
      <View style={parts.rowInfo}>
        <View style={parts.nameLine}>
          <Text numberOfLines={1} style={[fonts.p700, parts.rowName]}>{name}</Text>
          {pill && <Pill {...pill} />}
          {expanded && <ChevronUp size={18} color={tokens.v2.muted} strokeWidth={2} />}
        </View>
        <Text numberOfLines={1} style={[fonts.p400, parts.rowMeta]}>{meta}</Text>
        {!!note && <Text numberOfLines={1} style={[fonts.p600, parts.rowNote]}>{note}</Text>}
      </View>
      <View style={parts.rowPrice}>
        {price === null
          ? <Text style={[fonts.p400, parts.rowMeta]}>가격 미등록</Text>
          : <PriceText amount={price} size={28} unitSize={14} color={lowest ? tokens.green : tokens.ink} />}
        {delta != null && (
          <Text style={[fonts.p700, parts.delta, { color: delta > 0 ? tokens.sale : tokens.v2.success }]}>
            {delta === 0 ? '평균과 같아요' : '평균보다 ' + (delta < 0 ? '−' : '+') + Math.abs(delta).toLocaleString('ko-KR')}
          </Text>
        )}
      </View>
    </Pressable>
  );
}

type Summary = { min: number | null; average: number | null; max: number | null };
// 최저·평균·최고 가격판. map 은 지도 목록 위(02), compare 는 메뉴 가격 비교(04)입니다.
export function StatsBoard({ summary, variant, averageTestID, children }: {
  summary: Summary;
  variant: 'map' | 'compare';
  averageTestID?: string;
  children?: React.ReactNode;
}) {
  const map = variant === 'map';
  const cells = [
    { label: '최저', amount: summary.min, color: tokens.deal, glow: withAlpha(tokens.deal, 0.35) },
    { label: '평균', amount: summary.average, color: tokens.white, glow: withAlpha(tokens.white, 0.2) },
    { label: '최고', amount: summary.max, color: tokens.white, glow: withAlpha(tokens.white, 0.2) },
  ];
  return (
    <Board style={map ? parts.boardMap : parts.boardCompare}>
      <View style={parts.boardStats}>
        {cells.map((cell, index) => (
          <View key={cell.label} style={[
            parts.boardCell,
            index > 0 && parts.boardDivider,
            index > 0 && (map ? parts.boardDividerMap : parts.boardDividerCompare),
          ]}>
            <Text style={[fonts.p600, parts.boardLabel]}>{cell.label}</Text>
            {cell.amount == null ? (
              <Text testID={index === 1 ? averageTestID : undefined} style={[fonts.n800, parts.boardEmpty]}>–</Text>
            ) : (
              <PriceText
                amount={cell.amount} strong size={map ? 32 : 36} unitSize={map ? 13 : 12} color={cell.color}
                glow={map ? undefined : cell.glow} textTestID={index === 1 ? averageTestID : undefined}
                style={index === 2 ? parts.boardMax : undefined}
              />
            )}
          </View>
        ))}
      </View>
      {children}
    </Board>
  );
}

// 하나만 고르는 세그먼트(02-F 온도·사이즈, 03-B 온도). 회색 바탕 위 흰 칸이 선택입니다.
export function ChoiceSegment<T extends string>({ items, value, onChange, style }: {
  items: ReadonlyArray<{ value: T; label: string; disabled?: boolean; icon?: LucideIcon }>;
  value: T | null | undefined;
  onChange: (value: T) => void;
  style?: StyleProp<ViewStyle>;
}) {
  return (
    <View style={[parts.segment, style]}>
      {items.map(item => {
        const selected = item.value === value;
        const color = selected ? tokens.ink : tokens.v2.muted;
        const Icon = item.icon;
        return (
          <Pressable
            key={item.value}
            accessibilityRole="button"
            accessibilityLabel={item.label}
            accessibilityState={{ selected, disabled: !!item.disabled }}
            disabled={item.disabled}
            onPress={() => onChange(item.value)}
            style={[parts.segmentItem, selected && parts.segmentItemActive, item.disabled && parts.segmentDisabled]}
          >
            {Icon ? <Icon size={16} color={color} strokeWidth={2} /> : null}
            <Text numberOfLines={1} style={[fonts.p700, parts.segmentText, { color }]}>{item.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const parts = StyleSheet.create({
  unit: { includeFontPadding: false },
  logo: { alignItems: 'center', justifyContent: 'center' },
  logoText: { color: tokens.white, letterSpacing: -0.18 },
  pill: { height: 22, paddingHorizontal: 7, borderRadius: 6, justifyContent: 'center' },
  pillLowest: { backgroundColor: tokens.board },
  pillOwner: { backgroundColor: tokens.greenLight },
  pillDeal: { backgroundColor: tokens.deal },
  pillText: { fontSize: 12, lineHeight: 17, letterSpacing: -0.12 },
  pillTextLowest: { color: tokens.deal },
  pillTextOwner: { color: tokens.green },
  pillTextDeal: { color: tokens.ink },
  row: { minHeight: 68, paddingVertical: 12, flexDirection: 'row', alignItems: 'center' },
  rowDivider: { borderTopWidth: 1, borderTopColor: tokens.v2.pale },
  rank: { width: 22, marginRight: 10, fontSize: 22, color: tokens.v2.faint, textAlign: 'center', letterSpacing: -0.18 },
  rankLowest: { color: tokens.green },
  rowInfo: { flex: 1, marginLeft: 12, marginRight: 8, gap: 1 },
  nameLine: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  rowName: { flexShrink: 1, fontSize: 16, lineHeight: 23, color: tokens.ink, letterSpacing: -0.18 },
  rowMeta: { fontSize: 13, lineHeight: 19, color: tokens.v2.muted, letterSpacing: -0.18 },
  rowNote: { fontSize: 12, lineHeight: 17, color: tokens.v2.muted, letterSpacing: -0.12 },
  rowPrice: { alignItems: 'flex-end', flexShrink: 0, gap: 2 },
  delta: { fontSize: 12.5, lineHeight: 18, letterSpacing: -0.18 },
  boardMap: { paddingHorizontal: 16, paddingTop: 11, paddingBottom: 16, borderRadius: 16, gap: 0 },
  boardCompare: { paddingHorizontal: 20, paddingTop: 17, paddingBottom: 20, borderRadius: 22, gap: 12 },
  boardStats: { flexDirection: 'row' },
  boardCell: { flex: 1, gap: 4 },
  boardDivider: { borderLeftWidth: 1, borderLeftColor: tokens.v2.whiteAlpha },
  boardDividerMap: { paddingLeft: 12 },
  boardDividerCompare: { paddingLeft: 16 },
  boardLabel: { fontSize: 13, lineHeight: 19, color: tokens.onDarkMuted, letterSpacing: -0.18 },
  boardEmpty: { fontSize: 28, color: tokens.onDarkMuted },
  boardMax: { opacity: 0.6 },
  segment: { flexDirection: 'row', padding: 4, borderRadius: 14, backgroundColor: tokens.v2.pale },
  segmentItem: {
    flex: 1, height: 40, borderRadius: 11, flexDirection: 'row', alignItems: 'center', justifyContent: 'center',
    gap: 6, paddingHorizontal: 6,
  },
  segmentItemActive: {
    backgroundColor: tokens.white, elevation: 1,
    shadowColor: tokens.ink, shadowOffset: { width: 0, height: 1 }, shadowOpacity: 0.14, shadowRadius: 3,
  },
  segmentDisabled: { opacity: 0.45 },
  segmentText: { fontSize: 15, letterSpacing: -0.18 },
});
