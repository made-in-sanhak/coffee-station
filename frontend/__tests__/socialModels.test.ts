import {
  makeReviewInput,
  makeMeetupInput,
  meetupEnd,
} from '../src/screens/community/socialModel';
import { communityAvatarColor } from '../src/screens/community/SocialParts';
import { tokens } from '../src/app/ui';
import {
  recommendationHeading,
  makeRecommendationRequest,
} from '../src/screens/recommend/recommendModel';

test('review submission requires a selected cafe, whole-star rating and actual text', () => {
  expect(() => makeReviewInput('', 5, '맛있어요', '리뷰')).toThrow('카페');
  expect(() => makeReviewInput('cafe-17', 0, '맛있어요', '리뷰')).toThrow(
    '별점',
  );
  expect(() => makeReviewInput('cafe-17', 4.5, '맛있어요', '리뷰')).toThrow(
    '별점',
  );
  expect(() => makeReviewInput('cafe-17', 4, '   ', '리뷰')).toThrow('내용');
  expect(
    makeReviewInput('cafe-17', 4, '  조용하고 고소해요.  ', '리뷰'),
  ).toEqual({
    cafeId: 'cafe-17',
    rating: 4,
    text: '조용하고 고소해요.',
    category: '리뷰',
  });
});

const draft = {
  title: '같이 공부해요',
  description: '각자 공부할 분을 구합니다.',
  placeName: '동네 카페',
  address: '수원시',
  date: '2026-11-05',
  time: '14:30',
  capacity: '4',
  category: '카공',
};
const now = new Date(2026, 10, 4, 12).getTime();

test('meetup creation rejects invalid dates, past meetings and fractional capacity', () => {
  expect(() => makeMeetupInput({ ...draft, date: '2027-02-30' }, now)).toThrow(
    '날짜',
  );
  expect(() => makeMeetupInput({ ...draft, date: '2026-11-03' }, now)).toThrow(
    '이후',
  );
  expect(() => makeMeetupInput({ ...draft, capacity: '2.5' }, now)).toThrow(
    '인원',
  );
  expect(() => makeMeetupInput({ ...draft, capacity: '1' }, now)).toThrow(
    '인원',
  );
  expect(() => makeMeetupInput({ ...draft, placeName: ' ' }, now)).toThrow(
    '장소',
  );
  expect(makeMeetupInput(draft, now)).toEqual({
    title: draft.title,
    description: draft.description,
    placeName: draft.placeName,
    address: draft.address,
    startsAt: new Date(2026, 10, 5, 14, 30).toISOString(),
    capacity: 4,
    category: '카공',
  });
});

test('meetup end time is shown only for a later, valid end given by the response', () => {
  const start = '2026-11-06T05:00:00Z';
  expect(meetupEnd(start)).toBeNull();
  expect(meetupEnd(start, 'invalid')).toBeNull();
  expect(meetupEnd(start, '2026-11-06T04:00:00Z')).toBeNull();
  expect(meetupEnd(start, '2026-11-06T08:00:00Z')).toEqual({
    time: '17:00',
    duration: '3시간',
  });
  expect(meetupEnd(start, '2026-11-06T06:30:00Z')).toEqual({
    time: '15:30',
    duration: '1시간 30분',
  });
});

test('a community member keeps the same avatar color on every screen', () => {
  const [brown, olive, blue, purple] = tokens.v2.communityAvatars;
  expect(communityAvatarColor('라떼러버')).toBe(brown);
  expect(communityAvatarColor(' 라떼러버 ')).toBe(brown);
  expect(communityAvatarColor('카공족')).toBe(olive);
  expect(communityAvatarColor('브런치러버')).toBe(blue);
  expect(communityAvatarColor('커피투어')).toBe(purple);
});

test('the requested recommendation constraints are submitted without an invented result', () => {
  expect(
    makeRecommendationRequest({
      budget: 5000,
      purposes: ['공부·작업'],
      tastes: ['산미 적은'],
      travelMinutes: 10,
      travelMode: 'walk',
      query: '  조용한 곳  ',
    }),
  ).toEqual({
    budget: 5000,
    purposes: ['공부·작업'],
    tastes: ['산미 적은'],
    travelMinutes: 10,
    travelMode: 'walk',
    query: '조용한 곳',
  });
  expect(recommendationHeading('rules')).toBe('조건 기반 추천 결과');
  expect(recommendationHeading('ai')).toBe('AI 추천 결과');
});
