import React from 'react';
import { StyleSheet } from 'react-native';
import { Card, Screen, formatMoney, tokens } from '../../app/ui';
import type { RootStackScreenProps } from '../../navigation/types';
import { Row, Txt } from './ownerUi';

const menus = [
  { name: '아메리카노', price: 3000 },
  { name: '카페라떼', price: 3500 },
];

export default function OwnerPreviewScreen({
  navigation,
}: RootStackScreenProps<'OwnerPreview'>) {
  return (
    <Screen navigation={navigation} title="점주 센터 미리보기" headerTone="dark">
      <Card>
        <Txt size={20} bold>커피 주유소 체험 매장</Txt>
        <Txt color={tokens.muted}>예시 매장의 주문, 메뉴 및 방문 현황을 둘러볼 수 있어요.</Txt>
      </Card>

      <Card>
        <Txt size={16} bold>오늘 주문</Txt>
        <Row style={styles.between}>
          <Txt>접수 8건</Txt>
          <Txt bold color={tokens.green}>대기 2건</Txt>
        </Row>
      </Card>

      <Card>
        <Txt size={16} bold>메뉴·가격</Txt>
        {menus.map(menu => (
          <Row key={menu.name} style={styles.between}>
            <Txt>{menu.name}</Txt>
            <Txt bold>{formatMoney(menu.price)}</Txt>
          </Row>
        ))}
      </Card>

      <Card>
        <Txt size={16} bold>이번 주 손님 반응</Txt>
        <Row style={styles.between}>
          <Txt>매장 페이지 조회</Txt>
          <Txt bold>126회</Txt>
        </Row>
        <Row style={styles.between}>
          <Txt>영수증 인증</Txt>
          <Txt bold>12건</Txt>
        </Row>
      </Card>
    </Screen>
  );
}

const styles = StyleSheet.create({
  between: { justifyContent: 'space-between' },
});
