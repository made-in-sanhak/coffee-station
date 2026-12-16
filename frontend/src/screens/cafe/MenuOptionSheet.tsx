import React, { useState } from 'react';
import { Modal, Pressable as NativePressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Pressable } from '../../components/common/Pressable';
import { Minus, Plus } from 'lucide-react-native';
import { Notice, SheetBottomInset, formatMoney, tokens } from '../../app/ui';
import type { Menu } from '../../app/domain';
import { ChoiceSegment, PriceText, fonts } from '../../components/map/ExploreParts';
import { optionName, sizeLabel } from '../map/exploreLogic';

const temperatures = [
  { value: 'ICE', label: '아이스' },
  { value: 'HOT', label: '핫' },
] as const;

function OrderCounter({ label, value, min, max, onChange }: {
  label: string;
  value: number;
  min: number;
  max: number;
  onChange: (value: number) => void;
}) {
  return (
    <View style={styles.counterRow}>
      <View style={styles.counterInfo}>
        <Text style={[fonts.p700, styles.counterLabel]}>{label}</Text>
      </View>
      <View style={styles.counter}>
        {[-1, 1].map((delta, index) => {
          const next = value + delta;
          const disabled = next < min || next > max;
          const Icon = delta < 0 ? Minus : Plus;
          return (
            <React.Fragment key={delta}>
              {index === 1 && <Text style={[fonts.n700, styles.count]}>{value}</Text>}
              <Pressable accessibilityRole="button" accessibilityLabel={label + (delta < 0 ? ' 줄이기' : ' 늘리기')}
                accessibilityState={{ disabled }} disabled={disabled} hitSlop={6} onPress={() => onChange(next)}
                style={styles.step}>
                <Icon size={18} color={disabled ? tokens.v2.faint : tokens.v2.label} strokeWidth={2} />
              </Pressable>
            </React.Fragment>
          );
        })}
      </View>
    </View>
  );
}

export default function MenuOptionSheet({ menu, menus, cafeName, cafeCanOrder, onClose, onSubmit }: {
  menu: Menu;
  menus: Menu[];
  cafeName: string;
  cafeCanOrder: boolean;
  onClose: () => void;
  onSubmit: (menu: Menu, quantity: number) => void;
}) {
  const [optionId, setOptionId] = useState(menu.id);
  const selectedOption = menus.find(item => item.id === optionId);
  const option = selectedOption ?? menu;
  const [quantity, setQuantity] = useState(1);
  const choices = temperatures.map(item => ({
    ...item,
    disabled: !menus.some(related => related.name === menu.name && related.size === menu.size && related.temperature === item.value),
  }));
  const selectTemperature = (temperature: string) => {
    const match = menus.find(item => item.name === menu.name && item.size === menu.size && item.temperature === temperature);
    if (match) setOptionId(match.id);
  };
  const total = option.price * quantity;
  const canOrder = cafeCanOrder && selectedOption?.canOrder === true;
  return (
    <Modal visible transparent animationType="slide" onRequestClose={onClose}>
      <NativePressable style={styles.scrim} accessibilityRole="button" accessibilityLabel="옵션 선택 닫기" onPress={onClose} />
      <View style={styles.sheet} accessibilityViewIsModal>
        <View style={styles.grab} />
        <ScrollView keyboardShouldPersistTaps="handled">
          <View style={styles.headingRow}>
            <Text style={[fonts.p800, styles.heading]}>{optionName(option.name, option.temperature)}</Text>
            <PriceText amount={option.price} size={28} unitSize={14} />
          </View>
          <Text style={[fonts.p400, styles.meta, styles.cafe]}>{cafeName} · {sizeLabel(option.size)}</Text>
          <View style={styles.section}>
            <Text style={[fonts.p700, styles.optionLabel]}>온도</Text>
            <ChoiceSegment<string> items={choices} value={option.temperature} onChange={selectTemperature} />
          </View>
          {canOrder ? (
            <OrderCounter label="수량" value={quantity} min={1} max={20} onChange={setQuantity} />
          ) : (
            <View style={styles.section}>
              <Notice>{cafeCanOrder ? '지금은 주문할 수 없는 메뉴예요.' : '지금은 이 매장에서 앱 주문을 할 수 없어요.'}</Notice>
            </View>
          )}
        </ScrollView>
        <Pressable accessibilityRole="button" accessibilityLabel={canOrder ? formatMoney(total) + ' · 주문서로' : '주문 불가'}
          accessibilityState={{ disabled: !canOrder }} disabled={!canOrder}
          onPress={canOrder ? () => onSubmit(option, quantity) : undefined}
          style={[styles.submit, !canOrder && styles.dim]}>
          {canOrder ? (
            <Text style={[fonts.n700, styles.submitAmount]}>
              {Math.round(total).toLocaleString('ko-KR')}
              <Text style={[fonts.p700, styles.submitText]}>원 · 주문서로</Text>
            </Text>
          ) : <Text style={[fonts.p700, styles.submitText]}>주문 불가</Text>}
        </Pressable>
        {canOrder && <Text style={[fonts.p400, styles.meta, styles.footer]}>결제 후 매장이 수락하면 제조를 시작해요</Text>}
        <SheetBottomInset />
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  scrim: { flex: 1, backgroundColor: tokens.explore.sheetScrim },
  sheet: {
    // 아래 여백 10 뒤에 SheetBottomInset(제스처 바 높이)이 붙습니다.
    maxHeight: '80%', borderTopLeftRadius: 28, borderTopRightRadius: 28,
    paddingHorizontal: 20, paddingBottom: 10, paddingTop: 10, backgroundColor: tokens.white,
  },
  grab: { width: 40, height: 5, borderRadius: 2.5, alignSelf: 'center', backgroundColor: tokens.v2.stroke, marginBottom: 16 },
  headingRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  heading: { flex: 1, color: tokens.ink, fontSize: 22, lineHeight: 28.6, letterSpacing: -0.55 },
  meta: { color: tokens.v2.muted, fontSize: 13, lineHeight: 18.85, letterSpacing: -0.18 },
  cafe: { marginTop: 1 },
  section: { marginTop: 21, gap: 8 },
  optionLabel: { color: tokens.v2.label, fontSize: 14, lineHeight: 20.3, letterSpacing: -0.18 },
  counterRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 22 },
  counterInfo: { flex: 1 },
  counterLabel: { color: tokens.ink, fontSize: 16, lineHeight: 23.2, letterSpacing: -0.18 },
  counter: {
    width: 132, height: 46, borderRadius: 14, borderWidth: 1.5, borderColor: tokens.v2.stroke, backgroundColor: tokens.white,
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 12.5,
  },
  step: { width: 22, height: 22, alignItems: 'center', justifyContent: 'center' },
  count: { flex: 1, textAlign: 'center', color: tokens.ink, fontSize: 22, letterSpacing: -0.18 },
  submit: {
    height: 56, marginTop: 16, borderRadius: 16, backgroundColor: tokens.green, alignItems: 'center', justifyContent: 'center',
  },
  submitAmount: { color: tokens.white, fontSize: 22 },
  submitText: { color: tokens.white, fontSize: 17, letterSpacing: -0.34 },
  dim: { opacity: 0.5 },
  footer: { marginTop: 9, textAlign: 'center' },
});
