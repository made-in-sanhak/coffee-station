import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import type { Cafe, Deal, ReceiptDraft, RecommendationRequest, RecommendationResult } from '../app/domain';
import type { OwnerInviteCafe } from '../types/owner';
import type { MenuBoardCategory, MenuBoardMode } from '../types/menuBoard';

export type ComparedMenuOption = { menu: string; size: string; temperature: 'HOT' | 'ICE' };

export type LoginReturnTarget =
  | { name: 'OwnerInvite'; params: { code?: string } | undefined }
  | { name: 'OwnerDemo'; params: undefined }
  | { name: 'ReviewWrite'; params: { cafeId?: string; receiptId?: string } | undefined }
  | { name: 'ReviewDetail'; params: { reviewId: string } }
  | { name: 'MeetupCreate'; params: undefined }
  | { name: 'Caffeine'; params: undefined }
  | { name: 'MeetupDetail'; params: { meetupId: string } };

export type RootStackParamList = {
  MidtermTest: undefined;
  Preference: undefined;
  Recommendation: { emptyResult?: true } | undefined;
  Notification: undefined;
  Login: { owner?: boolean; returnTo?: LoginReturnTarget } | undefined;
  KakaoLogin: { returnTo?: LoginReturnTarget } | undefined;
  OwnerLogin: { demo: true } | undefined;
  OwnerDemo: undefined;
  OwnerInvite: { code?: string } | undefined;
  OwnerStoreConfirm: { code: string; cafe: OwnerInviteCafe; development?: boolean };
  OwnerVerification: undefined;
  OwnerMenuOnboarding: { cafe: OwnerInviteCafe };
  MenuBoardCapture: { mode: MenuBoardMode; cafe: OwnerInviteCafe };
  MenuBoardProcessing: undefined;
  MenuBoardReview: undefined;
  MenuRegisterDone: { count: number; counts: Record<MenuBoardCategory, number>; preview?: { initial: string; price: number } };
  MenuBoardDiff: undefined;
  Map: undefined;
  Home: undefined;
  Settings: undefined;
  Preferences: undefined;
  LocationPermission: undefined;
  PlaceSearch: undefined;
  CafeDetail: { cafeId: string; cafe?: Cafe; orderMenuId?: string; comparedOption?: ComparedMenuOption };
  MenuOrderPreview: {
    cafeName: string;
    menuName: string;
    size: string;
    temperature: string;
    unitPrice: number;
    shotCount: number;
    quantity: number;
  };
  Compare: { menu?: string; size?: string; temperature?: 'HOT' | 'ICE' } | undefined;
  // tastes: 다른 화면(예: 카페인 코치의 디카페인 버튼)에서 미리 고른 취향 조건
  Recommend: { emptyResult?: true; tastes?: Array<'디카페인'> } | undefined;
  RecommendationResult: { request: RecommendationRequest; proposalId?: string; initialResult?: RecommendationResult };
  Community:
    | { tab?: 'reviews' | 'meetups'; cafeId?: string; cafeName?: string }
    | undefined;
  ReviewWrite: { cafeId?: string; receiptId?: string } | undefined;
  ReviewDetail: { reviewId: string };
  MeetupCreate: undefined;
  MeetupDetail: { meetupId: string };
  Receipt: { reviewCafeId?: string } | undefined;
  ReceiptReview: { draft: ReceiptDraft; localPurchaseId?: string; reviewCafeId?: string };
  Calendar: { purchaseDate: string; tab?: 'caffeine' } | undefined;
  Caffeine: { orderId?: string; menuName?: string; quantity?: number; cafeName?: string } | undefined;
  // month: 리포트로 볼 달(YYYY-MM). 없으면 이번 달
  CaffeineCoach: { view?: 'report' | 'chat' | 'notifications' | 'settings'; month?: string } | undefined;
  Coupons: undefined;
  Owner: undefined;
  OwnerMenus: { cafeId?: string; mode?: 'event'; refreshedAt?: number } | undefined;
  Order: { dealId: string; preview?: Deal };
  PaymentPending: { orderId: string; paymentUrl?: string; paymentRequestKey?: string };
  OrderComplete: { orderId: string };
  OrderHistory: undefined;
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
