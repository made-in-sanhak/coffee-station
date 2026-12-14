import React, { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { sizeLabel, temperatureLabel } from '../map/exploreLogic';
import { Pressable } from '../../components/common/Pressable';
import { CircleAlert, Clock, Search } from 'lucide-react-native';
import type { Menu } from '../../app/domain';
import { tokens } from '../../app/ui';
import type { latteSizes } from '../../api/mocks/caffeine';
import type { CaffeineDraft } from './caffeineDraft';
import {
  Badge, CheckBox, FieldLabel, InputBox, MenuSearch, PillSegment, Stepper, TextButton,
  meridiemTime, monthDay, servingUnit,
} from './caffeineParts';

export type DraftEntry = { id: number; draft: CaffeineDraft; amount?: number | null; excluded?: boolean };
export type FrequentDrink = { key: string; menuName: string; perCup: number | null };
type Selection = { menu: Menu; cafeName: string };
type EditorProps = {
  entry: DraftEntry;
  locked: boolean;
  today: string;
  change: (draft: CaffeineDraft) => void;
  // 매장 메뉴의 1잔 함량. undefined는 메뉴를 고르지 않은 상태, null은 함량 미확인 메뉴다.
  onAmount: (amount: number | null | undefined) => void;
};

function TimeBox({ draft, locked, change, compact }: {
  draft: CaffeineDraft;
  locked: boolean;
  change: (draft: CaffeineDraft) => void;
  compact?: boolean;
}) {
  const [editing, setEditing] = useState(false);
  const readable = !editing && /^\d{2}:\d{2}$/.test(draft.time);
  return (
    <InputBox Icon={Clock} iconSize={18} compact={compact} accessibilityLabel="마신 시각"
      value={readable ? meridiemTime(draft.time) : draft.time} placeholder={draft.defaultTime}
      maxLength={readable ? undefined : 5} editable={!locked}
      onFocus={() => setEditing(true)} onBlur={() => setEditing(false)}
      onChangeText={time => change({ ...draft, time })} />
  );
}

// 21-3 · 21-4 기록 확인 카드
export function ConfirmCard({ entry, locked, today, change, onAmount, onToggle, sizeOptions }: EditorProps & {
  onToggle: () => void;
  sizeOptions?: typeof latteSizes;
}) {
  const { draft } = entry;
  const [searching, setSearching] = useState(false);
  const [selection, setSelection] = useState<Selection | null>(null);
  const [askTime] = useState(() => !draft.time);
  const menu = selection?.menu;
  const size = sizeOptions?.find(option => String(option.caffeineMg) === draft.labelCaffeineMg);
  const needsSize = !!sizeOptions && !size;
  const unknown = menu ? menu.caffeineMg === null : !sizeOptions && !draft.labelCaffeineMg.trim();
  const unit = servingUnit(draft.menuName);
  const when = (draft.date === today ? '' : monthDay(draft.date) + ' ') + meridiemTime(draft.time || draft.defaultTime);
  const meta = [selection?.cafeName, menu && `${sizeLabel(menu.size)} ${temperatureLabel(menu.temperature)}`, when].filter(Boolean).join(' · ');
  const choose = (item: Menu, cafeName: string) => {
    setSelection({ menu: item, cafeName });
    setSearching(false);
    onAmount(item.caffeineMg);
    change({ ...draft, menuId: item.id, menuName: item.name, labelCaffeineMg: '' });
  };
  return (
    <View style={[ed.card, needsSize && ed.attention]}>
      <View style={ed.head}>
        <CheckBox checked={!entry.excluded} disabled={locked} label={`${draft.menuName} 기록에 넣기`} onPress={onToggle} />
        <View style={ed.headText}>
          <View style={ed.titleRow}>
            <Text style={ed.cardTitle}>{menu ? menu.name : size ? `${draft.menuName} ${size.short}` : draft.menuName}</Text>
            {needsSize ? <Badge label="사이즈 필요" tone="amber" /> : unknown ? <Badge label="함량 미확인" /> : null}
          </View>
          <Text style={ed.meta}>{meta}</Text>
        </View>
      </View>
      <View style={ed.body}>
        {needsSize && (
          <View style={ed.warning}>
            <CircleAlert size={16} color={tokens.amberInk} />
            <Text style={ed.warningText}>사이즈를 골라야 카페인을 계산할 수 있어요</Text>
          </View>
        )}
        {sizeOptions ? (
          <PillSegment value={draft.labelCaffeineMg} disabled={locked}
            items={sizeOptions.map(option => ({ value: String(option.caffeineMg), label: option.label, detail: `${option.caffeineMg}mg` }))}
            onChange={labelCaffeineMg => change({ ...draft, labelCaffeineMg })} />
        ) : menu ? (
          <View style={ed.selected}>
            <Text style={ed.selectedText}>{menu.caffeineMg === null ? '함량을 모르는 메뉴예요' : `1${unit}당 ${menu.caffeineMg}mg`}</Text>
            <View style={ed.links}>
              <TextButton label="메뉴 옵션 변경" disabled={locked} onPress={() => setSearching(true)} />
              <TextButton label="직접 입력으로 변경" disabled={locked} onPress={() => {
                setSelection(null);
                setSearching(false);
                onAmount(undefined);
                change({ ...draft, menuId: undefined });
              }} />
            </View>
          </View>
        ) : (
          <View style={ed.labelGroup}>
            <FieldLabel label="제품 표기 함량" optional />
            <InputBox compact accessibilityLabel="제품 표기 함량" placeholder={`1${unit}당 함량 · 모르면 비워 두세요`}
              suffix="mg" value={draft.labelCaffeineMg} keyboardType="decimal-pad" maxLength={12} editable={!locked}
              onChangeText={labelCaffeineMg => change({ ...draft, labelCaffeineMg })} />
            {!searching && <TextButton Icon={Search} label="매장 메뉴 찾기" disabled={locked} onPress={() => setSearching(true)} />}
          </View>
        )}
        {searching && <MenuSearch locked={locked} onChoose={choose} onClose={() => setSearching(false)} />}
        {askTime && (
          <View style={ed.inlineRow}>
            <Text style={ed.rowLabel}>마신 시각</Text>
            <View style={ed.timeColumn}><TimeBox compact draft={draft} locked={locked} change={change} /></View>
          </View>
        )}
        <View style={ed.inlineRow}>
          <Text style={ed.rowLabel}>마신 양</Text>
          <Stepper value={draft.quantity} disabled={locked} onChange={quantity => change({ ...draft, quantity })} />
        </View>
      </View>
    </View>
  );
}

// 21-5 직접 입력: 매장 메뉴 검색과 직접 적기 두 갈래
export function ManualEditor({ entry, locked, today, change, onAmount, frequent }: EditorProps & {
  frequent: FrequentDrink[];
}) {
  const { draft } = entry;
  const [selection, setSelection] = useState<Selection | null>(null);
  const [searchKey, setSearchKey] = useState(0);
  const unit = servingUnit(draft.menuName);
  const choose = (item: Menu, cafeName: string) => {
    setSelection({ menu: item, cafeName });
    setSearchKey(key => key + 1);
    onAmount(item.caffeineMg);
    change({ ...draft, menuId: item.id, menuName: item.name, labelCaffeineMg: '' });
  };
  const direct = (fields?: Partial<CaffeineDraft>) => {
    setSelection(null);
    onAmount(undefined);
    change({ ...draft, menuId: undefined, ...fields });
  };
  return (
    <View>
      <MenuSearch key={searchKey} locked={locked} onChoose={choose} />
      {frequent.length > 0 && (
        <View style={[ed.group, ed.afterSearch]}>
          <Text style={ed.groupLabel}>자주 마신 음료</Text>
          <View style={ed.chips}>
            {frequent.map(item => (
              <Pressable key={item.key} accessibilityRole="button" accessibilityLabel={`${item.menuName} 고르기`}
                accessibilityState={{ disabled: locked }} disabled={locked} style={ed.chip}
                onPress={() => direct({ menuName: item.menuName, labelCaffeineMg: item.perCup === null ? '' : String(item.perCup) })}>
                <Text style={ed.chipName}>{item.menuName}</Text>
                {item.perCup !== null && <Text style={ed.chipValue}>{Math.round(item.perCup)}</Text>}
              </Pressable>
            ))}
          </View>
        </View>
      )}
      {selection ? (
        <View style={ed.selectedBox}>
          <Text style={ed.meta}>{selection.cafeName} · 매장 메뉴</Text>
          <Text style={ed.cardTitle}>{selection.menu.name} · {sizeLabel(selection.menu.size)} {temperatureLabel(selection.menu.temperature)}</Text>
          <Text style={ed.selectedText}>
            {selection.menu.caffeineMg === null ? '함량을 모르는 메뉴예요' : `1${unit}당 ${selection.menu.caffeineMg}mg`}
          </Text>
          <TextButton label="직접 입력으로 변경" disabled={locked} onPress={() => direct()} />
        </View>
      ) : (
        <>
          <View style={ed.directHead}>
            <Text style={ed.sectionTitle}>직접 적기</Text>
            <Text style={ed.sectionHint}>메뉴가 없을 때</Text>
          </View>
          <View style={[ed.group, ed.afterTitle]}>
            <FieldLabel label="음료 이름" />
            <InputBox accessibilityLabel="음료 이름" value={draft.menuName} maxLength={100} editable={!locked}
              inputStyle={ed.strong} onChangeText={menuName => change({ ...draft, menuName })} />
          </View>
        </>
      )}
      <View style={[ed.pair, ed.afterField]}>
        <View style={ed.grow}>
          <FieldLabel label={draft.date === today ? '마신 시각' : `마신 시각 · ${monthDay(draft.date)}`} />
          <TimeBox draft={draft} locked={locked} change={change} />
        </View>
        <View style={ed.stepperColumn}>
          <FieldLabel label="마신 양" />
          <Stepper tall value={draft.quantity} disabled={locked} onChange={quantity => change({ ...draft, quantity })} />
        </View>
      </View>
      {!selection && (
        <>
          <View style={[ed.group, ed.afterField]}>
            <FieldLabel label="카페인 함량" optional />
            <InputBox accessibilityLabel="카페인 함량" placeholder={`제품 표기 1${unit}당 함량`} suffix="mg"
              value={draft.labelCaffeineMg} keyboardType="decimal-pad" maxLength={12} editable={!locked}
              onChangeText={labelCaffeineMg => change({ ...draft, labelCaffeineMg })} />
          </View>
          <Text style={ed.note}>비워 두면 ‘함량 미확인’으로 저장되고 합계에는 빠져요</Text>
        </>
      )}
    </View>
  );
}

const ed = StyleSheet.create({
  card: { padding: 14, borderRadius: tokens.radius.card, borderWidth: 2, borderColor: tokens.white, backgroundColor: tokens.white },
  attention: { borderColor: tokens.deal },
  head: { flexDirection: 'row', alignItems: 'flex-start', gap: 10 },
  headText: { flex: 1, gap: 1 },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  cardTitle: { flex: 1, fontFamily: tokens.fontExtrabold, fontSize: 17, lineHeight: 24.65, letterSpacing: -0.18, color: tokens.ink },
  meta: { fontFamily: tokens.font, fontSize: 13, lineHeight: 18.85, letterSpacing: -0.18, color: tokens.muted },
  body: { marginLeft: 34, marginTop: 10, gap: 12 },
  warning: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  warningText: { flexShrink: 1, fontFamily: tokens.font, fontWeight: '700', fontSize: 13, lineHeight: 18.85, letterSpacing: -0.18, color: tokens.amberInk },
  labelGroup: { gap: 6 },
  selected: { gap: 4 },
  selectedText: { fontFamily: tokens.font, fontWeight: '700', fontSize: 14, lineHeight: 20.3, letterSpacing: -0.18, color: tokens.green },
  links: { flexDirection: 'row', flexWrap: 'wrap', columnGap: 14 },
  inlineRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
  rowLabel: { fontFamily: tokens.fontSemibold, fontSize: 15, lineHeight: 21.75, letterSpacing: -0.18, color: tokens.textSecondary },
  timeColumn: { width: 150 },
  group: { gap: 8 },
  afterSearch: { marginTop: 20 },
  afterTitle: { marginTop: 12 },
  afterField: { marginTop: 14 },
  groupLabel: { fontFamily: tokens.font, fontWeight: '700', fontSize: 14, lineHeight: 20.3, letterSpacing: -0.18, color: tokens.textSecondary },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { minHeight: 38, flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 15, borderRadius: 19, borderWidth: 1.5, borderColor: tokens.line, backgroundColor: tokens.white },
  chipName: { fontFamily: tokens.fontSemibold, fontSize: 15, lineHeight: 21.75, letterSpacing: -0.18, color: tokens.textSecondary },
  chipValue: { fontFamily: tokens.fontNumbers, fontSize: 16, color: tokens.muted },
  directHead: { marginTop: 23, flexDirection: 'row', alignItems: 'baseline', gap: 8 },
  sectionTitle: { fontFamily: tokens.fontExtrabold, fontSize: 18, lineHeight: 24.3, letterSpacing: -0.36, color: tokens.ink },
  sectionHint: { fontFamily: tokens.font, fontSize: 13, lineHeight: 18.85, letterSpacing: -0.18, color: tokens.muted },
  strong: { fontFamily: tokens.fontSemibold },
  pair: { flexDirection: 'row', gap: 10 },
  grow: { flex: 1, gap: 8 },
  stepperColumn: { width: 132, gap: 8 },
  note: { marginTop: 6, fontFamily: tokens.font, fontSize: 12, lineHeight: 16.8, letterSpacing: -0.18, color: tokens.muted },
  selectedBox: { marginTop: 23, gap: 4, padding: 16, borderRadius: tokens.radius.control, borderWidth: 2, borderColor: tokens.green, backgroundColor: tokens.white },
});
