import {toProductConditions,fromProductConditions} from '../src/screens/recommend/recommendContract';
import type {RecommendationRequest} from '../src/app/domain';

const request: RecommendationRequest = {
  budget: 5000, purposes: [], tastes: [], travelMinutes: 10, travelMode: 'walk', query: '',
};

test('supported chips map to the DB request without a natural-language field', () => {
  expect(toProductConditions({...request, purposes:['드라이브스루'], tastes:['디카페인','우유 들어간'],
    latitude:37.62,longitude:126.83})).toEqual({maxPrice:5000,purpose:'DRIVE_THRU',
    tastes:['DECAF','MILK'],lat:37.62,lng:126.83,travelMode:'walk',travelMinutes:10});
});

test('이동 시간은 위치가 있는 상품 검색 요청에만 포함한다', () => {
  expect(toProductConditions({...request, travelMinutes:5, latitude:37.62, longitude:126.83})).toEqual({
    maxPrice:5000,purpose:null,tastes:[],lat:37.62,lng:126.83,travelMode:'walk',travelMinutes:5,
  });
  expect(toProductConditions(request)).toEqual({maxPrice:5000,purpose:null,tastes:[]});
});

test('review-derived preferences are rejected rather than silently dropped', () => {
  expect(() => toProductConditions({...request,purposes:['공부·작업']})).toThrow('아직 검색');
  expect(() => toProductConditions({...request,tastes:['산미 적은']})).toThrow('아직 검색');
});

test('natural-language result labels use confirmed conditions rather than old chips', () => {
  const confirmed=fromProductConditions({maxPrice:3000,purpose:null,tastes:['DECAF'],
    lat:37.62,lng:126.83,travelMode:'walk',travelMinutes:5},'3천원 디카페인');
  expect(confirmed.budget).toBe(3000);
  expect(confirmed.tastes).toEqual(['디카페인']);
  expect(confirmed.purposes).toEqual([]);
  expect(confirmed.travelMode).toBe('walk');
  expect(confirmed.travelMinutes).toBe(5);
});

test.each([1.5, -1, 61, NaN, Infinity])('잘못된 이동 시간 %s는 서버 전송 전 거절한다', travelMinutes => {
  expect(() => toProductConditions({ ...request, travelMinutes, latitude: 37.5, longitude: 127 })).toThrow('이동 시간');
});

test.each([-1, 1.5, Number.MAX_SAFE_INTEGER + 1])('서버가 거절할 예산 %s원을 전송하지 않는다', budget => {
  expect(() => toProductConditions({ ...request, budget })).toThrow('추천 조건');
});

test.each([[91, 127], [37, -181], [NaN, 127], [37, Infinity]])(
  '위치 (%s, %s)가 유효하지 않으면 검색에서 이동 조건도 뺀다', (latitude, longitude) => {
    expect(toProductConditions({ ...request, latitude, longitude })).toEqual({
      maxPrice: 5000, purpose: null, tastes: [],
    });
  },
);

test('매장 특징은 검색 조건과 화면 요청 사이를 오가도 유지되고, 없으면 키를 두지 않는다', () => {
  const conditions = toProductConditions({...request, features:['OUTLET','QUIET']});
  expect(conditions).toEqual({maxPrice:5000,purpose:null,tastes:[],features:['OUTLET','QUIET']});
  const back = fromProductConditions(conditions, '콘센트 있고 조용한 곳');
  expect(back.features).toEqual(['OUTLET','QUIET']);
  expect(toProductConditions({...back, query:''})).toEqual(conditions);
  expect(toProductConditions({...request, features:[]})).not.toHaveProperty('features');
  expect(fromProductConditions({maxPrice:null,purpose:null,tastes:[]}, '')).not.toHaveProperty('features');
});

test('특징이 중복되거나 모르는 값이면 서버에 보내기 전에 거절한다', () => {
  expect(() => toProductConditions({...request, features:['OUTLET','OUTLET']})).toThrow('추천 조건');
  expect(() => toProductConditions({...request, features:['VIEW' as never]})).toThrow('추천 조건');
});

test('결과 화면의 조건 배지에 매장 특징이 보인다', () => {
  const {requestLabels} = require('../src/screens/recommend/recommendModel');
  expect(requestLabels({...request, features:['OUTLET','QUIET']})).toEqual(['5천 원 이하','콘센트','조용한']);
});
