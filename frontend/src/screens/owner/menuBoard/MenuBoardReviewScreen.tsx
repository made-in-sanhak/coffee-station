import React, { useRef, useState } from 'react';
import {
  KeyboardAvoidingView,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { CircleAlert, Plus } from 'lucide-react-native';
import { registerMenus } from '../../../api/endpoints/menuBoard';
import { Button, Chip, Field, Screen, SheetBottomInset, tokens } from '../../../app/ui';
import type { RootStackScreenProps } from '../../../navigation/types';
import { useOwnerBoardStore, useOwnerDemo } from '../ownerDemoScope';
import { Tag } from '../ownerUi';
import { ActionButton, MenuToggle, menuBoardText as mb } from './MenuBoardParts';
import {
  blankReviewItem,
  categoryLabel,
  countByCategory,
  digitsOnly,
  MENU_BOARD_CATEGORIES,
  MENU_TEMPERATURES,
  needsCheck,
  reviewSummary,
  temperatureLabel,
  toBulkItems,
  toReviewItems,
  UNKNOWN_TEMPERATURE_MESSAGE,
  validateReviewItems,
  type ReviewItem,
} from './menuBoardLogic';

// 14-4 메뉴판 인식 결과 확인: 이름·카테고리·사이즈·가격을 확인하고, 켠 메뉴만 등록합니다.
export default function MenuBoardReviewScreen({
  navigation,
}: RootStackScreenProps<'MenuBoardReview'>) {
  const board = useOwnerBoardStore();
  const demo = useOwnerDemo();
  const cafe = board(state => state.cafe);
  const [items, setItems] = useState<ReviewItem[]>(() =>
    toReviewItems(board.getState().scanItems),
  );
  const [editing, setEditing] = useState<ReviewItem | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [onlyNeedsCheck, setOnlyNeedsCheck] = useState(false);
  const nextKey = useRef(0);
  const summary = reviewSummary(items);
  const filtered = onlyNeedsCheck && summary.needsCheck > 0;

  const patch = (key: string, change: Partial<ReviewItem>) => {
    setItems(previous => previous.map(item => (item.key === key ? { ...item, ...change } : item)));
    setError(null);
  };
  const addItem = () => {
    nextKey.current += 1;
    setEditing(blankReviewItem(`manual-${nextKey.current}`));
  };
  const saveEditing = () => {
    if (!editing) return;
    const saved = { ...editing, checked: true };
    setItems(previous =>
      previous.some(item => item.key === saved.key)
        ? previous.map(item => (item.key === saved.key ? saved : item))
        : [...previous, saved],
    );
    setEditing(null);
    setError(null);
  };
  const register = async () => {
    if (busy) return;
    const problem = validateReviewItems(items);
    if (problem) {
      setError(problem);
      return;
    }
    if (!cafe) {
      setError('매장 정보를 찾지 못했어요. 처음부터 다시 시도해 주세요.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const bulk = toBulkItems(items);
      const result = await (demo ? demo.registerMenus(cafe.id, bulk) : registerMenus(cafe.id, bulk));
      navigation.reset({
        index: 1,
        routes: [
          { name: demo ? 'Owner' : 'Map' },
          { name: 'MenuRegisterDone', params: {
            count: result.count, counts: countByCategory(bulk),
            ...(bulk[0] ? { preview: { initial: cafe.name.charAt(0), price: bulk[0].price } } : {}),
          } },
        ],
      });
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : '메뉴를 등록하지 못했어요. 다시 시도해 주세요.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Screen navigation={navigation} title="인식 결과 확인" headerTone="dark" contentStyle={styles.content}
      footer={<View style={mb.footer}>
        <ActionButton testID="menu-review-submit" label={`메뉴 ${summary.included}개 등록하기`}
          disabled={summary.included === 0} loading={busy} onPress={register} />
        <Text style={mb.footerNote}>스위치를 끈 메뉴는 등록하지 않아요</Text>
      </View>}
    >
      <View style={styles.intro}>
        <Text style={mb.pageTitle}>{items.length ? `메뉴 ${items.length}개를 읽었어요` : '등록할 메뉴를 추가해 주세요'}</Text>
        <Text style={mb.pageSubtitle}>가격이 맞는지 확인해 주세요. 누르면 고칠 수 있어요.</Text>
      </View>
      <View style={styles.summary}>
        <Pressable
          accessibilityRole="button"
          accessibilityState={{ selected: !filtered }}
          onPress={() => setOnlyNeedsCheck(false)}
          style={[styles.chip, !filtered && styles.chipActive]}
        >
          <Text style={[styles.chipText, !filtered && styles.chipTextActive]}>{'전체 ' + summary.total}</Text>
        </Pressable>
        {summary.needsCheck > 0 && (
          <Pressable
            accessibilityRole="button"
            accessibilityState={{ selected: filtered }}
            onPress={() => setOnlyNeedsCheck(current => !current)}
            style={[styles.chip, styles.warnChip, filtered && styles.chipActive]}
          >
            <CircleAlert size={16} color={filtered ? tokens.deal : tokens.amberInk} />
            <Text style={[styles.chipText, styles.warnChipText, filtered && styles.chipTextActive]}>
              {'확인 필요 ' + summary.needsCheck}
            </Text>
          </Pressable>
        )}
        {summary.unknownTemperature > 0 && (
          <Tag tone="amber">온도 미확인 {summary.unknownTemperature}개</Tag>
        )}
      </View>
      {items.length > 0 && (
        <View style={styles.list}>
          {items.map((item, index) => {
            const warn = needsCheck(item);
            if (filtered && !warn) return null;
            return (
              <View key={item.key} style={[styles.item, index > 0 && styles.divider]}>
                <View style={styles.itemRow} testID={`menu-review-row-${index}`}>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={`${item.name || '이름 없는 메뉴'} 수정`}
                    testID={`menu-review-edit-${index}`}
                    onPress={() => setEditing(item)}
                    style={styles.itemText}
                  >
                    <View style={styles.nameRow}>
                      <Text style={[styles.name, !item.include && styles.mutedText]}>
                        {item.name || '이름을 입력해 주세요'}
                      </Text>
                      {warn && <Tag tone="amber">확인</Tag>}
                    </View>
                    <Text style={[styles.meta, warn && !!item.note && styles.warnMeta]}>
                      {warn && item.note ? item.note : `${categoryLabel(item.category)} · ${item.size} · ${temperatureLabel(item.temperature)}`}
                    </Text>
                  </Pressable>
                  <View style={[styles.priceBox, warn && styles.priceBoxWarn]}>
                    <TextInput
                      testID={`menu-review-price-${index}`}
                      accessibilityLabel={`${item.name} 가격`}
                      value={item.price ? Number(item.price).toLocaleString('ko-KR') : ''}
                      onChangeText={text => patch(item.key, { price: digitsOnly(text), checked: true })}
                      keyboardType="number-pad"
                      placeholder="가격"
                      placeholderTextColor={tokens.textFaint}
                      style={[styles.priceInput, warn && styles.priceInputWarn]}
                    />
                    <Text style={styles.priceUnit}>원</Text>
                  </View>
                  <MenuToggle
                    testID={`menu-review-toggle-${index}`}
                    label={`${item.name} 등록`}
                    value={item.include}
                    onChange={include => patch(item.key, { include })}
                  />
                </View>
                {item.temperature === null && (
                  <View style={styles.tempHint} testID={`menu-review-temp-hint-${index}`}>
                    <Text style={styles.tempHintText}>{UNKNOWN_TEMPERATURE_MESSAGE}</Text>
                    <View style={styles.tempChoices}>
                      {(['HOT', 'ICE'] as const).map(value => (
                        <Pressable
                          key={value}
                          accessibilityRole="button"
                          accessibilityLabel={`${item.name} ${value}로 선택`}
                          testID={`menu-review-temp-${index}-${value}`}
                          onPress={() => patch(item.key, { temperature: value })}
                          style={({ pressed }) => [styles.smallButton, styles.whiteButton, pressed && styles.pressed]}
                        >
                          <Text style={styles.smallButtonText}>{value}</Text>
                        </Pressable>
                      ))}
                    </View>
                  </View>
                )}
              </View>
            );
          })}
        </View>
      )}
      {/* 디자인에는 아래 '추가' 하나만 있어, 위쪽 '메뉴 추가'(menu-review-add)는 카드 전체 누름으로 옮겼습니다. */}
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="메뉴 추가"
        testID="menu-review-add"
        onPress={addItem}
        style={({ pressed }) => [styles.addCard, pressed && styles.pressed]}
      >
        <Plus size={20} color={tokens.ink} />
        <View style={styles.flex}>
          <Text style={styles.addTitle}>못 읽은 메뉴가 있나요?</Text>
          <Text style={styles.addText}>사이즈별 가격은 등록 뒤 메뉴 관리에서 더해요</Text>
        </View>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="못 읽은 메뉴 추가"
          testID="menu-review-add-missing"
          onPress={addItem}
          style={({ pressed }) => [styles.smallButton, styles.tintButton, pressed && styles.pressed]}
        >
          <Text style={styles.smallButtonText}>추가</Text>
        </Pressable>
      </Pressable>
      {error && (
        <Text accessibilityRole="alert" testID="menu-review-error" style={mb.error}>
          {error}
        </Text>
      )}
      <Modal visible={editing !== null} transparent animationType="slide" onRequestClose={() => setEditing(null)}>
        <KeyboardAvoidingView style={styles.scrim} behavior="height">
          <View style={styles.editor}>
            <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.editorContent}>
              <Text style={mb.pageTitle}>메뉴 수정</Text>
              {editing && (
                <>
                  <Field
                    label="메뉴 이름"
                    testID="menu-editor-name"
                    value={editing.name}
                    onChangeText={name => setEditing({ ...editing, name })}
                  />
                  <Field
                    label="가격 (원)"
                    testID="menu-editor-price"
                    value={editing.price}
                    keyboardType="number-pad"
                    onChangeText={price => setEditing({ ...editing, price: digitsOnly(price) })}
                  />
                  <Field
                    label="사이즈"
                    value={editing.size}
                    onChangeText={size => setEditing({ ...editing, size })}
                  />
                  <Text style={styles.editorLabel}>온도</Text>
                  <View style={styles.chips}>
                    {MENU_TEMPERATURES.map(option => (
                      <Chip
                        key={option.label}
                        testID={`menu-editor-temperature-${option.code ?? 'UNKNOWN'}`}
                        label={option.label}
                        selected={editing.temperature === option.code}
                        onPress={() => setEditing({ ...editing, temperature: option.code })}
                      />
                    ))}
                  </View>
                  {editing.temperature === null && (
                    <Text style={styles.tempHintText}>{UNKNOWN_TEMPERATURE_MESSAGE} 모르면 미확인으로 두세요.</Text>
                  )}
                  <Text style={styles.editorLabel}>카테고리</Text>
                  <View style={styles.chips}>
                    {MENU_BOARD_CATEGORIES.map(category => (
                      <Chip
                        key={category.code}
                        testID={`menu-editor-category-${category.code}`}
                        label={category.label}
                        selected={editing.category === category.code}
                        onPress={() => setEditing({ ...editing, category: category.code })}
                      />
                    ))}
                  </View>
                  {items.some(item => item.key === editing.key) && (
                    <Button
                      label="이 메뉴 빼기"
                      variant="quiet"
                      onPress={() => {
                        setItems(previous => previous.filter(item => item.key !== editing.key));
                        setEditing(null);
                      }}
                    />
                  )}
                </>
              )}
              <Button testID="menu-editor-done" label="확인" onPress={saveEditing} />
            </ScrollView>
            <SheetBottomInset />
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: { flexGrow: 1, paddingTop: tokens.space.card, paddingBottom: tokens.space.wide, gap: tokens.space.compact },
  flex: { flex: 1 },
  pressed: { opacity: 0.75 },
  intro: { gap: 6 },
  summary: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: tokens.space.sm, marginTop: tokens.space.xs },
  chip: {
    height: 32,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: tokens.space.md,
    borderRadius: 16,
    borderWidth: 1.5,
    borderColor: tokens.line,
    backgroundColor: tokens.white,
  },
  chipActive: { borderColor: tokens.ink, backgroundColor: tokens.ink },
  warnChip: { borderColor: tokens.dealSoft, backgroundColor: tokens.dealSoft },
  chipText: {
    fontFamily: tokens.fontSemibold,
    fontSize: 13.5,
    lineHeight: 19.58,
    letterSpacing: -0.18,
    color: tokens.textSecondary,
  },
  chipTextActive: { color: tokens.white },
  warnChipText: { color: tokens.amberInk },
  list: { marginTop: -4 },
  item: { paddingVertical: 14, gap: tokens.space.compact },
  divider: { borderTopWidth: 1, borderTopColor: tokens.line },
  itemRow: { flexDirection: 'row', alignItems: 'center', gap: tokens.space.md },
  itemText: { flex: 1, gap: 1 },
  nameRow: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 6 },
  name: {
    flexShrink: 1,
    fontFamily: tokens.fontExtrabold,
    fontSize: 16,
    lineHeight: 23.2,
    letterSpacing: -0.18,
    color: tokens.ink,
  },
  meta: { fontFamily: tokens.font, fontSize: 13, lineHeight: 18.85, letterSpacing: -0.18, color: tokens.muted },
  warnMeta: { fontWeight: '700', color: tokens.amberInk },
  mutedText: { color: tokens.muted },
  priceBox: {
    width: 92,
    height: 44,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    paddingHorizontal: tokens.space.compact,
    borderRadius: 12,
    borderWidth: 1.5,
    borderColor: tokens.line,
    backgroundColor: tokens.white,
  },
  priceBoxWarn: { borderWidth: 2, borderColor: tokens.owner.warnLine, backgroundColor: tokens.owner.warnFill },
  priceInput: {
    flex: 1,
    padding: 0,
    textAlign: 'right',
    fontFamily: tokens.fontNumbers,
    fontSize: 20,
    color: tokens.ink,
  },
  priceInputWarn: { color: tokens.amberInk },
  priceUnit: { fontFamily: tokens.font, fontSize: 12, fontWeight: '700', color: tokens.muted },
  tempHint: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.space.sm,
    padding: tokens.space.compact,
    borderRadius: 12,
    backgroundColor: tokens.owner.warnFill,
  },
  tempHintText: {
    flex: 1,
    fontFamily: tokens.font,
    fontSize: 12,
    lineHeight: 17.4,
    color: tokens.amberInk,
  },
  tempChoices: { flexDirection: 'row', gap: 6 },
  smallButton: {
    height: 32,
    justifyContent: 'center',
    paddingHorizontal: 11,
    borderRadius: 10,
  },
  whiteButton: { borderWidth: 1.5, borderColor: tokens.line, backgroundColor: tokens.white },
  tintButton: { backgroundColor: tokens.surfaceTint },
  smallButtonText: {
    fontFamily: tokens.font,
    fontSize: 13,
    lineHeight: 18.85,
    fontWeight: '700',
    letterSpacing: -0.26,
    color: tokens.ink,
  },
  addCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.space.md,
    minHeight: 68.59,
    paddingHorizontal: tokens.space.card,
    paddingVertical: 14,
    borderRadius: tokens.radius.card,
    backgroundColor: tokens.white,
  },
  addTitle: {
    fontFamily: tokens.font,
    fontSize: 15,
    lineHeight: 21.75,
    fontWeight: '700',
    letterSpacing: -0.18,
    color: tokens.ink,
  },
  addText: { fontFamily: tokens.font, fontSize: 13, lineHeight: 18.85, letterSpacing: -0.18, color: tokens.muted },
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
