const {test}=require('node:test');
const assert=require('node:assert/strict');
process.env.NODE_ENV='test';
process.env.EXTRACTION_MODE='claude';
process.env.ANTHROPIC_API_KEY='test-key';
const {aiPolicy}=require('../dist/config/aiPolicy');
const {AppError}=require('../dist/common/AppError');
const {llm}=require('../dist/common/llm');
const {coachCall}=require('../dist/modules/caffeineCoach/language');
const {explainProducts}=require('../dist/modules/recommendations/productReasons');
const {claudeProductExtractor,prepareProductChat}=require('../dist/modules/recommendations/productChat');

const base={mode:'rules',notice:'시연 가격',items:[{
  cafe:{id:'11',distance:100},matchedMenu:{id:'101',price:3000},
  reasons:['DB 시연 가격 3000원'],score:0,
}]};
// 공용 클라이언트는 시간 초과를 504 AppError로 알립니다(실제 대기·외부 요청 없음).
const timeout=()=>{throw new AppError(504,'AI 응답 시간이 초과되었어요.');};

test('DB and AI timeout budget leaves room within the app request limit',()=>{
  // 추천: 시도 1번(재시도 없음)
  assert.ok(3000 + 5000 + aiPolicy.providerTimeoutMs < 20000);
  // 카페인 코치: 의도 추출과 문장 다듬기, 각각 재시도 1회
  assert.ok(2 * coachCall.timeoutMs * (coachCall.retries + 1) + 3000 < 20000);
});

test('reason timeout returns unchanged DB results',async()=>{
  const original=llm.extract;llm.extract=async()=>timeout();
  try { assert.deepEqual(await explainProducts(base),base); } finally {llm.extract=original;}
});

test('extraction timeout reports a retryable error without retrying',async()=>{
  const original=llm.extract;let calls=0;
  llm.extract=async request=>{calls++;assert.equal(request.retries,undefined);return timeout();};
  try {
    await assert.rejects(prepareProductChat('1','디카페인',claudeProductExtractor()),
      error=>error.status===504 && error.message.includes('조건 칩'));
    assert.equal(calls,1);
  } finally {llm.extract=original;}
});
