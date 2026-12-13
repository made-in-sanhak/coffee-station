import React, { useRef, useState } from 'react';
import {
  Modal,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Pressable } from '../../components/common/Pressable';
import { CircleCheck, Minus, Plus } from 'lucide-react-native';
import type { PurchaseInput } from '../../app/domain';
import { SheetBottomInset, tokens } from '../../app/ui';
import type { IntakeInput } from '../../api/caffeine';

export default function ReceiptIntakeSheet({
  drinks,
  onSkip,
  onCheckRecords,
  onRecord,
}: {
  drinks: PurchaseInput[];
  onSkip: () => void;
  onCheckRecords: () => void;
  onRecord: (items: IntakeInput[]) => void | Promise<void>;
}) {
  const [counts, setCounts] = useState(() => drinks.map(item => item.quantity));
  const running = useRef(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const total = counts.reduce(
    (sum, count, index) => sum + (drinks[index].caffeineMg ?? 0) * count,
    0,
  );
  const hasUnknown = drinks.some(
    (item, index) => counts[index] > 0 && item.caffeineMg === null,
  );
  const record = async () => {
    if (running.current) return;
    running.current = true;
    setSaving(true);
    try {
      await onRecord(drinks.flatMap((item, index): IntakeInput[] => counts[index] ? [{
        source: 'manual',
        menuName: item.menuName,
        consumedAt: new Date(item.purchasedAt).toISOString(),
        quantity: counts[index],
        ...(item.caffeineMg === null ? {} : { labelCaffeineMg: item.caffeineMg }),
      }] : []));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : '카페인 기록을 저장하지 못했어요.');
    } finally {
      running.current = false;
      setSaving(false);
    }
  };
  const change = (index: number, amount: number) =>
    setCounts(current =>
      current.map((count, position) =>
        position === index
          ? Math.max(0, Math.min(drinks[index].quantity, count + amount))
          : count,
      ),
    );

  const blocked = saving || counts.every(value => value === 0);
  const countsLocked = saving || error !== null;
  const close = () => {
    if (!running.current) (error ? onCheckRecords : onSkip)();
  };
  const closeLabel = error ? '카페인 기록 확인하기' : '카페인 기록 건너뛰기';

  return (
    <Modal visible transparent animationType="slide" onRequestClose={close}>
      <View style={styles.scrim}>
        <View style={styles.sheet}>
          <View style={styles.handle} />
          <ScrollView contentContainerStyle={styles.content}>
            <View style={styles.notice}>
              <CircleCheck size={18} color={tokens.green} />
              <Text style={styles.noticeLabel}>구매 캘린더에 저장했어요</Text>
            </View>
            <Text style={styles.title}>몇 잔을 직접 마셨나요?</Text>
            <Text style={styles.subtitle}>마신 잔만 영수증의 결제 시각으로 기록해요.</Text>
            <View style={styles.drinks}>
              {drinks.map((item, index) => (
                <View
                  key={index}
                  style={[styles.drink, index > 0 && styles.drinkDivider]}
                >
                  <View style={styles.description}>
                    <Text style={styles.name}>{item.menuName}</Text>
                    <Text style={styles.detail}>
                      구매 {item.quantity}잔 ·{' '}
                      {item.caffeineMg === null ? (
                        '카페인 미등록'
                      ) : (
                        <>
                          한 잔에{' '}
                          <Text style={styles.detailMg}>
                            {item.caffeineMg}mg
                          </Text>
                        </>
                      )}
                    </Text>
                  </View>
                  <View style={styles.stepper}>
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={`${item.menuName} 마신 잔 수 줄이기`}
                      disabled={countsLocked || counts[index] === 0}
                      hitSlop={6}
                      onPress={() => change(index, -1)}
                      style={styles.step}
                    >
                      <Minus
                        size={18}
                        color={
                          counts[index] ? tokens.textSecondary : tokens.textFaint
                        }
                      />
                    </Pressable>
                    <Text style={styles.count}>{counts[index]}</Text>
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={`${item.menuName} 마신 잔 수 늘리기`}
                      disabled={countsLocked || counts[index] >= item.quantity}
                      hitSlop={6}
                      onPress={() => change(index, 1)}
                      style={styles.step}
                    >
                      <Plus
                        size={18}
                        color={
                          counts[index] >= item.quantity
                            ? tokens.textFaint
                            : tokens.textSecondary
                        }
                      />
                    </Pressable>
                  </View>
                </View>
              ))}
            </View>
            {error && (
              <Text accessibilityRole="alert" style={styles.subtitle}>
                {error}{'\n'}일부 또는 전체가 이미 저장됐을 수 있어요. 다시 시도하거나 카페인 기록을 확인해 주세요.
              </Text>
            )}
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={
                saving ? '카페인 기록 저장 중' : error ? '카페인 기록 다시 저장' : hasUnknown ? '마신 양 기록하기' : `${total}mg 기록하기`
              }
              accessibilityState={{ disabled: blocked }}
              disabled={blocked}
              onPress={record}
              style={[
                styles.record,
                blocked && styles.dim,
              ]}
            >
              {saving || error || hasUnknown ? (
                <Text style={styles.recordLabel}>{saving ? '저장 중' : error ? '다시 시도' : '마신 양 기록하기'}</Text>
              ) : (
                <Text style={styles.recordLabel}>
                  <Text style={styles.recordMg}>{total}mg</Text> 기록하기
                </Text>
              )}
            </Pressable>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={closeLabel}
              disabled={saving}
              onPress={close}
              style={styles.skip}
            >
              <Text style={styles.skipLabel}>{closeLabel}</Text>
            </Pressable>
          </ScrollView>
          <SheetBottomInset />
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  scrim: {
    flex: 1,
    justifyContent: 'flex-end',
    backgroundColor: tokens.reward.sheetScrim,
  },
  sheet: {
    maxHeight: '88%',
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    backgroundColor: tokens.white,
  },
  handle: {
    alignSelf: 'center',
    marginTop: 10,
    width: 40,
    height: 5,
    borderRadius: 2.5,
    backgroundColor: tokens.border,
  },
  // 손잡이 아래 14, 옆 20. 건너뛰기 아래는 홈 표시줄까지 여유를 둡니다.
  content: {
    paddingTop: 14,
    paddingHorizontal: tokens.space.page,
    paddingBottom: tokens.space.md,
  },
  notice: { flexDirection: 'row', alignItems: 'center', gap: tokens.space.sm },
  noticeLabel: {
    fontFamily: tokens.font,
    fontWeight: '700',
    fontSize: 14,
    lineHeight: 20.3,
    letterSpacing: -0.18,
    color: tokens.green,
  },
  title: {
    marginTop: tokens.space.md,
    fontFamily: tokens.fontExtrabold,
    fontSize: 22,
    lineHeight: 28.6,
    letterSpacing: -0.55,
    color: tokens.text,
  },
  subtitle: {
    marginTop: tokens.space.xs,
    fontFamily: tokens.font,
    fontSize: 15,
    lineHeight: 22.5,
    letterSpacing: -0.18,
    color: tokens.textSecondary,
  },
  drinks: { marginTop: tokens.space.md },
  drink: {
    minHeight: 74,
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.space.md,
    paddingVertical: 14,
  },
  drinkDivider: {
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: tokens.border,
  },
  description: { flex: 1 },
  name: {
    fontFamily: tokens.font,
    fontWeight: '700',
    fontSize: 16,
    lineHeight: 23.2,
    letterSpacing: -0.18,
    color: tokens.text,
  },
  detail: {
    fontFamily: tokens.font,
    fontSize: 13,
    lineHeight: 18.85,
    letterSpacing: -0.18,
    color: tokens.muted,
  },
  detailMg: {
    fontFamily: tokens.fontNumbers,
    fontSize: 15,
    letterSpacing: 0,
    color: tokens.text,
  },
  // 132x46 한 덩어리 조절기: − 숫자 +
  stepper: {
    width: 132,
    height: 46,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
    borderRadius: 14,
    borderWidth: 1.5,
    borderColor: tokens.border,
    backgroundColor: tokens.white,
  },
  step: {
    width: 18,
    height: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  count: {
    fontFamily: tokens.fontNumbers,
    fontSize: 22,
    lineHeight: 31.9,
    color: tokens.text,
    minWidth: 20,
    textAlign: 'center',
  },
  record: {
    marginTop: tokens.space.card,
    minHeight: tokens.size.action,
    borderRadius: tokens.radius.control,
    backgroundColor: tokens.ink,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: tokens.space.page,
  },
  dim: { opacity: 0.5 },
  recordLabel: {
    fontFamily: tokens.font,
    fontWeight: '700',
    fontSize: 17,
    letterSpacing: -0.34,
    color: tokens.white,
  },
  recordMg: {
    fontFamily: tokens.fontNumbers,
    fontWeight: 'normal',
    fontSize: 22,
    letterSpacing: 0,
  },
  skip: {
    marginTop: tokens.space.sm,
    minHeight: 40,
    alignItems: 'center',
    justifyContent: 'center',
  },
  skipLabel: {
    fontFamily: tokens.font,
    fontWeight: '700',
    fontSize: 16,
    lineHeight: 23.2,
    letterSpacing: -0.32,
    color: tokens.textSecondary,
  },
});
