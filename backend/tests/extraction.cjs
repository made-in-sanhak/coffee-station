const {test}=require('node:test');
const assert=require('node:assert/strict');
process.env.NODE_ENV='test'; process.env.EXTRACTION_MODE='mock';
const {conditions,validateProposal}=require('../dist/modules/recommendations/contracts');
const {extract}=require('../dist/modules/recommendations/extraction');
const {env}=require('../dist/config/env');
const proposal=()=>({max_price_krw:null,category:null,sort_by:null,evidence:{},unresolved:[]});
test('strict condition types and boundaries',()=>{
 for(const category of [['COFFEE'],{},true,1]) assert.throws(()=>conditions({category}),e=>e.status===422);
 for(const price of [-1,0.5,Number.MAX_SAFE_INTEGER+1]) assert.throws(()=>conditions({max_price_krw:price}));
 assert.equal(conditions({max_price_krw:0}).max_price_krw,0);
 for(const limit of [0,101]) assert.throws(()=>conditions({limit}));
 for(const limit of [1,100]) assert.equal(conditions({limit}).limit,limit);
 assert.throws(()=>conditions({unknown:1}));
 assert.equal(conditions({category:'COFFEE'}).category,'COFFEE');
 assert.equal(conditions({category:null}).category,null);
});
test('provider validation is 502 and does not mutate input',()=>{
 assert.throws(()=>validateProposal({...proposal(),max_price_krw:-1},''),e=>e.status===502);
 const p={...proposal(),sort_by:'distance',evidence:{sort_by:'가까운'}};
 const result=validateProposal(p,'가까운'); assert.equal(p.unresolved.length,0); assert.equal(result.unresolved.length,1);
});
test('injected Claude success and errors without network',async()=>{
 const {llm}=require('../dist/common/llm');
 const {AppError}=require('../dist/common/AppError');
 const old=env.extractionMode, original=llm.extract; env.extractionMode='claude';
 const respond=value=>{llm.extract=async()=>value;};
 try {
  respond(proposal()); assert.deepEqual(await extract(''),proposal());
  // 구조화 출력의 빈 근거(null)는 서버가 지운다
  respond({...proposal(),evidence:{max_price_krw:null,category:null,sort_by:null}}); assert.deepEqual(await extract(''),proposal());
  for(const value of ['{',{...proposal(),category:['COFFEE']},{...proposal(),category:'COFFEE',evidence:{category:'커피'}},null]) {
   respond(value); await assert.rejects(extract(''),e=>e.status===502);
  }
  for(const status of [429,502,503,504]) {
   llm.extract=async()=>{throw new AppError(status,'provider');};
   await assert.rejects(extract(''),e=>e.status===(status===429?429:502));
  }
  llm.extract=async()=>{throw new Error('secret');};
  await assert.rejects(extract(''),e=>e.status===502&&!e.message.includes('secret'));
 } finally {env.extractionMode=old;llm.extract=original;}
});
