import React, { useRef, useState } from 'react';
import {
  Modal,
  KeyboardAvoidingView,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Pressable } from '../../components/common/Pressable';
import { Check, Pencil, Ticket } from 'lucide-react-native';
import { api } from '../../app/api';
import { queryClient } from '../../app/queryClient';
import { ApiError } from '../../api/client';
import { saveIntakes, type IntakeInput } from '../../api/caffeine';
import type { Purchase, PurchaseInput } from '../../app/domain';
import { mockReceiptId, useMockRewards } from '../../api/mocks/rewards';
import { useMockCaffeine } from '../../api/mocks/caffeine';
import { native } from '../../app/native';
import { tokens, Button, Field, Screen, SheetBottomInset, formatMoney } from '../../app/ui';
import type { RootStackScreenProps } from '../../navigation/types';
import { usePersonalStore } from '../../store/personalStore';
import { useSessionStore } from '../../store/sessionStore';
import {
  createManualDraft,
  receiptDraftToForm,
  receiptReviewForm,
  receiptPurchaseInputs,
  validateReceiptForm,
  type ReceiptFormItem,
} from './receiptForm';
import {
  RECEIPT_COUPON_VALUE,
  RECEIPTS_PER_COUPON,
  purchaseDateKey,
} from '../purchase/purchaseMath';
import { ReceiptThumbnail } from './RewardVisuals';
import ReceiptIntakeSheet from './ReceiptIntakeSheet';
import { useReceiptStatistics } from './useReceiptStatistics';
import { useRewardPreview } from './useRewardPreview';
import ReceiptStorePicker, { type ReceiptStoreChoice } from './ReceiptStorePicker';
import { rewardColors as c, rewardStyles as s } from './RewardStyles';

// useResource 키는 ['coffee-api', baseUrl, account, path, query]라 네 번째 값(경로)으로 골라요.
const affectsRewards = (queryKey: readonly unknown[]) =>
  queryKey[0] === 'coffee-api' &&
  typeof queryKey[3] === 'string' &&
  (queryKey[3].startsWith('/api/coupons') ||
    queryKey[3].startsWith('/api/users/me/statistics') ||
    queryKey[3].startsWith('/api/purchases') ||
    // 인증 영수증이 생기면 리뷰를 쓸 수 있는 매장도 달라져요.
    queryKey[3].startsWith('/api/reviews/eligib'));

export default function ReceiptReviewScreen({
  navigation,
  route,
}: RootStackScreenProps<'ReceiptReview'>) {
  const { draft: scannedDraft, localPurchaseId } = route.params;
  const preview = useRewardPreview();
  const mockScan =
    preview && scannedDraft.sample && scannedDraft.id === mockReceiptId;
  // 서버가 영수증 인증을 확정적으로 거절하면(RECEIPT_REJECTED, 저장은 롤백됨) 영수증 id를 떼고
  // 같은 내용을 인증 없는 기록으로 저장하거나 다시 찍을 수 있게 해요.
  const [rejection, setRejection] = useState<string | null>(null);
  const draft = rejection
    ? { ...scannedDraft, id: undefined, verificationNote: rejection }
    : scannedDraft;
  const [intakeDrinks, setIntakeDrinks] = useState<PurchaseInput[] | null>(
    null,
  );
  const localOnly =
    !!localPurchaseId || (!draft.id && !draft.scanned && !draft.sample);
  const user = useSessionStore(state => state.user);
  // 서버가 인증할 수 있다고 한 영수증(id 있음)만 도장과 쿠폰 안내를 보여 줘요.
  const verifiable = !!draft.id && !!user && !localOnly && !mockScan;
  const { progress: stampProgress } = useReceiptStatistics({
    enabled: verifiable,
    preview: !!mockScan,
  });
  const addPurchases = usePersonalStore(state => state.addPurchases);
  const updateLocalPurchase = usePersonalStore(
    state => state.updateLocalPurchase,
  );
  const hydrated = usePersonalStore(state => state.hydrated);
  const [form, setForm] = useState(() => receiptReviewForm(draft, !!localPurchaseId));
  const [confirmedStore, setConfirmedStore] = useState<string | null>(null);
  // 방문 매장 선택과 리뷰 자격은 별개입니다. 서버가 찾은 매장과 일치해야 리뷰를 쓸 수 있습니다.
  const [storeChoice, setStoreChoice] = useState<ReceiptStoreChoice>(null);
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
  const intakeKey = useRef<string | null>(null);
  const localIds = useRef<string[]>([]);
  const amount = form.items.reduce(
    (sum, item) => sum + (Number(item.amount.replace(/,/g, '')) || 0),
    0,
  );
  const totalMismatch =
    !!(draft.scanned || draft.id || draft.sample) &&
    draft.total !== null &&
    draft.total !== amount;
  const needsAmountConfirmation = totalMismatch && confirmedAmount !== amount;
  // 매장명이 아니라 주소로 찾았거나(address) 이름·주소가 어긋나거나(conflict) 후보가 여러 곳(ambiguous)이면, 매장을 확인받은 뒤 저장합니다(#78).
  // 인증할 영수증은 아래 방문 매장 확인으로 대신합니다.
  const needsStoreConfirmation = !verifiable && !!draft.storeMatch && !draft.sample && confirmedStore !== form.storeName;
  const needsStoreChoice = verifiable && storeChoice === null;
  // 서버가 찾은 매장과 다른 매장을 고르면 그 매장 기준으로 메뉴를 다시 확인해야 해요.
  const otherStore = verifiable && storeChoice !== null &&
    (storeChoice === 'none' || storeChoice.cafeId !== draft.matchedCafeId);
  const menuUnconfirmed = needsStoreConfirmation || needsStoreChoice || otherStore;
  // 서버가 서명한 후보(서명 앞부분의 매장 ID 목록)만 영수증 인증 매장(리뷰 자격·점주 집계)이 돼요.
  // 같은 브랜드의 다른 지점처럼 확인용으로만 보인 후보나 검색한 매장은 구매 기록의 매장명으로만 남고 인증 매장은 비워요(null).
  // 서명이 없으면(이전 서버) 서버가 찾은 매장만 그 연결을 그대로 둬요.
  const certifiedIds = draft.storeCandidatesProof
    ? draft.storeCandidatesProof.split('.')[0].split(',')
    : draft.matchedCafeId ? [draft.matchedCafeId] : [];
  const certified = storeChoice !== null && storeChoice !== 'none' && certifiedIds.includes(storeChoice.cafeId);
  const receiptCafeId = !verifiable || storeChoice === null ? undefined
    : storeChoice === 'none' || !certified ? null
    : draft.storeCandidatesProof ? storeChoice.cafeId
    : undefined;
  const chooseStore = (choice: Exclude<ReceiptStoreChoice, null>) => {
    if (saving || idempotencyKey.current) return;
    setStoreChoice(choice);
    if (choice !== 'none') setForm(previous => ({ ...previous, storeName: choice.name }));
    setError(null);
  };
  // 서버에 보내는 구매만 매장명·메뉴명 제한을 적용한다. 인식한 원문은 사용자가 고친다.
  const remote = !!user && !localOnly && !draft.sample;
  const longStore = remote && form.storeName.trim().length > 100;
  const longMenu = remote ? form.items.findIndex(item => item.name.trim().length > 100) : -1;
  const nameError = longStore
    ? '매장명은 100자 이내로 줄여 주세요.'
    : longMenu >= 0
    ? `${longMenu + 1}번째 메뉴명은 100자 이내로 줄여 주세요.`
    : null;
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
              ...(key === 'name'
                ? { matched: false, standardMenuName: undefined }
                : {}),
            }
          : item,
      ),
    }));
    setError(null);
  };
  const openCalendar = (purchasedAt?: string, tab?: 'caffeine') =>
    navigation.replace('Calendar', purchasedAt
      ? { purchaseDate: purchaseDateKey(purchasedAt), ...(tab ? { tab } : {}) }
      : undefined);
  const recordIntakes = async (items: IntakeInput[]) => {
    if (mockScan) {
      useMockCaffeine.getState().record(mockReceiptId, items);
    } else {
      intakeKey.current ??= await native.randomHex(20);
      // 카페인 API는 한 번에 20건까지 받습니다. 재시도에서도 배치마다 같은 키를 씁니다.
      for (let offset = 0; offset < items.length; offset += 20) {
        await saveIntakes(`${intakeKey.current}-${offset}`, items.slice(offset, offset + 20));
      }
    }
    openCalendar(items[0].consumedAt, 'caffeine');
  };
  const save = async (local: boolean) => {
    if (
      (draft.sample && !mockScan) ||
      busyRef.current ||
      (!local && nameError) ||
      needsAmountConfirmation ||
      needsStoreConfirmation ||
      (!local && needsStoreChoice)
    )
      return;
    if (localPurchaseId && form.items.length !== 1) {
      setError('기록 수정은 한 개 메뉴만 저장할 수 있어요.');
      return;
    }
    const validation = validateReceiptForm(form);
    if (validation) {
      setError(validation);
      return;
    }
    if (mockScan) {
      const drinks = receiptPurchaseInputs(form, draft);
      useMockRewards.getState().saveReceipt(drinks);
      setIntakeDrinks(drinks);
      return;
    }
    busyRef.current = true;
    setSaving(true);
    setError(null);
    try {
      let records: Purchase[];
      const inputs = receiptPurchaseInputs(form, draft, local, local ? undefined : receiptCafeId);
      if (local && idempotencyKey.current)
        throw new Error(
          '서버 저장 결과를 확인해야 합니다. 로그인 후 같은 요청으로 다시 시도해 주세요.',
        );
      if (local) {
        records = await Promise.all(
          inputs.map(async (input, index) => {
            if (!localPurchaseId && !localIds.current[index])
              localIds.current[index] = `local-${await native.randomHex(16)}`;
            return {
              ...input,
              id: localPurchaseId ?? localIds.current[index],
              purchasedAt:
                localPurchaseId &&
                form.purchasedAt === receiptDraftToForm(draft).purchasedAt
                  ? draft.purchasedAt
                  : input.purchasedAt,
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
              items: inputs,
              idempotencyKey: idempotencyKey.current,
              ...(receiptCafeId !== undefined ? { receiptCafeId } : {}),
              ...(receiptCafeId ? { receiptCafeProof: draft.storeCandidatesProof } : {}),
            },
          );
        records = savedRemote.current;
        setOfferLocal(false);
        // 인증 도장·쿠폰이 바뀌었을 수 있어 홈·쿠폰함·캘린더가 다시 불러오게 해요.
        queryClient
          .invalidateQueries({ predicate: query => affectsRewards(query.queryKey) })
          .catch(() => undefined);
      }
      if (localPurchaseId) await updateLocalPurchase(records[0]);
      else await addPurchases(records);
      if (localPurchaseId) navigation.goBack();
      else if (!local && (draft.scanned || draft.id) && records.length)
        setIntakeDrinks(inputs.map((input, index) => {
          const { matched, matchedCaffeineMg } = form.items[index];
          return {
            ...input,
            caffeineMg: matched && !otherStore && typeof matchedCaffeineMg === 'number' &&
              Number.isFinite(matchedCaffeineMg) && matchedCaffeineMg >= 0 && matchedCaffeineMg <= 3000
              ? matchedCaffeineMg
              : input.caffeineMg,
          };
        }));
      else openCalendar(records[0]?.purchasedAt);
    } catch (cause) {
      if (
        !savedRemote.current &&
        cause instanceof ApiError &&
        cause.code === 'RECEIPT_REJECTED'
      ) {
        // 인증 거절은 서버가 저장을 롤백했다는 뜻이라 같은 요청 키를 버려도 중복 저장되지 않아요.
        idempotencyKey.current = null;
        setRejection(cause.message);
        setError(null);
        return;
      }
      // Input validation rejects the batch before it can commit. Other errors
      // can hide a committed response and must retain the request identity.
      if (
        !savedRemote.current &&
        cause instanceof ApiError &&
        cause.status === 400
      )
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
  const retake = () => navigation.goBack();
  const locked = saving || !!idempotencyKey.current;
  return (
    <Screen
      navigation={navigation}
      title={localPurchaseId ? '구매 기록 수정' : localOnly ? '직접 입력' : '읽은 내용 확인'}
      contentStyle={st.screenContent}
      footer={
        <View style={st.footer}>
          {draft.sample && !mockScan ? (
            <Button label="샘플 닫기" onPress={retake} style={s.flex} />
          ) : (
            <>
              <Button
                label={localOnly ? '취소' : '다시 찍기'}
                variant="outline"
                onPress={retake}
                disabled={locked}
                style={st.retake}
                textStyle={st.retakeLabel}
              />
              <Button
                testID="receipt-save"
                label={
                  savedRemote.current ? '기기에 저장 다시 시도' : '저장하기'
                }
                disabled={
                  saving || !form.items.length || (!mockScan && !hydrated) || !!nameError ||
                  needsAmountConfirmation || needsStoreConfirmation || needsStoreChoice
                }
                loading={saving}
                onPress={() => save(localOnly || !user)}
                style={s.flex}
                textStyle={st.saveLabel}
              />
            </>
          )}
        </View>
      }
    >
      <View style={st.body}>
        <View style={st.summary}>
          <ReceiptThumbnail imageUri={draft.imageUri} sample={draft.sample} />
          <View style={s.flex}>
            <Text style={st.heading}>
              {localPurchaseId
                ? '구매 내용을 수정해 주세요'
                : localOnly
                ? '구매 내용을 입력해 주세요'
                : '영수증을 읽었어요'}
            </Text>
            <Text style={st.summaryText}>
              {draft.sample && !mockScan
                ? '테스트용 OCR 결과예요. 수정해 볼 수 있지만 저장되지는 않아요.'
                : localOnly
                ? '메뉴를 누르면 수량과 금액을\n입력할 수 있어요.'
                : '내용을 확인해 주세요.\n틀린 항목은 눌러서 고칠 수 있어요.'}
            </Text>
          </View>
        </View>
        {nameError && (
          <Text accessibilityRole="alert" style={s.error}>{nameError}</Text>
        )}
        <View style={st.details}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="매장명 수정"
            testID="receipt-edit-store"
            disabled={locked}
            onPress={() => setEditing('store')}
            style={st.fieldRow}
          >
            <FieldMark done={!!form.storeName && !longStore} />
            <View style={s.flex}>
              <Text style={st.label}>매장</Text>
              <Text style={st.value}>
                {form.storeName || '매장명을 입력해 주세요'}
              </Text>
            </View>
            <Text style={st.editText}>수정</Text>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="결제 일시 수정"
            disabled={locked}
            onPress={() => setEditing('date')}
            style={[st.fieldRow, st.fieldDivider]}
          >
            <FieldMark done={!!form.purchasedAt} />
            <View style={s.flex}>
              <Text style={st.label}>결제 일시</Text>
              <Text style={st.value}>
                {form.purchasedAt
                  ? displayPurchasedAt(form.purchasedAt)
                  : '결제 일시를 입력해 주세요'}
              </Text>
            </View>
            <Text style={st.editText}>수정</Text>
          </Pressable>
          <View style={[st.fieldRow, st.fieldDivider]}>
            <FieldMark done={form.items.length > 0 && longMenu < 0 && form.items.every(item => item.name)} />
            <View style={s.flex}>
              <Text style={st.label}>구매 메뉴</Text>
              {!form.items.length && <Text style={s.muted}>구매한 메뉴를 추가해 주세요.</Text>}
              {/* 메뉴마다 눌러서 고쳐요. '수정'은 디자인처럼 첫 줄 오른쪽에만 적어요. */}
              {form.items.map((item, index) => (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={`${index + 1}번째 메뉴 수정`}
                  key={index}
                  testID={`receipt-edit-item-${index}`}
                  disabled={locked}
                  onPress={() => setEditing(index)}
                  style={st.menuLine}
                >
                  <View style={s.flex}>
                    <Text style={st.value}>
                      {item.name || '메뉴를 입력해 주세요'}
                    </Text>
                    {/* 매장 확인 전에는 메뉴 매칭도 확정하지 않습니다(#78). */}
                    {!mockScan && item.matched && !menuUnconfirmed && (
                      <Text style={[s.muted, s.green]}>메뉴 매칭됨</Text>
                    )}
                    {!localOnly && !mockScan && (!item.matched || menuUnconfirmed) && (
                      <Text style={s.muted}>확인 필요</Text>
                    )}
                    {!menuUnconfirmed && item.standardMenuName &&
                      item.standardMenuName !== item.name && (
                        <Text style={s.muted}>{item.standardMenuName}</Text>
                      )}
                  </View>
                  {index === 0 && <Text style={st.editText}>수정</Text>}
                </Pressable>
              ))}
              {!mockScan && (
                <Pressable
                  accessibilityRole="button"
                  disabled={locked}
                  onPress={addItem}
                  style={st.addMenu}
                >
                  <Text style={[s.heading, s.green]}>+ 메뉴 추가</Text>
                </Pressable>
              )}
            </View>
          </View>
        </View>
        {form.excluded.map((item, index) => (
          <Pressable key={index} accessibilityRole="button" disabled={locked}
            accessibilityLabel={item.name + ' 메뉴에 포함하기'}
            onPress={() => {
              setForm(previous => {
                if (!previous.excluded.includes(item)) return previous;
                return {
                  ...previous,
                  items: [...previous.items, item],
                  excluded: previous.excluded.filter(entry => entry !== item),
                };
              });
              setConfirmedAmount(null);
              setError(null);
            }} style={st.excluded}>
            <Text style={[s.flex, s.muted]}>
              메뉴에서 제외 · {item.name}{item.amount ? ' ' + formatMoney(Number(item.amount)) : ''}
            </Text>
            <Text style={st.editText}>메뉴에 포함</Text>
          </Pressable>
        ))}
        <View style={st.amount}>
          <Text style={st.amountLabel}>{totalMismatch ? '저장할 메뉴 금액' : '결제 금액'}</Text>
          <View style={st.amountValue}>
            <Text style={st.total}>{amount.toLocaleString('ko-KR')}</Text>
            <Text style={st.unit}>원</Text>
          </View>
        </View>
        {totalMismatch && (
          <Text style={s.muted}>
            영수증 합계는 {formatMoney(draft.total)}, 저장할 메뉴 금액은{' '}
            {formatMoney(amount)}이에요. 빠진 메뉴나 할인이 있는지 확인해
            주세요.
          </Text>
        )}
        {verifiable && (
          <ReceiptStorePicker
            candidates={draft.storeCandidates ?? []}
            matchedCafeId={draft.matchedCafeId}
            certifiedIds={certifiedIds}
            choice={storeChoice}
            onChoose={chooseStore}
            disabled={locked}
          />
        )}
        {!verifiable && draft.storeMatch === 'address' && form.storeName === draft.storeName && (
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
        {(!draft.sample || mockScan) && needsAmountConfirmation && (
          <Button
            testID="receipt-confirm-total"
            label="금액 차이 확인했어요"
            variant="outline"
            onPress={() => setConfirmedAmount(amount)}
          />
        )}
        {mockScan && (
          <View style={st.rewardNote}>
            <Ticket size={18} color={tokens.reward.noteInk} />
            <Text style={[st.rewardText, s.flex]}>
              {stampProgress === 0 ? (
                '이미 저장한 예시예요. 쿠폰은 한 번만 발급돼요.'
              ) : (
                <>
                  저장하면 <Text style={st.rewardStrong}>세 번째 인증</Text>이에요. 1,000원 쿠폰이 나와요.
                </>
              )}
            </Text>
          </View>
        )}
        {!draft.sample && (!user || localOnly) && (
          <Text style={s.muted}>
            기기에 개인 기록으로 저장돼요. 인증 횟수와 쿠폰에는 반영되지 않아요.
          </Text>
        )}
        {verifiable && (
          <View style={st.rewardNote} testID="receipt-live-reward">
            <Ticket size={18} color={tokens.reward.noteInk} />
            <Text style={[st.rewardText, s.flex]}>
              {stampProgress === RECEIPTS_PER_COUPON - 1 ? (
                <>
                  저장하면 <Text style={st.rewardStrong}>세 번째 인증</Text>
                  이에요. {formatMoney(RECEIPT_COUPON_VALUE)} 쿠폰이 나와요.
                </>
              ) : (
                <>
                  저장하면 영수증 인증 도장이 찍혀요
                  {stampProgress === undefined
                    ? '.'
                    : ` (${stampProgress + 1}/${RECEIPTS_PER_COUPON}).`}
                </>
              )}
            </Text>
          </View>
        )}
        {/* 인증 매장이 비면(거부·검색한 후보 밖 매장) 도장은 쌓이지만 이 영수증으로 리뷰는 못 써요. */}
        {verifiable && receiptCafeId === null && (
          <Text style={s.muted} testID="receipt-no-review-cafe">
            구매 기록과 도장은 저장되지만 이 영수증으로는 리뷰를 쓸 수 없어요.
          </Text>
        )}
        {!!draft.verificationNote && !mockScan && !localOnly && !!user && (
          <Text style={s.muted} testID="receipt-verification-note">
            {draft.verificationNote}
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
        {offerLocal && !savedRemote.current && (
          <Button
            testID="receipt-save-local"
            label="기기에 수동 기록으로 저장"
            variant="outline"
            disabled={saving || needsAmountConfirmation || needsStoreConfirmation}
            onPress={() => save(true)}
          />
        )}
      </View>
      {intakeDrinks && (
        <ReceiptIntakeSheet
          drinks={intakeDrinks}
          onSkip={() => openCalendar(intakeDrinks[0].purchasedAt)}
          onCheckRecords={() => openCalendar(intakeDrinks[0].purchasedAt, 'caffeine')}
          onRecord={recordIntakes}
        />
      )}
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
                        ...item,
                        matched: false,
                        standardMenuName: undefined,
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
            <SheetBottomInset />
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </Screen>
  );
}

// 'YYYY-MM-DD HH:mm' → '2026.10.13 (화) 08:42'. 형식이 다르면 입력한 그대로 보여요.
const weekdays = ['일', '월', '화', '수', '목', '금', '토'];
function displayPurchasedAt(value: string) {
  const match = /^(\d{4})-(\d{2})-(\d{2}) (\d{2}:\d{2})$/.exec(value.trim());
  if (!match) return value;
  const [, year, month, day, time] = match;
  const date = new Date(Date.UTC(Number(year), Number(month) - 1, Number(day)));
  if (date.getUTCDate() !== Number(day)) return value;
  return `${year}.${month}.${day} (${weekdays[date.getUTCDay()]}) ${time}`;
}

// 읽어 낸 칸은 초록 체크, 비어 있는 칸은 연필 표시
function FieldMark({ done }: { done: boolean }) {
  return (
    <View style={st.check}>
      {done ? (
        <Check size={16} color={tokens.green} />
      ) : (
        <Pencil size={14} color={tokens.green} />
      )}
    </View>
  );
}

const st = StyleSheet.create({
  screenContent: { paddingTop: 2 },
  body: { gap: 10 },
  summary: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 14,
    minHeight: 96,
    marginBottom: 10,
  },
  heading: {
    fontFamily: tokens.fontExtrabold,
    fontSize: 22,
    lineHeight: 28.6,
    color: tokens.text,
    letterSpacing: -0.55,
  },
  summaryText: {
    fontFamily: tokens.font,
    fontSize: 15,
    lineHeight: 22.5,
    color: tokens.textSecondary,
    marginTop: tokens.space.xs,
  },
  details: {
    borderRadius: tokens.radius.card,
    backgroundColor: tokens.white,
    paddingHorizontal: tokens.space.card,
    paddingVertical: tokens.space.xs,
  },
  fieldRow: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 68,
    gap: tokens.space.md,
    paddingVertical: tokens.space.md,
  },
  fieldDivider: {
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: tokens.border,
  },
  check: {
    width: 24,
    height: 24,
    borderRadius: 8,
    backgroundColor: tokens.greenLight,
    alignItems: 'center',
    justifyContent: 'center',
  },
  label: {
    color: c.muted,
    fontFamily: tokens.font,
    fontSize: 13,
    lineHeight: 18.85,
    letterSpacing: -0.18,
  },
  value: {
    color: tokens.text,
    fontFamily: tokens.font,
    fontWeight: '700',
    fontSize: 16,
    lineHeight: 23.2,
    letterSpacing: -0.18,
  },
  menuLine: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.space.sm,
  },
  editText: {
    color: tokens.muted,
    fontFamily: tokens.font,
    fontWeight: '700',
    fontSize: 14,
    lineHeight: 20.3,
    letterSpacing: -0.18,
  },
  addMenu: { alignSelf: 'flex-start', paddingVertical: tokens.space.xs },
  excluded: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 44 },
  amount: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    minHeight: 68,
    marginBottom: 2,
    paddingHorizontal: tokens.space.card,
    borderRadius: tokens.radius.card,
    backgroundColor: tokens.white,
  },
  amountLabel: {
    color: tokens.text,
    fontFamily: tokens.fontExtrabold,
    fontSize: 15,
    lineHeight: 21.75,
    letterSpacing: -0.18,
  },
  amountValue: { flexDirection: 'row', alignItems: 'baseline', gap: 4 },
  total: {
    color: tokens.text,
    fontFamily: tokens.fontNumbers,
    fontSize: 32,
    lineHeight: 36,
    includeFontPadding: false,
  },
  unit: {
    color: tokens.text,
    fontFamily: tokens.font,
    fontWeight: '700',
    fontSize: 16,
    lineHeight: 23.2,
    letterSpacing: -0.32,
  },
  rewardNote: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: tokens.space.compact,
    minHeight: 70,
    paddingVertical: 15,
    paddingHorizontal: tokens.space.card,
    borderRadius: tokens.radius.control,
    backgroundColor: tokens.dealSoft,
  },
  rewardText: {
    color: tokens.reward.noteInk,
    fontFamily: tokens.font,
    fontSize: 14,
    lineHeight: 21,
    letterSpacing: -0.18,
    marginTop: -1.5,
  },
  rewardStrong: { fontWeight: '700' },
  footer: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.space.compact,
    backgroundColor: tokens.bg,
    paddingHorizontal: tokens.space.page,
    paddingTop: tokens.space.md,
    paddingBottom: tokens.space.md,
  },
  retake: {
    width: 118,
    paddingHorizontal: 0,
    borderWidth: 1.5,
    borderColor: tokens.border,
  },
  retakeLabel: { color: tokens.text, letterSpacing: -0.34 },
  saveLabel: { letterSpacing: -0.34 },
  scrim: { flex: 1, backgroundColor: tokens.scrim, justifyContent: 'flex-end' },
  editor: {
    maxHeight: '88%',
    borderTopLeftRadius: 22,
    borderTopRightRadius: 22,
    backgroundColor: c.bg,
    padding: 20,
    paddingBottom: 30,
  },
});
