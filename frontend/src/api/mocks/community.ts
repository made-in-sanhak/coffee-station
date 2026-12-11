import type { Cafe, Review } from '../../app/domain';
import type { MeetupView } from '../../screens/community/socialModel';

export const mockCommunityNews = {
  title: '이번 주 신메뉴 소식 3건',
  description: '메가MGC커피 · 컴포즈커피 · 이디야커피',
};

export const mockPhotoReviewId = 'mock-review-on';
export const mockAuthenticatedReviewId = 'mock-review-mega';
export const mockReviewPhotos = [
  ['#D9C8B0', '#BFA684'],
  ['#C9B49A', '#8F7356'],
] as const;

const previewMoment = Date.now();
const minutesFromPreview = (minutes: number) =>
  new Date(previewMoment + minutes * 60000).toISOString();
// 모임 시각은 시안(14:00, 11:30)처럼 30분 단위로 내려 맞춘다. 내려도 미리보기 시각보다 뒤다.
const halfHour = 30 * 60000;
const slotFromPreview = (minutes: number) =>
  new Date(
    Math.floor((previewMoment + minutes * 60000) / halfHour) * halfHour,
  ).toISOString();
const studyStart = slotFromPreview(120);

const ondo: Cafe = {
  id: 'mock-map-ondo',
  name: '카페 온도 OO점',
  address: '경기도 고양시 덕양구 화전동',
  latitude: 37.6127,
  longitude: 126.834,
  verified: false,
};

const reviews: Review[] = [
  {
    id: mockPhotoReviewId,
    cafeId: ondo.id,
    cafeName: ondo.name,
    authorNickname: '라떼러버',
    rating: 5,
    text: '창가 자리 콘센트 넉넉해요. 산미 적은 원두라 라떼가 고소하고, 평일 오후엔 꽤 조용했어요.',
    category: '리뷰',
    createdAt: minutesFromPreview(-12),
    likes: 24,
    liked: false,
    commentCount: 5,
    verified: false,
    comments: [],
  },
  {
    id: mockAuthenticatedReviewId,
    cafeId: 'mock-map-mega',
    cafeName: '메가MGC커피 OO역점',
    authorNickname: '카공족',
    rating: 4,
    text: '아아 L 2,000원 그대로예요! 오늘 아침 영수증으로 확인했어요.',
    category: '리뷰',
    createdAt: minutesFromPreview(-60),
    likes: 11,
    liked: false,
    commentCount: 2,
    verified: false,
    comments: [],
  },
];

const members = [
  { id: 'mock-meetup-cagong', nickname: '카공족' },
  { id: 'mock-meetup-latte', nickname: '라떼러버' },
  { id: 'mock-meetup-brunch', nickname: '브런치러버' },
  { id: 'mock-meetup-tour', nickname: '커피투어' },
];
// 작성 시각·끝나는 시각·모임장 안내는 아직 서버 응답에 없어 모의 데이터에만 둔다(socialModel의 MeetupView).
const meetups: MeetupView[] = [
  {
    id: 'mock-meetup-study',
    title: '오늘 오후 카공하실 분 ☕ 조용히 각자 공부해요',
    description:
      '기말 대비 공부하실 분 같이 해요! 대화는 거의 없이 각자 집중하고, 5시쯤 원하시면 근처에서 저녁 같이 먹어요.',
    cafeId: ondo.id,
    placeName: ondo.name,
    address: '2층 창가 콘센트 자리',
    startsAt: studyStart,
    endsAt: new Date(Date.parse(studyStart) + 3 * 3600000).toISOString(),
    note: '중간에 와도 괜찮아요',
    createdAt: minutesFromPreview(-10),
    capacity: 4,
    memberCount: 2,
    joined: false,
    category: '카공',
    hostNickname: members[0].nickname,
    distanceMeters: 350,
    members: members.slice(0, 2),
  },
  {
    id: 'mock-meetup-brunch-demo',
    title: '같이 브런치 먹을 사람! 에그 베네딕트 맛집 가요',
    description: '브런치 메뉴를 함께 골라 봐요.',
    placeName: '브런치랩 OO점',
    startsAt: slotFromPreview(1500),
    createdAt: minutesFromPreview(-45),
    capacity: 4,
    memberCount: 3,
    joined: false,
    category: '브런치',
    hostNickname: members[1].nickname,
    distanceMeters: 800,
    members: [members[1], members[0], members[2]],
  },
  {
    id: 'mock-meetup-tour-demo',
    title: '동네 로스터리 3곳 같이 돌아요',
    description: '브루랩에서 만나 커피를 맛보러 가요.',
    placeName: '브루랩 OO점',
    startsAt: slotFromPreview(3000),
    createdAt: minutesFromPreview(-180),
    capacity: 6,
    memberCount: 5,
    joined: false,
    category: '커피 투어',
    hostNickname: members[3].nickname,
    members: [members[3], members[1], members[0]],
  },
];

export function mockCommunityResponse(
  method: string,
  path: string,
): { data: unknown } | undefined {
  if (method !== 'GET') return undefined;
  const [route, search] = path.split('?');
  const query = new URLSearchParams(search);
  const category = query.get('category');
  const cafeId = query.get('cafeId');

  if (route === `/api/cafes/${ondo.id}`) return { data: ondo };
  if (route === `/api/cafes/${ondo.id}/menus`) return { data: [] };

  if (route === '/api/reviews') {
    return {
      data: reviews.filter(
        review =>
          (!category || review.category === category) &&
          (!cafeId || review.cafeId === cafeId),
      ),
    };
  }
  if (route === '/api/meetups') {
    const place = query.get('query')?.trim() ?? '';
    return {
      data: meetups.filter(
        meetup =>
          (!category || meetup.category === category) &&
          (!place ||
            meetup.placeName.includes(place) ||
            meetup.address?.includes(place)) &&
          (!query.has('radius') || Boolean(meetup.distanceMeters)),
      ),
    };
  }
  const review = reviews.find(item => route === `/api/reviews/${item.id}`);
  if (review) return { data: review };
  const meetup = meetups.find(item => route === `/api/meetups/${item.id}`);
  return meetup ? { data: meetup } : undefined;
}
