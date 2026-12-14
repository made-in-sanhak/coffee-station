import React, { useRef, useState } from 'react';
import { ActivityIndicator, FlatList, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { Check, ChevronDown, ChevronLeft, ChevronRight } from 'lucide-react-native';
import type { Menu } from '../../app/domain';
import { Button, formatMoney, tokens } from '../../app/ui';
import { Pressable } from '../../components/common/Pressable';
import { useDelayedBusy } from '../../components/common/useDelayedBusy';
import { optionName, sizeLabel } from '../map/exploreLogic';
import { P, Row, Txt, s } from './ownerUi';

export function dealMenuName(menu: Menu) {
  return [optionName(menu.name, menu.temperature), menu.size && sizeLabel(menu.size)].filter(Boolean).join(' · ');
}

export function DealField({ label, value, onPress, loading = false }: {
  loading?: boolean;
  label: string;
  value: string;
  onPress?: () => void;
}) {
  const showProgress = useDelayedBusy(loading);
  const text = showProgress ? '메뉴를 불러오는 중' : value;
  return (
    <View style={styles.field}>
      <Txt size={13} bold>{label}</Txt>
      <Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityValue={{ text }} accessibilityState={{ busy: loading }}
        disabled={!onPress} onPress={onPress} style={styles.fieldButton}>
        <Txt size={15} style={s.grow}>{text}</Txt>
        {showProgress && <ActivityIndicator size="small" color={tokens.green} />}
        {onPress && <ChevronDown size={18} color={P.muted} />}
      </Pressable>
    </View>
  );
}

export function DealMenuPicker({ menus, selected, onSelect, onCancel }: {
  menus: Menu[];
  selected: string;
  onSelect: (menu: Menu) => void;
  onCancel: () => void;
}) {
  return (
    <>
      <Txt size={19} bold>대상 메뉴 선택</Txt>
      <FlatList style={styles.menuList} data={menus} keyExtractor={menu => menu.id}
        ListEmptyComponent={<Txt color={P.muted}>판매 중인 메뉴가 없어요.</Txt>}
        renderItem={({ item }) => {
          const checked = item.id === selected;
          const name = dealMenuName(item);
          return (
            <Pressable accessibilityRole="radio" accessibilityState={{ checked }}
              accessibilityLabel={name + ', 정가 ' + formatMoney(item.price)}
              onPress={() => onSelect(item)} style={[styles.menu, checked && styles.selected]}>
              <View style={s.grow}>
                <Txt bold={checked}>{name}</Txt>
                <Txt size={13} color={P.muted}>정가 {formatMoney(item.price)}</Txt>
              </View>
              {checked && <Check size={19} color={P.green} />}
            </Pressable>
          );
        }} />
      <Button label="취소" variant="quiet" onPress={onCancel} />
    </>
  );
}

const pad = (value: number) => String(value).padStart(2, '0');
const daysInMonth = (year: number, month: number) => new Date(Date.UTC(year, month, 0)).getUTCDate();

// 가운데 줄이 선택값이다. 스크롤 중에는 숫자가 바뀌는 순간에만 선택값을 갱신한다.
const Wheel = React.memo(function TimeWheel({ unit, first = 0, count, value, onChange, height, side }: {
  unit: string;
  first?: number;
  count: number;
  value: number;
  onChange: (value: number) => void;
  height: number;
  side: number;
}) {
  const scroll = useRef<React.ElementRef<typeof ScrollView>>(null);
  const initial = useRef({ x: 0, y: (value - first) * height }).current;
  const last = first + count - 1;
  const choose = (next: number) => {
    if (next < first || next > last) return;
    scroll.current?.scrollTo({ y: (next - first) * height, animated: false });
    onChange(next);
  };
  return (
    <View style={s.grow} accessible accessibilityRole="adjustable" accessibilityLabel={unit}
      accessibilityValue={{ min: first, max: last, now: value, text: pad(value) + unit }}
      accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
      onAccessibilityAction={({ nativeEvent }) => choose(value + (nativeEvent.actionName === 'increment' ? 1 : -1))}>
      <ScrollView ref={scroll} showsVerticalScrollIndicator={false} snapToInterval={height}
        decelerationRate="fast" overScrollMode="never" bounces={false} contentOffset={initial}
        contentContainerStyle={{ paddingVertical: side * height }} scrollEventThrottle={16}
        onScroll={({ nativeEvent }) => {
          const next = first + Math.round(nativeEvent.contentOffset.y / height);
          if (next >= first && next <= last && next !== value) onChange(next);
        }}>
        {Array.from({ length: count }, (_, index) => {
          const number = first + index;
          return (
            <Text key={number} onPress={() => choose(number)}
              style={[styles.number, { height, lineHeight: height }, value === number && styles.chosen]}>
              {pad(number)}{unit}
            </Text>
          );
        })}
      </ScrollView>
    </View>
  );
});

export function DealTimePicker({ label, value, onConfirm, onCancel }: {
  label: string;
  value: string;
  onConfirm: (time: string) => void;
  onCancel: () => void;
}) {
  const [y, m, d, h, min] = value.split(/[- :]/).map(Number);
  const [monthStart, setMonthStart] = useState(() => new Date(Date.UTC(y, m - 1, 1)));
  const [day, setDay] = useState(d);
  const [hour, setHour] = useState(h);
  const [minute, setMinute] = useState(min);
  const year = monthStart.getUTCFullYear();
  const month = monthStart.getUTCMonth() + 1;
  const { height, fontScale } = useWindowDimensions();
  const row = Math.max(44, Math.ceil(26 * fontScale));
  const side = height > 530 ? 2 : 1;
  const moveMonth = (diff: number) => {
    const next = new Date(Date.UTC(year, month - 1 + diff, 1));
    setDay(Math.min(day, daysInMonth(next.getUTCFullYear(), next.getUTCMonth() + 1)));
    setMonthStart(next);
  };
  return (
    <>
      <Txt size={19} bold>{label} 선택</Txt>
      <Row style={styles.month}>
        <Pressable accessibilityRole="button" accessibilityLabel="이전 달" style={styles.arrow}
          disabled={year === 2000 && month === 1} onPress={() => moveMonth(-1)}>
          <ChevronLeft color={P.text} size={20} />
        </Pressable>
        <Txt size={16} bold>{year}년 {month}월</Txt>
        <Pressable accessibilityRole="button" accessibilityLabel="다음 달" style={styles.arrow}
          disabled={year === 9998 && month === 12} onPress={() => moveMonth(1)}>
          <ChevronRight color={P.text} size={20} />
        </Pressable>
      </Row>
      <View style={[styles.wheels, { height: (side * 2 + 1) * row }]}>
        <View pointerEvents="none" style={[styles.band, { height: row, top: side * row }]} />
        <Wheel unit="일" first={1} key={year + '-' + month} count={daysInMonth(year, month)}
          value={day} onChange={setDay} height={row} side={side} />
        <Wheel unit="시" count={24} value={hour} onChange={setHour} height={row} side={side} />
        <Wheel unit="분" count={60} value={minute} onChange={setMinute} height={row} side={side} />
      </View>
      <Row style={styles.actions}>
        <Button label="취소" variant="quiet" onPress={onCancel} />
        <Button label="선택 완료" style={s.grow}
          onPress={() => onConfirm(year + '-' + pad(month) + '-' + pad(day) + ' ' + pad(hour) + ':' + pad(minute))} />
      </Row>
    </>
  );
}

const styles = StyleSheet.create({
  field: { gap: 6 },
  fieldButton: { flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: P.white,
    borderWidth: 1, borderColor: P.border, borderRadius: tokens.radius.control, minHeight: 50, padding: 13 },
  menuList: { marginVertical: 12, flexShrink: 1, maxHeight: 390 },
  menu: { flexDirection: 'row', alignItems: 'center', gap: 12, borderRadius: 12,
    paddingHorizontal: 14, paddingVertical: 11, backgroundColor: P.white, marginBottom: 6 },
  selected: { backgroundColor: P.soft },
  month: { justifyContent: 'space-between', marginVertical: 8 },
  arrow: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  wheels: { flexDirection: 'row', backgroundColor: P.white, borderRadius: 16, overflow: 'hidden' },
  band: { position: 'absolute', left: 6, right: 6, borderRadius: 12, backgroundColor: P.soft },
  number: { textAlign: 'center', color: P.muted, fontSize: 17, fontFamily: tokens.font, fontVariant: ['tabular-nums'], includeFontPadding: false },
  chosen: { fontWeight: '700', color: P.green },
  actions: { marginTop: 16, gap: 12 },
});
