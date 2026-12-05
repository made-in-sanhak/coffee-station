import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import type { Cafe, ReceiptDraft, RecommendationRequest } from '../app/domain';
import type { OwnerInviteCafe } from '../types/owner';
import type { MenuBoardCategory, MenuBoardMode } from '../types/menuBoard';

export type LoginReturnTarget =
  | { name: 'OwnerInvite'; params: { code?: string } | undefined }
  | { name: 'ReviewWrite'; params: { cafeId?: string } | undefined }
  | { name: 'ReviewDetail'; params: { reviewId: string } }
  | { name: 'MeetupCreate'; params: undefined }
  | { name: 'Caffeine'; params: undefined }
  | { name: 'MeetupDetail'; params: { meetupId: string } }
  // 모의 모드의 개발용 점주 세션만 씁니다. (authStore 참고)
  | { name: 'Owner'; params: undefined };

export type RootStackParamList = {
  MidtermTest: undefined;
  Preference: undefined;
  Recommendation: undefined;
  Notification: undefined;
  Login: { owner?: boolean; returnTo?: LoginReturnTarget } | undefined;
  KakaoLogin: { returnTo?: LoginReturnTarget } | undefined;
  OwnerLogin: undefined;
  OwnerInvite: { code?: string } | undefined;
  OwnerStoreConfirm: { code: string; cafe: OwnerInviteCafe; development?: boolean };
  OwnerMenuOnboarding: { cafe: OwnerInviteCafe };
  MenuBoardCapture: { mode: MenuBoardMode; cafe: OwnerInviteCafe };
  MenuBoardProcessing: undefined;
  MenuBoardReview: undefined;
  MenuRegisterDone: { count: number; counts: Record<MenuBoardCategory, number> };
  MenuBoardDiff: undefined;
  Map: undefined;
  Settings: undefined;
  Preferences: undefined;
  LocationPermission: undefined;
  PlaceSearch: undefined;
  CafeDetail: { cafeId: string; cafe?: Cafe };
  Compare: { menu?: string } | undefined;
  Recommend: undefined;
  RecommendationResult: { request: RecommendationRequest; proposalId?: string };
  Community:
    | { tab?: 'reviews' | 'meetups'; cafeId?: string; cafeName?: string }
    | undefined;
  ReviewWrite: { cafeId?: string } | undefined;
  ReviewDetail: { reviewId: string };
  MeetupCreate: undefined;
  MeetupDetail: { meetupId: string };
  Receipt: undefined;
  ReceiptReview: { draft: ReceiptDraft; localPurchaseId?: string };
  Calendar: undefined;
  Caffeine: undefined;
  Coupons: undefined;
  Owner: undefined;
  OwnerMenus: { cafeId?: string; mode?: 'event'; refreshedAt?: number } | undefined;
  Order: { dealId: string };
  PaymentPending: { orderId: string; paymentUrl?: string; paymentRequestKey?: string };
  OrderComplete: { orderId: string };
  PaymentFailure: { orderId?: string; reason?: string; paymentRequestKey?: string } | undefined;
  OwnerOrders: { cafeId?: string } | undefined;
  Events: undefined;
  OAuthLogin: {
    authorizationUrl: string;
    redirectUri: string;
    state: string;
    nonce: string;
    owner?: boolean;
  };
};

export type RootStackScreenProps<T extends keyof RootStackParamList> =
  NativeStackScreenProps<RootStackParamList, T>;
