import React, { useRef, useState } from 'react';
import {
  Modal,
  KeyboardAvoidingView,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { api } from '../../app/api';
import { ApiError } from '../../api/client';
import type { Purchase } from '../../app/domain';
import { native } from '../../app/native';
import { tokens, Button, Field, Screen, formatMoney } from '../../app/ui';
import type { RootStackScreenProps } from '../../navigation/types';
import { usePersonalStore } from '../../store/personalStore';
import { useSessionStore } from '../../store/sessionStore';
import {
  createManualDraft,
  receiptDraftToForm,
  receiptPurchaseInputs,
  validateReceiptForm,
  type ReceiptFormItem,
} from './receiptForm';
import { RewardAsset } from './RewardVisuals';
import { rewardColors as c, rewardStyles as s } from './RewardStyles';

export default function ReceiptReviewScreen({
  navigation,
  route,
}: RootStackScreenProps<'ReceiptReview'>) {
  const { draft, localPurchaseId } = route.params;
  const localOnly = !!localPurchaseId || (!draft.id && !draft.scanned && !draft.sample);
  const user = useSessionStore(state => state.user);
  const addPurchases = usePersonalStore(state => state.addPurchases);
  const updateLocalPurchase = usePersonalStore(state => state.updateLocalPurchase);
  const hydrated = usePersonalStore(state => state.hydrated);
  const [form, setForm] = useState(() => receiptDraftToForm(draft));
  const [confirmedStore, setConfirmedStore] = useState<string | null>(null);
  const [confirmedAmount, setConfirmedAmount] = useState<number | null>(null);
  const [editing, setEditing] = useState<'store' | 'date' | number | null>(
    null,
  );
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [offerLocal, setOfferLocal] = useState(false);
  const savedRemote = useRef<Purchase[] | null>(null);
  const busyRef = useRef(false);
  const idempotencyKey = useRef<string | null>(null);
  const localIds = useRef<string[]>([]);
  const amount = form.items.reduce(
    (sum, item) => sum + (Number(item.amount.replace(/,/g, '')) || 0),
    0,
  );
  const totalMismatch =
    !!(draft.scanned || draft.id || draft.sample) &&
    draft.total !== null &&
    draft.total !== amount;
  const needsAmountConfirmation =
    totalMismatch && confirmedAmount !== amount;
  const needsStoreConfirmation = !!draft.storeMatch && !draft.sample && confirmedStore !== form.storeName;
  const updateItem = (key: keyof ReceiptFormItem, value: string) => {
    if (typeof editing !== 'number') return;
    const index = editing;
    setForm(previous => ({
      ...previous,
      items: previous.items.map((item, i) =>
        i === index
          ? {
              ...item,
              [key]: value,
              ...(key === 'name' ? { matched: false, standardMenuName: undefined } : {}),
            }
          : item,
      ),
    }));
    setError(null);
  };
  const save = async (local: boolean) => {
    if (draft.sample || busyRef.current || needsAmountConfirmation || needsStoreConfirmation) return;
    if (localPurchaseId && form.items.length !== 1) { setError('기록 수정은 한 개 메뉴만 저장할 수 있어요.'); return; }
    const validation = validateReceiptForm(form);
    if (validation) {
      setError(validation);
      return;
    }
    busyRef.current = true;
    setSaving(true);
    setError(null);
    try {
      let records: Purchase[];
      if (local && idempotencyKey.current)
        throw new Error('서버 저장 결과를 확인해야 합니다. 로그인 후 같은 요청으로 다시 시도해 주세요.');
      if (local) {
        const inputs = receiptPurchaseInputs(form, draft, true);
        records = await Promise.all(
          inputs.map(async (input, index) => {
            if (!localPurchaseId && !localIds.current[index])
              localIds.current[index] = `local-${await native.randomHex(16)}`;
            return {
              ...input,
              id: localPurchaseId ?? localIds.current[index],
              purchasedAt: localPurchaseId && form.purchasedAt === receiptDraftToForm(draft).purchasedAt
                ? draft.purchasedAt : input.purchasedAt,
              total: input.unitPrice * input.quantity,
              verified: false,
            };
          }),
        );
      } else {
        if (!idempotencyKey.current)
          idempotencyKey.current = await native.randomHex(16);
        if (!savedRemote.current)
          savedRemote.current = await api.post<Purchase[]>(
            '/api/purchases/batch',
            {
              items: receiptPurchaseInputs(form, draft),
              idempotencyKey: idempotencyKey.current,
            },
          );
        records = savedRemote.current;
        setOfferLocal(false);
      }
      if (localPurchaseId) await updateLocalPurchase(records[0]);
      else await addPurchases(records);
      if (localPurchaseId) navigation.goBack();
      else navigation.replace('Calendar');
    } catch (cause) {
      // Input validation rejects the batch before it can commit. Other errors
      // can hide a committed response and must retain the request identity.
      if (!savedRemote.current && cause instanceof ApiError && cause.status === 400)
        idempotencyKey.current = null;
      setError(
        cause instanceof Error
          ? cause.message
          : '기록을 저장하지 못했습니다. 다시 시도해 주세요.',
      );
      // A failed response does not prove that the server rolled the batch back.
      // Retry the same key instead of creating a second set of local records.
      setOfferLocal(false);
    } finally {
      busyRef.current = false;
      setSaving(false);
    }
  };
  const addItem = () => {
    const next = form.items.length;
    setForm(previous => ({
      ...previous,
      items: [...previous.items, createManualDraft().items[0]],
    }));
    setEditing(next);
  };
  const selected = typeof editing === 'number' ? form.items[editing] : null;
  return (
    <Screen navigation={navigation} title={localPurchaseId ? "구매 기록 수정" : "인식 결과 확인"} tab="record">
      <View style={s.content}>
        <View style={s.notice}>
          <RewardAsset name="check" />
          <Text style={s.noticeText}>
            {draft.sample
              ? '테스트용 OCR 결과예요. 수정해 볼 수 있지만 저장되지는 않아요.'
              : draft.scanned || draft.id
              ? '영수증을 읽었어요. 내용이 맞는지 확인해 주세요.'
              : '구매 내용을 직접 입력해 주세요.'}
          </Text>
        </View>
        <View style={s.card}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="매장명 수정"
            testID="receipt-edit-store"
            disabled={saving || !!idempotencyKey.current}
            onPress={() => setEditing('store')}
            style={s.row}
          >
            <Text style={st.label}>매장</Text>
            <Text style={[s.text, s.flex]}>
              {form.storeName || '매장명을 입력해 주세요'}
            </Text>
            <RewardAsset name="editSmall" />
          </Pressable>
          {draft.storeMatch === 'address' && form.storeName === draft.storeName && (
            <Text style={s.muted}>주소로 찾은 매장이에요.</Text>
          )}
          {draft.storeMatch === 'conflict' && needsStoreConfirmation && (
            <Text style={s.muted}>영수증의 매장명과 주소가 달라요. 실제 매장명을 확인해 주세요.</Text>
          )}
          {draft.storeMatch === 'ambiguous' && needsStoreConfirmation && (
            <Text style={s.muted}>일치하는 매장이 여러 곳이에요. 실제 매장명을 확인해 주세요.</Text>
          )}
          {needsStoreConfirmation && (
            <Button
              testID="receipt-confirm-store"
              label="매장 확인했어요"
              variant="outline"
              disabled={!form.storeName.trim()}
              onPress={() => setConfirmedStore(form.storeName)}
            />
          )}
          <View style={s.divider} />
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="결제 일시 수정"
            disabled={saving || !!idempotencyKey.current}
            onPress={() => setEditing('date')}
            style={s.row}
          >
            <Text style={st.label}>결제 일시</Text>
            <Text style={[s.text, s.flex]}>
              {form.purchasedAt || '결제 일시를 입력해 주세요'}
            </Text>
            <RewardAsset name="editSmall" />
          </Pressable>
          <View style={s.divider} />
          <Text style={st.label}>구매 메뉴</Text>
          {form.items.map((item, index) => (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`${index + 1}번째 메뉴 수정`}
              key={index}
              testID={`receipt-edit-item-${index}`}
              disabled={saving || !!idempotencyKey.current}
              onPress={() => setEditing(index)}
              style={st.menu}
            >
              <View style={s.flex}>
                <View style={s.row}>
                  <Text style={[s.heading, s.shrink]}>
                    {item.name || '메뉴를 입력해 주세요'}
                  </Text>
                  <View style={[s.badge, (!item.matched || needsStoreConfirmation) && s.warningBadge]}>
                    <Text
                      style={[s.badgeText, (!item.matched || needsStoreConfirmation) && s.warningBadgeText]}
                    >
                      {item.matched && !needsStoreConfirmation ? '메뉴 매칭됨' : '확인 필요'}
                    </Text>
                  </View>
                </View>
                <Text style={[s.muted, s.mt2]}>
                  {!needsStoreConfirmation && item.standardMenuName && item.standardMenuName !== item.name
                    ? `${item.standardMenuName} · `
                    : ''}
                  {item.size ? `${item.size} · ` : ''}
                  {item.quantity ? `${item.quantity}잔` : '수량 입력 필요'}
                </Text>
              </View>
              <Text style={s.heading}>
                {item.amount ? formatMoney(Number(item.amount.replace(/,/g, '')) || 0) : '금액 입력 필요'}
              </Text>
            </Pressable>
          ))}
          <Pressable
            accessibilityRole="button"
            disabled={saving || !!idempotencyKey.current}
            onPress={addItem}
            style={st.addMenu}
          >
            <Text style={[s.heading, s.green]}>+ 메뉴 추가</Text>
          </Pressable>
          <View style={s.divider} />
          <View style={s.between}>
            <Text style={[s.heading, s.font15]}>결제 금액</Text>
            <Text style={st.total}>{formatMoney(amount)}</Text>
          </View>
          {totalMismatch && (
            <Text style={s.muted}>
              영수증 합계는 {formatMoney(draft.total)}, 저장할 메뉴 금액은{' '}
              {formatMoney(amount)}이에요. 빠진 메뉴나 할인이 있는지 확인해
              주세요.
            </Text>
          )}
          {!draft.sample && needsAmountConfirmation && (
            <Button
              testID="receipt-confirm-total"
              label="금액 차이 확인했어요"
              variant="outline"
              onPress={() => setConfirmedAmount(amount)}
            />
          )}
        </View>
        {!draft.sample && (!user || localOnly) && (
          <Text style={s.muted}>
            기기에 개인 기록으로 저장돼요. 인증 횟수와 쿠폰에는 반영되지 않아요.
          </Text>
        )}
        {!!draft.id && !draft.verified && (
          <Text style={s.muted}>
            구매 내용 인식 결과예요. 영수증 인증 여부는 저장할 때 확인돼요.
          </Text>
        )}
        {error && (
          <Text
            accessibilityRole="alert"
            testID="receipt-save-error"
            style={s.error}
          >
            {error}
          </Text>
        )}
        <View style={s.spacer} />
        {draft.sample ? (
          <Button label="샘플 닫기" onPress={() => navigation.goBack()} />
        ) : (
          <>
            <Button
              testID="receipt-save"
              label={
                savedRemote.current
                  ? '기기에 저장 다시 시도'
                  : user && !localOnly
                  ? '기록 저장하기'
                  : '기기에 기록 저장하기'
              }
              disabled={saving || !hydrated || needsAmountConfirmation || needsStoreConfirmation}
              loading={saving}
              onPress={() => save(localOnly || !user)}
            />
            {offerLocal && !savedRemote.current && (
              <Button
                testID="receipt-save-local"
                label="기기에 수동 기록으로 저장"
                variant="outline"
                disabled={saving || needsAmountConfirmation || needsStoreConfirmation}
                onPress={() => save(true)}
              />
            )}
            <Text style={[s.muted, s.center]}>
              {offerLocal
                ? '기기에 저장한 기록은 쿠폰 인증에 반영되지 않아요'
                : '저장하면 구매 캘린더에서 확인할 수 있어요'}
            </Text>
          </>
        )}
      </View>
      <Modal
        visible={editing !== null}
        transparent
        animationType="slide"
        onRequestClose={() => setEditing(null)}
      >
        <KeyboardAvoidingView style={st.scrim} behavior="height">
          <View style={st.editor}>
            <ScrollView
              keyboardShouldPersistTaps="handled"
              contentContainerStyle={s.gap14}
            >
              <Text style={[s.title, s.font18]}>
                {editing === 'store'
                  ? '매장명 수정'
                  : editing === 'date'
                  ? '결제 일시 수정'
                  : '구매 메뉴 수정'}
              </Text>
              {editing === 'store' && (
                <Field
                  label="매장명"
                  testID="receipt-store-field"
                  value={form.storeName}
                  onChangeText={value =>
                    setForm(previous => ({
                      ...previous,
                      storeName: value,
                      items: previous.items.map(item => ({
                        ...item, matched: false, standardMenuName: undefined,
                      })),
                    }))
                  }
                  autoFocus
                />
              )}
              {editing === 'date' && (
                <Field
                  label="결제 일시 (YYYY-MM-DD HH:mm)"
                  value={form.purchasedAt}
                  onChangeText={value =>
                    setForm(previous => ({ ...previous, purchasedAt: value }))
                  }
                  autoFocus
                />
              )}
              {selected && (
                <>
                  <Field
                    label="메뉴명"
                    testID="receipt-menu-field"
                    value={selected.name}
                    onChangeText={value => updateItem('name', value)}
                  />
                  <Field
                    label="수량 (잔)"
                    value={selected.quantity}
                    keyboardType="number-pad"
                    onChangeText={value => updateItem('quantity', value)}
                  />
                  <Field
                    label="이 메뉴의 합계 금액 (원)"
                    testID="receipt-amount-field"
                    value={selected.amount}
                    keyboardType="number-pad"
                    onChangeText={value => updateItem('amount', value)}
                  />
                  <Button
                    label="메뉴 삭제"
                    variant="quiet"
                    onPress={() => {
                      setForm(previous => ({
                        ...previous,
                        items: previous.items.filter(
                          (_, index) => index !== editing,
                        ),
                      }));
                      setEditing(null);
                    }}
                  />
                </>
              )}
              <Button
                label="확인"
                testID="receipt-editor-done"
                onPress={() => setEditing(null)}
              />
            </ScrollView>
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </Screen>
  );
}

const st = StyleSheet.create({
  label: {
    width: 64,
    color: c.muted,
    fontFamily: tokens.font,
    fontSize: 13,
    lineHeight: 19,
  },
  menu: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    borderRadius: 12,
    backgroundColor: c.card,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  addMenu: { alignItems: 'center', paddingVertical: 4 },
  total: {
    color: c.green,
    fontFamily: tokens.font,
    fontSize: 20,
    lineHeight: 28,
    fontWeight: '900',
  },
  scrim: { flex: 1, backgroundColor: '#00000066', justifyContent: 'flex-end' },
  editor: {
    maxHeight: '88%',
    borderTopLeftRadius: 22,
    borderTopRightRadius: 22,
    backgroundColor: c.bg,
    padding: 20,
    paddingBottom: 30,
  },
});
