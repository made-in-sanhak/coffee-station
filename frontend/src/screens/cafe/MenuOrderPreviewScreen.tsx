import React from 'react';
import { StyleSheet, View } from 'react-native';
import { Notice, Screen, tokens } from '../../app/ui';
import { mockMenuOrderOptions } from '../../api/mocks/menuOrder';
import type { RootStackScreenProps } from '../../navigation/types';
import { env } from '../../utils/env';
import { sizeLabel, temperatureLabel } from '../map/exploreLogic';
import {
  DashedRule,
  Money,
  OText,
  OrderAmount,
  OrderButton,
  Pill,
  ReceiptEdge,
  SectionLabel,
  StoreMark,
  orderStyles,
} from '../order/OrderParts';

// 일반 주문은 서버가 없어 모의 주문서만 보여 준다. 모양은 타임딜 주문서(16)를 따른다.
export default function MenuOrderPreviewScreen({ navigation, route }: RootStackScreenProps<'MenuOrderPreview'>) {
  const { cafeName, menuName, size, temperature, unitPrice, shotCount, quantity } = route.params;
  const shotTotal = mockMenuOrderOptions.shotPrice * shotCount * quantity;
  const total = (unitPrice + mockMenuOrderOptions.shotPrice * shotCount) * quantity;
  const options = [
    temperatureLabel(temperature),
    sizeLabel(size),
    shotCount ? '샷 추가 ' + shotCount + '회' : '',
  ].filter(Boolean).join(' · ');
  return (
    <Screen navigation={navigation} title="주문서" contentStyle={styles.content} footer={(
      <View style={orderStyles.footer}>
        <OrderButton tone="kakao" label="결제 준비 중" disabled onPress={() => {}} />
      </View>
    )}>
      {!env.useMockApi ? <Notice>일반 주문은 준비 중이에요.</Notice> : (
        <>
          <Notice>모의 주문서 · 실제 주문과 결제는 진행되지 않아요.</Notice>
          <View style={styles.store}>
            <StoreMark name={cafeName} />
            <OText size={16} weight={800} numberOfLines={1} style={styles.grow}>{cafeName}</OText>
            <Pill>매장 픽업</Pill>
          </View>
          <SectionLabel style={styles.section}>주문 메뉴</SectionLabel>
          <View style={[orderStyles.card, styles.item]}>
            <View style={styles.grow}>
              <OText size={16} weight={700}>{menuName}</OText>
              <OText size={13} color={tokens.muted}>{options}</OText>
              <View style={styles.price}>
                <OText digits={700} size={22}>{unitPrice.toLocaleString('ko-KR')}</OText>
                <OText size={11} weight={700} tracking={-0.22}>원</OText>
              </View>
            </View>
            <View style={styles.count}>
              <OText digits={700} size={22}>{quantity}</OText>
              <OText size={15} weight={700}>잔</OText>
            </View>
          </View>
          <View style={styles.section}>
            <View style={styles.receipt}>
              <OText size={16} weight={800}>결제 금액</OText>
              <View style={styles.row}>
                <OText size={15} color={tokens.muted}>상품 금액</OText>
                <Money amount={unitPrice * quantity} />
              </View>
              {shotCount > 0 && (
                <View style={styles.row}>
                  <OText size={15} color={tokens.muted}>샷 추가</OText>
                  <Money amount={shotTotal} />
                </View>
              )}
              <DashedRule style={styles.rule} />
              <OrderAmount label="최종 결제 금액" amount={total} large />
            </View>
            <ReceiptEdge />
          </View>
          <OText size={12} color={tokens.muted} lineHeight={16.8} style={styles.caption}>
            결제 후 매장이 수락하면 제조를 시작해요.
          </OText>
        </>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: { gap: 0 },
  grow: { flex: 1 },
  section: { marginTop: tokens.space.page },
  store: { flexDirection: 'row', alignItems: 'center', gap: tokens.space.md, minHeight: 44, marginTop: tokens.space.card },
  item: { flexDirection: 'row', alignItems: 'center', gap: tokens.space.compact, marginTop: tokens.space.sm, paddingHorizontal: tokens.space.card, paddingTop: 14, paddingBottom: 15 },
  price: { flexDirection: 'row', alignItems: 'baseline', marginTop: 6 },
  count: { flexDirection: 'row', alignItems: 'baseline', gap: 2 },
  receipt: { paddingHorizontal: tokens.space.board, paddingTop: tokens.space.board, paddingBottom: tokens.space.wide, gap: 15, borderTopLeftRadius: tokens.radius.card, borderTopRightRadius: tokens.radius.card, backgroundColor: tokens.white },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: tokens.space.sm },
  rule: { marginTop: 5, marginBottom: -3 },
  caption: { marginTop: 14, paddingHorizontal: tokens.space.xs },
});
