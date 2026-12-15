process.env.NODE_ENV = 'test';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { judgeReview, extractFeatures } = require('../dist/modules/recommendations/reviewFeatures');

const judge = (text) => judgeReview(text).features;

test('긍정 표현은 띄어쓰기·활용형과 관계없이 잡는다', () => {
  assert.deepEqual(judge('콘센트 있어서 작업하기 좋은 곳'), { OUTLET: 1, WORK: 1 });
  assert.deepEqual(judge('콘센트있어서 작업하기좋아요'), { OUTLET: 1, WORK: 1 });
  for (const text of ['조용하고 좋아요', '조용해요', '조용한 편', '한적하고 차분해요']) assert.deepEqual(judge(text), { QUIET: 1 }, text);
  assert.deepEqual(judge('충전할 수 있어요'), { OUTLET: 1 });
  assert.deepEqual(judge('WiFi 빠르고 넓어요'), { WIFI: 1, SPACIOUS: 1 });
  assert.deepEqual(judge('주차 가능해요'), { PARKING: 1 });
  assert.deepEqual(judge('자리가 많아서 쾌적해요'), { SPACIOUS: 1 });
});

test('부정 표현은 부정으로 판정한다', () => {
  assert.deepEqual(judge('콘센트가 없어요'), { OUTLET: -1 });
  assert.deepEqual(judge('콘센트가 부족해요'), { OUTLET: -1 });
  for (const text of ['조용하지 않아요', '안 조용해요', '시끄러워요']) assert.deepEqual(judge(text), { QUIET: -1 }, text);
  assert.deepEqual(judge('작업하기 불편해요'), { WORK: -1 });
  assert.deepEqual(judge('작업하기 어려워요'), { WORK: -1 });
  assert.deepEqual(judge('와이파이가 느려요'), { WIFI: -1 });
  assert.deepEqual(judge('와이파이가 없어요'), { WIFI: -1 });
  assert.deepEqual(judge('좁고 자리가 없어요'), { SPACIOUS: -1 });
  assert.deepEqual(judge('주차가 안 돼요'), { PARKING: -1 });
  assert.deepEqual(judge('주차 어려워요'), { PARKING: -1 });
  // 부정 표현을 다시 부정하면 긍정이다.
  assert.deepEqual(judge('시끄럽지 않아요'), { QUIET: 1 });
});

test('한 리뷰에 긍정과 부정이 섞이면 절마다 따로 판정한다', () => {
  assert.deepEqual(judge('조용한데 콘센트는 없어요'), { QUIET: 1, OUTLET: -1 });
  assert.deepEqual(judge('콘센트는 많지만 시끄러워요'), { OUTLET: 1, QUIET: -1 });
  assert.deepEqual(judge('와이파이 빠르고, 주차는 안 돼요.'), { WIFI: 1, PARKING: -1 });
  // 같은 특징의 긍정·부정이 같은 수면 판정하지 않는다.
  assert.deepEqual(judge('평일엔 조용해요. 주말엔 시끄러워요.'), {});
});

test('특징별로 긍정 문장을 원문 그대로 돌려준다', () => {
  const result = judgeReview('커피가 맛있어요. 콘센트 있어서 작업하기 좋은 곳! 다만 좁아요.');
  assert.equal(result.sentences.OUTLET, '콘센트 있어서 작업하기 좋은 곳!');
  assert.equal(result.sentences.WORK, '콘센트 있어서 작업하기 좋은 곳!');
  assert.equal(result.sentences.SPACIOUS, undefined);
});

test('사용자 요청에서 원하는 특징과 그 표현을 모두 덮는 원문 구간을 찾는다', () => {
  assert.deepEqual(extractFeatures('콘센트 있고 조용한 곳 있으면 추천해줘'), { features: ['OUTLET', 'QUIET'], evidence: '콘센트 있고 조용' });
  assert.deepEqual(extractFeatures('노트북 하기 좋은 카페').features, ['WORK']);
  assert.deepEqual(extractFeatures('충전할 수 있는 곳').features, ['OUTLET']);
  assert.deepEqual(extractFeatures('시끄럽지 않은 곳').features, ['QUIET']);
  assert.deepEqual(extractFeatures('산미 적은 커피'), { features: [], evidence: null });
  assert.deepEqual(extractFeatures('5천 원 이하 디카페인 메뉴를 찾아줘'), { features: [], evidence: null });
});

test('특징을 언급만 해도 긍정이 되지 않고, 금지·고장은 부정으로 판정한다', () => {
  assert.deepEqual(judge('주차 금지입니다.'), { PARKING: -1 });
  assert.deepEqual(judge('콘센트가 고장 났어요.'), { OUTLET: -1 });
  assert.deepEqual(judge('노트북 사용을 금지하는 매장이에요.'), { WORK: -1 });
  // '조용해서'가 꾸미는 것은 매장이고, 뒤의 '없어요'는 사람을 말한다.
  assert.deepEqual(judge('조용해서 사람도 없어요.'), { QUIET: 1 });
});

test('긍정인지 부정인지 알 수 없는 언급은 집계하지 않는다', () => {
  for (const text of ['주차장 옆이에요.', '콘센트 위치를 물어봤어요.', '주차는 건물 뒤편이에요', '노트북 든 손님이 들어왔어요'])
    assert.deepEqual(judge(text), {}, text);
  assert.deepEqual(judgeReview('주차장 옆이에요.').sentences, {});
});

test('나열된 특징이 서술어를 공유하면 모두 같은 판정을 받고, 서술어가 따로면 따로 판정한다', () => {
  assert.deepEqual(judge('콘센트랑 와이파이가 있어서 편해요.'), { OUTLET: 1, WIFI: 1 });
  assert.deepEqual(judge('콘센트랑 와이파이가 없어요.'), { OUTLET: -1, WIFI: -1 });
  assert.deepEqual(judge('콘센트도 와이파이도 있어요'), { OUTLET: 1, WIFI: 1 });
  assert.equal(judgeReview('콘센트랑 와이파이가 있어서 편해요.').sentences.OUTLET, '콘센트랑 와이파이가 있어서 편해요.');
  assert.deepEqual(judge('콘센트 있고 와이파이는 없어요'), { OUTLET: 1, WIFI: -1 });
  assert.deepEqual(judge('콘센트는 많지만 와이파이는 없어요'), { OUTLET: 1, WIFI: -1 });
});

test('요청의 특징 근거는 긍정·부정을 정한 서술어까지 포함한다', () => {
  assert.deepEqual(extractFeatures('시끄럽지 않은 곳 추천해줘'), { features: ['QUIET'], evidence: '시끄럽지 않' });
  assert.deepEqual(extractFeatures('노트북 하기 좋은 카페'), { features: ['WORK'], evidence: '노트북 하기 좋' });
  assert.deepEqual(extractFeatures('콘센트랑 와이파이 있는 곳'), { features: ['OUTLET', 'WIFI'], evidence: '콘센트랑 와이파이 있' });
  // 원하지 않는다고 말한 특징은 뽑지 않는다.
  assert.deepEqual(extractFeatures('콘센트는 필요 없고 조용한 곳 추천해줘'), { features: ['QUIET'], evidence: '조용' });
});

test('쉼표·가운데점으로 나열한 특징도 서술어를 함께 쓰고, 다른 절의 쉼표는 그대로 나눈다', () => {
  assert.deepEqual(judge('콘센트, 와이파이가 있어요.'), { OUTLET: 1, WIFI: 1 });
  assert.deepEqual(judge('콘센트·와이파이가 있어요.'), { OUTLET: 1, WIFI: 1 });
  assert.deepEqual(judge('콘센트, 와이파이가 없어요.'), { OUTLET: -1, WIFI: -1 });
  assert.deepEqual(judge('콘센트·와이파이가 없어요.'), { OUTLET: -1, WIFI: -1 });
  assert.deepEqual(judge('와이파이 빠르고, 주차는 안 돼요.'), { WIFI: 1, PARKING: -1 });
  assert.deepEqual(judge('콘센트 있어요, 와이파이는 없어요.'), { OUTLET: 1, WIFI: -1 });
});

test('주차장을 꾸미는 넓이 표현은 매장 넓이가 아니라 주차로 판정한다', () => {
  assert.deepEqual(judge('주차장이 넓어요'), { PARKING: 1 });
  assert.deepEqual(judge('주차 자리가 많아요'), { PARKING: 1 });
  assert.deepEqual(judge('주차장이 좁아요'), { PARKING: -1 });
  assert.deepEqual(judge('매장은 좁지만 주차장이 넓어요'), { SPACIOUS: -1, PARKING: 1 });
  assert.deepEqual(judge('주차장도 꽤 넓고 매장도 넓어요'), { PARKING: 1, SPACIOUS: 1 });
  assert.deepEqual(judge('매장이 넓고 주차도 가능해요'), { SPACIOUS: 1, PARKING: 1 });
  assert.deepEqual(extractFeatures('주차장 넓은 곳').features, ['PARKING']);
});
