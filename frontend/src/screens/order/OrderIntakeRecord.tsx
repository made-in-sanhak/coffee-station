import React, { useState } from 'react';
import { ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { Pressable } from '../../components/common/Pressable';
import { BadgeCheck, CircleAlert, Clock, CupSoda } from 'lucide-react-native';
import { Notice, Screen, tokens } from '../../app/ui';
import type { RootStackScreenProps } from '../../navigation/types';
import { sampleCaffeineOrder, useMockCaffeine } from '../../api/mocks/caffeine';
import { koreanLocalDateTime, makeCaffeineDraft, toCaffeineInput } from '../purchase/caffeineDraft';
import { InfoRow, OText, OrderButton, Pill, StoreMark, orderStyles } from './OrderParts';

// 주문에서 마신 양 기록(21-6)과 이미 기록한 주문(21-7).
// 주문과 섭취 기록 연결 API가 없어 시연 세션에서만 모의 기록으로 동작한다.
export function OrderIntakeRecord({
  navigation,
  orderId,
  dealId,
  menuName,
  quantity,
  cafeName,
  previewMode,
  todayMg,
  referenceMg,
}: {
  navigation: RootStackScreenProps<'Caffeine'>['navigation'];
  orderId: string;
  dealId?: string | null;
  menuName?: string;
  quantity?: number;
  cafeName?: string;
  previewMode: boolean;
  // 이 주문을 기록하기 전 오늘 합계(함량을 아는 음료만)와 성인 기준량.
  todayMg: number;
  referenceMg?: number;
}) {
  const recorded = useMockCaffeine(state => state.orders[orderId]);
  const [cups, setCups] = useState(1);
  const [time, setTime] = useState('');
  const [feedback, setFeedback] = useState<string | null>(null);
  const ordered = quantity ?? 0;
  const product = menuName ?? '음료';
  const sampleOrder = orderId === sampleCaffeineOrder.orderId;
  const isTimeDeal = dealId === undefined ? sampleOrder : dealId !== null;
  const perCup = sampleOrder ? sampleCaffeineOrder.perCupMg : null;
  const after = perCup == null ? null : todayMg + perCup * cups;
  const defaultTime = koreanLocalDateTime().slice(11, 16);
  const openToday = () => {
    const routes = navigation.getState().routes;
    const previous = routes[routes.length - 2];
    if (previous?.name === 'Caffeine' && !(previous.params as { orderId?: string } | undefined)?.orderId)
      navigation.goBack();
    else navigation.replace('Caffeine');
  };
  const record = () => {
    setFeedback(null);
    try {
      const draft = makeCaffeineDraft({ menuName: product, quantity: cups });
      useMockCaffeine.getState().record(`order-${orderId}`, [toCaffeineInput({
        ...draft, time: time.trim(), labelCaffeineMg: perCup == null ? '' : String(perCup),
      })], orderId);
    } catch (error) {
      setFeedback(error instanceof Error ? error.message : '기록하지 못했어요.');
    }
  };

  if (!previewMode)
    return (
      <Screen navigation={navigation} title="마신 양 기록">
        {/* TODO(백엔드 협의) 주문과 섭취 기록 연결 및 중복 확인 */}
        <Notice>주문에서 마신 양 기록은 준비 중이에요.</Notice>
      </Screen>
    );

  if (recorded)
    return (
      <Screen navigation={navigation} title="마신 양 기록" scroll={false} contentStyle={styles.frame}
        footer={<View style={orderStyles.footer}>
          <OrderButton tone="ink" label="오늘 카페인 보기" onPress={openToday} />
          <OrderButton tone="quiet" label="기록 지우고 다시 기록"
            onPress={() => useMockCaffeine.getState().removeOrder(orderId)} />
        </View>}>
        <ScrollView contentContainerStyle={styles.doneContent}>
          <View style={styles.doneIcon}><BadgeCheck size={40} color={tokens.green} /></View>
          <OText size={22} weight={800} lineHeight={28.6} tracking={-0.55} align="center" style={styles.doneTitle}>
            이미 기록한 주문이에요
          </OText>
          <OText size={15} color={tokens.textSecondary} lineHeight={22.5} align="center" style={styles.doneBody}>
            {'한 주문은 한 번만 기록할 수 있어요.\n양을 바꾸려면 기록을 지우고 다시 기록해 주세요.'}
          </OText>
          <View style={[orderStyles.card, styles.recordCard]}>
            <OText digits={700} size={20} color={tokens.muted}>{recorded.consumedAt.slice(11, 16)}</OText>
            <View style={styles.grow}>
              <OText size={16} weight={800} numberOfLines={1}>{recorded.menuName}</OText>
              <OText size={13} color={tokens.muted} numberOfLines={1}>
                {['주문 기록', cafeName, `${recorded.quantity}잔`].filter(Boolean).join(' · ')}
              </OText>
            </View>
            {recorded.totalCaffeineMg == null ? (
              <OText size={13} weight={700} color={tokens.muted}>함량 미확인</OText>
            ) : (
              <View style={styles.mg}>
                <OText digits={700} size={24}>{recorded.totalCaffeineMg}</OText>
                <OText digits={700} size={13}>mg</OText>
              </View>
            )}
          </View>
        </ScrollView>
      </Screen>
    );

  const over = after != null && referenceMg != null && after > referenceMg;
  return (
    <Screen navigation={navigation} title="마신 양 기록" contentStyle={styles.content}
      footer={<View style={orderStyles.footer}>
        <OrderButton tone="ink" plain disabled={!ordered || cups > ordered} onPress={record}
          label={`${cups}잔 기록하기` + (perCup == null ? '' : ` · ${perCup * cups}mg`)} />
      </View>}>
      <View style={[orderStyles.card, styles.orderCard]}>
        <View style={styles.orderHead}>
          {cafeName ? <StoreMark name={cafeName} /> : (
            <View style={styles.cupMark}><CupSoda size={22} color={tokens.ink} /></View>
          )}
          <View style={styles.grow}>
            <OText size={16} weight={800} numberOfLines={1}>{cafeName ?? (sampleOrder ? '시연용 주문' : '앱 주문')}</OText>
            <OText size={13} color={tokens.muted} numberOfLines={1}>
              {[sampleOrder && cafeName ? '시연용' : null, isTimeDeal ? '앱 주문(타임딜)' : '앱 주문'].filter(Boolean).join(' · ')}
            </OText>
          </View>
          <Pill small>픽업 완료</Pill>
        </View>
        <View style={styles.rule} />
        <InfoRow label="주문 메뉴" style={styles.firstRow}>{product}</InfoRow>
        <InfoRow label="주문 수량" style={styles.row}>{`${ordered}잔`}</InfoRow>
        <View style={[styles.mgRow, styles.row]}>
          <OText size={15} color={tokens.muted}>한 잔 카페인</OText>
          {perCup == null
            ? <OText size={15} weight={600} color={tokens.muted}>함량 미확인</OText>
            : <OText digits={600} size={18}>{`${perCup}mg`}</OText>}
        </View>
      </View>
      <OText size={18} weight={800} lineHeight={24.3} tracking={-0.36} style={styles.question}>
        {`${ordered}잔 중 몇 잔을 마셨나요?`}
      </OText>
      <OText size={13} color={tokens.muted} style={styles.hint}>직접 마신 만큼만 기록해요</OText>
      <View style={styles.cups}>
        {Array.from({ length: Math.min(20, ordered) }, (_, index) => index + 1).map(count => {
          const selected = cups === count;
          const ink = selected ? tokens.white : tokens.muted;
          const label = count === ordered && ordered > 1 ? `${count}잔 다 마셨어요` : `${count}잔 마셨어요`;
          return (
            <Pressable
              key={count}
              accessibilityRole="button"
              accessibilityLabel={label}
              accessibilityState={{ selected }}
              onPress={() => setCups(count)}
              style={[styles.cup, selected && styles.cupOn]}
            >
              <View style={styles.cupIcons}>
                {Array.from({ length: Math.min(count, 3) }, (_, icon) => (
                  <CupSoda key={icon} size={32} color={ink} />
                ))}
              </View>
              <OText size={14} weight={700} color={ink}>{label}</OText>
            </Pressable>
          );
        })}
      </View>
      <OText size={14} weight={700} color={tokens.textSecondary} style={styles.timeLabel}>마신 시각</OText>
      <View style={styles.timeField}>
        <Clock size={18} color={tokens.ink} />
        <OText size={16} weight={500}>오늘</OText>
        <TextInput
          accessibilityLabel="마신 시각"
          value={time}
          onChangeText={setTime}
          placeholder={defaultTime}
          placeholderTextColor={tokens.textFaint}
          keyboardType="numbers-and-punctuation"
          maxLength={5}
          style={styles.timeInput}
        />
      </View>
      {after == null ? (
        <View style={[styles.notice, orderStyles.card]}>
          <CircleAlert size={18} color={tokens.textSecondary} />
          <OText size={14} color={tokens.textSecondary} lineHeight={21} style={styles.grow}>
            함량을 모르는 음료라 오늘 합계에는 더하지 않고 따로 세요.
          </OText>
        </View>
      ) : over ? (
        <View style={[styles.notice, styles.overNotice]}>
          <CircleAlert size={18} color={tokens.errorInk} />
          <OText size={14} color={tokens.errorInk} lineHeight={21} style={styles.grow}>
            기록하면 오늘 <OText size={14} weight={700} color={tokens.errorInk} lineHeight={21}>{`${after}mg`}</OText>{`이 돼요. 기준(${referenceMg}mg)을 `}
            <OText size={14} weight={700} color={tokens.errorInk} lineHeight={21}>{`${after - referenceMg!}mg`}</OText> 넘어요.
          </OText>
        </View>
      ) : (
        <View style={[styles.notice, orderStyles.card]}>
          <CircleAlert size={18} color={tokens.textSecondary} />
          <OText size={14} color={tokens.textSecondary} lineHeight={21} style={styles.grow}>
            {`기록하면 오늘 ${after}mg이 돼요.` + (referenceMg != null ? ` 기준(${referenceMg}mg)까지 ${referenceMg - after}mg 남아요.` : '')}
          </OText>
        </View>
      )}
      <OText size={12} color={tokens.muted} lineHeight={16.8} style={styles.caption}>
        주문 수량은 카페인 합계에 자동으로 더해지지 않아요. 한 주문은 한 번만 기록할 수 있어요.
      </OText>
      {feedback && <OText size={13} color={tokens.errorInk} style={styles.caption}>{feedback}</OText>}
    </Screen>
  );
}

const styles = StyleSheet.create({
  frame: { paddingHorizontal: 0, paddingTop: 0, paddingBottom: 0, gap: 0 },
  content: { paddingTop: tokens.space.xs, gap: 0 },
  grow: { flex: 1 },
  orderCard: { paddingHorizontal: tokens.space.card, paddingTop: tokens.space.card, paddingBottom: tokens.space.page },
  orderHead: { flexDirection: 'row', alignItems: 'center', gap: tokens.space.md },
  cupMark: { width: 44, height: 44, borderRadius: 13, alignItems: 'center', justifyContent: 'center', backgroundColor: tokens.surfaceTint },
  rule: { height: 1, marginTop: 14, backgroundColor: tokens.surfaceTint },
  firstRow: { marginTop: tokens.space.md },
  row: { marginTop: 14 },
  mgRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  question: { marginTop: 23 },
  hint: { marginTop: tokens.space.xs },
  cups: { flexDirection: 'row', flexWrap: 'wrap', gap: tokens.space.compact, marginTop: 13 },
  cup: { flexBasis: '47%', flexGrow: 1, height: 120, borderRadius: tokens.radius.card, alignItems: 'center', justifyContent: 'center', gap: tokens.space.sm, borderWidth: 1.5, borderColor: tokens.line, backgroundColor: tokens.white },
  cupOn: { borderColor: tokens.ink, backgroundColor: tokens.ink },
  cupIcons: { flexDirection: 'row' },
  timeLabel: { marginTop: tokens.space.page },
  timeField: { flexDirection: 'row', alignItems: 'center', gap: tokens.space.compact, height: 56, marginTop: tokens.space.sm, paddingHorizontal: tokens.space.card, borderRadius: tokens.radius.control, borderWidth: 1.5, borderColor: tokens.line, backgroundColor: tokens.white },
  timeInput: { flex: 1, height: 56, paddingVertical: 0, color: tokens.ink, fontFamily: tokens.fontMedium, fontSize: 16, letterSpacing: -0.18 },
  notice: { flexDirection: 'row', alignItems: 'flex-start', gap: tokens.space.compact, marginTop: tokens.space.card, paddingHorizontal: tokens.space.card, paddingVertical: 15, borderRadius: tokens.radius.control },
  overNotice: { backgroundColor: tokens.errorBg },
  caption: { marginTop: tokens.space.compact },
  doneContent: { flexGrow: 1, alignItems: 'stretch', paddingHorizontal: tokens.space.page, paddingTop: 40, paddingBottom: tokens.space.wide },
  doneIcon: { width: 76, height: 76, borderRadius: 38, alignSelf: 'center', alignItems: 'center', justifyContent: 'center', backgroundColor: tokens.greenLight },
  doneTitle: { marginTop: 20 },
  doneBody: { marginTop: tokens.space.sm },
  recordCard: { flexDirection: 'row', alignItems: 'center', gap: tokens.space.md, minHeight: 74, marginTop: 28, paddingHorizontal: tokens.space.card },
  mg: { flexDirection: 'row', alignItems: 'baseline', gap: 1 },
});
