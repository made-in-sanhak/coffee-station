import React, { useState } from 'react';
import { StyleSheet, Text, TextInput, View, type StyleProp, type TextInputProps, type TextStyle } from 'react-native';
import { useDelayedBusy } from '../../components/common/useDelayedBusy';
import { sizeLabel, temperatureLabel } from '../map/exploreLogic';
import { Pressable } from '../../components/common/Pressable';
import Svg, { Circle, Line, Path } from 'react-native-svg';
import { Check, ChevronLeft, Minus, Plus, Search, X, type LucideIcon } from 'lucide-react-native';
import { useResource } from '../../app/api';
import type { Cafe, Menu } from '../../app/domain';
import { Empty, tokens } from '../../app/ui';

const weekdays = ['일', '월', '화', '수', '목', '금', '토'];

export function shiftDate(date: string, days: number) {
  const value = new Date(date + 'T00:00:00Z');
  value.setUTCDate(value.getUTCDate() + days);
  return value.toISOString().slice(0, 10);
}

export function monthDay(date: string) {
  const [, month, day] = date.split('-').map(Number);
  return `${month}월 ${day}일`;
}

export function dayLabel(date: string) {
  return `${monthDay(date)} ${weekdays[new Date(date + 'T00:00:00Z').getUTCDay()]}요일`;
}

export function meridiemTime(time: string) {
  const match = /^(\d{2}):(\d{2})$/.exec(time);
  if (!match) return time;
  const hour = Number(match[1]);
  return `${hour < 12 ? '오전' : '오후'} ${hour % 12 || 12}:${match[2]}`;
}

// 화면 표시용 단위. 서버는 잔·캔을 구분하지 않고 수량만 저장한다.
export function servingUnit(name: string) {
  if (/캔|에너지|드링크/.test(name)) return '캔';
  if (/병/.test(name)) return '병';
  return '잔';
}

// 21-1 연료계: 0~기준 반원, 기준의 3/4(300mg)부터 빨간 구간.
export function CaffeineGauge({ value, max, failed }: {
  value: number | null;
  max: number | null;
  failed?: boolean;
}) {
  const ready = value !== null && max !== null;
  const ratio = ready && max > 0 ? Math.min(1, Math.max(0, value / max)) : 0;
  const point = (fraction: number, radius: number) => {
    const angle = Math.PI * (1 - fraction);
    return { x: 150 + Math.cos(angle) * radius, y: 150 - Math.sin(angle) * radius };
  };
  const tip = point(ratio, 116);
  const needle = point(ratio, 76);
  const danger = point(0.75, 116);
  return (
    <View style={gauge.frame} accessible accessibilityState={{ busy: !ready && !failed }}
      accessibilityLabel={failed ? '섭취 기록을 확인하지 못했어요.' : !ready ? '섭취 기록을 불러오는 중입니다.' : `기준 ${max}mg 중 ${value}mg`}>
      <Svg width={300} height={170} viewBox="0 0 300 170">
        <Path d="M34 150 A116 116 0 0 1 266 150" stroke={tokens.white} strokeOpacity={0.12}
          strokeWidth={16} fill="none" strokeLinecap="round" />
        <Path d={`M${danger.x} ${danger.y} A116 116 0 0 1 266 150`} stroke={tokens.sale} strokeOpacity={0.55}
          strokeWidth={16} fill="none" />
        {ratio > 0 && <Path d={`M34 150 A116 116 0 0 1 ${tip.x} ${tip.y}`} stroke={tokens.deal} strokeWidth={16}
          fill="none" strokeLinecap="round" />}
        {[0, 1, 2, 3, 4, 5, 6, 7, 8].map(tick => {
          const outer = point(tick / 8, 94);
          const inner = point(tick / 8, 84);
          return <Line key={tick} x1={outer.x} y1={outer.y} x2={inner.x} y2={inner.y} stroke={tokens.white}
            strokeOpacity={tick % 2 ? 0.25 : 0.5} strokeWidth={2} />;
        })}
        {ready && <Line x1={150} y1={150} x2={needle.x} y2={needle.y} stroke={tokens.white} strokeWidth={4} strokeLinecap="round" />}
        <Circle cx={150} cy={150} r={9} fill={tokens.white} />
        {ratio > 0 && <Circle cx={tip.x} cy={tip.y} r={5} fill={tokens.white} />}
      </Svg>
      <Text style={[gauge.scale, gauge.min]}>0</Text>
      <Text style={[gauge.scale, gauge.max]}>{max ?? '—'}</Text>
    </View>
  );
}

type SegmentItem<T> = { value: T; label: string; Icon?: LucideIcon; detail?: string };
export function PillSegment<T extends string>({ items, value, onChange, disabled }: {
  items: ReadonlyArray<SegmentItem<T>>;
  value: T | null | undefined;
  onChange: (value: T) => void;
  disabled?: boolean;
}) {
  return (
    <View style={segment.track}>
      {items.map(({ value: itemValue, label, Icon, detail }) => {
        const active = itemValue === value;
        return (
          <Pressable key={itemValue} accessibilityRole="button" accessibilityLabel={label}
            accessibilityState={{ selected: active, disabled: !!disabled }} disabled={disabled}
            onPress={() => onChange(itemValue)} style={[segment.item, active && segment.active]}>
            {Icon && <Icon size={16} color={active ? tokens.ink : tokens.muted} />}
            <Text numberOfLines={1} style={[segment.label, active && segment.labelActive]}>
              {label}{active && detail ? ' · ' : ''}
              {active && detail ? <Text style={segment.detail}>{detail}</Text> : null}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

export function Stepper({ value, onChange, disabled, tall, label = '마신 양', testID }: {
  value: string;
  onChange: (value: string) => void;
  disabled?: boolean;
  tall?: boolean;
  label?: string;
  testID?: string;
}) {
  const count = /^\d+$/.test(value.trim()) ? Number(value) : 0;
  const lessDisabled = !!disabled || count <= 1;
  const moreDisabled = !!disabled || count >= 100;
  return (
    <View style={[stepper.box, tall && stepper.tall]}>
      <Pressable accessibilityRole="button" accessibilityLabel={`${label} 줄이기`}
        accessibilityState={{ disabled: lessDisabled }} disabled={lessDisabled} hitSlop={8}
        onPress={() => onChange(String(count - 1))}>
        <Minus size={18} color={lessDisabled ? tokens.textFaint : tokens.textSecondary} />
      </Pressable>
      <Text testID={testID} accessibilityLabel={`${label} ${count || '미정'}`} style={stepper.value}>{count || '–'}</Text>
      <Pressable accessibilityRole="button" accessibilityLabel={`${label} 늘리기`}
        accessibilityState={{ disabled: moreDisabled }} disabled={moreDisabled} hitSlop={8}
        onPress={() => onChange(String(count + 1))}>
        <Plus size={18} color={moreDisabled ? tokens.textFaint : tokens.textSecondary} />
      </Pressable>
    </View>
  );
}

export function CheckBox({ checked, onPress, disabled, label }: {
  checked: boolean;
  onPress: () => void;
  disabled?: boolean;
  label: string;
}) {
  return (
    <Pressable accessibilityRole="checkbox" accessibilityLabel={label}
      accessibilityState={{ checked, disabled: !!disabled }} disabled={disabled} hitSlop={10} onPress={onPress}
      style={[check.box, checked ? check.on : check.off]}>
      {checked && <Check size={16} color={tokens.white} strokeWidth={3} />}
    </Pressable>
  );
}

export function InputBox({ Icon, iconSize, suffix, compact, inputStyle, onFocus, onBlur, ...props }: TextInputProps & {
  Icon?: LucideIcon;
  iconSize?: number;
  suffix?: string;
  compact?: boolean;
  inputStyle?: StyleProp<TextStyle>;
}) {
  const [focused, setFocused] = useState(false);
  return (
    <View style={[input.box, compact && input.compact, focused && input.focused]}>
      {Icon && <Icon size={iconSize ?? (compact ? 18 : 20)} color={tokens.ink} />}
      <TextInput placeholderTextColor={tokens.textFaint} style={[input.text, inputStyle]}
        onFocus={event => { setFocused(true); onFocus?.(event); }}
        onBlur={event => { setFocused(false); onBlur?.(event); }} {...props} />
      {suffix ? <Text style={input.suffix}>{suffix}</Text> : null}
    </View>
  );
}

export function FieldLabel({ label, optional }: { label: string; optional?: boolean }) {
  return (
    <View style={field.row}>
      <Text style={field.label}>{label}</Text>
      {optional && <Text style={field.optional}>선택</Text>}
    </View>
  );
}

export function Badge({ label, tone }: { label: string; tone?: 'amber' }) {
  return (
    <View style={[badge.box, tone === 'amber' && badge.amber]}>
      <Text style={[badge.text, tone === 'amber' && badge.amberText]}>{label}</Text>
    </View>
  );
}

export function EntryHeader({ title, icon, onPress, disabled }: {
  title: string;
  icon: 'close' | 'back';
  onPress: () => void;
  disabled?: boolean;
}) {
  const Icon = icon === 'close' ? X : ChevronLeft;
  return (
    <View style={header.bar}>
      <Pressable accessibilityRole="button" accessibilityLabel={icon === 'close' ? '기록 닫기' : '이전 단계'}
        accessibilityState={{ disabled: !!disabled }} disabled={disabled} hitSlop={12} onPress={onPress}
        style={header.side}>
        <Icon size={24} color={disabled ? tokens.textFaint : tokens.ink} />
      </Pressable>
      <Text numberOfLines={1} style={header.title}>{title}</Text>
      <View style={header.side} />
    </View>
  );
}

export function ActionButton({ label, onPress, Icon, disabled }: {
  label: string;
  onPress: () => void;
  Icon?: LucideIcon;
  disabled?: boolean;
}) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ disabled: !!disabled }}
      disabled={disabled} onPress={onPress} style={[action.button, disabled && action.dim]}>
      {Icon && <Icon size={20} color={tokens.white} />}
      <Text style={action.label}>{label}</Text>
    </Pressable>
  );
}

export function TextButton({ label, onPress, disabled, Icon }: {
  label: string;
  onPress: () => void;
  disabled?: boolean;
  Icon?: LucideIcon;
}) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ disabled: !!disabled }}
      disabled={disabled} hitSlop={6} onPress={onPress} style={[link.row, disabled && link.dim]}>
      {Icon && <Icon size={16} color={tokens.green} />}
      <Text style={link.label}>{label}</Text>
    </Pressable>
  );
}

function ResultRow({ label, onPress, disabled }: { label: string; onPress: () => void; disabled?: boolean }) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ disabled: !!disabled }}
      disabled={disabled} onPress={onPress} style={[link.result, disabled && link.dim]}>
      <Text numberOfLines={1} style={link.resultLabel}>{label}</Text>
    </Pressable>
  );
}

// 매장을 먼저 찾고 그 매장의 메뉴 옵션을 고른다. 고른 메뉴의 함량은 서버가 계산한다.
export function MenuSearch({ locked, onChoose, onClose }: {
  locked: boolean;
  onChoose: (menu: Menu, cafeName: string) => void;
  onClose?: () => void;
}) {
  const [cafeQuery, setCafeQuery] = useState('');
  const [menuQuery, setMenuQuery] = useState('');
  const [cafe, setCafe] = useState<Cafe | null>(null);
  const cafes = useResource<Cafe[]>('/api/cafes', { query: cafeQuery.trim() }, !cafe && !!cafeQuery.trim());
  const menus = useResource<Menu[]>(`/api/cafes/${encodeURIComponent(cafe?.id ?? '')}/menus`, undefined, !!cafe);
  const showCafeLoading = useDelayedBusy(cafes.loading);
  const showMenuLoading = useDelayedBusy(menus.loading);
  const matchingMenus = (menus.data ?? []).filter(item => item.name.replace(/\s/g, '').toLowerCase()
    .includes(menuQuery.replace(/\s/g, '').toLowerCase()));
  return (
    <View style={link.search}>
      {cafe ? (
        <>
          <TextButton label={`${cafe.name} · 매장 변경`} disabled={locked} onPress={() => setCafe(null)} />
          <InputBox Icon={Search} accessibilityLabel="메뉴 검색" placeholder="메뉴 이름 (예: 카페라떼)"
            value={menuQuery} onChangeText={setMenuQuery} maxLength={100} editable={!locked} />
          {showMenuLoading && <Text style={link.status}>메뉴를 불러오는 중입니다.</Text>}
          {menus.error && <Empty message={menus.error} onRetry={menus.reload} />}
          {menus.data && !matchingMenus.length && <Text style={link.status}>검색한 메뉴가 없습니다.</Text>}
          {matchingMenus.slice(0, 12).map(item => (
            <ResultRow key={item.id} label={`${item.name} · ${sizeLabel(item.size)} ${temperatureLabel(item.temperature)}`} disabled={locked}
              onPress={() => { if (!locked) onChoose(item, cafe.name); }} />
          ))}
          {matchingMenus.length > 12 && <Text style={link.status}>메뉴명으로 검색하면 더 좁혀 볼 수 있어요.</Text>}
        </>
      ) : (
        <>
          <InputBox Icon={Search} accessibilityLabel="매장 검색" placeholder="매장 메뉴 검색 (예: 메가커피)"
            value={cafeQuery} onChangeText={setCafeQuery} maxLength={100} editable={!locked} />
          {showCafeLoading && <Text style={link.status}>매장을 불러오는 중입니다.</Text>}
          {!!cafeQuery.trim() && cafes.error && <Empty message={cafes.error} onRetry={cafes.reload} />}
          {cafes.data?.length === 0 && <Text style={link.status}>검색한 매장이 없습니다.</Text>}
          {cafes.data?.slice(0, 8).map(item => (
            <ResultRow key={item.id} label={item.name} disabled={locked}
              onPress={() => { if (!locked) { setCafe(item); setMenuQuery(''); } }} />
          ))}
        </>
      )}
      {onClose && <TextButton label="메뉴 검색 닫기" disabled={locked} onPress={onClose} />}
    </View>
  );
}

const gauge = StyleSheet.create({
  frame: { width: 300, height: 170 },
  scale: { position: 'absolute', top: 157, fontFamily: tokens.font, fontWeight: '700', fontSize: 12, lineHeight: 14.4, color: tokens.white, opacity: 0.55 },
  min: { left: 26 },
  max: { left: 251 },
});

const segment = StyleSheet.create({
  track: { flexDirection: 'row', gap: 2, padding: 4, minHeight: 48, borderRadius: 14, backgroundColor: tokens.surfaceTint },
  item: { flex: 1, minHeight: 40, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, borderRadius: 11, paddingHorizontal: 6 },
  active: { backgroundColor: tokens.white, elevation: 1, shadowColor: tokens.ink },
  label: { fontFamily: tokens.font, fontWeight: '700', fontSize: 15, lineHeight: 21.75, letterSpacing: -0.18, color: tokens.muted },
  labelActive: { color: tokens.ink },
  detail: { fontFamily: tokens.fontNumbers, fontSize: 16, color: tokens.ink },
});

const stepper = StyleSheet.create({
  box: { width: 132, height: 46, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 14, borderRadius: 14, borderWidth: 1.5, borderColor: tokens.line, backgroundColor: tokens.white },
  tall: { height: 56 },
  value: { minWidth: 40, textAlign: 'center', fontFamily: tokens.fontNumbers, fontSize: 22, lineHeight: 31.9, color: tokens.ink },
});

const check = StyleSheet.create({
  box: { width: 24, height: 24, borderRadius: 8, alignItems: 'center', justifyContent: 'center' },
  on: { backgroundColor: tokens.green },
  off: { backgroundColor: tokens.white, borderWidth: 1.5, borderColor: tokens.textFaint },
});

const input = StyleSheet.create({
  box: { minHeight: 56, flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 16, borderRadius: 16, borderWidth: 1.5, borderColor: tokens.line, backgroundColor: tokens.white },
  compact: { minHeight: 48 },
  focused: { borderWidth: 2, borderColor: tokens.ink, paddingHorizontal: 15.5 },
  text: { flex: 1, paddingVertical: 0, paddingHorizontal: 0, fontFamily: tokens.fontMedium, fontSize: 16, letterSpacing: -0.18, color: tokens.ink },
  suffix: { fontFamily: tokens.font, fontWeight: '700', fontSize: 16, letterSpacing: -0.18, color: tokens.muted },
});

const field = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  label: { fontFamily: tokens.font, fontWeight: '700', fontSize: 14, lineHeight: 20.3, letterSpacing: -0.18, color: tokens.textSecondary },
  optional: { fontFamily: tokens.fontMedium, fontSize: 14, lineHeight: 20.3, letterSpacing: -0.18, color: tokens.muted },
});

const badge = StyleSheet.create({
  box: { borderRadius: 6, paddingHorizontal: 7, paddingVertical: 2, backgroundColor: tokens.surfaceTint },
  amber: { backgroundColor: tokens.dealSoft },
  text: { fontFamily: tokens.font, fontWeight: '700', fontSize: 12, lineHeight: 17.4, letterSpacing: -0.12, color: tokens.textSecondary },
  amberText: { color: tokens.amberInk },
});

const header = StyleSheet.create({
  bar: { height: tokens.size.header, paddingHorizontal: tokens.space.card, flexDirection: 'row', alignItems: 'center', gap: 4 },
  side: { width: 24, alignItems: 'center', justifyContent: 'center' },
  title: { flex: 1, textAlign: 'center', fontFamily: tokens.font, fontWeight: '700', fontSize: 17, letterSpacing: -0.18, color: tokens.ink },
});

const action = StyleSheet.create({
  button: { minHeight: tokens.size.action, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, borderRadius: tokens.radius.control, backgroundColor: tokens.ink },
  dim: { opacity: 0.5 },
  label: { fontFamily: tokens.font, fontWeight: '700', fontSize: 17, letterSpacing: -0.34, color: tokens.white },
});

const link = StyleSheet.create({
  row: { alignSelf: 'flex-start', flexDirection: 'row', alignItems: 'center', gap: 4, paddingVertical: 4 },
  dim: { opacity: 0.5 },
  label: { fontFamily: tokens.font, fontWeight: '700', fontSize: 14, letterSpacing: -0.18, color: tokens.green },
  search: { gap: tokens.space.sm },
  status: { fontFamily: tokens.font, fontSize: 13, lineHeight: 19, color: tokens.muted },
  result: { minHeight: 48, justifyContent: 'center', paddingHorizontal: 16, borderRadius: 14, borderWidth: 1.5, borderColor: tokens.line, backgroundColor: tokens.white },
  resultLabel: { fontFamily: tokens.fontSemibold, fontSize: 15, letterSpacing: -0.18, color: tokens.ink },
});
