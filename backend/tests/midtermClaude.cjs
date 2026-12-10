const {test}=require('node:test');const assert=require('node:assert/strict');
process.env.NODE_ENV='test';process.env.EXTRACTION_MODE='mock';process.env.ANTHROPIC_API_KEY='test-only-key';
const {llm}=require('../dist/common/llm');
const {AppError}=require('../dist/common/AppError');
const {env}=require('../dist/config/env');
const {createMidtermClaudeExtractor}=require('../dist/modules/recommendations/midtermClaude');
const {prepareMidterm}=require('../dist/modules/recommendations/midtermFlow');
const {recommendMidterm}=require('../dist/modules/recommendations/midterm');
const message='4천 원 이하 아이스 아메리카노 추천해줘.';
const extracted={conditions:{menu_code:'AMERICANO',temperature:'ICE',size:null,max_price_krw:4000},evidence:{menu_code:'아메리카노',temperature:'아이스',max_price_krw:'4천 원 이하'},unresolved:[]};
const original=llm.extract;
test('Claude request and validated response produce DB-free recommendations in one attempt',async()=>{
 let calls=0;
 llm.extract=async request=>{
  calls++;assert.equal(request.user,message);assert.equal(request.schema.additionalProperties,false);
  assert.equal(request.retries,undefined);assert.equal(request.tools,undefined);
  // 구조화 출력은 모든 근거 필드를 채우므로 값이 없는 필드는 null이다
  return {...extracted,evidence:{...extracted.evidence,size:null}};
 };
 try {
  const p=await prepareMidterm(message,createMidtermClaudeExtractor(),'claude');assert.equal(p.status,'AWAITING_CONFIRMATION');assert.equal(p.llm_calls,1);
  assert.deepEqual(p.proposal.evidence,extracted.evidence);
  assert.deepEqual((await recommendMidterm(p.suggested_constraints)).recommendations.map(o=>o.offer_id),['demo-1','demo-3']);assert.equal(calls,1);
 } finally {llm.extract=original;}
});
test('provider failures, blocked or malformed outputs fail without retry or leaking secrets',async()=>{
 const cases=[()=>{throw new AppError(429,'limit')},()=>{throw new AppError(502,'x')},()=>{throw new AppError(504,'x')},()=>{throw Error('secret')},
  ()=>({...extracted,evidence:{menu_code:'invented'}}),()=>null,()=>'{'];
 try {
  for(let i=0;i<cases.length;i++){
   let calls=0;llm.extract=async()=>{calls++;return cases[i]()};
   await assert.rejects(prepareMidterm(message,createMidtermClaudeExtractor(),'claude'),e=>e.status===(i===0?429:502) && !e.message.includes('secret'));assert.equal(calls,1);
  }
 } finally {llm.extract=original;}
 const key=env.anthropic.apiKey;env.anthropic.apiKey='';
 try { assert.throws(()=>createMidtermClaudeExtractor(),e=>e.status===503); } finally {env.anthropic.apiKey=key;}
});
