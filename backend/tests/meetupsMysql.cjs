const {test}=require('node:test');
const assert=require('node:assert/strict');
const {once}=require('node:events');
const {randomUUID}=require('node:crypto');
process.env.NODE_ENV='test';
test('meetups persist, serialize capacity and enforce chat membership', {skip:!process.env.MEETUP_TEST_DB}, async(t)=>{
 assert.match(process.env.DB_NAME||'',/^coffee_meetup_test_\d+$/);
 const {pool}=require('../dist/config/db');
 const fs=require('node:fs/promises');
 for(const name of ['schema.sql','migrations/009_meetups.sql']){
  const sql=await fs.readFile(require('node:path').join(__dirname,'../sql',name),'utf8');
  for(const statement of sql.replace(/^\s*--.*$/gm,'').split(';').filter(s=>s.trim())) await pool.query(statement);
 }
 const {userStore}=require('../dist/modules/auth/userStore');
 const {newRefreshToken,signAccessToken}=require('../dist/modules/auth/tokens');
 async function login(name){
  const u=await userStore.upsertKakaoUser({kakaoId:name,nickname:name,profileImageUrl:null});
  const refresh=newRefreshToken(), sessionId=randomUUID();
  await userStore.saveRefreshToken(u.id,refresh.hash,refresh.expiresAt,sessionId);
  return signAccessToken({userId:u.id,role:u.role,sessionId});
 }
 const tokens=await Promise.all(['host','alice','bob'].map(login));
 const {app}=require('../dist/app');
 const server=app.listen(0,'127.0.0.1'); await once(server,'listening');
 async function request(path,method='GET',token,body){
  const r=await fetch('http://127.0.0.1:'+server.address().port+'/api/meetups'+path,{method,headers:{'Content-Type':'application/json',...(token?{Authorization:'Bearer '+token}:{})},...(body?{body:JSON.stringify(body)}:{})});
  return {status:r.status,...await r.json()};
 }
 try{
 const input={title:'테스트 모임',description:'함께 커피',category:'카공',placeName:'공개 카페',address:'서울',startsAt:new Date(Date.now()+86400000).toISOString(),capacity:2};
 assert.equal((await request('','POST',undefined,input)).status,401);
 assert.equal((await request('','POST',tokens[0],{...input,capacity:1})).status,400);
 assert.equal((await request('','POST',tokens[0],{...input,startsAt:'invalid'})).status,400);
 const created=await request('','POST',tokens[0],input); assert.equal(created.status,201,JSON.stringify(created));
 const path='/'+created.data.id;
 assert.equal(created.data.memberCount,1); assert.equal(created.data.joined,true);
 assert.equal((await request('')).data.length,1);
 assert.equal((await request(path+'/messages','GET',tokens[1])).status,403);
 const joined=await Promise.all(tokens.slice(1).map(t=>request(path+'/join','POST',t)));
 assert.deepEqual(joined.map(r=>r.status).sort(),[200,409]);
 const winner=tokens[joined[0].status===200?1:2], loser=tokens[joined[0].status===200?2:1];
 assert.equal((await request(path+'/join','POST',winner)).data.memberCount,2);
 assert.equal((await request(path+'/messages','POST',winner,{text:'  안녕하세요  '})).status,201);
 assert.equal((await request(path+'/messages','POST',winner,{text:' '})).status,400);
 assert.equal((await request(path+'/messages','POST',loser,{text:'권한 없음'})).status,403);
 const messages=await request(path+'/messages','GET',tokens[0]); assert.equal(messages.data[0].text,'안녕하세요');
 assert.equal((await request(path+'/join','DELETE',tokens[0])).status,409);
 assert.equal((await request(path,'DELETE',winner)).status,403);
 assert.equal((await request(path+'/join','DELETE',winner)).data.memberCount,1);
 assert.equal((await request(path+'/messages','GET',winner)).status,403);
 assert.equal((await request(path+'/join','POST',loser)).status,200);
 assert.equal((await request(path+'/messages','GET',loser)).data.length,1);
 assert.equal((await request(path,'DELETE',tokens[0])).status,200);
 assert.equal((await request(path)).status,404);
 assert.equal((await request(path+'/messages','POST',loser,{text:'취소됨'})).status,404);
 assert.equal((await request('')).data.length,0);
 await t.test('a cancellation after list selection excludes only that meetup; other errors propagate', async () => {
  const cancelled = await request('', 'POST', tokens[0], input);
  const remaining = await request('', 'POST', tokens[0], input);
  const originalExecute = pool.execute;
  try {
   pool.execute = async function(sql, params) {
    const result = await originalExecute.call(this, sql, params);
    if (sql.startsWith('SELECT CAST(id AS CHAR) id FROM meetups')) {
     assert.equal((await request('/'+cancelled.data.id, 'DELETE', tokens[0])).status, 200);
    }
    return result;
   };
   const listed = await request('');
   assert.equal(listed.status, 200);
   assert.deepEqual(listed.data.map(item => item.id), [remaining.data.id]);
   pool.execute = async function(sql, params) {
    if (sql.includes('CAST(id AS CHAR) meetup_id')) throw new Error('simulated detail database failure');
    return originalExecute.call(this, sql, params);
   };
   assert.equal((await request('')).status, 500);
  } finally { pool.execute = originalExecute; }
  await request('/'+remaining.data.id, 'DELETE', tokens[0]);
 });
 for (const zone of ['+00:00', '+09:00']) {
  await t.test(`list and join agree across start times with DB session ${zone}`, async () => {
   const connections = await Promise.all(Array.from({length:10}, () => pool.getConnection()));
   try {
    for (const connection of connections) await connection.query('SET time_zone=?', [zone]);
   } finally { connections.forEach(connection => connection.release()); }
   const future = await request('', 'POST', tokens[0], {...input, startsAt:new Date(Date.now()+3600000).toISOString()});
   const started = await request('', 'POST', tokens[0], {...input, startsAt:new Date(Date.now()+3600000).toISOString()});
   assert.equal(future.status, 201);
   assert.equal(started.status, 201);
   const pastTime = new Date(Date.now()-3600000);
   await pool.execute('UPDATE meetups SET starts_at=? WHERE id=?', [pastTime, started.data.id]);
   const listed = await request('');
   assert.equal(listed.status, 200);
   assert.ok(listed.data.some(item => item.id === future.data.id));
   assert.ok(!listed.data.some(item => item.id === started.data.id));
   assert.equal((await request('/'+started.data.id+'/join', 'POST', tokens[1])).status,409);
   assert.equal((await request('/'+future.data.id+'/join', 'POST', tokens[1])).status,200);
   const sent = await request('/'+future.data.id+'/messages', 'POST', tokens[1], {text:'시간대 확인'});
   assert.equal(sent.status,201);
   assert.ok(Math.abs(Date.parse(sent.data.createdAt)-Date.now()) < 10000, 'saved message timestamp must represent the current instant');
   const history = await request('/'+future.data.id+'/messages', 'GET', tokens[0]);
   assert.equal(history.data[0].createdAt,sent.data.createdAt);

   assert.equal((await request('/'+started.data.id)).data.startsAt,pastTime.toISOString());
   await request('/'+future.data.id, 'DELETE', tokens[0]);
   await request('/'+started.data.id, 'DELETE', tokens[0]);
  });
 }

 }finally{await new Promise(resolve=>server.close(resolve));await pool.end();}
});