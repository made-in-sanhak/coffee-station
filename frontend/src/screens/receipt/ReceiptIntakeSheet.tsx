import React, { useState } from 'react';
import {
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Check, Minus, Plus } from 'lucide-react-native';
import type { PurchaseInput } from '../../app/domain';
import { Button, tokens } from '../../app/ui';
import type { MockCalendarIntake } from '../../api/mocks/rewards';

export default function ReceiptIntakeSheet({
  drinks,
  onSkip,
  onRecord,
}: {
  drinks: PurchaseInput[];
  onSkip: () => void;
  onRecord: (items: MockCalendarIntake[]) => void;
}) {
  const [counts, setCounts] = useState(() => drinks.map(item => item.quantity));
  const total = counts.reduce(
    (sum, count, index) => sum + (drinks[index].caffeineMg ?? 0) * count,
    0,
  );
  const hasUnknown = drinks.some(
    (item, index) => counts[index] > 0 && item.caffeineMg === null,
  );
  const record = () =>
    onRecord(
      drinks.flatMap((item, index) => {
        const quantity = counts[index];
        if (!quantity) return [];
        return [
          {
            id: `mock-receipt-intake-${index}`,
            menuName: item.menuName,
            consumedAt: new Date().toISOString(),
            quantity,
            totalCaffeineMg:
              item.caffeineMg === null ? null : item.caffeineMg * quantity,
          },
        ];
      }),
    );
  const change = (index: number, amount: number) =>
    setCounts(current =>
      current.map((count, position) =>
        position === index
          ? Math.max(0, Math.min(drinks[index].quantity, count + amount))
          : count,
      ),
    );

  return (
    <Modal visible transparent animationType="slide" onRequestClose={onSkip}>
      <View style={styles.scrim}>
        <View style={styles.sheet}>
          <View style={styles.handle} />
          <ScrollView contentContainerStyle={styles.content}>
            <View style={styles.notice}>
              <Check size={18} color={tokens.green} />
              <Text style={styles.noticeLabel}>구매 캘린더에 저장했어요</Text>
            </View>
            <Text style={styles.title}>몇 잔을 직접 마셨나요?</Text>
            <Text style={styles.subtitle}>마신 잔만 카페인 기록에 더해요</Text>
            {drinks.map((item, index) => (
              <View key={index} style={styles.drink}>
                <View style={styles.description}>
                  <Text style={styles.name}>{item.menuName}</Text>
                  <Text style={styles.detail}>
                    구매 {item.quantity}잔 ·{' '}
                    {item.caffeineMg === null
                      ? '카페인 미등록'
                      : `한 잔에 ${item.caffeineMg}mg`}
                  </Text>
                </View>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={`${item.menuName} 마신 잔 수 줄이기`}
                  disabled={counts[index] === 0}
                  onPress={() => change(index, -1)}
                  style={styles.step}
                >
                  <Minus
                    size={18}
                    color={counts[index] ? tokens.text : tokens.textFaint}
                  />
                </Pressable>
                <Text style={styles.count}>{counts[index]}</Text>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={`${item.menuName} 마신 잔 수 늘리기`}
                  disabled={counts[index] >= item.quantity}
                  onPress={() => change(index, 1)}
                  style={styles.step}
                >
                  <Plus
                    size={18}
                    color={
                      counts[index] >= item.quantity
                        ? tokens.textFaint
                        : tokens.text
                    }
                  />
                </Pressable>
              </View>
            ))}
            <Button
              label={hasUnknown ? '마신 양 기록하기' : `${total}mg 기록하기`}
              onPress={record}
              disabled={counts.every(value => value === 0)}
            />
            <Button
              label="카페인 기록 건너뛰기"
              variant="quiet"
              onPress={onSkip}
            />
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  scrim: { flex: 1, justifyContent: 'flex-end', backgroundColor: tokens.scrim },
  sheet: {
    maxHeight: '88%',
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    backgroundColor: tokens.white,
  },
  handle: {
    alignSelf: 'center',
    marginTop: tokens.space.sm,
    width: 34,
    height: 4,
    borderRadius: 2,
    backgroundColor: tokens.border,
  },
  content: { gap: tokens.space.sm, padding: tokens.space.page },
  notice: { flexDirection: 'row', alignItems: 'center', gap: tokens.space.sm },
  noticeLabel: {
    fontFamily: tokens.font,
    fontWeight: '700',
    fontSize: 14,
    color: tokens.green,
    lineHeight: 20.3,
  },
  title: {
    fontFamily: tokens.fontExtrabold,
    fontSize: 22,
    lineHeight: 28.6,
    letterSpacing: -0.55,
    color: tokens.text,
  },
  subtitle: {
    fontFamily: tokens.font,
    fontSize: 15,
    lineHeight: 22.5,
    color: tokens.textSecondary,
  },
  drink: {
    minHeight: 66,
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.space.sm,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: tokens.border,
  },
  description: { flex: 1 },
  name: {
    fontFamily: tokens.font,
    fontWeight: '700',
    fontSize: 16,
    color: tokens.text,
  },
  detail: { fontFamily: tokens.font, fontSize: 13, color: tokens.muted },
  count: {
    fontFamily: tokens.fontNumbers,
    fontSize: 22,
    color: tokens.text,
    minWidth: 20,
    textAlign: 'center',
  },
  step: {
    width: 32,
    height: 32,
    borderWidth: 1,
    borderRadius: tokens.space.sm,
    borderColor: tokens.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
