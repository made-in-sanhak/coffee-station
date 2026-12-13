import React, { useState } from 'react';
import {
  KeyboardAvoidingView,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Check } from 'lucide-react-native';
import { applyMenuDiff } from '../../../api/endpoints/menuBoard';
import { Button, Chip, Field, Screen, SheetBottomInset, formatMoney, tokens } from '../../../app/ui';
import type { RootStackScreenProps } from '../../../navigation/types';
import { useOwnerBoardStore, useOwnerDemo } from '../ownerDemoScope';
import type { MenuBoardCategory, MenuBoardTemperature, MenuDiffItem } from '../../../types/menuBoard';
import { Tag } from '../ownerUi';
import { ActionButton, menuBoardText as mb } from './MenuBoardParts';
import {
  categoryLabel,
  defaultDiffEnabled,
  diffItemMissing,
  diffOptionConflict,
  digitsOnly,
  MENU_BOARD_CATEGORIES,
  MENU_TEMPERATURES,
  temperatureLabel,
  UNKNOWN_TEMPERATURE_MESSAGE,
  validateDiffSelection,
} from './menuBoardLogic';

const BADGE: Record<MenuDiffItem['kind'], { label: string; tone: 'amber' | 'green' | 'red' }> = {
  PRICE_CHANGED: { label: '가격 변경', tone: 'amber' },
  NEW: { label: '새 메뉴', tone: 'green' },
  MISSING: { label: '메뉴판에 없음', tone: 'red' },
};

// 가격 칸 숫자 (원은 따로 작게 붙입니다). 가격을 못 읽었으면 null.
const amount = (value: number | null | undefined) =>
  typeof value === 'number' && Number.isFinite(value) ? Math.round(value).toLocaleString('ko-KR') : null;

// 메뉴명·사이즈·온도가 한 옵션이라 줄마다 사이즈와 온도를 함께 보여 줍니다.
const option = (item: MenuDiffItem) => `${item.size ?? 'Regular'} · ${temperatureLabel(item.temperature)}`;
const detail = (item: MenuDiffItem) => {
  if (item.kind === 'PRICE_CHANGED')
    return option(item);
  if (item.kind === 'NEW') return `${categoryLabel(item.category)} · ${option(item)}`;
  return `${option(item)} · 반영하면 판매 중지로 바뀌어요`;
};

interface MenuDraft {
  index: number;
  price: string;
  category: MenuBoardCategory | null;
  temperature: MenuBoardTemperature;
}

// 14-8 메뉴판 변경 사항 확인: 등록된 메뉴와 다른 것만 보여 주고, 켠 항목만 반영합니다.
export default function MenuBoardDiffScreen({
  navigation,
}: RootStackScreenProps<'MenuBoardDiff'>) {
  const board = useOwnerBoardStore();
  const demo = useOwnerDemo();
  const cafe = board(state => state.cafe);
  const diff = board(state => state.diff);

  // 새 메뉴 정보와 기존 메뉴의 변경 가격을 점주가 고칠 수 있도록 화면 상태로 관리합니다.
  const [changes, setChanges] = useState<MenuDiffItem[]>(() => diff?.changes ?? []);
  const [enabled, setEnabled] = useState<boolean[]>(() => (diff?.changes ?? []).map(defaultDiffEnabled));
  const [rowErrors, setRowErrors] = useState<Record<number, string>>({});
  const [draft, setDraft] = useState<MenuDraft | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const unchanged = (diff?.unchanged ?? []).filter(item => !changes.some(change => change.kind !== 'NEW' && change.menuId === item.menuId));
  const selected = changes.filter((_, index) => enabled[index]);

  const setRowError = (index: number, message: string | null) =>
    setRowErrors(previous => {
      const next = { ...previous };
      if (message) next[index] = message;
      else delete next[index];
      return next;
    });
  const setOne = (list: boolean[], index: number, value: boolean) =>
    list.map((current, i) => (i === index ? value : current));

  // 켜기 전에 빠진 정보와, 지금 켜 둔 항목·등록된 옵션과의 중복을 최신 목록으로 검사합니다.
  const enableIfValid = (index: number, list: MenuDiffItem[]) => {
    const nextEnabled = setOne(enabled, index, true);
    const problem = diffItemMissing(list[index]) ?? diffOptionConflict(index, list, nextEnabled, unchanged);
    if (problem) {
      setEnabled(setOne(enabled, index, false));
      setRowError(index, problem);
      return;
    }
    setEnabled(nextEnabled);
    setRowError(index, null);
  };
  const toggle = (index: number, value: boolean) => {
    setError(null);
    if (!value) {
      setEnabled(setOne(enabled, index, false));
      setRowError(index, null);
      return;
    }
    enableIfValid(index, changes);
  };
  const chooseExisting = (index: number, target: NonNullable<MenuDiffItem['existingOptions']>[number]) => {
    if (changes.some((change, i) => i !== index && change.menuId === target.menuId)) {
      setRowError(index, '같은 기존 옵션이 이미 변경 목록에 있어요.');
      return;
    }
    const next = changes.map((item, i) => i === index ? {
      ...item, ...target, kind: 'PRICE_CHANGED' as const, previousPrice: target.price,
      price: item.price, existingOptions: undefined,
    } : item);
    setChanges(next);
    setEnabled(setOne(enabled, index, diffItemMissing(next[index]) === null));
    setRowError(index, diffItemMissing(next[index]));
  };
  const chooseTemperature = (index: number, temperature: 'HOT' | 'ICE') => {
    setError(null);
    const next = changes.map((item, i) => (i === index ? { ...item, temperature } : item));
    const conflict = diffOptionConflict(index, next, setOne(enabled, index, true), unchanged);
    if (conflict) {
      setRowError(index, conflict);
      return;
    }
    setChanges(next);
    enableIfValid(index, next);
  };
  const saveDraft = () => {
    if (!draft) return;
    const { index } = draft;
    const price = draft.price.trim() ? Number(draft.price) : null;
    const next = changes.map((item, i) =>
      i === index ? { ...item, price, category: draft.category, temperature: draft.temperature } : item,
    );
    setChanges(next);
    setDraft(null);
    setError(null);
    // 켜 둔 항목이면 고친 값으로 다시 검사하고, 문제가 있으면 끕니다.
    if (enabled[index]) enableIfValid(index, next);
    else setRowError(index, diffItemMissing(next[index]));
  };

  const backToMenus = (refreshed: boolean) =>
    navigation.popTo('OwnerMenus', {
      cafeId: cafe?.id,
      ...(refreshed ? { refreshedAt: Date.now() } : {}),
    });
  const apply = async () => {
    if (busy || selected.length === 0 || !cafe) return;
    // 반영 직전에 켜 둔 전체 항목을 다시 검증합니다.
    const problem = validateDiffSelection(changes, enabled, unchanged);
    if (problem) {
      setError(problem);
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await (demo ? demo.applyDiff(cafe.id, { changes: selected }) : applyMenuDiff(cafe.id, { changes: selected }));
      backToMenus(true);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : '변경 사항을 반영하지 못했어요. 다시 시도해 주세요.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Screen navigation={navigation} title="바뀐 내용 확인" headerTone="dark" contentStyle={styles.content}
      footer={<View style={mb.footer}>
        {changes.length ? (
          <ActionButton testID="menu-diff-apply" label={`${selected.length}건 반영하기`}
            disabled={selected.length === 0} loading={busy} onPress={apply} />
        ) : (
          <ActionButton testID="menu-diff-back" label="메뉴 관리로 돌아가기" onPress={() => backToMenus(false)} />
        )}
      </View>}
    >
      <View style={styles.intro}>
        <Text style={mb.pageTitle}>{changes.length ? `메뉴판에서 ${changes.length}곳이 달라졌어요` : '바뀐 메뉴가 없어요'}</Text>
        <Text style={mb.pageSubtitle}>
          {unchanged.length
            ? `체크한 것만 반영돼요. 그대로인 메뉴 ${unchanged.length}개는 바뀌지 않아요.`
            : '체크한 것만 반영돼요.'}
        </Text>
      </View>
      {changes.map((item, index) => {
        const on = !!enabled[index];
        const badge = BADGE[item.kind];
        const badgeLabel = item.kind === 'PRICE_CHANGED' && item.price !== null && typeof item.previousPrice === 'number'
          ? item.price > item.previousPrice ? '가격 오름' : item.price < item.previousPrice ? '가격 내림' : badge.label
          : badge.label;
        const isNew = item.kind === 'NEW';
        const editable = item.kind !== 'MISSING';
        const missing = diffItemMissing(item);
        const openDraft = () =>
          setDraft({
            index,
            price: item.price === null ? '' : String(item.price),
            category: item.category,
            temperature: item.temperature,
          });
        return (
          <View key={`${item.kind}-${item.menuId ?? item.name}-${index}`} style={styles.card}>
            <View
              testID={`menu-diff-row-${index}`}
              style={styles.row}
            >
              <Pressable accessibilityRole="checkbox" accessibilityLabel={item.name + ' ' + badgeLabel + ' 반영'}
                accessibilityState={{ checked: on }} testID={`menu-diff-toggle-${index}`} hitSlop={8}
                onPress={() => toggle(index, !on)} style={[styles.checkbox, on && styles.checked]}>
                {on && <Check size={16} color={tokens.white} strokeWidth={2.5} />}
              </Pressable>
              <Pressable
                accessibilityRole={editable ? 'button' : undefined}
                accessibilityLabel={editable ? `${item.name} ${isNew ? '새 메뉴 정보' : '가격'} 수정` : undefined}
                testID={editable ? `menu-diff-edit-${index}` : undefined}
                disabled={!editable}
                onPress={openDraft}
                style={styles.text}
              >
                <View style={styles.nameRow}>
                  <Text style={styles.name}>{item.name}</Text>
                  <Tag tone={badge.tone}>{badgeLabel}</Tag>
                </View>
                <View style={styles.detailRow}>
                  <Text style={[styles.meta, item.kind === 'MISSING' && styles.missingText]}>{detail(item)}</Text>
                  <View style={styles.prices}>
                    {item.kind === 'PRICE_CHANGED' && amount(item.previousPrice) && (
                      <>
                        <Text style={styles.previous}>{amount(item.previousPrice)}</Text>
                        <Text style={styles.arrow}>→</Text>
                      </>
                    )}
                    {amount(item.price) ? (
                      <>
                        <Text style={[styles.price, item.kind === 'MISSING' && styles.priceOff]}>{amount(item.price)}</Text>
                        <Text style={styles.won}>원</Text>
                      </>
                    ) : (
                      <Text style={styles.noPrice}>{formatMoney(item.price)}</Text>
                    )}
                  </View>
                </View>
              </Pressable>
            </View>
            {isNew && !!item.existingOptions?.length && (
              <View style={styles.hint}>
                <Text style={styles.hintText}>기존 메뉴의 가격 변경인가요? 대상 옵션을 선택해 주세요.</Text>
                <View style={styles.choices}>
                  {item.existingOptions.map(target => (
                    <Pressable key={target.menuId} accessibilityRole="button"
                      testID={`menu-diff-existing-${index}-${target.menuId}`}
                      onPress={() => chooseExisting(index, target)} style={({ pressed }) => [styles.smallButton, pressed && styles.pressed]}>
                      <Text style={styles.smallButtonText}>{target.size} · {temperatureLabel(target.temperature)} · {formatMoney(target.price)}</Text>
                    </Pressable>
                  ))}
                </View>
              </View>
            )}
            {isNew && item.temperature === null && (
              <View style={styles.hint} testID={`menu-diff-temp-hint-${index}`}>
                <Text style={styles.hintText}>
                  {UNKNOWN_TEMPERATURE_MESSAGE} 모르면 꺼 두거나 미확인으로 등록돼요.
                </Text>
                <View style={styles.choices}>
                  {(['HOT', 'ICE'] as const).map(value => (
                    <Pressable
                      key={value}
                      accessibilityRole="button"
                      accessibilityLabel={`${item.name} ${value}로 선택`}
                      testID={`menu-diff-temp-${index}-${value}`}
                      onPress={() => chooseTemperature(index, value)}
                      style={({ pressed }) => [styles.smallButton, pressed && styles.pressed]}
                    >
                      <Text style={styles.smallButtonText}>{value}</Text>
                    </Pressable>
                  ))}
                </View>
              </View>
            )}
            {missing && (
              <View style={styles.hint} testID={`menu-diff-missing-${index}`}>
                <Text style={styles.hintText}>{isNew ? '가격·분류를 입력해야 반영할 수 있어요.' : '가격을 입력해야 반영할 수 있어요.'}</Text>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={`${item.name} ${isNew ? '가격·분류' : '가격'} 입력`}
                  testID={`menu-diff-fix-${index}`}
                  onPress={openDraft}
                  style={({ pressed }) => [styles.smallButton, pressed && styles.pressed]}
                >
                  <Text style={styles.smallButtonText}>입력</Text>
                </Pressable>
              </View>
            )}
            {rowErrors[index] && (
              <Text accessibilityRole="alert" testID={`menu-diff-row-error-${index}`} style={mb.error}>
                {rowErrors[index]}
              </Text>
            )}
          </View>
        );
      })}
      {error && (
        <Text accessibilityRole="alert" testID="menu-diff-error" style={mb.error}>
          {error}
        </Text>
      )}
      <Modal visible={draft !== null} transparent animationType="slide" onRequestClose={() => setDraft(null)}>
        <KeyboardAvoidingView style={styles.scrim} behavior="height">
          <View style={styles.editor}>
            <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.editorContent}>
              {draft && (
                <>
                  <Text style={mb.pageTitle}>{changes[draft.index]?.name} {changes[draft.index]?.kind === 'NEW' ? '새 메뉴' : '가격 변경'}</Text>
                  <Field
                    label="가격 (원)"
                    testID="menu-diff-editor-price"
                    value={draft.price}
                    keyboardType="number-pad"
                    onChangeText={price => setDraft({ ...draft, price: digitsOnly(price) })}
                  />
                  {changes[draft.index]?.kind === 'NEW' && (
                    <>
                      <Text style={styles.editorLabel}>분류</Text>
                      <View style={styles.chips}>
                        {MENU_BOARD_CATEGORIES.map(category => (
                          <Chip
                            key={category.code}
                            testID={`menu-diff-editor-category-${category.code}`}
                            label={category.label}
                            selected={draft.category === category.code}
                            onPress={() => setDraft({ ...draft, category: category.code })}
                          />
                        ))}
                      </View>
                      <Text style={styles.editorLabel}>온도</Text>
                      <View style={styles.chips}>
                        {MENU_TEMPERATURES.map(choice => (
                          <Chip
                            key={choice.label}
                            testID={`menu-diff-editor-temperature-${choice.code ?? 'UNKNOWN'}`}
                            label={choice.label}
                            selected={draft.temperature === choice.code}
                            onPress={() => setDraft({ ...draft, temperature: choice.code })}
                          />
                        ))}
                      </View>
                    </>
                  )}
                </>
              )}
              <Button testID="menu-diff-editor-done" label="확인" onPress={saveDraft} />
            </ScrollView>
            <SheetBottomInset />
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: { flexGrow: 1, paddingTop: tokens.space.page, paddingBottom: tokens.space.wide, gap: tokens.space.compact },
  pressed: { opacity: 0.75 },
  intro: { gap: 6, marginBottom: tokens.space.xs },
  card: {
    gap: tokens.space.compact,
    paddingHorizontal: tokens.space.card,
    paddingTop: 14,
    paddingBottom: tokens.space.card,
    borderRadius: tokens.radius.card,
    backgroundColor: tokens.white,
  },
  row: { flexDirection: 'row', alignItems: 'flex-start', gap: tokens.space.compact },
  checkbox: {
    width: 24,
    height: 24,
    borderRadius: 8,
    borderWidth: 1.5,
    borderColor: tokens.line,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: tokens.white,
  },
  checked: { backgroundColor: tokens.green, borderColor: tokens.green },
  text: { flex: 1, gap: 7.5 },
  nameRow: { minHeight: 24, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 6 },
  name: {
    flexShrink: 1,
    fontFamily: tokens.fontExtrabold,
    fontSize: 16,
    lineHeight: 23.2,
    letterSpacing: -0.18,
    color: tokens.ink,
  },
  detailRow: { flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between', gap: tokens.space.sm },
  meta: { flexShrink: 1, fontFamily: tokens.font, fontSize: 13, lineHeight: 18.85, letterSpacing: -0.18, color: tokens.muted },
  missingText: { fontWeight: '700', color: tokens.sale },
  prices: { flexDirection: 'row', alignItems: 'flex-end', gap: 4 },
  previous: {
    fontFamily: tokens.fontNumbers,
    fontSize: 18,
    lineHeight: 18,
    color: tokens.textFaint,
    textDecorationLine: 'line-through',
  },
  arrow: { fontFamily: tokens.font, fontSize: 15, lineHeight: 18, color: tokens.textFaint },
  price: { fontFamily: tokens.fontNumbersStrong, fontSize: 24, lineHeight: 24, color: tokens.ink },
  priceOff: { color: tokens.textFaint },
  won: { fontFamily: tokens.font, fontSize: 12, lineHeight: 17.4, fontWeight: '700', color: tokens.muted },
  noPrice: { fontFamily: tokens.font, fontSize: 13, lineHeight: 18.85, fontWeight: '700', color: tokens.muted },
  hint: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.space.sm,
    padding: tokens.space.compact,
    borderRadius: 12,
    backgroundColor: tokens.owner.warnFill,
  },
  hintText: { flex: 1, fontFamily: tokens.font, fontSize: 12, lineHeight: 17.4, color: tokens.amberInk },
  choices: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  smallButton: {
    minHeight: 32,
    justifyContent: 'center',
    paddingHorizontal: 11,
    borderRadius: 10,
    borderWidth: 1.5,
    borderColor: tokens.line,
    backgroundColor: tokens.white,
  },
  smallButtonText: { fontFamily: tokens.font, fontSize: 13, lineHeight: 18.85, fontWeight: '700', letterSpacing: -0.26, color: tokens.ink },
  scrim: { flex: 1, justifyContent: 'flex-end', backgroundColor: tokens.scrim },
  editor: {
    maxHeight: '88%',
    borderTopLeftRadius: 22,
    borderTopRightRadius: 22,
    backgroundColor: tokens.bg,
  },
  editorContent: { gap: 14, padding: 20 },
  editorLabel: { fontFamily: tokens.font, fontSize: 14, lineHeight: 20.3, fontWeight: '700', color: tokens.ink },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
});
