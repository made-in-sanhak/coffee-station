import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { KeyboardTextInput as TextInput } from '../../components/common/KeyboardTextInput';
import type { RecommendationRequest } from '../../app/domain';
import { tokens } from '../../app/ui';
import { ChoiceChip } from './RecommendationUi';

export type Travel = Pick<RecommendationRequest, 'travelMode' | 'travelMinutes'>;

export const travelOptions = [
  { label: '도보 5분', travelMode: 'walk', travelMinutes: 5 },
  { label: '도보 10분', travelMode: 'walk', travelMinutes: 10 },
  { label: '차로 10분', travelMode: 'drive', travelMinutes: 10 },
] as const;

type Props = {
  value?: Travel | null;
  custom: string | null;
  invalid: boolean;
  onChange: (value: Travel | null, custom?: string | null) => void;
};

export function TravelPicker({ value, custom, invalid, onChange }: Props) {
  const current = value ?? { travelMode: 'walk', travelMinutes: 10 };
  return (
    <>
      <View style={styles.presets}>
        {travelOptions.map(({ label, travelMode, travelMinutes }) => {
          const selected = custom === null &&
            value?.travelMode === travelMode && value.travelMinutes === travelMinutes;
          return (
            <ChoiceChip key={label} label={label} segment selected={selected}
              onPress={() => onChange(selected ? null : { travelMode, travelMinutes })} />
          );
        })}
      </View>
      {custom !== null && (
        <View style={styles.directRow}>
          <View style={[styles.presets, styles.segment]}>
            <ChoiceChip label="도보" segment selected={current.travelMode === 'walk'}
              onPress={() => onChange({ ...current, travelMode: 'walk' }, custom)} />
            <ChoiceChip label="자동차" segment selected={current.travelMode === 'drive'}
              onPress={() => onChange({ ...current, travelMode: 'drive' }, custom)} />
          </View>
          <View style={[styles.timeBox, invalid && styles.timeBoxInvalid]}>
            <TextInput testID="travel-minutes" accessibilityLabel="이동 시간(분)"
              accessibilityHint="1분부터 60분까지 입력할 수 있어요"
              keyboardType="number-pad" returnKeyType="done" selectTextOnFocus
              value={custom} placeholder="1~60" placeholderTextColor={tokens.muted}
              onChangeText={text => onChange(current, text)}
              style={styles.timeInput} />
            <Text style={styles.unit}>분</Text>
          </View>
        </View>
      )}
      {invalid ? (
        <Text accessibilityRole="alert" style={[styles.hint, styles.error]}>
          이동 시간은 1~60분 사이의 정수로 입력해 주세요.
        </Text>
      ) : (
        <Text style={styles.hint}>
          {value === null ? '이동 시간 제한 없이 찾아요.'
            : value === undefined ? '기본은 도보 10분이에요. 선택한 시간을 다시 누르면 제한이 풀려요.'
            : '현재 위치에서 매장까지의 직선거리로 예상해요.'}
        </Text>
      )}
    </>
  );
}

const styles = StyleSheet.create({
  presets: { flexDirection: 'row', gap: 2, padding: 4, borderRadius: 14, backgroundColor: tokens.surfaceTint },
  directRow: { flexDirection: 'row', alignItems: 'center', gap: 12, flexWrap: 'wrap' },
  timeBox: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center',
    gap: 6, paddingHorizontal: 12, minHeight: 48,
    borderWidth: 1, borderRadius: 14, borderColor: tokens.line, backgroundColor: tokens.white,
  },
  timeBoxInvalid: { borderColor: tokens.red },
  error: { color: tokens.red },
  unit: { fontSize: 15, fontFamily: tokens.fontMedium, color: tokens.textSecondary },
  timeInput: {
    width: 54, textAlign: 'center', color: tokens.ink,
    fontSize: 17, fontFamily: tokens.fontSemibold, padding: 0, minHeight: 44,
  },
  segment: { flexGrow: 1, minWidth: 148 },
  hint: { color: tokens.muted, fontSize: 12, lineHeight: 18, fontFamily: tokens.font },
});
