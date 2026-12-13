import React from 'react';
import { StyleSheet } from 'react-native';
import { useQuery } from '@tanstack/react-query';
import { apiFetch, getApiBaseUrl } from '../../api/client';
import type { Cafe } from '../../app/domain';
import { Card, Empty, Screen, formatMoney, tokens } from '../../app/ui';
import type { RootStackScreenProps } from '../../navigation/types';
import { useConfigStore } from '../../store/configStore';
import { Row, Tag, Txt } from './ownerUi';

const DEMO_CAFE_ID = '990101';
const DEMO_CAFE_NAME = 'Made_In_Sanhak';

export default function OwnerDemoScreen({ navigation }: RootStackScreenProps<'OwnerDemo'>) {
  const baseUrl = useConfigStore(getApiBaseUrl);
  const cafeQuery = useQuery({
    queryKey: ['owner-demo-cafe', baseUrl, DEMO_CAFE_ID],
    retry: false,
    queryFn: async () => {
      const cafe = await apiFetch<Cafe>(`/api/cafes/${DEMO_CAFE_ID}`, { authentication: 'none' });
      if (cafe.id !== DEMO_CAFE_ID || cafe.name !== DEMO_CAFE_NAME) {
        throw new Error('시연 매장 정보를 확인할 수 없습니다.');
      }
      return cafe;
    },
  });
  const cafe = cafeQuery.data;
  const menus = cafe?.menus?.filter(menu => menu.cafeId === DEMO_CAFE_ID) ?? [];

  return (
    <Screen navigation={navigation} title="점주 센터" headerTone="dark">
      {cafeQuery.isPending && <Empty message="시연 매장 정보를 불러오고 있어요." />}
      {cafeQuery.isError && (
        <Empty message="시연 매장을 불러오지 못했어요." onRetry={() => { void cafeQuery.refetch(); }} />
      )}
      {cafe && (
        <>
          <Card>
            <Row>
              <Txt size={20} bold>{cafe.name}</Txt>
              <Tag tone="green">발표 시연용</Tag>
            </Row>
            <Txt color={tokens.muted}>{cafe.address}</Txt>
            <Txt color={tokens.muted}>매장 정보와 공개 메뉴를 볼 수 있어요.</Txt>
          </Card>
          <Card>
            <Txt size={16} bold>메뉴·가격</Txt>
            {menus.length === 0 && <Txt color={tokens.muted}>등록된 메뉴가 없어요.</Txt>}
            {menus.map(menu => (
              <Row key={menu.id} style={styles.menu}>
                <Txt style={styles.menuName}>{menu.name}</Txt>
                <Txt bold>{formatMoney(menu.price)}</Txt>
              </Row>
            ))}
          </Card>
        </>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  menu: { justifyContent: 'space-between' },
  menuName: { flexShrink: 1 },
});
