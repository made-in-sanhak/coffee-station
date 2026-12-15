import React from 'react';
import { CommonActions } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import type { RootStackParamList } from './types';
import { isTabRoute, tokens } from '../app/ui';
import { useReducedMotion } from '../components/common/Pressable';
import MapScreen from '../screens/map/MapScreen';
import HomeScreen from '../screens/home/HomeScreen';
import PlaceSearchScreen from '../screens/map/PlaceSearchScreen';
import LoginScreen from '../screens/auth/LoginScreen';
import KakaoLoginScreen from '../screens/auth/KakaoLoginScreen';
import ParkPreferencesRoute from '../integration/ParkPreferencesRoute';
import NotificationScreen from '../screens/map/NotificationScreen';
import { useAuthStore } from '../store/authStore';
import { usePreferenceStore } from '../store/preferenceStore';
import SettingsScreen from '../screens/settings/SettingsScreen';
import LocationPermissionScreen from '../screens/onboarding/LocationPermissionScreen';
import CafeDetailScreen from '../screens/cafe/CafeDetailScreen';
import MenuOrderPreviewScreen from '../screens/cafe/MenuOrderPreviewScreen';
import CompareScreen from '../screens/cafe/CompareScreen';
import RecommendScreen from '../screens/recommend/RecommendScreen';
import MidtermTestScreen from '../screens/recommend/MidtermTestScreen';
import RecommendationResultScreen from '../screens/recommend/RecommendationResultScreen';
import CommunityScreen from '../screens/community/CommunityScreen';
import ReviewWriteScreen from '../screens/community/ReviewWriteScreen';
import ReviewDetailScreen from '../screens/community/ReviewDetailScreen';
import MeetupCreateScreen from '../screens/community/MeetupCreateScreen';
import MeetupDetailScreen from '../screens/community/MeetupDetailScreen';
import ReceiptScreen from '../screens/receipt/ReceiptScreen';
import ReceiptReviewScreen from '../screens/receipt/ReceiptReviewScreen';
import CalendarScreen from '../screens/purchase/CalendarScreen';
import CaffeineScreen from '../screens/purchase/CaffeineScreen';
import CaffeineCoachScreen from '../screens/purchase/CaffeineCoachScreen';
import CouponsScreen from '../screens/coupon/CouponsScreen';
import OwnerScreen from '../screens/owner/OwnerScreen';
import OwnerMenusScreen from '../screens/owner/OwnerMenusScreen';
import OwnerOrdersScreen from '../screens/owner/OwnerOrdersScreen';
import OrderScreen from '../screens/order/OrderScreen';
import PaymentPendingScreen from '../screens/order/PaymentPendingScreen';
import OrderCompleteScreen from '../screens/order/OrderCompleteScreen';
import OrderHistoryScreen from '../screens/order/OrderHistoryScreen';
import PaymentFailureScreen from '../screens/order/PaymentFailureScreen';
import EventsScreen from '../screens/events/EventsScreen';
import OwnerLoginScreen from '../screens/owner/invite/OwnerLoginScreen';
import OwnerDemoScreen from '../screens/owner/OwnerDemoScreen';
import OwnerInviteScreen from '../screens/owner/invite/OwnerInviteScreen';
import OwnerStoreConfirmScreen from '../screens/owner/invite/OwnerStoreConfirmScreen';
import OwnerVerificationScreen from '../screens/owner/invite/OwnerVerificationScreen';
import OwnerMenuOnboardingScreen from '../screens/owner/menuBoard/OwnerMenuOnboardingScreen';
import MenuBoardCaptureScreen from '../screens/owner/menuBoard/MenuBoardCaptureScreen';
import MenuBoardProcessingScreen from '../screens/owner/menuBoard/MenuBoardProcessingScreen';
import MenuBoardReviewScreen from '../screens/owner/menuBoard/MenuBoardReviewScreen';
import MenuRegisterDoneScreen from '../screens/owner/menuBoard/MenuRegisterDoneScreen';
import MenuBoardDiffScreen from '../screens/owner/menuBoard/MenuBoardDiffScreen';
const Stack = createNativeStackNavigator<RootStackParamList>();
// 탭은 공통 Screen에서 본문만 움직인다. 상세 전환은 불투명한 화면이 옆에서 들어오게 한다.
const noMotion = { animation: 'none' } as const;
const detailOptions = { animation: 'slide_from_right' } as const;
export default function RootNavigator() {
  const reduced = useReducedMotion();
  const detail = reduced ? noMotion : detailOptions;
  const cafeOptions = { ...detail, contentStyle: { backgroundColor: tokens.white } };
  const isLoggedIn = useAuthStore(state => state.accessToken !== null);
  const sessionRevision = useAuthStore(state => state.sessionRevision);
  const isCompleted = usePreferenceStore(state => state.isCompleted);
  const hasHydrated = usePreferenceStore(state => state.hasHydrated);
  if (!hasHydrated) return null;
  return (
    <Stack.Navigator
      screenOptions={({ route }) => ({
        headerShown: false,
        ...((reduced || isTabRoute(route.name)) && noMotion),
        contentStyle: { backgroundColor: tokens.bg },
      })}
    >
      {isLoggedIn && <Stack.Group navigationKey={`app-${sessionRevision}`}>
        {!isCompleted && <Stack.Screen name="Preference">
          {({ navigation }) => <ParkPreferencesRoute navigation={navigation} onboarding />}
        </Stack.Screen>}
        <Stack.Screen
          name="Home"
          component={HomeScreen}
          listeners={({ navigation }) => ({
            focus: () => {
              const destination = useAuthStore.getState().takeLoginReturn();
              if (destination) navigation.dispatch(CommonActions.navigate(destination.name, destination.params));
            },
          })}
        />
        <Stack.Screen name="Map" component={MapScreen} />
        <Stack.Screen name="Settings" component={SettingsScreen} />
        <Stack.Screen name="Preferences" component={ParkPreferencesRoute} />
        <Stack.Screen name="Notification" options={detail} component={NotificationScreen} />
        <Stack.Screen name="Recommendation">
          {props => <RecommendScreen {...props} route={{ ...props.route, name: 'Recommend' }} />}
        </Stack.Screen>
      <Stack.Screen
        name="LocationPermission"
        component={LocationPermissionScreen}
      />
      <Stack.Screen name="PlaceSearch" options={detail} component={PlaceSearchScreen} />
      <Stack.Screen name="CafeDetail" options={cafeOptions} component={CafeDetailScreen} />
      <Stack.Screen name="MenuOrderPreview" component={MenuOrderPreviewScreen} />
      <Stack.Screen name="Compare" component={CompareScreen} />
      <Stack.Screen name="Recommend" component={RecommendScreen} />
      <Stack.Screen
        name="RecommendationResult"
        component={RecommendationResultScreen}
      />
      <Stack.Screen name="Community" component={CommunityScreen} />
      <Stack.Screen name="ReviewWrite" component={ReviewWriteScreen} />
      <Stack.Screen name="ReviewDetail" component={ReviewDetailScreen} />
      <Stack.Screen name="MeetupCreate" component={MeetupCreateScreen} />
      <Stack.Screen name="MeetupDetail" component={MeetupDetailScreen} />
      <Stack.Screen name="Receipt" component={ReceiptScreen} />
      <Stack.Screen name="ReceiptReview" component={ReceiptReviewScreen} />
      <Stack.Screen name="Calendar" component={CalendarScreen} />
      <Stack.Screen name="Caffeine" component={CaffeineScreen} />
      <Stack.Screen name="CaffeineCoach" component={CaffeineCoachScreen} />
      <Stack.Screen name="Coupons" options={detail} component={CouponsScreen} />
      <Stack.Screen name="Owner" component={OwnerScreen} />
      <Stack.Screen name="OwnerInvite" component={OwnerInviteScreen} />
      <Stack.Screen name="OwnerStoreConfirm" component={OwnerStoreConfirmScreen} />
      <Stack.Screen name="OwnerVerification" component={OwnerVerificationScreen} />
      <Stack.Screen
        name="OwnerMenuOnboarding"
        component={OwnerMenuOnboardingScreen}
        options={{ gestureEnabled: false }}
      />
      <Stack.Screen name="MenuBoardCapture" component={MenuBoardCaptureScreen} />
      <Stack.Screen name="MenuBoardProcessing" component={MenuBoardProcessingScreen} />
      <Stack.Screen name="MenuBoardReview" component={MenuBoardReviewScreen} />
      <Stack.Screen
        name="MenuRegisterDone"
        component={MenuRegisterDoneScreen}
        options={{ gestureEnabled: false }}
      />
      <Stack.Screen name="MenuBoardDiff" component={MenuBoardDiffScreen} />
      <Stack.Screen name="OwnerMenus" component={OwnerMenusScreen} />
      <Stack.Screen name="OwnerOrders" component={OwnerOrdersScreen} />
      <Stack.Screen name="Order" component={OrderScreen} />
      <Stack.Screen name="PaymentPending" component={PaymentPendingScreen} />
      <Stack.Screen name="OrderComplete" component={OrderCompleteScreen} />
      <Stack.Screen name="OrderHistory" component={OrderHistoryScreen} />
      <Stack.Screen name="PaymentFailure" component={PaymentFailureScreen} />
      <Stack.Screen name="Events" component={EventsScreen} />
      </Stack.Group>}

      <Stack.Group navigationKey={isLoggedIn ? `auth-${sessionRevision}` : 'guest'}>
        <Stack.Screen name="Login" component={LoginScreen} />
        <Stack.Screen name="OwnerLogin" component={OwnerLoginScreen} />
        <Stack.Screen name="OwnerDemo" component={OwnerDemoScreen} />
        <Stack.Screen
          name="KakaoLogin"
          component={KakaoLoginScreen}
          options={{ headerShown: true, title: '카카오 로그인' }}
        />
        {__DEV__ && !isLoggedIn && (
          <Stack.Screen name="Settings" component={SettingsScreen} />
        )}
      </Stack.Group>

      {__DEV__ && (
        <Stack.Screen name="MidtermTest" component={MidtermTestScreen} />
      )}
    </Stack.Navigator>
  );
}
