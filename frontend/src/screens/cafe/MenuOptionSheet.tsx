import React, { useState } from 'react';
import { Modal, Pressable as NativePressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Pressable } from '../../components/common/Pressable';
import { Minus, Plus } from 'lucide-react-native';
import { Notice, SheetBottomInset, formatMoney, tokens } from '../../app/ui';
import type { Menu } from '../../app/domain';
import { mockMenuOrderOptions } from '../../api/mocks/menuOrder';
import { env } from '../../utils/env';
import { ChoiceSegment, PriceText, fonts } from '../../components/map/ExploreParts';
import { optionName, sizeLabel } from '../map/exploreLogic';

const temperatures = [
  { value: 'ICE', label: '아이스' },
  { value: 'HOT', label: '핫' },
] as const;

// 샷 추가·수량 줄(03-B): 오른쪽 흰 상자 안에 − 숫자 + 를 둡니다.
function OrderCounter({ label, value, min, max, onChange, help, divider = false }: {
  label: string;
  value: number;
  min: number;
  max: number;
  onChange: (value: number) => void;
  help?: string;
  divider?: boolean;
}) {
  return (
    <View style={[styles.counterRow, divider && styles.counterDivider]}>
      <View style={styles.counterInfo}>
        <Text style={[fonts.p700, styles.counterLabel]}>{label}</Text>
        {help && <Text style={[fonts.p400, styles.meta]}>{help}</Text>}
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

export default function MenuOptionSheet({ menu, menus, cafeName, onClose, onSubmit }: {
  menu: Menu;
  menus: Menu[];
  cafeName: string;
  onClose: () => void;
  onSubmit: (menu: Menu, shotCount: number, quantity: number) => void;
}) {
  const [option, setOption] = useState(menu);
  const [shotCount, setShotCount] = useState(0);
  const [quantity, setQuantity] = useState(1);
  const choices = temperatures.map(item => ({
    ...item,
    disabled: !menus.some(related => related.name === menu.name && related.size === menu.size && related.temperature === item.value),
  }));
  const selectTemperature = (temperature: string) => {
    const match = menus.find(item => item.name === menu.name && item.size === menu.size && item.temperature === temperature);
    if (match) setOption(match);
  };
  const total = (option.price + mockMenuOrderOptions.shotPrice * shotCount) * quantity;
  const canPreview = env.useMockApi && Number.isFinite(total) && total >= 0;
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
          {canPreview ? (
            <>
              <View style={styles.section}>
                <Text style={[fonts.p700, styles.optionLabel]}>온도</Text>
                <ChoiceSegment<string> items={choices} value={option.temperature} onChange={selectTemperature} />
              </View>
              <OrderCounter label="샷 추가" value={shotCount} min={0} max={mockMenuOrderOptions.maxShots}
                help={'한 샷에 +' + formatMoney(mockMenuOrderOptions.shotPrice)} onChange={setShotCount} />
              <OrderCounter label="수량" value={quantity} min={1} max={mockMenuOrderOptions.maxQuantity}
                onChange={setQuantity} divider />
            </>
          ) : <View style={styles.section}><Notice>일반 주문은 준비 중이에요.</Notice></View>}
        </ScrollView>
        <Pressable accessibilityRole="button" accessibilityLabel={canPreview ? formatMoney(total) + ' · 주문서로' : '주문 준비 중'}
          accessibilityState={{ disabled: !canPreview }} disabled={!canPreview}
          onPress={() => { if (canPreview) onSubmit(option, shotCount, quantity); }}
          style={[styles.submit, !canPreview && styles.dim]}>
          {canPreview ? (
            <Text style={[fonts.n700, styles.submitAmount]}>
              {Math.round(total).toLocaleString('ko-KR')}
              <Text style={[fonts.p700, styles.submitText]}>원 · 주문서로</Text>
            </Text>
          ) : <Text style={[fonts.p700, styles.submitText]}>주문 준비 중</Text>}
        </Pressable>
        {canPreview && <Text style={[fonts.p400, styles.meta, styles.footer]}>결제 후 매장이 수락하면 제조를 시작해요</Text>}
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
  counterDivider: { marginTop: 14, paddingVertical: 14, borderTopWidth: 1, borderTopColor: tokens.v2.pale },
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
