import React, { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Linking,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  TextInput,
  View,
} from 'react-native';
import { useQuery } from '@tanstack/react-query';
import { ChevronDown, CreditCard, MessageSquare } from 'lucide-react-native';
import { api, useResource } from '../../app/api';
import { ApiError } from '../../api/client';
import { Button, Card, Chip, Empty, Screen, formatMoney, tokens } from '../../app/ui';
import { native } from '../../app/native';
import { useSessionStore } from '../../store/sessionStore';
import { useConfigStore } from '../../store/configStore';
import type { Cafe, Coupon, Deal, OrderQuote } from '../../app/domain';
import type { RootStackScreenProps } from '../../navigation/types';
import {
  Asset,
  Badge,
  CheckBox,
  DetailRow,
  P,
  Row,
  Txt,
  s,
} from '../owner/ownerUi';
import { beginPayment, type PaymentAttempt } from './orderFlow';
import { saveLastOrder } from './lastOrder';
import { OrderAmount, OrderTimer, orderStyles } from './OrderParts';

export default function OrderScreen({
  navigation,
  route,
}: RootStackScreenProps<'Order'>) {
  const { dealId } = route.params;
  const token = useSessionStore(state => state.accessToken);
  const account = useSessionStore(state => state.user?.id);
  const baseUrl = useConfigStore(state => state.backendUrl);
  const deal = useResource<Deal>(`/api/deals/${encodeURIComponent(dealId)}`);
  const cafe = useResource<Cafe>(
    `/api/cafes/${encodeURIComponent(deal.data?.cafeId ?? '')}`,
    undefined,
    !!deal.data,
  );
  const coupons = useResource<Coupon[]>(
    '/api/coupons',
    { status: 'ACTIVE' },
    !!token,
  );
  const [quantity, setQuantity] = useState(1),
    [pickupMinutes, setPickup] = useState<10 | 20 | 30>(10),
    [requestNote, setNote] = useState('');
  const [coupon, setCoupon] = useState<Coupon>(),
    [couponOpen, setCouponOpen] = useState(false);
  const [terms, setTerms] = useState(false),
    [privacy, setPrivacy] = useState(false),
    [consentOpen, setConsentOpen] = useState(false),
    [privacyOpen, setPrivacyOpen] = useState(false);
  const [busy, setBusy] = useState(false),
    [error, setError] = useState<string | null>(null);
  const attempt = useRef<PaymentAttempt>({}),
    key = useRef<string | null>(null),
    working = useRef(false);
  const [recovery, setRecovery] = useState<{ quote: OrderQuote; deal: Deal }>();
  const editingLocked = busy || !!recovery;
  const canEdit = () => !working.current && !attempt.current.input;
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);
  const quote = useQuery({
    queryKey: ['order-quote', baseUrl, account, dealId, quantity, coupon?.id],
    queryFn: () =>
      api.post<OrderQuote>('/api/orders/quote', {
        dealId,
        quantity,
        couponId: coupon?.id,
      }),
    enabled: !!deal.data && !!token && !recovery,
    retry: false,
  });
  const valid =
    !!deal.data?.active &&
    deal.data.stock >= quantity &&
    Date.parse(deal.data.startsAt) <= now &&
    Date.parse(deal.data.endsAt) > now;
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
        (quote.isFetching || !!quote.error || !!deal.error || !valid)) ||
      working.current
    )
      return;
    working.current = true;
    setBusy(true);
    setError(null);
    try {
      key.current ??= await native.randomHex(20);
      if (!recovery)
        setRecovery({ quote: { ...confirmedQuote }, deal: { ...deal.data! } });
      const result = await beginPayment(api, attempt.current, {
        dealId,
        quantity,
        expectedTotal: confirmedQuote.total,
        couponId: coupon?.id,
        idempotencyKey: key.current,
        termsAccepted: true,
        privacyAccepted: true,
        pickupMinutes,
        requestNote,
      });
      await saveLastOrder(account!, result.orderId);
      navigation.replace('PaymentPending', {
        ...result,
        paymentRequestKey: key.current,
      });
      await Linking.openURL(result.paymentUrl);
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
          deal.reload();
          void quote.refetch();
        }
      }
    } finally {
      working.current = false;
      setBusy(false);
    }
  }
  if (!deal.data && !recovery)
    return (
      <Screen navigation={navigation} title="주문서">
        {deal.loading ? (
          <ActivityIndicator accessibilityLabel="타임딜 불러오는 중" />
        ) : (
          <Empty
            message={deal.error ?? '타임딜을 찾을 수 없습니다.'}
            onRetry={deal.reload}
          />
        )}
      </Screen>
    );
  const d = recovery?.deal ?? deal.data!,
    q = recovery?.quote ?? quote.data;
  const original = q?.originalSubtotal ?? d.originalPrice * quantity;
  const dealDiscount =
    q?.dealDiscount ?? Math.max(0, (d.originalPrice - d.price) * quantity);
  const couponDiscount =
    q?.couponDiscount ?? (q ? Math.max(0, d.price * quantity - q.total) : 0);
  const total = q ? formatMoney(q.total) : '금액 확인 중';
  const discountPercent = d.originalPrice > 0 ? Math.round((1 - d.price / d.originalPrice) * 100) : 0;
  return (
    <Screen
      navigation={navigation}
      title="주문서"
      contentStyle={styles.content}
      footer={<View style={orderStyles.footer}>
        <Button
          testID="checkout-pay"
          label={recovery ? `${total} 카카오페이로 기존 주문 다시 확인` : `${total} 카카오페이로 결제`}
          variant="kakao" style={orderStyles.kakaoButton} textStyle={orderStyles.kakaoLabel}
          disabled={
            !token || !terms || !privacy || !q || q.paymentAvailable === false ||
            (!recovery && (quote.isFetching || !!quote.error || !!deal.error || !valid)) || busy
          }
          loading={busy} onPress={pay}
        />
      </View>}
    >
      <OrderTimer endsAt={d.endsAt} label="타임딜 가격 유지" suffix="" banner
        note={discountPercent > 0 ? '시간 안에 결제하면 ' + discountPercent + '% 할인' : undefined} />
      {recovery && (
        <Txt size={13} color={P.muted}>
          기존 주문 {quantity}개 · {formatMoney(recovery.quote.total)}의 처리
          결과를 확인하고 있어요. 중복 주문을 막기 위해
          수량·픽업·요청사항·쿠폰을 고정했어요. 아래 버튼으로 같은 주문을 다시
          확인해 주세요.
        </Txt>
      )}
      {deal.error && <Empty message={deal.error} onRetry={deal.reload} />}
      {!token && (
        <Button
          label="로그인하고 주문하기"
          onPress={() => navigation.navigate('Login')}
        />
      )}
      {!recovery && !valid && (
        <Empty message="판매가 종료되었거나 재고가 부족한 타임딜이에요." />
      )}
      <View style={styles.block}>
          <Row style={{ gap: 12 }}>
            <View style={styles.storeMark}>
              <Txt size={18} bold color={tokens.white}>{d.cafeName.charAt(0)}</Txt>
            </View>
            <View style={s.grow}>
              <Txt size={15} bold>
                {d.cafeName}
              </Txt>
              <Txt size={12} color={P.muted}>
                {cafe.data?.address ?? '매장 정보 확인 중'}
                {cafe.data?.closesAt ? ` · ${cafe.data.closesAt} 마감` : ''}
              </Txt>
            </View>
            <Badge>매장 픽업</Badge>
          </Row>
          <Txt size={14} bold style={orderStyles.sectionLabel}>
            픽업 시간
          </Txt>
          <Row style={styles.pickup}>
            {([10, 20, 30] as const).map(value => (
              <Chip
                key={value}
                label={value === 10 ? '바로 · 약 10분' : `${value}분 후`}
                selected={pickupMinutes === value}
                style={[styles.pickupOption, pickupMinutes === value && styles.activePickup]}
                disabled={editingLocked}
                onPress={() => {
                  if (canEdit()) setPickup(value);
                }}
              />
            ))}
          </Row>
      </View>
      <View style={styles.block}>
          <Txt size={14} bold style={orderStyles.sectionLabel}>
            주문 메뉴
          </Txt>
          <Row style={styles.item}>
            <View style={s.grow}>
              <Txt size={16} bold>{d.menuName}</Txt>
              <Txt size={13} color={P.muted}>
                {[d.temperature, d.size].filter(Boolean).join(' · ') ||
                  '매장 제공 메뉴'}
              </Txt>
              <Row style={styles.price}>
                <Txt size={13} color={tokens.textFaint} style={styles.crossed}>{formatMoney(d.originalPrice)}</Txt>
                <Txt size={22} color={tokens.amberInk} style={styles.digits}>{d.price.toLocaleString('ko-KR')}<Txt size={11} bold color={tokens.amberInk}>원</Txt></Txt>
              </Row>
            </View>
            <Row style={styles.stepper}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="수량 줄이기"
              disabled={editingLocked || quantity <= 1}
              onPress={() => {
                if (canEdit()) setQuantity(v => Math.max(1, v - 1));
              }}
              style={styles.step}
            >
              <Txt>−</Txt>
            </Pressable>
            <Txt size={22} style={styles.digits}>
              {quantity}
            </Txt>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="수량 늘리기"
              disabled={editingLocked || quantity >= Math.min(d.stock, 20)}
              onPress={() => {
                if (canEdit()) setQuantity(v => Math.min(d.stock, 20, v + 1));
              }}
              style={styles.step}
            >
              <Txt>+</Txt>
            </Pressable>
            </Row>
          </Row>
          <Row style={styles.noteRow}>
          <MessageSquare size={18} color={tokens.textSecondary} />
          <TextInput
            accessibilityLabel="요청사항"
            placeholder="요청사항 (예: 얼음 적게, 포크 2개)"
            placeholderTextColor={P.muted}
            value={requestNote}
            editable={!editingLocked}
            onChangeText={value => {
              if (canEdit()) setNote(value);
            }}
            maxLength={300}
            style={styles.note}
          />
          </Row>
      </View>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="쿠폰 선택"
        disabled={editingLocked}
        onPress={() => {
          if (canEdit()) setCouponOpen(true);
        }}
      >
        <Card>
          <Row>
            <Asset name="ticket" />
            <Txt size={13} bold>
              쿠폰
            </Txt>
            <Txt size={12} color={P.green} style={s.detailValue}>
              {coupon ? `${coupon.title} 적용됨` : '사용 가능한 쿠폰 선택'}
            </Txt>
            <Asset name="right" />
          </Row>
        </Card>
      </Pressable>
      <Card style={styles.receipt}>
        <View style={styles.block}>
          <Txt size={16} bold>
            결제 금액
          </Txt>
          <DetailRow label="상품 금액">{formatMoney(original)}</DetailRow>
          <DetailRow label={discountPercent > 0 ? '타임딜 할인 (' + discountPercent + '%)' : '타임딜 할인'} color={tokens.amberInk}>
            −{formatMoney(dealDiscount)}
          </DetailRow>
          <DetailRow label="쿠폰 할인" color={tokens.green}>
            −{formatMoney(couponDiscount)}
          </DetailRow>
          <View style={styles.receiptRule} />
          <OrderAmount label="최종 결제 금액" amount={q?.total} large />
          {!recovery && quote.error && (
            <Empty
              message={quote.error.message}
              onRetry={() => {
                void quote.refetch();
              }}
            />
          )}
        </View>
      </Card>
      <View style={styles.block}>
          <Txt size={14} bold style={orderStyles.sectionLabel}>
            결제 수단
          </Txt>
          <Row style={styles.payment}>
            <View style={styles.payLogo}>
              <Txt size={11} bold>
                pay
              </Txt>
            </View>
            <Txt size={13} bold>
              카카오페이
            </Txt>
            <View style={s.grow} />
            <View style={styles.roundCheck}>
              <Asset name="checkSmall" />
            </View>
          </Row>
          <Row style={styles.otherMethods}>
            <CreditCard size={20} color={tokens.muted} />
            <Txt size={14} color={tokens.muted}>카드 · 토스페이 등 다른 결제 수단 준비 중</Txt>
          </Row>
      </View>
      <View style={styles.block}>
        <Row style={styles.consent}>
          <View style={s.grow}>
            <CheckBox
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
          >
            <ChevronDown size={18} color={tokens.ink} />
          </Pressable>
        </Row>
        <Txt size={12} color={tokens.muted}>
          개인정보 제3자 제공({d.cafeName}) 포함 · 결제 후 매장이 주문을 수락하면 제조를 시작해요
        </Txt>
        {consentOpen && <View style={styles.consentItems}>
          <CheckBox checked={terms} label="주문 내용을 확인했으며 결제에 동의합니다 (필수)" onPress={() => setTerms(v => !v)} />
          <Row>
            <View style={s.grow}>
              <CheckBox checked={privacy} label={`개인정보 제3자 제공 동의 — ${d.cafeName} (필수)`} onPress={() => setPrivacy(v => !v)} />
            </View>
            <Pressable accessibilityRole="button" onPress={() => setPrivacyOpen(true)}>
              <Txt size={12} color={tokens.muted}>보기</Txt>
            </Pressable>
          </Row>
        </View>}
      </View>
      {q?.paymentAvailable === false && (
        <Empty
          message="현재 결제를 이용할 수 없습니다. 잠시 후 다시 시도해 주세요."
          onRetry={() => {
            void quote.refetch();
          }}
        />
      )}
      {error && (
        <Txt size={12} color={P.red}>
          {error}
        </Txt>
      )}
      <Modal
        transparent
        visible={couponOpen}
        animationType="slide"
        onRequestClose={() => setCouponOpen(false)}
      >
        <View style={styles.modal}>
          <View style={styles.sheet}>
            <Txt size={18} bold>
              쿠폰 선택
            </Txt>
            <ScrollView>
              <View style={{ gap: 10 }}>
                <Button
                  label="쿠폰 적용 안 함"
                  variant="outline"
                  disabled={editingLocked}
                  onPress={() => {
                    if (!canEdit()) return;
                    setCoupon(undefined);
                    setCouponOpen(false);
                  }}
                />
                {coupons.loading && (
                  <ActivityIndicator accessibilityLabel="쿠폰 불러오는 중" />
                )}
                {!coupons.loading &&
                  !coupons.error &&
                  !coupons.data?.some(
                    c =>
                      c.status === 'ACTIVE' &&
                      Date.parse(c.expiresAt) > Date.now() &&
                      (!c.cafeId || c.cafeId === d.cafeId),
                  ) && <Empty message="사용 가능한 쿠폰이 없습니다." />}
                {coupons.error ? (
                  <Empty message={coupons.error} onRetry={coupons.reload} />
                ) : (
                  coupons.data
                    ?.filter(
                      c =>
                        c.status === 'ACTIVE' &&
                        Date.parse(c.expiresAt) > Date.now() &&
                        (!c.cafeId || c.cafeId === d.cafeId),
                    )
                    .map(c => (
                      <Button
                        key={c.id}
                        label={c.title}
                        variant="outline"
                        disabled={editingLocked}
                        onPress={() => {
                          if (!canEdit()) return;
                          setCoupon(c);
                          setCouponOpen(false);
                        }}
                      />
                    ))
                )}
              </View>
            </ScrollView>
            <Button
              label="닫기"
              variant="quiet"
              onPress={() => setCouponOpen(false)}
            />
          </View>
        </View>
      </Modal>
      <Modal
        transparent
        visible={privacyOpen}
        onRequestClose={() => setPrivacyOpen(false)}
      >
        <View style={styles.modal}>
          <View style={styles.sheet}>
            <Txt size={18} bold>
              개인정보 제3자 제공
            </Txt>
            <Txt>제공받는 자: {d.cafeName}</Txt>
            <Txt>목적: 주문 접수와 매장 픽업 제공</Txt>
            <Txt>항목: 주문 메뉴, 픽업 시간, 요청사항, 픽업 번호</Txt>
            <Txt>
              주문 이행에 필요한 제공 동의를 거부하면 주문할 수 없습니다.
            </Txt>
            <Button label="확인" onPress={() => setPrivacyOpen(false)} />
          </View>
        </View>
      </Modal>
    </Screen>
  );
}
const styles = StyleSheet.create({
  content: { paddingTop: 0, gap: tokens.space.card },
  block: { gap: tokens.space.sm },
  storeMark: { width: 44, height: 44, borderRadius: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: tokens.inkSoft },
  item: { minHeight: 132, backgroundColor: tokens.white, borderRadius: tokens.radius.control, borderWidth: 1, borderColor: tokens.line, padding: tokens.space.card, gap: tokens.space.compact },
  price: { marginTop: tokens.space.sm, alignItems: 'baseline' },
  crossed: { textDecorationLine: 'line-through' },
  digits: { fontFamily: tokens.fontNumbers, fontVariant: ['tabular-nums'] },
  stepper: { gap: tokens.space.compact },
  pickup: { backgroundColor: tokens.surfaceTint, borderRadius: tokens.radius.control, padding: tokens.space.xs, gap: 0 },
  pickupOption: { flex: 1, minHeight: 40, borderRadius: 12, borderWidth: 0, paddingHorizontal: 0, backgroundColor: tokens.surfaceTint },
  activePickup: { backgroundColor: tokens.ink },
  step: {
    width: 30,
    height: 30,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: P.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  noteRow: {
    minHeight: 52,
    backgroundColor: tokens.white,
    borderWidth: 1,
    borderColor: P.border,
    borderRadius: 10,
    paddingHorizontal: tokens.space.card,
  },
  note: {
    flex: 1,
    color: P.text,
    fontSize: 15,
    fontFamily: tokens.font,
  },
  payment: {
    height: 52,
    paddingHorizontal: 14,
    borderWidth: 1.5,
    borderColor: P.kakao,
    borderRadius: 12,
  },
  payLogo: {
    backgroundColor: P.kakao,
    borderRadius: 6,
    paddingHorizontal: 7,
    paddingVertical: 3,
  },
  roundCheck: {
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: P.green,
    alignItems: 'center',
    justifyContent: 'center',
  },
  receipt: { padding: tokens.space.board, borderRadius: tokens.radius.tile },
  receiptRule: { borderTopWidth: 1, borderColor: tokens.line, borderStyle: 'dashed', marginVertical: tokens.space.sm },
  otherMethods: { minHeight: 52, backgroundColor: tokens.white, borderRadius: tokens.radius.control, paddingHorizontal: tokens.space.card, borderWidth: 1, borderColor: tokens.line },
  consent: { justifyContent: 'space-between' },
  consentItems: { gap: tokens.space.sm, backgroundColor: tokens.white, padding: tokens.space.md, borderRadius: tokens.radius.control },
  modal: {
    flex: 1,
    backgroundColor: tokens.scrim,
    justifyContent: 'flex-end',
  },
  sheet: {
    backgroundColor: P.bg,
    padding: 20,
    gap: 18,
    maxHeight: '80%',
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
  },
});
