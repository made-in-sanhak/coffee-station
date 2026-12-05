import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Button, Card, Notice, Screen, V2Price, formatMoney, tokens } from '../../app/ui';
import { mockMenuOrderOptions } from '../../api/mocks/menuOrder';
import type { RootStackScreenProps } from '../../navigation/types';
import { env } from '../../utils/env';
import { sizeLabel, temperatureLabel } from '../map/exploreLogic';

export default function MenuOrderPreviewScreen({ navigation, route }: RootStackScreenProps<'MenuOrderPreview'>) {
  const { cafeName, menuName, size, temperature, unitPrice, shotCount, quantity } = route.params;
  const total = (unitPrice + mockMenuOrderOptions.shotPrice * shotCount) * quantity;
  return (
    <Screen navigation={navigation} title="주문서" footer={(
      <View style={styles.footer}><Button label="결제 준비 중" disabled onPress={() => {}} /></View>
    )}>
      {!env.useMockApi ? <Notice>일반 주문은 준비 중이에요.</Notice> : (
        <>
          <Notice>모의 주문서 · 실제 주문과 결제는 진행되지 않아요.</Notice>
          <Card>
            <Text style={styles.kicker}>{cafeName}</Text>
            <Text style={styles.heading}>{menuName}</Text>
            <Text style={styles.meta}>
              {temperatureLabel(temperature)} · {sizeLabel(size)}{shotCount ? ' · 샷 추가 ' + shotCount + '회' : ''} · {quantity}잔
            </Text>
          </Card>
          <Card>
            <View style={styles.row}><Text style={styles.meta}>메뉴 가격</Text><Text style={styles.meta}>{formatMoney(unitPrice)} × {quantity}</Text></View>
            {shotCount > 0 && <View style={styles.row}><Text style={styles.meta}>샷 추가</Text><Text style={styles.meta}>{formatMoney(mockMenuOrderOptions.shotPrice * shotCount * quantity)}</Text></View>}
            <View style={styles.row}><Text style={styles.heading}>총 결제 금액</Text><V2Price amount={total} color={tokens.green} /></View>
          </Card>
          <Text style={styles.meta}>결제 후 매장이 수락하면 제조를 시작해요.</Text>
        </>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  heading: { color: tokens.ink, fontFamily: tokens.font, fontWeight: '800', fontSize: 19 },
  kicker: { color: tokens.v2.label, fontFamily: tokens.font, fontWeight: '700', fontSize: 14 },
  meta: { color: tokens.v2.muted, fontFamily: tokens.font, fontSize: 14 },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  footer: { padding: 20, backgroundColor: tokens.white },
});
