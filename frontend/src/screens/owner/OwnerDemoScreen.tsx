import React, { useEffect, useState } from 'react';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { useQuery } from '@tanstack/react-query';
import { apiFetch, getApiBaseUrl } from '../../api/client';
import type { Cafe } from '../../app/domain';
import { Empty, Screen } from '../../app/ui';
import type { RootStackParamList, RootStackScreenProps } from '../../navigation/types';
import { useConfigStore } from '../../store/configStore';
import { createOwnerDemo, DEMO_CAFE_ID, DEMO_CAFE_NAME, loadOwnerDemo } from './ownerDemoData';
import { OwnerDemoScope } from './ownerDemoScope';
import OwnerScreen from './OwnerScreen';
import OwnerMenusScreen from './OwnerMenusScreen';
import OwnerOrdersScreen from './OwnerOrdersScreen';
import OwnerMenuOnboardingScreen from './menuBoard/OwnerMenuOnboardingScreen';
import MenuBoardCaptureScreen from './menuBoard/MenuBoardCaptureScreen';
import MenuBoardProcessingScreen from './menuBoard/MenuBoardProcessingScreen';
import MenuBoardReviewScreen from './menuBoard/MenuBoardReviewScreen';
import MenuBoardDiffScreen from './menuBoard/MenuBoardDiffScreen';
import MenuRegisterDoneScreen from './menuBoard/MenuRegisterDoneScreen';

const Stack = createNativeStackNavigator<RootStackParamList>();

function DemoNavigator({ cafe, navigation }: { cafe: Cafe; navigation: RootStackScreenProps<'OwnerDemo'>['navigation'] }) {
  const [scope, setScope] = useState<ReturnType<typeof createOwnerDemo>>();
  const [loadFailed, setLoadFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (scope) return;
    let active = true;
    void loadOwnerDemo(cafe).then(catalog => {
      if (active) setScope(createOwnerDemo(cafe, catalog));
    }).catch(() => {
      if (active) setLoadFailed(true);
    });
    return () => { active = false; };
  }, [cafe, attempt, scope]);

  if (!scope) return (
    <Screen navigation={navigation} title="점주 센터" headerTone="dark">
      {loadFailed ? <Empty message="저장된 시연 정보를 불러오지 못했어요." onRetry={() => {
        setLoadFailed(false);
        setAttempt(value => value + 1);
      }} /> : <Empty message="시연 매장을 준비하고 있어요." />}
    </Screen>
  );
  return (
    <OwnerDemoScope.Provider value={scope}>
      <Stack.Navigator initialRouteName="Owner" screenOptions={{ headerShown: false }}>
        <Stack.Screen name="Owner" component={OwnerScreen} />
        <Stack.Screen name="OwnerMenus" component={OwnerMenusScreen} />
        <Stack.Screen name="OwnerOrders" component={OwnerOrdersScreen} />
        <Stack.Screen name="OwnerMenuOnboarding" component={OwnerMenuOnboardingScreen} />
        <Stack.Screen name="MenuBoardCapture" component={MenuBoardCaptureScreen} />
        <Stack.Screen name="MenuBoardProcessing" component={MenuBoardProcessingScreen} />
        <Stack.Screen name="MenuBoardReview" component={MenuBoardReviewScreen} />
        <Stack.Screen name="MenuBoardDiff" component={MenuBoardDiffScreen} />
        <Stack.Screen name="MenuRegisterDone" component={MenuRegisterDoneScreen} />
      </Stack.Navigator>
    </OwnerDemoScope.Provider>
  );
}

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
  if (cafeQuery.data) return <DemoNavigator key={baseUrl} cafe={cafeQuery.data} navigation={navigation} />;

  return (
    <Screen navigation={navigation} title="점주 센터" headerTone="dark">
      {cafeQuery.isPending && <Empty message="시연 매장 정보를 불러오고 있어요." />}
      {cafeQuery.isError && (
        <Empty message="시연 매장을 불러오지 못했어요." onRetry={() => { void cafeQuery.refetch(); }} />
      )}
    </Screen>
  );
}
