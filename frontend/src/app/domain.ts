export type Id = string;
export interface Coordinate {
  latitude: number;
  longitude: number;
}
export interface Preferences {
  menus: string[];
  priceMax: number | null;
  purposes: string[];
  tastes: string[];
  sizes: string[];
  temperatures: string[];
  travelMode: 'walk' | 'drive';
  travelMinutes: number;
  cafeTypes?: string[];
}
export const DEFAULT_PREFERENCES: Preferences = {
  menus: ['아메리카노'],
  priceMax: null,
  purposes: [],
  tastes: [],
  sizes: ['기본'],
  temperatures: ['ICE'],
  travelMode: 'walk',
  travelMinutes: 10,
};
export interface Menu {
  revision?: string;
  id: Id;
  cafeId: Id;
  name: string;
  category?: string;
  size: string;
  temperature: string;
  price: number;
  caffeineMg: number | null;
  caffeinePresent?: boolean | null;
  source?: string;
  checkedAt?: string | null;
  priceScope?: 'STORE' | 'BRAND';
  isDemo?: boolean;
  available?: boolean;
  canOrder?: boolean;
}
export type MenuInput = Omit<Menu, 'id' | 'cafeId'>;
export interface Cafe extends Coordinate {
  id: Id;
  name: string;
  address: string;
  brand?: string;
  phone?: string;
  placeUrl?: string;
  distance?: number;
  minPrice?: number | null;
  rating?: number | null;
  reviewCount?: number;
  closesAt?: string;
  tags?: string[];
  verified?: boolean;
  favorite?: boolean;
  menus?: Menu[];
  canOrder?: boolean;
}
export interface ComparisonItem {
  cafeId: Id;
  cafeName: string;
  distance?: number;
  rating?: number | null;
  price: number;
  size: string;
  temperature: string;
  source?: string;
  checkedAt?: string;
}
export interface Comparison {
  menuName: string;
  average: number | null;
  min: number | null;
  max: number | null;
  items: ComparisonItem[];
}
// 리뷰로 확인하는 매장 특징(서버 reviewFeatures.ts와 같은 코드).
export type RecommendationFeature = 'OUTLET' | 'QUIET' | 'WORK' | 'WIFI' | 'SPACIOUS' | 'PARKING';
export interface RecommendationRequest {
  budget: number | null;
  knownCaffeineOnly?: boolean;
  purposes: string[];
  tastes: string[];
  // 자연어로 확인한 매장 특징. 없으면 키를 두지 않는다.
  features?: RecommendationFeature[];
  travelMinutes: number;
  travelMode: 'walk' | 'drive';
  query: string;
  latitude?: number;
  longitude?: number;
}
export interface RecommendationItem {
  cafe: Cafe;
  score: number;
  reasons: string[];
  matchedMenu?: Menu;
}
export interface RecommendationResult {
  items: RecommendationItem[];
  mode: 'ai' | 'rules';
}
export interface ReceiptItem {
  menuName: string;
  quantity: number | null;
  unitPrice: number | null;
  lineTotal?: number;
  caffeineMg: number | null;
  matchedMenuId?: Id;
  standardMenuName?: string;
  matchedCaffeineMg?: number;
}
export interface ReceiptStoreCandidate {
  cafeId: Id;
  name: string;
  address: string;
}
export interface ReceiptDraft {
  scanned?: true;
  sample?: true;
  id?: Id;
  verificationNote?: string;
  imageUri?: string;
  storeName: string;
  matchedCafeId?: Id;
  storeMatch?: 'address' | 'conflict' | 'ambiguous';
  // 서버가 영수증 이름·주소·브랜드로 찾은 등록 매장. 사용자가 방문 매장을 확인할 때 먼저 보여 줘요.
  storeCandidates?: ReceiptStoreCandidate[];
  // 서버가 storeCandidates에 붙인 서명. 구매 저장 때 그대로 돌려보내야 후보 매장을 인증 매장으로 연결해요.
  storeCandidatesProof?: string;
  purchasedAt: string;
  total: number | null;
  items: ReceiptItem[];
  verified: boolean;
}
export interface PurchaseInput {
  cafeId?: Id;
  cafeName: string;
  menuName: string;
  quantity: number;
  unitPrice: number;
  purchasedAt: string;
  caffeineMg: number | null;
  receiptId?: Id;
  source: 'manual' | 'ocr' | 'order';
}
export interface Purchase extends PurchaseInput {
  id: Id;
  total: number;
  verified: boolean;
}
export interface Coupon {
  id: Id;
  title: string;
  cafeId?: Id;
  cafeName?: string;
  type: 'FIXED' | 'PERCENT' | 'FREE_ITEM';
  value: number;
  minSpend: number;
  expiresAt: string;
  status: 'ACTIVE' | 'USED' | 'EXPIRED';
  code?: string;
  usedAt?: string;
  // 결제 대기 중인 주문에 묶여 있으면 true예요.
  reserved?: boolean;
}
export interface AppUser {
  id: Id;
  nickname: string;
  profileImageUrl: string | null;
  role: 'USER' | 'OWNER' | 'ADMIN';
}
export interface AuthSession {
  accessToken: string;
  refreshToken: string;
  user: AppUser;
}
export interface ReviewComment {
  id: Id;
  authorNickname: string;
  text: string;
  createdAt: string;
}
export interface Review {
  mine?: boolean;
  imageUrls?: string[];
  id: Id;
  cafeId: Id;
  cafeName: string;
  authorNickname: string;
  rating: number;
  text: string;
  category: string;
  createdAt: string;
  likes: number;
  liked: boolean;
  commentCount: number;
  verified: boolean;
  comments?: ReviewComment[];
}
export interface MeetupMember {
  id: Id;
  nickname: string;
}
export interface Meetup {
  latitude?: number;
  longitude?: number;
  distanceMeters?: number;
  id: Id;
  title: string;
  description: string;
  cafeId?: Id;
  placeName: string;
  address?: string;
  startsAt: string;
  capacity: number;
  memberCount: number;
  joined: boolean;
  category: string;
  hostNickname: string;
  members?: MeetupMember[];
}
export interface MeetupMessage {
  id: Id;
  authorNickname: string;
  text: string;
  createdAt: string;
}
export interface Deal {
  revision?: number;
  id: Id;
  cafeId: Id;
  cafeName: string;
  menuId: Id;
  menuName: string;
  originalPrice: number;
  price: number;
  stock: number;
  startsAt: string;
  endsAt: string;
  active: boolean;
  size?: string;
  temperature?: string;
}
export type DealInput = Omit<
  Deal,
  'id' | 'cafeName' | 'menuName' | 'originalPrice'
>;
export type OrderStatus =
  | 'PENDING_PAYMENT'
  | 'PAID'
  | 'ACCEPTED'
  | 'READY'
  | 'PICKED_UP'
  | 'CANCELLED'
  | 'FAILED';
export interface OrderQuote {
  paymentAvailable?: boolean;
  dealId: Id | null;
  quantity: number;
  unitPrice: number;
  subtotal: number;
  discount: number;
  total: number;
  couponId?: Id;
  originalSubtotal?: number;
  dealDiscount?: number;
  couponDiscount?: number;
}
export interface Order extends OrderQuote {
  cancellationSource?: 'OWNER';
  cancellationPending?: boolean;
  id: Id;
  cafeId: Id;
  cafeName: string;
  menuId?: Id;
  menuName: string;
  size?: string;
  temperature?: string;
  status: OrderStatus;
  pickupCode?: string;
  createdAt: string;
  paidAt?: string;
  paymentUrl?: string;
  pickupMinutes?: 10 | 20 | 30;
  requestNote?: string;
}
export interface PriceConfirmationRequest {
  size?: string;
  temperature?: string;
  id: Id;
  cafeId: Id;
  menuId: Id;
  menuName: string;
  currentPrice: number;
  reportedPrice: number;
  note: string;
  status: 'OPEN' | 'RESOLVED' | 'REJECTED';
  createdAt: string;
  resolvedAt?: string;
}
export interface OwnerDashboard {
  priceRequestCount?: number;
  period?: { from: string; to: string; timeZone: string };
  selectedCafeId?: Id;
  detailViews?: number;
  directions?: number;
  verifiedReceipts?: number;
  detailViewsChange?: number | null;
  directionsChange?: number | null;
  verifiedReceiptsChange?: number | null;
  weeklyViews?: { date: string; count: number }[];
  priceRequests?: PriceConfirmationRequest[];
  cafes: Cafe[];
  todaySales: number;
  todayOrders: number;
  waitingOrders: number;
  reviewCount: number;
  menus: Menu[];
  deals: Deal[];
}
export interface Event {
  id: Id;
  title: string;
  description: string;
  cafeId?: Id;
  dealId?: Id;
  endsAt?: string;
  imageUrl?: string;
}
