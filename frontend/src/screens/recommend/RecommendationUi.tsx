import React from 'react';
import { Modal, StyleSheet, Text, View } from 'react-native';
import type { RecommendationRequest } from '../../app/domain';
import { Button, formatMoney, tokens } from '../../app/ui';
import { SocialIcon } from '../community/SocialParts';

type SummaryInput = Pick<RecommendationRequest, 'budget' | 'purposes' | 'tastes' | 'travelMinutes' | 'travelMode'>;

export function RecommendationSummary({ input, compact }: { input: SummaryInput; compact?: boolean }) {
  const budget = input.budget == null ? '예산 제한 없이' : formatMoney(input.budget) + ' 이하로';
  const purpose = input.purposes[0] ? input.purposes[0] + '하기 좋고 ' : '';
  const taste = input.tastes.length ? input.tastes.join(' · ') + ' 커피가 있는, ' : '';
  const travel = input.travelMinutes > 0 ? (input.travelMode === 'drive' ? '차로 ' : '도보 ') + input.travelMinutes + '분 안 ' : '';
  return (
    <View style={[styles.board, compact && styles.boardCompact]}>
      <View style={styles.row}>
        <SocialIcon name="sparkles" />
        <Text style={styles.boardLabel}>이렇게 찾아 볼게요</Text>
      </View>
      <Text style={[styles.summary, compact && styles.summaryCompact]}>
        <Text style={styles.highlight}>{budget}</Text> {purpose}
        {taste && <Text style={styles.highlight}>{taste}</Text>}
        {travel && <Text style={styles.highlight}>{travel}</Text>}카페
      </Text>
    </View>
  );
}

export function RecommendationEmptyDialog({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <View style={styles.scrim}>
        <View style={styles.dialog} accessibilityViewIsModal>
          <Text accessibilityRole="header" style={styles.dialogTitle}>조건에 맞는 카페가 없어요</Text>
          <Text style={styles.dialogText}>예산이나 이동 시간을 넓히면{'\n'}찾을 수 있어요.</Text>
          <Button label="확인" onPress={onClose} />
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  board: { backgroundColor: tokens.board, borderRadius: 20, padding: 18, gap: 12, minHeight: 152 },
  boardCompact: { minHeight: 110, gap: 8, padding: 16 },
  row: { flexDirection: 'row', gap: 6, alignItems: 'center' },
  boardLabel: { fontFamily: tokens.font, color: tokens.onDarkMuted, fontWeight: '600', fontSize: 13 },
  summary: { fontFamily: tokens.font, color: tokens.white, fontWeight: '700', fontSize: 21, lineHeight: 29, letterSpacing: -0.35 },
  summaryCompact: { fontSize: 17, lineHeight: 24 },
  highlight: { color: tokens.deal },
  scrim: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24, backgroundColor: tokens.scrim },
  dialog: { width: '100%', maxWidth: 344, backgroundColor: tokens.white, padding: 24, borderRadius: 22, gap: 14 },
  dialogTitle: { color: tokens.ink, fontFamily: tokens.font, fontSize: 18, fontWeight: '800', textAlign: 'center' },
  dialogText: { color: tokens.v2.label, fontFamily: tokens.font, fontSize: 15, lineHeight: 22, textAlign: 'center' },
});
