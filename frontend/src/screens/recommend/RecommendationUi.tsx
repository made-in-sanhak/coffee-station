import React from 'react';
import {
  ActivityIndicator,
  Modal,
  StyleSheet,
  Text,
  View,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import { Pressable } from '../../components/common/Pressable';
import { useDelayedBusy } from '../../components/common/useDelayedBusy';
import { Check, Search, Sparkles, X, type LucideIcon } from 'lucide-react-native';
import type { RecommendationRequest } from '../../app/domain';
import { Board, tokens } from '../../app/ui';
import { shortWon } from './recommendModel';

type SummaryInput = Pick<RecommendationRequest, 'budget' | 'purposes' | 'tastes' | 'travelMinutes' | 'travelMode'>;

// 05·05-L·05-E 위쪽 가격판: 고른 조건만 노랗게 칠하고 이어지는 말은 흰 글씨로 둔다.
export function RecommendationSummary({ input, compact }: { input: SummaryInput; compact?: boolean }) {
  const budget = input.budget == null ? '예산 제한 없이' : shortWon(input.budget) + ' 이하';
  const purpose = input.purposes[0];
  const milk = input.tastes.includes('우유 들어간');
  const tastes = input.tastes.filter(taste => taste !== '우유 들어간').join(' · ');
  const travel = input.travelMinutes > 0 ? (input.travelMode === 'drive' ? '차로 ' : '도보 ') + input.travelMinutes + '분' : '';
  const text = [styles.summary, compact && styles.summaryCompact];
  const menu = [budget, milk ? '우유를 넣은' : '', tastes].filter(Boolean);
  const hasMenu = input.budget != null || input.tastes.length > 0;
  const menuSuffix = hasMenu ? ' 메뉴가 있는' : '';
  return (
    <Board style={compact ? styles.boardCompact : styles.board}>
      <View style={styles.row}>
        <Sparkles size={16} color={tokens.white} />
        <Text style={styles.boardLabel}>이렇게 찾아볼게요</Text>
      </View>
      {/* 좁은 화면에서도 가격, 메뉴, 이동 시간은 어절 단위로 함께 넘긴다. */}
      <View accessible>
        <View style={styles.phrases}>
          {menu.map((condition, index) => (
            <Text key={condition} style={text}>
              <Text style={styles.highlight}>{condition}</Text>
              {index === menu.length - 1 ? menuSuffix : null}
            </Text>
          ))}
        </View>
        <View style={styles.phrases}>
          {!!travel && (
            <Text style={text}>
              <Text style={styles.highlight}>{travel}</Text> 이내의
            </Text>
          )}
          <Text style={text}>
            {purpose ? <><Text style={styles.highlight}>{purpose}</Text> </> : null}
            {!hasMenu && !travel && !purpose ? '카페 찾기' : '카페'}
          </Text>
        </View>
      </View>
    </Board>
  );
}

type ActionVariant = 'ink' | 'green' | 'line' | 'pale' | 'text';

// 디자인의 아이콘 달린 버튼(56 높이, 카드 안에서는 50 높이)
export function ActionButton({
  label,
  onPress,
  variant = 'ink',
  Icon,
  compact,
  loading,
  loadingLabel,
  disabled,
  accessibilityLabel,
  testID,
  style,
}: {
  label: string;
  onPress: () => void | Promise<void>;
  variant?: ActionVariant;
  Icon?: LucideIcon;
  compact?: boolean;
  loading?: boolean;
  loadingLabel?: string;
  disabled?: boolean;
  accessibilityLabel?: string;
  testID?: string;
  style?: StyleProp<ViewStyle>;
}) {
  const showProgress = useDelayedBusy(!!loading);
  const onDark = variant === 'ink' || variant === 'green';
  const color = onDark ? tokens.white : variant === 'text' ? tokens.textSecondary : tokens.ink;
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={loading && loadingLabel ? loadingLabel : accessibilityLabel ?? label}
      accessibilityLiveRegion="polite"
      accessibilityState={{ disabled: !!disabled || !!loading, busy: !!loading }}
      disabled={disabled || loading}
      onPress={onPress}
      style={[
        styles.action,
        compact && styles.actionCompact,
        styles[variant],
        disabled && !loading && styles.dim,
        style,
      ]}
    >
      {showProgress ? <ActivityIndicator color={color} />
        : Icon && <Icon size={compact ? 18 : 20} color={color} />}
      <Text style={[styles.actionLabel, (compact || variant === 'text') && styles.actionLabelCompact, { color }]}>
        {showProgress && loadingLabel ? loadingLabel : label}
      </Text>
    </Pressable>
  );
}

// 05 조건 칩: 하나만 고르면 검은 칩, 여러 개 고르는 커피 취향은 초록 테두리와 체크, segment는 이동 시간 칸
export function ChoiceChip({
  label,
  selected,
  onPress,
  multi,
  segment,
  disabled,
  Icon,
  testID,
}: {
  label: string;
  selected?: boolean;
  onPress: () => void;
  multi?: boolean;
  segment?: boolean;
  disabled?: boolean;
  Icon?: LucideIcon;
  testID?: string;
}) {
  const color = segment
    ? selected ? tokens.ink : tokens.muted
    : selected ? multi ? tokens.green : tokens.white : tokens.textSecondary;
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ selected: !!selected, disabled: !!disabled }}
      disabled={disabled}
      onPress={onPress}
      style={[
        segment ? styles.segmentItem : styles.chip,
        disabled && styles.dim,
        selected && (segment ? styles.segmentItemOn : multi ? styles.chipMultiOn : styles.chipOn),
      ]}
    >
      {multi && selected
        ? <Check size={16} color={tokens.green} />
        : Icon && <Icon size={16} color={color} />}
      <Text style={[segment ? styles.segmentText : styles.chipText, { color }]}>{label}</Text>
    </Pressable>
  );
}

// 05-L·05-E는 뒤로 대신 닫기(X)를 둔다.
export function RecommendationStatusHeader({ onClose }: { onClose: () => void }) {
  return (
    <View style={styles.statusHeader}>
      <Pressable accessibilityRole="button" accessibilityLabel="닫기" hitSlop={12} onPress={onClose}>
        <X size={24} color={tokens.ink} />
      </Pressable>
      <Text accessibilityRole="header" style={styles.statusTitle}>AI 추천</Text>
      <View style={styles.statusSpacer} />
    </View>
  );
}

// 05-N: 조건 화면 위에 띄우는 '맞는 카페 없음' 알림창
export function RecommendationEmptyDialog({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <View style={styles.scrim}>
        <View style={styles.dialog} accessibilityViewIsModal>
          <View style={styles.dialogIcon}>
            <Search size={28} color={tokens.textSecondary} />
          </View>
          <Text accessibilityRole="header" style={styles.dialogTitle}>조건에 맞는 카페가 없어요</Text>
          <Text style={styles.dialogText}>예산이나 이동 시간을 넓히면{'\n'}찾을 수 있어요.</Text>
          <ActionButton label="확인" onPress={onClose} compact style={styles.dialogButton} />
        </View>
      </View>
    </Modal>
  );
}

const font = { fontFamily: tokens.font };
const styles = StyleSheet.create({
  board: { paddingTop: 17, paddingBottom: 20, gap: 10, minHeight: 164 },
  boardCompact: { paddingHorizontal: 16, paddingTop: 13, paddingBottom: 14, gap: 9 },
  row: { flexDirection: 'row', gap: 6, alignItems: 'center' },
  boardLabel: { ...font, color: tokens.onDarkMuted, fontWeight: '600', fontSize: 13, lineHeight: 18.85, letterSpacing: -0.18 },
  phrases: { flexDirection: 'row', flexWrap: 'wrap', columnGap: 5 },
  summary: { ...font, color: tokens.white, fontWeight: '700', fontSize: 21, lineHeight: 32.55, letterSpacing: -0.63 },
  summaryCompact: { fontSize: 17, lineHeight: 26.35, letterSpacing: -0.51 },
  highlight: {
    color: tokens.deal,
    backgroundColor: tokens.recommend.highlight,
    textDecorationLine: 'underline',
    textDecorationColor: tokens.recommend.highlightLine,
  },
  action: {
    minHeight: tokens.size.action,
    borderRadius: tokens.radius.control,
    paddingHorizontal: 16,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    borderWidth: 1.5,
    borderColor: 'transparent',
  },
  actionCompact: { minHeight: 50, borderRadius: 14 },
  ink: { backgroundColor: tokens.ink, borderColor: tokens.ink },
  green: { backgroundColor: tokens.green, borderColor: tokens.green },
  line: { backgroundColor: tokens.white, borderColor: tokens.line },
  pale: { backgroundColor: tokens.surfaceTint, borderColor: tokens.surfaceTint },
  text: { minHeight: 44, backgroundColor: 'transparent' },
  dim: { opacity: 0.5 },
  actionLabel: { ...font, fontWeight: '700', fontSize: 17, lineHeight: 24.65, letterSpacing: -0.34 },
  actionLabelCompact: { fontSize: 16, lineHeight: 23.2, letterSpacing: -0.32 },
  chip: {
    height: 38,
    paddingHorizontal: 13.5,
    borderRadius: 19,
    borderWidth: 1.5,
    borderColor: tokens.line,
    backgroundColor: tokens.white,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  chipOn: { backgroundColor: tokens.ink, borderColor: tokens.ink },
  chipMultiOn: { backgroundColor: tokens.greenLight, borderColor: tokens.greenBright },
  chipText: { ...font, fontWeight: '600', fontSize: 15, lineHeight: 21.75, letterSpacing: -0.18 },
  segmentItem: { flex: 1, height: 40, borderRadius: 11, alignItems: 'center', justifyContent: 'center' },
  segmentItemOn: {
    backgroundColor: tokens.white,
    elevation: 1,
    shadowColor: tokens.ink,
    shadowOpacity: 0.14,
    shadowRadius: 1.5,
    shadowOffset: { width: 0, height: 1 },
  },
  segmentText: { ...font, fontWeight: '700', fontSize: 15, lineHeight: 21.75, letterSpacing: -0.18 },
  statusHeader: {
    height: tokens.size.header,
    paddingHorizontal: tokens.space.card,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  statusTitle: { ...font, flex: 1, fontSize: 17, lineHeight: 24.65, fontWeight: '700', letterSpacing: -0.18, color: tokens.ink, textAlign: 'center' },
  statusSpacer: { width: 24 },
  scrim: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 28, backgroundColor: tokens.recommend.dialogScrim },
  dialog: {
    width: '100%',
    maxWidth: 334,
    backgroundColor: tokens.white,
    paddingHorizontal: 22,
    paddingTop: 26,
    paddingBottom: 18,
    borderRadius: 24,
    elevation: 12,
    shadowColor: tokens.ink,
    shadowOpacity: 0.25,
    shadowRadius: 30,
    shadowOffset: { width: 0, height: 20 },
  },
  dialogIcon: {
    width: 56,
    height: 56,
    borderRadius: 28,
    alignSelf: 'center',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: tokens.surfaceTint,
  },
  dialogTitle: { ...font, marginTop: 15, color: tokens.ink, fontSize: 18, lineHeight: 24.3, letterSpacing: -0.36, fontWeight: '800', textAlign: 'center' },
  dialogText: { ...font, marginTop: 8, color: tokens.textSecondary, fontSize: 15, lineHeight: 22.5, letterSpacing: -0.18, textAlign: 'center' },
  dialogButton: { marginTop: 20 },
});
