import React, { useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Button, Notice, V2Price, V2Segment, formatMoney, tokens } from '../../app/ui';
import type { Menu } from '../../app/domain';
import { mockMenuOrderOptions } from '../../api/mocks/menuOrder';
import { env } from '../../utils/env';
import { sizeLabel } from '../map/exploreLogic';

const temperatures = [
  { value: 'ICE', label: '아이스' },
  { value: 'HOT', label: '핫' },
] as const;

function OrderCounter({ label, value, min, max, onChange, help }: {
  label: string;
  value: number;
  min: number;
  max: number;
  onChange: (value: number) => void;
  help?: string;
}) {
  return (
    <View style={styles.counterRow}>
      <View style={styles.counterInfo}>
        <Text style={styles.counterLabel}>{label}</Text>
        {help && <Text style={styles.meta}>{help}</Text>}
      </View>
      <View style={styles.counter}>
        {[-1, 1].map((delta, index) => {
          const next = value + delta;
          const disabled = next < min || next > max;
          return (
            <React.Fragment key={delta}>
              {index === 1 && <Text style={styles.count}>{value}</Text>}
              <Pressable accessibilityRole="button" accessibilityLabel={label + (delta < 0 ? ' 줄이기' : ' 늘리기')}
                accessibilityState={{ disabled }} disabled={disabled} onPress={() => onChange(next)} style={styles.step}>
                <Text style={[styles.stepText, disabled && styles.disabled]}>{delta < 0 ? '−' : '+'}</Text>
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
      <Pressable style={styles.scrim} accessibilityRole="button" accessibilityLabel="옵션 선택 닫기" onPress={onClose} />
      <View style={styles.sheet} accessibilityViewIsModal>
        <View style={styles.handle} />
        <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.content}>
          <View style={styles.headingRow}>
            <Text style={styles.heading}>{option.name}</Text>
            <V2Price amount={option.price} />
          </View>
          <Text style={styles.meta}>{cafeName} · {sizeLabel(option.size)}</Text>
          {canPreview ? (
            <>
              <Text style={styles.optionLabel}>온도</Text>
              <V2Segment items={choices} value={option.temperature} onChange={selectTemperature} />
              <OrderCounter label="샷 추가" value={shotCount} min={0} max={mockMenuOrderOptions.maxShots}
                help={'한 샷에 +' + formatMoney(mockMenuOrderOptions.shotPrice)} onChange={setShotCount} />
              <OrderCounter label="수량" value={quantity} min={1} max={mockMenuOrderOptions.maxQuantity} onChange={setQuantity} />
            </>
          ) : <Notice>일반 주문은 준비 중이에요.</Notice>}
        </ScrollView>
        <Button label={canPreview ? formatMoney(total) + ' · 주문서로' : '주문 준비 중'}
          disabled={!canPreview} onPress={() => { if (canPreview) onSubmit(option, shotCount, quantity); }} />
        {canPreview && <Text style={styles.footer}>결제 후 매장이 수락하면 제조를 시작해요</Text>}
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  scrim: { flex: 1, backgroundColor: tokens.scrim },
  sheet: { maxHeight: '74%', borderTopLeftRadius: 24, borderTopRightRadius: 24,
    paddingHorizontal: 20, paddingBottom: 26, paddingTop: 10, backgroundColor: tokens.white, gap: 10 },
  handle: { width: 40, height: 5, borderRadius: 3, alignSelf: 'center', backgroundColor: tokens.v2.stroke },
  content: { gap: 12, paddingVertical: 4 },
  headingRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 6 },
  heading: { flex: 1, color: tokens.ink, fontFamily: tokens.font, fontSize: 22, fontWeight: '800' },
  meta: { color: tokens.v2.muted, fontFamily: tokens.font, fontSize: 13, lineHeight: 19 },
  optionLabel: { color: tokens.v2.label, fontFamily: tokens.font, fontSize: 14, fontWeight: '700' },
  counterRow: { flexDirection: 'row', alignItems: 'center', gap: 8, borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: tokens.v2.stroke, paddingVertical: 10 },
  counterInfo: { flex: 1 },
  counterLabel: { color: tokens.ink, fontFamily: tokens.font, fontWeight: '700', fontSize: 16 },
  counter: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  step: { width: 38, height: 38, borderWidth: 1, borderColor: tokens.v2.stroke, borderRadius: 10,
    alignItems: 'center', justifyContent: 'center' },
  stepText: { color: tokens.ink, fontFamily: tokens.font, fontSize: 22 },
  count: { minWidth: 30, textAlign: 'center', color: tokens.ink, fontFamily: tokens.font, fontSize: 22, fontWeight: '700' },
  disabled: { color: tokens.v2.faint },
  footer: { color: tokens.v2.muted, fontFamily: tokens.font, fontSize: 13, textAlign: 'center' },
});
