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
import { Button, Chip, Field, Screen, formatMoney, tokens } from '../../../app/ui';
import type { RootStackScreenProps } from '../../../navigation/types';
import { useMenuBoardStore } from '../../../store/menuBoardStore';
import type { MenuBoardCategory, MenuBoardTemperature, MenuDiffItem } from '../../../types/menuBoard';
import { ownerOnboardingStyles as o } from '../invite/ownerOnboardingStyles';
import {
  categoryLabel,
  defaultDiffEnabled,
  diffItemMissing,
  diffOptionConflict,
  diffSummary,
  digitsOnly,
  MENU_BOARD_CATEGORIES,
  MENU_TEMPERATURES,
  temperatureLabel,
  UNKNOWN_TEMPERATURE_MESSAGE,
  validateDiffSelection,
} from './menuBoardLogic';

const BADGE: Record<MenuDiffItem['kind'], { label: string; box: object; text: object }> = {
  PRICE_CHANGED: { label: '가격 변경', box: { backgroundColor: tokens.dealSoft }, text: { color: tokens.amberInk } },
  NEW: { label: '새 메뉴', box: {}, text: {} },
  MISSING: { label: '메뉴판에 없음', box: { backgroundColor: tokens.errorBg }, text: { color: tokens.errorInk } },
};

// 메뉴명·사이즈·온도가 한 옵션이라 줄마다 사이즈와 온도를 함께 보여 줍니다.
const option = (item: MenuDiffItem) => `${item.size ?? 'Regular'} · ${temperatureLabel(item.temperature)}`;
const detail = (item: MenuDiffItem) => {
  if (item.kind === 'PRICE_CHANGED')
    return option(item);
  if (item.kind === 'NEW') return `${categoryLabel(item.category)} · ${option(item)} · 새로 등록`;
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
  const cafe = useMenuBoardStore(state => state.cafe);
  const diff = useMenuBoardStore(state => state.diff);

  // 새 메뉴 정보와 기존 메뉴의 변경 가격을 점주가 고칠 수 있도록 화면 상태로 관리합니다.
  const [changes, setChanges] = useState<MenuDiffItem[]>(() => diff?.changes ?? []);
  const [enabled, setEnabled] = useState<boolean[]>(() => (diff?.changes ?? []).map(defaultDiffEnabled));
  const [rowErrors, setRowErrors] = useState<Record<number, string>>({});
  const [draft, setDraft] = useState<MenuDraft | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const unchanged = (diff?.unchanged ?? []).filter(item => !changes.some(change => change.kind !== 'NEW' && change.menuId === item.menuId));
  const summary = diffSummary(changes);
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
      await applyMenuDiff(cafe.id, { changes: selected });
      backToMenus(true);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : '변경 사항을 반영하지 못했어요. 다시 시도해 주세요.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Screen navigation={navigation} title="바뀐 내용 확인" headerTone="dark" contentStyle={[o.content, styles.content]}
      footer={<View style={styles.footer}>
        {changes.length ? (
          <Button testID="menu-diff-apply" label={`${selected.length}건 반영하기`}
            disabled={selected.length === 0} loading={busy} onPress={apply} style={o.darkButton} />
        ) : (
          <Button testID="menu-diff-back" label="메뉴 관리로 돌아가기" onPress={() => backToMenus(false)} style={o.darkButton} />
        )}
      </View>}
    >
      <View style={styles.intro}>
        <Text style={o.pageTitle}>{changes.length ? `메뉴판에서 ${changes.length}곳이 달라졌어요` : '바뀐 메뉴가 없어요'}</Text>
        <Text style={o.pageSubtitle}>체크한 것만 반영돼요. 그대로인 메뉴 {unchanged.length}개는 바뀌지 않아요.</Text>
      </View>
      {changes.length > 0 && (
        <View style={styles.summary}>
          {summary.priceChanged > 0 && (
            <View style={[o.badge, o.brownBadge]}>
              <Text style={[o.badgeText, o.brownBadgeText]}>가격 변경 {summary.priceChanged}</Text>
            </View>
          )}
          {summary.added > 0 && (
            <View style={o.badge}>
              <Text style={o.badgeText}>새 메뉴 {summary.added}</Text>
            </View>
          )}
          {summary.missing > 0 && (
            <View style={[o.badge, BADGE.MISSING.box]}>
              <Text style={[o.badgeText, BADGE.MISSING.text]}>메뉴판에 없음 {summary.missing}</Text>
            </View>
          )}
        </View>
      )}
      {changes.length > 0 && (
        <View style={styles.cards}>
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
              <View key={`${item.kind}-${item.menuId ?? item.name}-${index}`} style={[o.card, item.kind === 'MISSING' && styles.missingCard]}>
                <View
                  testID={`menu-diff-row-${index}`}
                  style={styles.row}
                >
                  <Pressable accessibilityRole="checkbox" accessibilityLabel={item.name + ' ' + badgeLabel + ' 반영'}
                    accessibilityState={{ checked: on }} testID={`menu-diff-toggle-${index}`} hitSlop={8}
                    onPress={() => toggle(index, !on)} style={[styles.checkbox, on && styles.checked]}>
                    {on && <Check size={16} color={tokens.white} />}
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
                      <Text style={[o.body, o.bold]}>{item.name}</Text>
                      <View style={[o.badge, badge.box]}>
                        <Text style={[o.badgeText, badge.text]}>{badgeLabel}</Text>
                      </View>
                    </View>
                    <View style={styles.priceLine}>
                      <Text style={[styles.meta, item.kind === 'MISSING' && styles.missingText]}>{detail(item)}</Text>
                      <View style={styles.priceBox}>
                        {item.kind === 'PRICE_CHANGED' && <Text style={styles.priorPrice}>{formatMoney(item.previousPrice) + ' →'}</Text>}
                        <Text style={[styles.price, item.kind === 'MISSING' && styles.priorPrice]}>{formatMoney(item.price)}</Text>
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
                          onPress={() => chooseExisting(index, target)} style={styles.smallButton}>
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
                          style={({ pressed }) => [styles.smallButton, pressed && o.pressed]}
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
                      style={({ pressed }) => [styles.smallButton, pressed && o.pressed]}
                    >
                      <Text style={styles.smallButtonText}>입력</Text>
                    </Pressable>
                  </View>
                )}
                {rowErrors[index] && (
                  <Text accessibilityRole="alert" testID={`menu-diff-row-error-${index}`} style={o.error}>
                    {rowErrors[index]}
                  </Text>
                )}
              </View>
            );
          })}
        </View>
      )}
      {unchanged.length > 0 && (
        <View style={o.linkRow}>
          <Check size={20} color={tokens.brown} strokeWidth={2} />
          <View style={styles.text}>
            <Text style={[o.body, o.bold]}>그대로인 메뉴 {unchanged.length}개는 바뀌지 않아요</Text>
            <Text style={o.muted}>
              {unchanged
                .map(item => (item.temperature ? `${item.name} ${item.temperature}` : item.name))
                .join(' · ')}
            </Text>
          </View>
        </View>
      )}
      {error && (
        <Text accessibilityRole="alert" testID="menu-diff-error" style={o.error}>
          {error}
        </Text>
      )}
      <Modal visible={draft !== null} transparent animationType="slide" onRequestClose={() => setDraft(null)}>
        <KeyboardAvoidingView style={styles.scrim} behavior="height">
          <View style={styles.editor}>
            <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.editorContent}>
              {draft && (
                <>
                  <Text style={o.pageTitle}>{changes[draft.index]?.name} {changes[draft.index]?.kind === 'NEW' ? '새 메뉴' : '가격 변경'}</Text>
                  <Field
                    label="가격 (원)"
                    testID="menu-diff-editor-price"
                    value={draft.price}
                    keyboardType="number-pad"
                    onChangeText={price => setDraft({ ...draft, price: digitsOnly(price) })}
                  />
                  {changes[draft.index]?.kind === 'NEW' && (
                    <>
                      <Text style={[o.body, o.bold]}>분류</Text>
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
                      <Text style={[o.body, o.bold]}>온도</Text>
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
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: { gap: 14 },
  intro: { gap: tokens.space.xs },
  cards: { gap: tokens.space.sm },
  missingCard: { borderColor: tokens.sale },
  footer: { paddingHorizontal: tokens.space.page, paddingVertical: tokens.space.md, backgroundColor: tokens.sand },
  summary: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  row: { flexDirection: 'row', alignItems: 'flex-start', gap: 10 },
  checkbox: { width: 24, height: 24, borderRadius: 6, borderWidth: 1, borderColor: tokens.line, alignItems: 'center', justifyContent: 'center', backgroundColor: tokens.white },
  checked: { backgroundColor: tokens.green, borderColor: tokens.green },
  missingText: { color: tokens.sale },
  text: { flex: 1, gap: 2 },
  nameRow: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 6 },
  meta: { flex: 1, fontFamily: tokens.font, fontSize: 12, lineHeight: 17, color: tokens.muted },
  priceLine: { flexDirection: 'row', alignItems: 'baseline', gap: tokens.space.sm },
  priceBox: {
    flexDirection: 'row', alignItems: 'baseline', gap: tokens.space.xs,
  },
  priorPrice: { fontFamily: tokens.fontNumbers, fontSize: 16, color: tokens.muted },
  hint: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    padding: 10,
    borderRadius: 10,
    backgroundColor: tokens.card,
  },
  hintText: { flex: 1, fontFamily: tokens.font, fontSize: 12, lineHeight: 17, color: tokens.brown },
  choices: { flexDirection: 'row', gap: 6 },
  smallButton: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: tokens.border,
    backgroundColor: tokens.white,
  },
  smallButtonText: { fontFamily: tokens.font, fontSize: 13, lineHeight: 18, fontWeight: '700', color: tokens.green },
  price: { fontFamily: tokens.fontNumbersStrong, fontSize: 24, lineHeight: 26, color: tokens.ink },
  scrim: { flex: 1, justifyContent: 'flex-end', backgroundColor: tokens.scrim },
  editor: {
    maxHeight: '88%',
    borderTopLeftRadius: 22,
    borderTopRightRadius: 22,
    backgroundColor: tokens.bg,
  },
  editorContent: { gap: 14, padding: 20 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
});
