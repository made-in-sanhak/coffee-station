const {test}=require('node:test');
const assert=require('node:assert/strict');
const {spawnSync}=require('node:child_process');
process.env.NODE_ENV='test';process.env.EXTRACTION_MODE='mock';process.env.PORT='8080';process.env.DB_PORT='3306';
const {prepare}=require('../dist/modules/recommendations/service');
const {aiPolicy}=require('../dist/config/aiPolicy');
test('advertised TTL matches signed expiry and existing defaults',async()=>{
 const before=Date.now();const p=await prepare('4천 원 이하 커피를 저렴한 순으로 추천해줘.');const after=Date.now();
 const data=JSON.parse(Buffer.from(p.proposal_id.split('.')[0],'base64url'));
 assert.equal(p.expires_in_seconds,600);
 assert.ok(data.expires>=before+p.expires_in_seconds*1000 && data.expires<=after+p.expires_in_seconds*1000);
 assert.deepEqual({...aiPolicy},{proposalTtlSeconds:600,providerTimeoutMs:10000,localRateWindowMs:60000,localRateRequests:10,localRateKeys:1000});
});
const loadEnv=change=>spawnSync(process.execPath,['-e',"console.log(require('./dist/config/env').env.extractionMode)"],{cwd:require('node:path').resolve(__dirname,'..'),encoding:'utf8',timeout:5000,env:{SystemRoot:process.env.SystemRoot,NODE_ENV:'test',...change}});
test('invalid configuration fails during module startup',()=>{
 for(const change of [{EXTRACTION_MODE:'invalid'},{PORT:'0'},{EXTRACTION_MODE:'claude'}]){
  const r=loadEnv(change);
  assert.notEqual(r.status,0);assert.match(r.stderr,/Invalid setting|Claude mode requires/);
 }
});
test('legacy EXTRACTION_MODE=gemini keeps the server running and warns',()=>{
 let r=loadEnv({EXTRACTION_MODE:'gemini'});
 assert.equal(r.status,0);assert.equal(r.stdout.trim(),'mock');assert.match(r.stderr,/EXTRACTION_MODE=gemini/);
 r=loadEnv({EXTRACTION_MODE:'gemini',ANTHROPIC_API_KEY:'test-only'});
 assert.equal(r.status,0);assert.equal(r.stdout.trim(),'claude');assert.equal(r.stderr.includes('test-only'),false);
});
test('legacy EXTRACTION_MODE=gemini without a key still stops a production server',()=>{
 // 별도 프로세스로 띄우면 운영 모드가 개발자의 .env를 읽으므로, 설정 함수만 직접 검사합니다.
 const {loadSettings}=require('../dist/config/env');
 assert.throws(()=>loadSettings({EXTRACTION_MODE:'gemini',NODE_ENV:'production'}),/EXTRACTION_MODE=claude and ANTHROPIC_API_KEY/);
 assert.equal(loadSettings({EXTRACTION_MODE:'gemini',NODE_ENV:'production',ANTHROPIC_API_KEY:'test-only'}).extractionMode,'claude');
});
