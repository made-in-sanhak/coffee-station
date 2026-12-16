import React, { useEffect, useRef, useState } from 'react';
import {
  Modal,
  StyleSheet,
  TextInput,
  View,
} from 'react-native';
import { CoffeeLoading } from '../../components/common/CoffeeLoading';
import { useDelayedBusy } from '../../components/common/useDelayedBusy';
import { Pressable } from '../../components/common/Pressable';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ChevronDown, MessageCircle, Minus, Pencil, Plus, Ticket } from 'lucide-react-native';
import { api, useResource } from '../../app/api';
import { dealAvailable } from '../events/promotionModel';
import { ApiError, getApiBaseUrl } from '../../api/client';
import { Button, Empty, Screen, SheetBottomInset, formatMoney, tokens } from '../../app/ui';
import { native } from '../../app/native';
import { useSessionStore } from '../../store/sessionStore';
import { useAuthStore } from '../../store/authStore';
import { isParkMockToken } from '../../integration/parkSession';
import { useConfigStore } from '../../store/configStore';
import type { Cafe, Coupon, Deal, OrderQuote } from '../../app/domain';
import type { RootStackScreenProps } from '../../navigation/types';
import { sizeLabel, temperatureLabel } from '../map/exploreLogic';
import { beginPayment, couponUnavailableReason, type PaymentAttempt } from './orderFlow';
import { continuePayment } from './continuePayment';
import { saveLastOrder } from './lastOrder';
import {
  DashedRule,
  Money,
  OText,
  OrderAmount,
  OrderButton,
  OrderCheck,
  OrderTimer,
  Pill,
  ReceiptEdge,
  SectionLabel,
  SegmentOption,
  StoreMark,
  orderStyles,
} from './OrderParts';

type CheckoutMenu = Pick<Deal, 'cafeName' | 'menuName' | 'size' | 'temperature' | 'price' | 'originalPrice' | 'stock'> & { endsAt?: string };

export default function OrderScreen({
  navigation,
  route,
}: RootStackScreenProps<'Order'>) {
  const regular = 'menuId' in route.params ? route.params : undefined;
  const { dealId, preview } = 'dealId' in route.params ? route.params : { dealId: '', preview: undefined };
  const source = regular ? { cafeId: regular.cafeId, menuId: regular.menuId } : { dealId };
  const token = useSessionStore(state => state.accessToken);
  // 미리보기 로그인도 로그인한 상태라 로그인 버튼은 숨깁니다. 결제는 아래 token 조건대로 계속 막힙니다.
  const previewLogin = useAuthStore(state => isParkMockToken(state.accessToken));
  const account = useSessionStore(state => state.user?.id);
  const baseUrl = useConfigStore(getApiBaseUrl);
  const client = useQueryClient();
  const deal = useResource<Deal>(`/api/deals/${encodeURIComponent(dealId)}`, undefined, !regular);
  // 선택한 매장·메뉴는 바로 그리되, 가격과 재고 검증에는 반드시 상세 응답을 쓴다.
  const previewDeal = deal.loading && !deal.error && preview?.id === dealId ? preview : undefined;
  const visibleDeal = deal.data ?? previewDeal;
  const cafeId = regular?.cafeId ?? visibleDeal?.cafeId;
  const cafe = useResource<Cafe>(
    `/api/cafes/${encodeURIComponent(cafeId ?? '')}`,
    undefined,
    !!cafeId,
  );
  const menu = regular && cafe.data?.menus?.find(item => item.id === regular.menuId);
  const regularMenu: CheckoutMenu | undefined = menu ? {
    cafeName: cafe.data!.name, menuName: menu.name, size: menu.size, temperature: menu.temperature,
    price: menu.price, originalPrice: menu.price, stock: 20,
  } : undefined;
  const item = regular ? regularMenu : visibleDeal;
  const itemResource = regular ? cafe : deal;
  const [quantity, setQuantity] = useState(regular?.quantity ?? 1),
    [pickupMinutes, setPickup] = useState<10 | 20 | 30>(10),
    [requestNote, setNote] = useState('');
  const [terms, setTerms] = useState(false),
    [privacy, setPrivacy] = useState(false),
    [consentOpen, setConsentOpen] = useState(false),
    [privacyOpen, setPrivacyOpen] = useState(false);
  const [busy, setBusy] = useState(false),
    [error, setError] = useState<string | null>(null);
  const attempt = useRef<PaymentAttempt>({}),
    key = useRef<string | null>(null),
    working = useRef(false);
  const [recovery, setRecovery] = useState<{ quote: OrderQuote; item: CheckoutMenu; couponId: string | null }>();
  const [chosenCoupon, setChosenCoupon] = useState<string | null>(null);
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    if (regular) return;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [regular]);
  const selling = regular ? !!menu && menu.available !== false && menu.price > 0 : !!deal.data && dealAvailable(deal.data, now);
  const editingLocked = busy || !!recovery || !selling || !!itemResource.error;
  const canEdit = () => !editingLocked && !working.current && !attempt.current.input;
  const valid = selling && (item?.stock ?? 0) >= quantity;
  // 쿠폰은 일반 주문에만 씁니다. 타임딜은 서버도 422로 막습니다.
  const coupons = useResource<Coupon[]>('/api/coupons', { status: 'ACTIVE' }, !!regular && !!token && !!account);
  const couponSubtotal = menu ? menu.price * quantity : 0;
  const couponChoices = regular && menu ? (coupons.data ?? []).map(coupon => ({
    coupon,
    reason: couponUnavailableReason(coupon, regular.cafeId, couponSubtotal, now),
  })) : [];
  // 수량이 바뀌어 조건을 벗어난 쿠폰은 견적에 보내지 않습니다.
  const couponId = recovery ? recovery.couponId
    : couponChoices.some(choice => choice.coupon.id === chosenCoupon && !choice.reason) ? chosenCoupon : null;
  const quote = useQuery({
    queryKey: ['order-quote', baseUrl, account, regular ? [regular.cafeId, regular.menuId] : dealId, quantity, couponId],
    queryFn: () =>
      api.post<OrderQuote>('/api/orders/quote', {
        ...source,
        quantity,
        ...(couponId ? { couponId } : {}),
      }),
    enabled: valid && !itemResource.error && !!token && !recovery,
    retry: false,
  });
  const showQuoteProgress = useDelayedBusy(!recovery && (itemResource.loading || quote.isFetching));
  // 409 하나로는 전량 품절인지 요청 수량만 부족한지 알 수 없다. 최신 상세를 한 번 확인한다.
  const { reload: reloadItem } = itemResource;
  const { reload: reloadCoupons } = coupons;
  useEffect(() => {
    if (quote.error instanceof ApiError && quote.error.status === 409) {
      reloadItem();
      // 다른 주문에 묶였거나 만료된 쿠폰일 수 있습니다.
      if (couponId) reloadCoupons();
    }
  }, [couponId, quote.error, reloadCoupons, reloadItem]);

  const unavailable = deal.errorStatus === 404 || (!!deal.data && !deal.error && !selling);
  useEffect(() => {
    if (regular || !unavailable || recovery) return;
    client.setQueriesData<Deal[]>(
      { queryKey: ['coffee-api', baseUrl, account ?? 'anonymous', '/api/deals'] },
      items => items?.filter(item => item.id !== dealId),
    );
  }, [account, baseUrl, client, dealId, recovery, regular, unavailable]);

  async function pay() {
    const confirmedQuote = recovery?.quote ?? quote.data;
    if (
      !terms ||
      !token ||
      !account ||
      !privacy ||
      !confirmedQuote ||
      confirmedQuote.paymentAvailable === false ||
      (!recovery &&
        (quote.isFetching || !!quote.error || !!itemResource.error || !valid)) ||
      working.current
    )
      return;
    working.current = true;
    setBusy(true);
    setError(null);
    try {
      key.current ??= await native.randomHex(20);
      if (!recovery)
        setRecovery({ quote: { ...confirmedQuote }, item: { ...item! }, couponId });
      const result = await beginPayment(api, attempt.current, {
        ...source,
        quantity,
        expectedTotal: confirmedQuote.total,
        idempotencyKey: key.current,
        termsAccepted: true,
        privacyAccepted: true,
        pickupMinutes,
        requestNote,
        ...(couponId ? { couponId } : {}),
      });
      if (attempt.current.input?.couponId)
        void client.invalidateQueries({ queryKey: ['coffee-api', baseUrl, account, '/api/coupons'] });
      await saveLastOrder(account, result.orderId);
      await continuePayment(navigation, result, key.current, account);
    } catch (e) {
      const message =
        e instanceof Error ? e.message : '결제를 준비하지 못했습니다.';
      if (attempt.current.orderId)
        navigation.replace('PaymentFailure', {
          orderId: attempt.current.orderId,
          reason: message,
          paymentRequestKey: key.current ?? undefined,
        });
      else {
        setError(message);
        if (!attempt.current.input) setRecovery(undefined);
        if (e instanceof ApiError && (e.status === 400 || e.status === 409)) {
          // This create request was rejected before reserving stock.
          attempt.current = {};
          setRecovery(undefined);
          key.current = null;
          setTerms(false);
          setPrivacy(false);
          reloadItem();
          if (couponId) reloadCoupons();
          void quote.refetch();
        }
      }
    } finally {
      working.current = false;
      setBusy(false);
    }
  }
  const d = recovery?.item ?? item;
  if (!d)
    return (
      <Screen navigation={navigation} title="주문서">
        {itemResource.loading ? (
          <CoffeeLoading label={regular ? '메뉴를 확인하고 있어요.' : '타임딜을 확인하고 있어요.'} />
        ) : (
          <Empty
            message={itemResource.error ?? (regular ? '주문할 메뉴를 찾을 수 없습니다.' : '타임딜을 찾을 수 없습니다.')}
            onRetry={reloadItem}
          />
        )}
      </Screen>
    );
  const q = recovery?.quote ?? (valid && !quote.error && !itemResource.error ? quote.data : undefined);
  const original = q?.originalSubtotal ?? d.originalPrice * quantity;
  const dealDiscount =
    q?.dealDiscount ?? Math.max(0, (d.originalPrice - d.price) * quantity);
  const couponDiscount = q?.couponDiscount ?? 0;
  const couponLocked = editingLocked || !q && quote.isFetching;
  const total = q ? formatMoney(q.total) : showQuoteProgress ? '금액 확인 중' : '';
  const retrying = !!recovery && !!error;
  const priceLabel = total ? total + ' ' : '';
  const discountPercent = d.originalPrice > 0 ? Math.round((1 - d.price / d.originalPrice) * 100) : 0;
  const options = [
    d.temperature && temperatureLabel(d.temperature),
    d.size && sizeLabel(d.size),
  ].filter(Boolean).join(' · ') || '매장 제공 메뉴';
  const storeMeta = (cafe.data?.address ?? '매장 정보 확인 중') +
    (cafe.data?.closesAt ? ` · ${cafe.data.closesAt} 마감` : '');
  return (
    <Screen
      navigation={navigation}
      title="주문서"
      contentStyle={styles.content}
      footer={<View style={orderStyles.footer}>
        <OrderButton
          testID="checkout-pay"
          tone="kakao"
          label={retrying ? `${total} 카카오페이로 기존 주문 다시 확인` : priceLabel + '카카오페이로 결제'}
          disabled={
            !token || !terms || !privacy || !q || q.paymentAvailable === false ||
            (!recovery && (quote.isFetching || !!quote.error || !!itemResource.error || !valid)) || busy
          }
          loading={busy}
          onPress={pay}
        />
      </View>}
    >
      {!regular && (!unavailable || recovery) && <OrderTimer endsAt={d.endsAt} label="타임딜 가격 유지" suffix="" banner
        note={discountPercent > 0 ? '시간 안에 결제하면 ' + discountPercent + '% 할인' : undefined} />}
      {recovery && retrying && (
        <View style={[styles.notice, styles.top]}>
          <OText size={13} color={tokens.textSecondary}>
            기존 주문 {quantity}개 · {formatMoney(recovery.quote.total)}의 처리
            결과를 확인하고 있어요. 중복 주문을 막기 위해
            수량·픽업·요청사항을 고정했어요. 아래 버튼으로 같은 주문을 다시
            확인해 주세요.
          </OText>
        </View>
      )}
      {itemResource.error && <Empty message={itemResource.error} onRetry={reloadItem} />}
      {!token && !previewLogin && (
        <Button
          label="로그인하고 주문하기"
          style={styles.top}
          onPress={() => navigation.navigate('Login', { returnTo: { name: 'Order', params: route.params } })}
        />
      )}
      {!recovery && (regular || !!deal.data) && !itemResource.error && !valid && (
        <Empty message={regular ? '지금은 주문할 수 없는 메뉴예요.' : selling
          ? '남은 수량은 ' + d.stock + '개예요. 주문 수량을 줄여 주세요.'
          : d.stock === 0 ? '이 타임딜은 품절됐어요.' : '지금은 판매 시간이 아니에요.'}
          onRetry={reloadItem} />
      )}
      <View style={[styles.store, styles.top]}>
        <StoreMark name={d.cafeName} />
        <View style={styles.grow}>
          <OText size={16} weight={800} numberOfLines={1}>{d.cafeName}</OText>
          <OText size={13} color={tokens.muted} numberOfLines={1}>{storeMeta}</OText>
        </View>
        <Pill>매장 픽업</Pill>
      </View>
      <SectionLabel style={styles.section}>픽업 시간</SectionLabel>
      <View style={[orderStyles.segment, styles.below]}>
        {([10, 20, 30] as const).map(value => (
          <SegmentOption
            key={value}
            label={value === 10 ? '바로 · 약 10분' : `${value}분 후`}
            selected={pickupMinutes === value}
            disabled={editingLocked}
            onPress={() => {
              if (canEdit()) setPickup(value);
            }}
          />
        ))}
      </View>
      <SectionLabel style={styles.section}>주문 메뉴</SectionLabel>
      <View style={[orderStyles.card, styles.item, styles.below]}>
        <View style={styles.grow}>
          <OText size={16} weight={700}>{d.menuName}</OText>
          <OText size={13} color={tokens.muted}>{options}</OText>
          <View style={styles.price}>
            {!regular && <OText size={13} color={tokens.textFaint} style={styles.crossed}>{formatMoney(d.originalPrice)}</OText>}
            <OText digits={700} size={22} color={tokens.amberInk}>{(q?.unitPrice ?? d.price).toLocaleString('ko-KR')}</OText>
            <OText size={11} weight={700} color={tokens.amberInk} tracking={-0.22}>원</OText>
          </View>
        </View>
        <View style={styles.stepper}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="수량 줄이기"
            disabled={editingLocked || quantity <= 1}
            onPress={() => {
              if (canEdit()) setQuantity(v => Math.max(1, v - 1));
            }}
            hitSlop={8}
            style={styles.step}
          >
            <Minus size={18} color={tokens.textSecondary} />
          </Pressable>
          <OText digits={700} size={22} align="center" lineHeight={31.9} style={styles.grow}>
            {quantity}
          </OText>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="수량 늘리기"
            disabled={editingLocked || quantity >= Math.min(d.stock, 20)}
            onPress={() => {
              if (canEdit()) setQuantity(v => Math.min(d.stock, 20, v + 1));
            }}
            hitSlop={8}
            style={styles.step}
          >
            <Plus size={18} color={tokens.textSecondary} />
          </Pressable>
        </View>
      </View>
      <View style={[orderStyles.card, styles.noteField]}>
        <Pencil size={18} color={tokens.ink} />
        <TextInput
          accessibilityLabel="요청사항"
          placeholder="요청사항 (예: 얼음 적게, 포크 2개)"
          placeholderTextColor={tokens.textFaint}
          value={requestNote}
          editable={!editingLocked}
          onChangeText={value => {
            if (canEdit()) setNote(value);
          }}
          maxLength={300}
          style={styles.note}
        />
      </View>
      <View testID="order-coupons" style={[orderStyles.card, styles.couponCard]}>
        <View style={styles.coupon}>
          <Ticket size={20} color={tokens.ink} />
          <OText size={15} weight={700}>쿠폰</OText>
          <OText size={14} color={tokens.textSecondary} align="right" style={styles.grow}>
            {!regular ? '타임딜에는 쿠폰을 쓸 수 없어요'
              : !token || !account ? '로그인하면 쿠폰을 쓸 수 있어요'
              : coupons.loading ? '쿠폰을 불러오고 있어요'
              : coupons.error ? '쿠폰을 불러오지 못했어요'
              : couponChoices.length ? (couponId ? '쿠폰 1장 적용' : '쿠폰을 고를 수 있어요')
              : '사용할 수 있는 쿠폰이 없어요'}
          </OText>
        </View>
        {regular && !!token && !!account && coupons.error && <Empty message={coupons.error} onRetry={reloadCoupons} />}
        {regular && couponChoices.length > 0 && [
          { id: null, label: '쿠폰 사용 안 함', note: undefined, reason: null },
          ...couponChoices.map(({ coupon, reason }) => ({
            id: coupon.id,
            label: coupon.title,
            note: coupon.type === 'FIXED' ? coupon.value.toLocaleString('ko-KR') + '원 할인' : coupon.value + '% 할인',
            reason,
          })),
        ].map(option => {
          const selected = couponId === option.id;
          const disabled = couponLocked || !!option.reason;
          return (
            <Pressable
              key={option.id ?? 'none'}
              accessibilityRole="radio"
              accessibilityLabel={option.label}
              accessibilityState={{ checked: selected, disabled }}
              disabled={disabled}
              onPress={() => {
                if (canEdit() && !option.reason) setChosenCoupon(option.id);
              }}
              style={styles.couponOption}
            >
              <View style={[styles.radio, styles.couponRadio, selected && styles.radioOn]} />
              <View style={styles.grow}>
                <OText size={14} weight={700} color={option.reason ? tokens.textFaint : tokens.ink} numberOfLines={1}>
                  {option.label}
                </OText>
                {(option.reason || option.note) && (
                  <OText size={12} color={option.reason ? tokens.textFaint : tokens.muted}>
                    {option.reason ?? option.note}
                  </OText>
                )}
              </View>
            </Pressable>
          );
        })}
      </View>
      <View style={styles.section}>
        <View style={styles.receipt}>
          <View style={styles.receiptHead}>
            <OText size={16} weight={800}>결제 금액</OText>
            {/* 주문번호는 결제 버튼을 눌러 주문이 만들어질 때 서버가 정한다. */}
            <OText size={12} color={tokens.muted}>주문번호는 결제할 때 생겨요</OText>
          </View>
          <View style={styles.receiptRow}>
            <OText size={15} color={tokens.muted}>상품 금액</OText>
            <Money amount={original} />
          </View>
          {!regular && <View style={styles.receiptRow}>
            <OText size={15} color={tokens.muted}>
              {discountPercent > 0 ? '타임딜 할인 (' + discountPercent + '%)' : '타임딜 할인'}
            </OText>
            <Money amount={dealDiscount} sign="−" color={tokens.amberInk} />
          </View>}
          {couponDiscount > 0 && <View style={styles.receiptRow}>
            <OText size={15} color={tokens.muted}>쿠폰 할인</OText>
            <Money amount={couponDiscount} sign="−" color={tokens.amberInk} />
          </View>}
          <DashedRule style={styles.rule} />
          <OrderAmount label="최종 결제 금액" amount={q?.total} large />
          {!recovery && valid && !itemResource.error && quote.error && (
            <Empty
              message={quote.error.message}
              onRetry={() => {
                void quote.refetch();
              }}
            />
          )}
        </View>
        <ReceiptEdge />
      </View>
      <SectionLabel style={styles.methodLabel}>결제 수단</SectionLabel>
      <View
        accessible
        accessibilityRole="radio"
        accessibilityState={{ checked: true }}
        accessibilityLabel="카카오페이, 기본 결제 수단"
        style={[orderStyles.card, styles.method, styles.kakaoMethod, styles.below]}
      >
        <View style={[styles.radio, styles.radioOn]} />
        <View style={styles.kakaoIcon}>
          <MessageCircle size={18} color={tokens.kakaoInk} />
        </View>
        <OText size={15} weight={700} style={styles.grow}>카카오페이</OText>
        <Pill tone="neutral" small>기본</Pill>
      </View>
      {/* 다른 결제 수단은 아직 연결하지 않았다. 고를 수 없게 두고 준비 중이라고 알린다. */}
      <View
        accessible
        accessibilityRole="radio"
        accessibilityState={{ checked: false, disabled: true }}
        accessibilityLabel="카드 · 토스페이 등 다른 결제 수단, 준비 중"
        style={[orderStyles.card, styles.method, styles.below]}
      >
        <View style={styles.radio} />
        <OText size={15} weight={600} color={tokens.textSecondary} numberOfLines={1} style={styles.grow}>
          카드 · 토스페이 등 다른 결제 수단
        </OText>
        <Pill tone="neutral" small>준비 중</Pill>
      </View>
      <View style={styles.consent}>
        <View style={styles.grow}>
          <OrderCheck
            disabled={editingLocked}
            strong
            checked={terms && privacy}
            label="주문 내용 확인과 결제 동의 (필수)"
            onPress={() => {
              const checked = !(terms && privacy);
              setTerms(checked);
              setPrivacy(checked);
            }}
          />
        </View>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="결제 동의 항목 펼치기"
          accessibilityState={{ expanded: consentOpen }}
          testID="checkout-consent-details"
          onPress={() => setConsentOpen(open => !open)}
          hitSlop={8}
          style={consentOpen && styles.flipped}
        >
          <ChevronDown size={18} color={tokens.ink} />
        </Pressable>
      </View>
      <OText size={12} color={tokens.muted} lineHeight={16.8} style={styles.consentNote}>
        개인정보 제3자 제공({d.cafeName}) 포함 · 결제 후 매장이 주문을 수락하면 제조를 시작해요
      </OText>
      {consentOpen && <View style={[orderStyles.card, styles.consentItems]}>
        <OrderCheck disabled={editingLocked} checked={terms} label="주문 내용을 확인했으며 결제에 동의합니다 (필수)" onPress={() => setTerms(v => !v)} />
        <View style={styles.privacyRow}>
          <View style={styles.grow}>
            <OrderCheck disabled={editingLocked} checked={privacy} label={`개인정보 제3자 제공 동의 — ${d.cafeName} (필수)`} onPress={() => setPrivacy(v => !v)} />
          </View>
          <Pressable accessibilityRole="button" accessibilityLabel="개인정보 제3자 제공 내용 보기" hitSlop={8} onPress={() => setPrivacyOpen(true)}>
            <OText size={12} weight={700} color={tokens.muted}>보기</OText>
          </Pressable>
        </View>
      </View>}
      {q?.paymentAvailable === false && (
        <Empty
          message="현재 결제를 이용할 수 없습니다. 잠시 후 다시 시도해 주세요."
          onRetry={() => {
            void quote.refetch();
          }}
        />
      )}
      {error && (
        <OText size={12} color={tokens.errorInk} style={styles.top}>
          {error}
        </OText>
      )}
      <Modal
        transparent
        visible={privacyOpen}
        onRequestClose={() => setPrivacyOpen(false)}
      >
        <View style={styles.modal}>
          <View style={styles.sheet}>
            <OText size={18} weight={800} tracking={-0.36}>
              개인정보 제3자 제공
            </OText>
            <OText size={14}>제공받는 자: {d.cafeName}</OText>
            <OText size={14}>목적: 주문 접수와 매장 픽업 제공</OText>
            <OText size={14}>항목: 주문 메뉴, 픽업 시간, 요청사항, 픽업 번호</OText>
            <OText size={14}>
              주문 이행에 필요한 제공 동의를 거부하면 주문할 수 없습니다.
            </OText>
            <Button label="확인" onPress={() => setPrivacyOpen(false)} />
            <SheetBottomInset />
          </View>
        </View>
      </Modal>
    </Screen>
  );
}
const styles = StyleSheet.create({
  content: { paddingTop: 0, gap: 0 },
  grow: { flex: 1 },
  top: { marginTop: tokens.space.card },
  section: { marginTop: tokens.space.page },
  below: { marginTop: tokens.space.sm },
  notice: { padding: 14, borderRadius: tokens.radius.control, backgroundColor: tokens.white },
  store: { flexDirection: 'row', alignItems: 'center', gap: tokens.space.md, minHeight: 44 },
  item: { flexDirection: 'row', alignItems: 'center', gap: tokens.space.compact, paddingHorizontal: tokens.space.card, paddingTop: 14, paddingBottom: 15 },
  price: { flexDirection: 'row', alignItems: 'baseline', marginTop: 6 },
  crossed: { textDecorationLine: 'line-through', marginRight: 5 },
  stepper: { width: 132, height: 46, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 14, borderRadius: 14, borderWidth: 1.5, borderColor: tokens.line, backgroundColor: tokens.white },
  step: { width: 18, height: 18, alignItems: 'center', justifyContent: 'center' },
  noteField: { flexDirection: 'row', alignItems: 'center', gap: tokens.space.compact, height: 52, marginTop: tokens.space.compact, paddingHorizontal: tokens.space.card, borderRadius: tokens.radius.control },
  note: { flex: 1, height: 52, paddingVertical: 0, color: tokens.ink, fontSize: 15, fontFamily: tokens.fontMedium, letterSpacing: -0.18 },
  couponCard: { marginTop: tokens.space.md, paddingHorizontal: tokens.space.card, paddingBottom: tokens.space.xs },
  coupon: { flexDirection: 'row', alignItems: 'center', gap: tokens.space.compact, minHeight: 50 },
  couponOption: { flexDirection: 'row', alignItems: 'center', gap: tokens.space.md, minHeight: 48 },
  couponRadio: { width: 20, height: 20, borderRadius: 10 },
  receipt: { paddingHorizontal: tokens.space.board, paddingTop: tokens.space.board, paddingBottom: tokens.space.wide, gap: 15, borderTopLeftRadius: tokens.radius.card, borderTopRightRadius: tokens.radius.card, backgroundColor: tokens.white },
  receiptHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: tokens.space.sm },
  receiptRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: tokens.space.sm },
  rule: { marginTop: 5, marginBottom: -3 },
  methodLabel: { marginTop: 11 },
  method: { flexDirection: 'row', alignItems: 'center', gap: tokens.space.md, height: 52, paddingHorizontal: tokens.space.card },
  kakaoMethod: { height: 62, paddingHorizontal: 14, borderWidth: 2, borderColor: tokens.ink },
  radio: { width: 24, height: 24, borderRadius: 12, borderWidth: 1.8, borderColor: tokens.textFaint, backgroundColor: tokens.white },
  radioOn: { borderWidth: 7, borderColor: tokens.green },
  kakaoIcon: { width: 34, height: 34, borderRadius: 11, alignItems: 'center', justifyContent: 'center', backgroundColor: tokens.kakao },
  consent: { flexDirection: 'row', alignItems: 'center', gap: tokens.space.sm, marginTop: 30, paddingHorizontal: tokens.space.xs },
  flipped: { transform: [{ rotate: '180deg' }] },
  consentNote: { marginTop: 14, paddingLeft: tokens.space.xs, paddingRight: 2 },
  consentItems: { gap: tokens.space.compact, marginTop: tokens.space.md, padding: 14, borderRadius: tokens.radius.control },
  privacyRow: { flexDirection: 'row', alignItems: 'center', gap: tokens.space.sm },
  modal: {
    flex: 1,
    backgroundColor: tokens.scrim,
    justifyContent: 'flex-end',
  },
  sheet: {
    backgroundColor: tokens.bg,
    padding: 20,
    gap: 18,
    maxHeight: '80%',
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
  },
});
