process.env.NODE_ENV='test';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {randomUUID,randomBytes}=require('node:crypto');
const {once}=require('node:events');
const port=process.env.SERVICE_COMPLETION_TEST_PORT;
const password=process.env.SERVICE_COMPLETION_TEST_PASSWORD ?? 'completion-test-only';
if(port) Object.assign(process.env,{DB_HOST:'127.0.0.1',DB_PORT:port,DB_USER:'root',DB_PASSWORD:password,
 DB_NAME:'coffee_completion_test_'+process.pid,JWT_SECRET:randomBytes(32).toString('hex'),MVP_CATALOG_MODE:'mysql-seed',KAKAOPAY_SECRET_KEY:'test-only',KAKAOPAY_CID:'TC0ONETIME',KAKAOPAY_CALLBACK_BASE_URL:'https://payment.example'});

test('공용 DB 계약: 마이그레이션 재실행, 영수증·리뷰·추천, 쿠폰 경쟁·환불, 픽업 알림·설정', {skip:!port,timeout:60000},async t=>{
 const mysql=require('mysql2/promise');
 const db=process.env.DB_NAME;
 assert.match(db,/^coffee_completion_test_\d+$/);
 const admin=await mysql.createConnection({host:'127.0.0.1',port:Number(port),user:'root',password,multipleStatements:true});
 const {pool}=require('../dist/config/db');
 let server;
 const gateway=require('../dist/modules/commerce/gateway').paymentGateway,originalGateway={...gateway},providers=new Map(),states=new Map();
 gateway.ready=async(o,state)=>{const r={tid:'T'+o.id,partner_order_id:o.id,partner_user_id:o.userId,amount:{total:o.total},status:'READY'};providers.set(r.tid,r);states.set(o.id,state);return {tid:r.tid,url:'https://online-payment.kakaopay.com/test'};};
 gateway.lookup=async tid=>providers.get(tid);
 gateway.approve=async(_o,tid)=>{const r={...providers.get(tid),status:'SUCCESS_PAYMENT'};providers.set(tid,r);return r;};
 gateway.cancel=async(tid,total)=>{const r={...providers.get(tid),status:'CANCEL_PAYMENT',canceled_amount:{total}};providers.set(tid,r);return r;};
 try {
  await admin.query('CREATE DATABASE '+db+' CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci');
  await admin.changeUser({database:db});
  const {deploy}=require('../scripts/production-db.cjs');
  const opts={apply:true,database:db,backup:'isolated-test',maintenance:true,seed:false};
  await deploy(admin,opts,()=>{});
  await deploy(admin,opts,()=>{});
  assert.equal((await admin.query("SELECT COUNT(*) n FROM app_migrations WHERE id='015_service_completion'"))[0][0].n,1);
  assert.equal((await admin.query("SELECT COUNT(*) n FROM app_migrations WHERE id='016_commerce_deal_closure'"))[0][0].n,1);
  assert.equal((await admin.query("SELECT COUNT(*) n FROM app_migrations WHERE id='017_regular_orders'"))[0][0].n,1);
  assert.equal((await admin.query("SELECT COUNT(*) n FROM app_migrations WHERE id='018_review_deletion'"))[0][0].n,1);
  const {userStore}=require('../dist/modules/auth/userStore');
  const {newRefreshToken,signAccessToken}=require('../dist/modules/auth/tokens');
  async function login(name){
   const user=await userStore.upsertKakaoUser({kakaoId:name,nickname:name,profileImageUrl:null});
   const refresh=newRefreshToken(),sessionId=randomUUID();
   await userStore.saveRefreshToken(user.id,refresh.hash,refresh.expiresAt,sessionId);
   return {...user,token:signAccessToken({userId:user.id,role:user.role,sessionId})};
  }
  const owner=await login('owner'),buyer=await login('buyer'),other=await login('other');
  await pool.query("INSERT INTO cafes(cafe_id,owner_id,name,address,latitude,longitude) VALUES(101,?,'Made_In_Sanhak','경기도 고양시 덕양구 중앙로 100',37.62,126.83),(102,?,'다른 매장','경기도 고양시 덕양구 중앙로 101',37.62,126.83)",[owner.id,other.id]);
  await pool.query("INSERT INTO menus(menu_id,standard_name,category) VALUES(1,'아메리카노','COFFEE')");
  await pool.query("INSERT INTO menu_prices(price_id,cafe_id,menu_id,size,option_name,price,source,owner_verified,verified_at) VALUES(1,101,1,'Regular','ICE',3000,'OWNER',1,CURRENT_DATE),(2,102,1,'Regular','ICE',3000,'OWNER',1,CURRENT_DATE)");
  server=require('../dist/app').app.listen(0,'127.0.0.1');await once(server,'listening');
  async function call(path,method='GET',body,user=buyer){
   const r=await fetch('http://127.0.0.1:'+server.address().port+'/api'+path,{method,headers:{'Content-Type':'application/json',Authorization:'Bearer '+user.token},...(body?{body:JSON.stringify(body)}:{})});
   return {status:r.status,...await r.json()};
  }
  await t.test('일반 메뉴는 DB 가격으로 결제하고 담당 점주가 옵션을 확인해 처리한다', async () => {
   const source = { cafeId:'101',menuId:'1',quantity:2 };
   assert.equal((await call('/orders/quote','POST',{...source,cafeId:'102'})).status,409);
   const quote = await call('/orders/quote','POST',source);
   assert.equal(quote.data.total,6000);
   const input = { ...source,expectedTotal:6000,termsAccepted:true,privacyAccepted:true,idempotencyKey:randomUUID() };
   assert.equal((await call('/orders','POST',{...input,expectedTotal:1})).status,409);
   const created = await call('/orders','POST',input);
   assert.equal(created.status,201,JSON.stringify(created));
   const order = created.data;
   assert.equal(order.dealId,null);
   assert.equal(order.menuId,'1');
   assert.equal(order.temperature,'ICE');
   assert.equal((await call('/orders','POST',input)).data.id,order.id);
   assert.equal((await call('/orders/'+order.id+'/pay','POST',{idempotencyKey:randomUUID()})).status,200);
   assert.equal((await call('/orders/'+order.id)).data.status,'PENDING_PAYMENT');
   await require('../dist/modules/commerce/payments').paymentCallback(order.id,states.get(order.id),'approve','test-pg');
   assert.equal((await call('/owner/dashboard?cafeId=101','GET',null,owner)).data.waitingOrders,1);
   assert.ok((await call('/owner/orders?cafeId=101','GET',null,owner)).data.some(item=>item.id===order.id));
   assert.equal((await call('/owner/orders/'+order.id+'/accept','POST',{},other)).status,403);
   for (const action of ['accept','ready','complete'])
    assert.equal((await call('/owner/orders/'+order.id+'/'+action,'POST',{},owner)).status,200);
   assert.equal((await call('/orders/'+order.id)).data.status,'PICKED_UP');
   const second = await call('/orders','POST',{...input,idempotencyKey:randomUUID()});
   assert.equal(second.status,201);
   assert.equal((await call('/orders/'+second.data.id+'/pay','POST',{idempotencyKey:randomUUID()})).status,200);
   assert.equal((await call('/orders/'+second.data.id)).data.status,'PENDING_PAYMENT');
   await require('../dist/modules/commerce/payments').paymentCallback(second.data.id,states.get(second.data.id),'approve','test-pg');
   assert.equal((await call('/owner/orders/'+second.data.id+'/reject','POST',{},owner)).status,200);
   const rejected = (await call('/orders/'+second.data.id)).data;
   assert.equal(rejected.status,'CANCELLED');
   assert.equal(rejected.cancellationSource,'OWNER');
  });
  await t.test('타임딜 종료는 양쪽 목록에서 제외하고 진행 중인 주문과 비공개 타임딜을 보존한다', async () => {
   const dealInput = {
    cafeId: '101', menuId: '1', price: 2500, stock: 2, active: true,
    startsAt: new Date(Date.now() - 60000).toISOString(),
    endsAt: new Date(Date.now() + 3600000).toISOString(),
   };
   const live = await call('/owner/deals', 'POST', { ...dealInput, idempotencyKey: randomUUID() }, owner);
   const draft = await call('/owner/deals', 'POST', { ...dealInput, active: false, idempotencyKey: randomUUID() }, owner);
   assert.equal(live.status, 201);
   assert.equal(draft.status, 201);
   const dealId = live.data.id;
   const ownerPath = '/owner/deals/' + dealId;
   const orderInput = { dealId, quantity: 1, expectedTotal: 2500, termsAccepted: true, privacyAccepted: true };
   const held = await call('/orders', 'POST', { ...orderInput, idempotencyKey: randomUUID() });
   assert.equal(held.status, 201);
   assert.ok((await call('/events')).data.some(event => event.dealId === dealId));
   assert.equal((await call(ownerPath, 'DELETE', null, other)).status, 403);
   const closed = await call(ownerPath, 'DELETE', null, owner);
   assert.equal(closed.status, 200);
   assert.equal(closed.data.active, false);
   assert.deepEqual((await call(ownerPath, 'DELETE', null, owner)).data, closed.data);

   const list = await call('/owner/deals?cafeId=101', 'GET', null, owner);
   const dashboard = await call('/owner/dashboard?cafeId=101', 'GET', null, owner);
   for (const deals of [list.data, dashboard.data.deals]) {
    assert.ok(!deals.some(deal => deal.id === dealId));
    assert.ok(deals.some(deal => deal.id === draft.data.id && !deal.active));
   }
   assert.ok(!(await call('/deals')).data.some(deal => deal.id === dealId));
   assert.ok(!(await call('/events')).data.some(event => event.dealId === dealId));
   assert.equal((await call('/deals/' + dealId)).status, 404);
   assert.equal((await call(ownerPath, 'PATCH', { ...dealInput, revision: closed.data.revision }, owner)).status, 409);
   assert.equal((await call('/orders', 'POST', { ...orderInput, idempotencyKey: randomUUID() })).status, 409);
   assert.equal((await call('/orders/' + held.data.id)).data.status, 'PENDING_PAYMENT');
   assert.equal((await call('/orders/' + held.data.id + '/cancel', 'POST', {})).status, 200);
  });
  const {registerReceiptScan}=require('../dist/modules/coupons/rewards');
  const {matchReceiptMenus}=require('../dist/modules/receipts/menuMatching');
  const {signStoreCandidates}=require('../dist/modules/receipts/storeProof');
  const receiptIds=[];
  await t.test('주소로 매칭한 서버 영수증을 인증하고 점주 집계는 한 장당 한 번만 센다',async()=>{
   for(let n=0;n<3;n++){
    const raw={storeName:'Made_In_Sanhak',storeAddresses:['경기 고양시 덕양구 중앙로 100'],purchasedAt:new Date(Date.now()-60000*(n+1)).toISOString(),total:3000,items:[],scanned:true,verified:false};
    const matched=await matchReceiptMenus(raw);assert.equal(matched.matchedCafeId,'101');
    const receipt=await registerReceiptScan(buyer.id,{...raw,matchedCafeId:matched.matchedCafeId},randomUUID());
    receiptIds.push(receipt.id);
    assert.deepEqual(matched.storeProofCafeIds,['101']);
    const input={idempotencyKey:randomUUID(),items:[{cafeId:'102',cafeName:'사용자가 바꾼 매장',menuName:'아메리카노',quantity:1,unitPrice:3000,purchasedAt:raw.purchasedAt,source:'ocr',receiptId:receipt.id}]};
    // 앱에서 같은 매장을 선택한 경우와 이전 앱이 선택을 생략한 경우 모두 OCR 연결을 유지합니다.
    if(n===0){input.receiptCafeId='101';input.receiptCafeProof=signStoreCandidates(receipt.id,matched.storeProofCafeIds);}
    const saved=await call('/purchases/batch','POST',input);assert.equal(saved.status,200);
    assert.equal(saved.data[0].cafeId,'101');
    assert.equal((await call('/purchases/batch','POST',input)).status,200);
   }
   const stats=await call('/owner/statistics?cafeId=101','GET',null,owner);
   assert.equal(stats.status,200,JSON.stringify(stats));assert.equal(stats.data.verifiedReceipts,3);
   assert.equal(stats.data.dailyVerifiedReceipts.reduce((n,r)=>n+r.count,0),3);
   assert.equal((await call('/owner/statistics?cafeId=101','GET',null,other)).status,403);
  });
  await t.test('인증한 본인 매장 영수증만 인증 리뷰가 되고 재사용·다른 매장·다른 계정은 막는다',async()=>{
   const input={cafeId:'101',receiptId:receiptIds[0],rating:5,text:'커피가 고소하고 매장이 쾌적해요',category:'리뷰'};
   const plain=await call('/reviews','POST',{...input,cafeId:'102',receiptId:undefined});
   assert.equal(plain.status,400,JSON.stringify(plain));
   assert.equal((await call('/reviews','POST',{...input,receiptId:'not-a-receipt'})).status,400);
   assert.equal((await call('/reviews','POST',input,other)).status,403);
   assert.equal((await call('/reviews','POST',{...input,cafeId:'102'})).status,403);
   const pending=await registerReceiptScan(buyer.id,{storeName:'Made_In_Sanhak',matchedCafeId:'101',purchasedAt:new Date(Date.now()-600000).toISOString(),total:4000},randomUUID());
   assert.equal((await call('/reviews','POST',{...input,receiptId:pending.id})).status,403);
   // 리뷰 가능 매장은 본인의 인증·매장 연결·미사용 영수증만 셉니다.
   await pool.query("INSERT INTO receipts(receipt_id,user_id,image_hash,store_name_raw,paid_at,total_amount,dedupe_hash,confirmed_hash,request_key,status,confirmed_at) VALUES(?,?,?,'미등록 매장',NOW(),3000,?,?,?,'CONFIRMED',NOW())",[randomUUID(),buyer.id,randomBytes(32).toString('hex'),randomBytes(32).toString('hex'),randomBytes(32).toString('hex'),randomUUID()]);
   const eligible=(await call('/reviews/eligible-cafes')).data;
   assert.deepEqual(eligible.map(c=>[c.cafeId,c.reviewedToday,c.receipts.length]),[['101',false,3]]);
   assert.deepEqual((await call('/reviews/eligible-cafes','GET',null,other)).data,[]);
   const reviews=await Promise.all([call('/reviews','POST',input),call('/reviews','POST',{...input,receiptId:receiptIds[1]})]);
   assert.deepEqual(reviews.map(r=>r.status).sort(),[201,409]);
   assert.equal(reviews.find(r=>r.status===201).data.verified,true);
   const limited=await call('/reviews/eligibility?cafeId=101');
   assert.equal(limited.data.reviewedToday,true);assert.equal(limited.data.canReview,false);
   assert.deepEqual((await call('/reviews/eligible-cafes')).data.map(c=>[c.cafeId,c.reviewedToday,c.receipts.length]),[['101',true,2]]);
   assert.equal((await call('/reviews','POST',{...input,receiptId:receiptIds[1]})).status,409);
   // 한국 자정 직전 기록은 오늘 제한에 포함하지 않습니다.
   await pool.query('UPDATE community_reviews SET created_at=FROM_UNIXTIME(FLOOR((UNIX_TIMESTAMP()+32400)/86400)*86400-32400-1) WHERE cafe_id=101');
   const nextDay=await call('/reviews/eligibility?cafeId=101');
   assert.equal(nextDay.data.receipts.length,2);
   assert.equal((await call('/reviews','POST',{...input,receiptId:nextDay.data.receipts[0].receiptId})).status,201);
   const result=await call('/recommendations/search','POST',{conditions:{maxPrice:3500}});
   assert.equal(result.status,200,JSON.stringify(result));
   assert.equal(result.data.items[0].cafe.id,'101');
   assert.match(result.data.items[0].reasons.join(' '),/고소하고/);
   // 인증 리뷰 평점이 높아도 더 싼 메뉴보다 먼저 나오면 안 됩니다.
   await pool.query('UPDATE menu_prices SET price=2900 WHERE price_id=2');
   try {
    const cheaper=await call('/recommendations/search','POST',{conditions:{maxPrice:3500}});
    assert.equal(cheaper.status,200,JSON.stringify(cheaper));
    assert.deepEqual(cheaper.data.items.map(item=>item.cafe.id),['102','101']);
   } finally { await pool.query('UPDATE menu_prices SET price=3000 WHERE price_id=2'); }
  });
  await t.test('작성자만 리뷰를 수정·삭제할 수 있고 평점·구매 인증을 반영한다', async () => {
   const review = (await call('/reviews?cafeId=101')).data[0];
   assert.equal(review.mine,true);
   const path = '/reviews/'+review.id;
   assert.equal((await call(path,'GET',null,other)).data.mine,false);
   const update = { rating:2,text:'다시 평가했어요',category:'신메뉴' };
   assert.equal((await call(path,'PATCH',update,other)).status,403);
   assert.equal((await call(path,'DELETE',null,other)).status,403);
   const edited = await call(path,'PATCH',update);
   assert.equal(edited.status,200,JSON.stringify(edited));
   assert.equal(edited.data.text,update.text);
   assert.equal(edited.data.verified,true);
   const [[cafe]] = await pool.query('SELECT rating_avg,review_count FROM cafes WHERE cafe_id=101');
   assert.equal(Number(cafe.rating_avg),3.5);
   assert.equal(cafe.review_count,2);
   const [[used]] = await pool.query('SELECT receipt_id FROM review_receipts WHERE review_id=?',[review.id]);
   assert.equal((await call(path+'/comments','POST',{text:'댓글'})).status,201);
   assert.equal((await call(path,'DELETE',null)).status,200);
   assert.equal((await call(path)).status,404);
   assert.equal((await call(path+'/comments','POST',{text:'다른 댓글'})).status,404);
   const remaining = (await call('/reviews?cafeId=101')).data;
   assert.equal(remaining.length,1);
   assert.equal(remaining[0].rating,5);
   const [[afterDelete]] = await pool.query('SELECT rating_avg,review_count FROM cafes WHERE cafe_id=101');
   assert.equal(Number(afterDelete.rating_avg),5);
   assert.equal(afterDelete.review_count,1);
   assert.equal((await call('/users/me/statistics')).data.reviewCount,1);
   const [[deleted]] = await pool.query('SELECT content FROM community_reviews WHERE id=?',[review.id]);
   assert.equal(deleted.content,'');
   assert.equal((await call('/reviews/eligibility?cafeId=101')).data.reviewedToday,true);
   await pool.query('UPDATE community_reviews SET created_at=DATE_SUB(created_at,INTERVAL 1 DAY) WHERE id=?',[review.id]);
   assert.equal((await call('/reviews/eligibility?cafeId=101')).data.receipts.some(r=>r.receiptId===used.receipt_id),false);
   assert.equal((await call('/reviews','POST',{...update,cafeId:'101',receiptId:used.receipt_id})).status,409);
  });
  let declinedReceiptId;
  await t.test('서명된 후보 매장만 인증 매장이 되고, 후보 밖 매장이나 거부한 영수증은 리뷰·점주 실적을 주지 않는다',async()=>{
   const scan=async(n,storeName)=>{
    const raw={storeName,storeAddresses:['경기 고양시 덕양구 중앙로 100'],purchasedAt:new Date(Date.now()-600000*(n+1)).toISOString(),total:3000+n,items:[],scanned:true,verified:false};
    const matched=await matchReceiptMenus(raw);assert.equal(matched.matchedCafeId,'101');
    assert.deepEqual(matched.storeCandidates.map(c=>c.cafeId),['101']);
    const receipt=await registerReceiptScan(buyer.id,{...raw,matchedCafeId:matched.matchedCafeId},randomUUID());
    assert.deepEqual(matched.storeProofCafeIds,['101']);
    const proof=signStoreCandidates(receipt.id,matched.storeProofCafeIds);
    // receiptCafeProof가 'omit'이면 필드를 아예 보내지 않습니다(서명 없는 요청).
    const save=async(receiptCafeId,receiptCafeProof=proof,cafeName='Made_In_Sanhak')=>{
     const input={idempotencyKey:randomUUID(),receiptCafeId,...(receiptCafeProof==='omit'?{}:{receiptCafeProof}),items:[{cafeName,menuName:'아메리카노',quantity:1,unitPrice:3000+n,purchasedAt:raw.purchasedAt,source:'ocr',receiptId:receipt.id}]};
     const saved=await call('/purchases/batch','POST',input);
     if(saved.status===200)assert.deepEqual((await call('/purchases/batch','POST',input)).data,saved.data);
     return saved;
    };
    return {receipt,save};
   };
   const verifiedCount=async(cafeId,user)=>{
    const stats=await call('/owner/statistics?cafeId='+cafeId,'GET',null,user);
    assert.equal(stats.status,200,JSON.stringify(stats));
    return stats.data.verifiedReceipts;
   };
   const before=await verifiedCount('101',owner);
   const first=await scan(1,'Made_In_Sanhak');
   declinedReceiptId=first.receipt.id;
   // A(101) 영수증으로 후보 밖 B(102)를 인증 매장으로 올리려 하면 인증 전에 거절합니다(서명 위조·서명 없음 포함).
   assert.equal((await first.save('102')).status,400);
   assert.equal((await first.save('102',signStoreCandidates(first.receipt.id,['102']).replace(/.$/,c=>c==='A'?'B':'A'))).status,400);
   assert.equal((await first.save('101','omit')).status,400);
   assert.equal((await pool.query('SELECT status FROM receipts WHERE receipt_id=?',[first.receipt.id]))[0][0].status,'PENDING');
   // 앱은 검색으로 고른 후보 밖 매장을 null로 보내고 매장명만 개인 기록에 남깁니다.
   const declined=await first.save(null,'omit','다른 매장');
   assert.equal(declined.status,200,JSON.stringify(declined));
   assert.equal(declined.data[0].cafeId,undefined);
   assert.equal(declined.data[0].cafeName,'다른 매장');
   assert.equal(declined.data[0].verified,true);
   let eligible=(await call('/reviews/eligible-cafes')).data;
   assert.ok(!eligible.some(c=>c.receipts.some(r=>r.receiptId===first.receipt.id)));
   assert.equal((await call('/reviews','POST',{cafeId:'102',receiptId:first.receipt.id,rating:5,text:'방문 인증 확인',category:'리뷰'})).status,403);
   // 서버가 서명한 후보에서 고른 매장은 인증 매장이 되어 리뷰와 점주 실적에 반영됩니다.
   const second=await scan(2,'잘못 읽은 매장명');
   const chosen=await second.save('101');
   assert.equal(chosen.status,200,JSON.stringify(chosen));
   assert.equal(chosen.data[0].cafeId,'101');
   eligible=(await call('/reviews/eligible-cafes')).data;
   assert.ok(eligible.some(c=>c.cafeId==='101'&&c.receipts.some(r=>r.receiptId===second.receipt.id)));
   assert.ok(!eligible.some(c=>c.cafeId==='102'));
   assert.equal(await verifiedCount('101',owner),before+1);
   assert.equal(await verifiedCount('102',other),0);
   // 앞선 인증 3장(쿠폰 1장)과 리뷰 테스트에서 직접 넣은 인증 1장에 2장을 더해 6장째에 두 번째 쿠폰이 나옵니다.
   const stats=await call('/users/me/statistics');
   assert.deepEqual(stats.data.receiptReward,{total:6,progress:0,target:3});
  });
  let couponId,orderId;
  const regular={cafeId:'101',menuId:'1'};
  await t.test('동일 쿠폰을 다른 주문이 경쟁하면 하나만 예약하고 동일 요청은 원 주문을 복구한다',async()=>{
   // 영수증 인증 3장마다 쿠폰 한 장(인증 6장 → 2장)이 발급됩니다.
   const coupons=await call('/coupons');assert.equal(coupons.data.length,2);couponId=coupons.data[0].id;
   assert.equal(coupons.data[0].benefit,'1,000원 할인');
   const issued=(await call('/notifications')).data.items.filter(item=>item.type==='COUPON_ISSUED');
   assert.deepEqual(issued.map(item=>item.targetId).sort(),coupons.data.map(item=>item.id).sort());
   assert.ok(issued.every(item=>/3회 인증/.test(item.body)),JSON.stringify(issued));
   // 타임딜에는 쿠폰을 쓰지 않습니다.
   const deal=await call('/owner/deals','POST',{cafeId:'101',menuId:'1',price:2500,stock:1,active:true,startsAt:new Date(Date.now()-60000).toISOString(),endsAt:new Date(Date.now()+3600000).toISOString(),idempotencyKey:randomUUID()},owner);
   assert.equal(deal.status,201,JSON.stringify(deal));
   assert.equal((await call('/orders/quote','POST',{dealId:deal.data.id,quantity:1,couponId})).status,422);
   assert.equal((await call('/orders','POST',{dealId:deal.data.id,quantity:1,couponId,expectedTotal:1500,termsAccepted:true,privacyAccepted:true,idempotencyKey:randomUUID()})).status,422);
   const quote=await call('/orders/quote','POST',{...regular,quantity:1,couponId});assert.equal(quote.data.total,2000);
   const input={...regular,quantity:1,couponId,expectedTotal:2000,termsAccepted:true,privacyAccepted:true,idempotencyKey:randomUUID()};
   const orders=await Promise.all([call('/orders','POST',input),call('/orders','POST',{...input,idempotencyKey:randomUUID()})]);
   assert.deepEqual(orders.map(r=>r.status).sort(),[201,409]);orderId=orders.find(r=>r.status===201).data.id;
   const winningKey=(await pool.query('SELECT request_key FROM commerce_orders WHERE id=?',[orderId]))[0][0].request_key;
   const retry=await call('/orders','POST',{...input,idempotencyKey:winningKey});assert.equal(retry.data.id,orderId);assert.equal(retry.data.couponDiscount,1000);
   assert.equal((await call('/coupons/'+couponId+'/use','POST',{})).status,409);
   assert.equal((await call('/coupons')).data.find(c=>c.id===couponId).reserved,true);
  });
  await t.test('결제 확정·픽업 준비 알림·재요청 중복 방지·환불 후 쿠폰 복구',async()=>{
   assert.equal((await call('/orders/'+orderId+'/pay','POST',{idempotencyKey:randomUUID()})).status,200);
   assert.equal((await call('/orders/'+orderId)).data.status,'PENDING_PAYMENT');
   await require('../dist/modules/commerce/payments').paymentCallback(orderId,states.get(orderId),'approve','test-pg');
   assert.equal((await call('/coupons')).data.find(c=>c.id===couponId).status,'USED');
   assert.equal((await call('/orders/'+orderId+'/cancel','POST',{})).status,200);
   assert.equal((await call('/orders/'+orderId+'/cancel','POST',{})).status,200);
   const restored = (await call('/coupons')).data.find(c=>c.id===couponId);
   assert.equal(restored.status,'ACTIVE');assert.equal(restored.reserved,false);
   const next=await call('/orders','POST',{...regular,couponId,quantity:1,expectedTotal:2000,termsAccepted:true,privacyAccepted:true,idempotencyKey:randomUUID()});
   assert.equal(next.status,201);orderId=next.data.id;
   assert.equal((await call('/orders/'+orderId+'/pay','POST',{idempotencyKey:randomUUID()})).status,200);
   assert.equal((await call('/orders/'+orderId)).data.status,'PENDING_PAYMENT');
   await require('../dist/modules/commerce/payments').paymentCallback(orderId,states.get(orderId),'approve','test-pg');
   assert.equal((await call('/owner/orders/'+orderId+'/accept','POST',{},owner)).status,200);
   assert.equal((await call('/owner/orders/'+orderId+'/ready','POST',{},owner)).status,200);
   assert.equal((await call('/owner/orders/'+orderId+'/ready','POST',{},owner)).status,200);
   const list=await call('/notifications');const ready=list.data.items.filter(r=>r.type==='ORDER_READY' && r.targetId===orderId);
   assert.equal(ready.length,1);assert.equal(ready[0].targetId,orderId);assert.equal(ready[0].orderId,orderId);
   assert.equal((await call('/orders/'+orderId+'/cancel','POST',{})).status,409);
  });
  await t.test('설정에 따라 새 알림을 끄고 목록 50개 밖 미확인 알림까지 집계한다',async()=>{
   // 거래 알림의 mute는 설정을 바꾸지 않은 채 성공했다고 응답하지 않습니다.
   const before=(await call('/notifications')).data.items;
   for(const kind of ['ORDER_READY','COUPON_ISSUED']) {
    const item=before.find(value=>value.type===kind);
    assert.ok(item,kind);
    assert.equal((await call('/notifications/'+item.id+'/mute','POST',{})).status,400);
    const after=(await call('/notifications')).data.items.find(value=>value.id===item.id);
    assert.equal(after.muted,false);
   }
   assert.deepEqual((await call('/notifications/settings')).data,{orderAlert:true,couponAlert:true});
   assert.equal((await call('/notifications/settings','PATCH',{orderAlert:false})).status,200);
   assert.deepEqual((await call('/notifications/settings')).data,{orderAlert:false,couponAlert:true});
   const conn=await pool.getConnection();try {await require('../dist/modules/notifications/service').notify(conn,buyer.id,'ORDER_READY',randomUUID(),'제목','본문');} finally {conn.release();}
   assert.equal((await call('/notifications')).data.items.filter(r=>r.type==='ORDER_READY').length,before.filter(r=>r.type==='ORDER_READY').length);
   for(let n=0;n<55;n++)await pool.query("INSERT INTO notifications(user_id,type,title) VALUES(?,'TEST','테스트')",[buyer.id]);
   const list=await call('/notifications');assert.equal(list.data.items.length,50);
   assert.equal(list.data.unreadCount,55+before.length);
  });
  await t.test('기존 기록에 마이그레이션을 재실행해도 주문·인증·리뷰·쿠폰을 보존한다',async()=>{
   const before = (await call('/reviews?cafeId=101')).data;
   await admin.query(await require('node:fs/promises').readFile(require('node:path').join(__dirname,'../sql/migrations/015_service_completion.sql'),'utf8'));
   await admin.query(await require('node:fs/promises').readFile(require('node:path').join(__dirname,'../sql/migrations/018_review_deletion.sql'),'utf8'));
   assert.equal((await call('/owner/statistics?cafeId=101','GET',null,owner)).data.verifiedReceipts,4);
   // 015가 상호명으로 연결을 복원하더라도 사용자가 거절한 매장의 인증 근거가 되지 않습니다.
   const eligible=await call('/reviews/eligibility?cafeId=101');
   assert.equal(eligible.status,200);
   assert.ok(!eligible.data.receipts.some(r=>r.receiptId===declinedReceiptId));
   const review={cafeId:'101',receiptId:declinedReceiptId,rating:5,text:'재연결 검증',category:'리뷰'};
   assert.equal((await call('/reviews','POST',review)).status,403);
   assert.deepEqual((await call('/reviews?cafeId=101')).data,before);
  });
  await t.test('결제사 승인·환불 응답이 유실돼도 조회로 복구하기 전에는 쿠폰을 풀지 않는다',async()=>{
   const gateway=require('../dist/modules/commerce/gateway').paymentGateway, saved={...gateway};
   const payments=require('../dist/modules/commerce/payments');
   const previous={...process.env};
   try {
    Object.assign(process.env,{PAYMENT_MODE:'',KAKAOPAY_SECRET_KEY:'test-only',KAKAOPAY_CID:'TC0ONETIME',KAKAOPAY_CALLBACK_BASE_URL:'https://payment.example'});
    const [issued]=await pool.query("INSERT INTO coupons(user_id,coupon_type,title,issue_key,discount_type,discount_value,coupon_code,valid_until) VALUES(?,'VERIFICATION','테스트','lost-response','FIXED',1000,'12345678901234',DATE_ADD(NOW(),INTERVAL 1 DAY))",[buyer.id]);
    const o=await call('/orders','POST',{...regular,couponId:String(issued.insertId),quantity:1,expectedTotal:2000,termsAccepted:true,privacyAccepted:true,idempotencyKey:randomUUID()});
    assert.equal(o.status,201,JSON.stringify(o));
    let state,provider,cancelCalls=0;
    gateway.ready=async(input,token)=>{state=token;provider={tid:'T'+input.id,partner_order_id:input.id,partner_user_id:input.userId,amount:{total:input.total},status:'READY',canceled_amount:{total:0}};return {tid:provider.tid,url:'https://online-payment.kakaopay.com/test'};};
    gateway.lookup=async()=>provider;
    gateway.approve=async()=>{provider={...provider,status:'SUCCESS_PAYMENT'};throw new Error('approval response lost');};
    gateway.cancel=async(_tid,total)=>{cancelCalls++;assert.equal(total,2000);provider={...provider,status:'CANCEL_PAYMENT',canceled_amount:{total}};throw new Error('refund response lost');};
    await payments.preparePayment(o.data.id,buyer.id,randomUUID());
    await assert.rejects(payments.paymentCallback(o.data.id,state,'approve','test-pg'));
    assert.equal((await call('/orders/'+o.data.id)).data.status,'PAID');
    await assert.rejects(payments.cancelOrder(o.data.id,owner.id,true));
    const [[held]]=await pool.query('SELECT status FROM coupons WHERE coupon_id=?',[issued.insertId]);assert.equal(held.status,'USED');
    const cancelled=await call('/orders/'+o.data.id);
    assert.equal(cancelled.data.status,'CANCELLED');assert.equal(cancelled.data.cancellationSource,'OWNER');
    assert.equal((await call('/orders/'+o.data.id)).data.status,'CANCELLED');
    const [[restored]]=await pool.query('SELECT status FROM coupons WHERE coupon_id=?',[issued.insertId]);assert.equal(restored.status,'ACTIVE');assert.equal(cancelCalls,1);
   } finally {
    Object.assign(gateway,saved);
    for(const key of Object.keys(process.env))if(!(key in previous))delete process.env[key];
    Object.assign(process.env,previous);
   }
  });
  await t.test('승인 미확정으로 거절된 점주 취소는 이력을 남기지 않고 이후 고객 취소와 구분한다',async()=>{
   const gateway=require('../dist/modules/commerce/gateway').paymentGateway,saved={...gateway};
   const payments=require('../dist/modules/commerce/payments'),previous={...process.env};
   try {
    Object.assign(process.env,{PAYMENT_MODE:'',KAKAOPAY_SECRET_KEY:'test-only',KAKAOPAY_CID:'TC0ONETIME',KAKAOPAY_CALLBACK_BASE_URL:'https://payment.example'});
    const d=await call('/owner/deals','POST',{cafeId:'101',menuId:'1',price:2500,stock:3,active:true,startsAt:new Date(Date.now()-60000).toISOString(),endsAt:new Date(Date.now()+3600000).toISOString(),idempotencyKey:randomUUID()},owner);
    const input={dealId:d.data.id,quantity:1,expectedTotal:2500,termsAccepted:true,privacyAccepted:true};
    const o=await call('/orders','POST',{...input,idempotencyKey:randomUUID()});assert.equal(o.status,201);
    let state,provider;
    gateway.ready=async(order,token)=>{state=token;provider={tid:'T'+order.id,partner_order_id:order.id,partner_user_id:order.userId,amount:{total:order.total},status:'AUTH_PASSWORD',canceled_amount:{total:0}};return {tid:provider.tid,url:'https://online-payment.kakaopay.com/test'};};
    gateway.lookup=async()=>provider;
    gateway.approve=async()=>{throw new Error('approval result unknown');};
    gateway.cancel=async(_tid,total)=>{provider={...provider,status:'CANCEL_PAYMENT',canceled_amount:{total}};return provider;};
    await payments.preparePayment(o.data.id,buyer.id,randomUUID());
    await assert.rejects(payments.paymentCallback(o.data.id,state,'approve','test-pg'));
    await assert.rejects(payments.cancelOrder(o.data.id,owner.id,true),error=>error.status===409);
    const ownerCount=async id=>(await pool.query("SELECT COUNT(*) n FROM commerce_order_history WHERE order_id=? AND reason='OWNER_CANCEL_REQUESTED'",[id]))[0][0].n;
    assert.equal(await ownerCount(o.data.id),0);
    provider={...provider,status:'SUCCESS_PAYMENT'};
    assert.equal((await payments.getOrder(o.data.id,buyer.id)).status,'PAID');
    const customer=await payments.cancelOrder(o.data.id,buyer.id);
    assert.equal(customer.status,'CANCELLED');assert.equal(customer.cancellationSource,undefined);
    assert.equal(await ownerCount(o.data.id),0);
    const unpaid=await call('/orders','POST',{...input,idempotencyKey:randomUUID()});assert.equal(unpaid.status,201);
    const rejected=await payments.cancelOrder(unpaid.data.id,owner.id,true);
    assert.equal(rejected.status,'CANCELLED');assert.equal(rejected.cancellationSource,'OWNER');
    await payments.cancelOrder(unpaid.data.id,owner.id,true);
    assert.equal(await ownerCount(unpaid.data.id),1);
   } finally {
    Object.assign(gateway,saved);
    for(const key of Object.keys(process.env))if(!(key in previous))delete process.env[key];
    Object.assign(process.env,previous);
   }
  });
  await t.test('서로 다른 일반 주문도 같은 쿠폰을 동시에 예약할 수 없고 미결제 취소 후 다시 쓴다',async()=>{
   const [coupon]=await pool.query("INSERT INTO coupons(user_id,coupon_type,title,issue_key,discount_type,discount_value,coupon_code,valid_until) VALUES(?,'VERIFICATION','경쟁 테스트','coupon-race','FIXED',1000,'22345678901234',DATE_ADD(NOW(),INTERVAL 1 DAY))",[buyer.id]);
   const input={...regular,couponId:String(coupon.insertId),termsAccepted:true,privacyAccepted:true};
   // 수량이 다른 두 주문(금액·요청이 서로 다름)이 같은 쿠폰을 동시에 잡으려 합니다.
   const results=await Promise.all([1,2].map(quantity=>call('/orders','POST',{...input,quantity,expectedTotal:3000*quantity-1000,idempotencyKey:randomUUID()})));
   assert.deepEqual(results.map(r=>r.status).sort(),[201,409]);
   const winner=results.find(r=>r.status===201).data;
   assert.equal((await call('/orders/'+winner.id+'/cancel','POST',{})).status,200);
   const next=await call('/orders','POST',{...input,quantity:1,expectedTotal:2000,idempotencyKey:randomUUID()});assert.equal(next.status,201);
   assert.equal((await call('/orders/'+next.data.id+'/cancel','POST',{})).status,200);
  });
  await t.test('기존 주문·인증이 있는 DB를 업그레이드해도 금액·ID를 보존한다',async()=>{
   const legacy=db+'_legacy';
   await admin.query('CREATE DATABASE '+legacy+' CHARACTER SET utf8mb4 COLLATE utf8mb4_general_ci');
   try {
    await admin.changeUser({database:legacy});
    const read=async name=>require('node:fs/promises').readFile(require('node:path').join(__dirname,'../sql',name),'utf8');
    for(const name of ['schema.sql','migrations/006_community_schema.sql','migrations/011_commerce.sql','migrations/014_receipt_coupons.sql'])await admin.query(await read(name));
    const deal=randomUUID(),order=randomUUID(),receipt=randomUUID();
    await admin.query("INSERT INTO users(user_id,kakao_id,nickname) VALUES(1,'legacy','기존 회원'); INSERT INTO cafes(cafe_id,name,address,latitude,longitude) VALUES(1,'기존 매장','중앙로 1',37,127); INSERT INTO menus(menu_id,standard_name,category) VALUES(1,'커피','COFFEE'); INSERT INTO menu_prices(price_id,cafe_id,menu_id,size,option_name,price,source,verified_at) VALUES(1,1,1,'Regular','ICE',3000,'OWNER',CURRENT_DATE)");
    await admin.query("INSERT INTO commerce_deals(id,cafe_id,price_id,menu_name,size,temperature,original_price,price,stock,active,starts_at,ends_at,created_at,create_key,create_hash) VALUES(?,1,1,'커피','Regular','ICE',3000,2500,1,TRUE,NOW(),DATE_ADD(NOW(),INTERVAL 1 DAY),NOW(),'legacy',REPEAT('a',64))",[deal]);
    await admin.query("INSERT INTO commerce_orders(id,user_id,deal_id,request_key,fingerprint,quantity,unit_price,original_price,total,status,pickup_code,pickup_minutes,request_note,created_at,expires_at,updated_at) VALUES(?,1,?,'legacy',REPEAT('b',64),1,2500,3000,2500,'PENDING_PAYMENT','LEGACY',10,'',NOW(),DATE_ADD(NOW(),INTERVAL 1 HOUR),NOW())",[order,deal]);
    await admin.query("INSERT INTO receipts(receipt_id,user_id,image_hash,store_name_raw,paid_at,total_amount,dedupe_hash,confirmed_hash,request_key,status,confirmed_at) VALUES(?,1,REPEAT('a',64),'기존 매장',NOW(),3000,REPEAT('c',64),REPEAT('c',64),'legacy','CONFIRMED',NOW())",[receipt]);
    await admin.query(await read('migrations/015_service_completion.sql'));
    await admin.query(await read('migrations/016_commerce_deal_closure.sql'));
    await admin.query(await read('migrations/016_commerce_deal_closure.sql'));
    await admin.query(await read('migrations/017_regular_orders.sql'));
    await admin.query(await read('migrations/017_regular_orders.sql'));
    await admin.query(await read('migrations/018_review_deletion.sql'));
    await admin.query(await read('migrations/018_review_deletion.sql'));
    const [[existingDeal]] = await admin.query('SELECT id,active,closed_at FROM commerce_deals');
    assert.deepEqual(existingDeal, { id: deal, active: 1, closed_at: null });
    const [[row]]=await admin.query('SELECT id,deal_id,total,coupon_discount,regular_cafe_id FROM commerce_orders');
    assert.deepEqual(row,{id:order,deal_id:deal,total:2500,coupon_discount:0,regular_cafe_id:null});
    assert.equal((await admin.query('SELECT cafe_id FROM receipt_cafes WHERE receipt_id=?',[receipt]))[0][0].cafe_id,1);
   } finally {await admin.changeUser({database:db});await admin.query('DROP DATABASE IF EXISTS '+legacy);}
  });
  await t.test('매장 상세와 일반 주문은 점주가 확인한 가격에 같은 주문 조건을 적용한다', async () => {
   await pool.query("INSERT INTO cafes(cafe_id,name,address,latitude,longitude) VALUES(103,'미연결 매장','서울',37,127)");
   await pool.query(`
    INSERT INTO menu_prices(price_id,cafe_id,menu_id,size,option_name,price,source,owner_verified,verified_at)
    VALUES (3,101,1,'Regular','HOT',3000,'DEMO',1,CURRENT_DATE),
           (4,101,1,'Large','ICE',3500,'OWNER',0,CURRENT_DATE),
           (5,103,1,'Regular','ICE',3000,'OWNER',1,CURRENT_DATE)
   `);
   const linked = await call('/cafes/101');
   assert.equal(linked.status,200);
   assert.equal(linked.data.canOrder,true);
   const unlinked = await call('/cafes/103');
   assert.equal(unlinked.status,200);
   assert.equal(unlinked.data.canOrder,false);
   assert.equal(linked.data.menus.find(menu=>menu.id==='1').canOrder,true);
   assert.equal(unlinked.data.menus.find(menu=>menu.id==='5').canOrder,false);
   const menus = (await call('/cafes/101/menus')).data;
   for (const menuId of ['3','4']) {
    assert.equal(linked.data.menus.find(menu=>menu.id===menuId).canOrder,false);
    assert.equal(menus.find(menu=>menu.id===menuId).canOrder,false);
   }
   for (const [cafeId,menuId,expectedTotal] of [['101','3',3000],['101','4',3500],['103','5',3000]]) {
    const source = {cafeId,menuId,quantity:1};
    assert.equal((await call('/orders/quote','POST',source)).status,409);
    const order = await call('/orders','POST',{
     ...source,expectedTotal,termsAccepted:true,privacyAccepted:true,idempotencyKey:randomUUID(),
    });
    assert.equal(order.status,409);
   }
  });
  await t.test('도장만 받은 기존 영수증은 실제 방문 지점 확인 후 한 번만 리뷰에 쓸 수 있다',async()=>{
   const visitor=await login('visit-recovery');
   const request=(path,body)=>call(path,body?'POST':'GET',body,visitor);
   await pool.query("INSERT INTO cafes(cafe_id,name,address,latitude,longitude) VALUES(301,'메가MGC커피 행신역점','충장로 22',37,127),(302,'메가MGC커피 행신햇빛마을점','행신로 10',37,127)");
   const paid=new Date(Date.now()-30000).toISOString();
   const raw={storeName:'메가커피 행신역점',purchasedAt:paid,total:6000,items:[],scanned:true,verified:false};
   const {id:receiptId}=await registerReceiptScan(visitor.id,raw,randomUUID());
   const line={source:'ocr',receiptId,cafeName:'다른 매장',menuName:'라떼',purchasedAt:paid,quantity:1,unitPrice:3000};
   const saved=await request('/purchases/batch',{receiptCafeId:null,idempotencyKey:randomUUID(),items:[line,line]});
   assert.equal(saved.data[0].verified,true);
   assert.equal(saved.data[0].cafeId,undefined);
   assert.equal((await request('/users/me/statistics')).data.stamps,1);
   const eligible='/reviews/eligible-cafes';
   assert.deepEqual((await request(eligible)).data,[]);
   const {cafes,unlinked}= (await request(eligible+'?includeUnlinked=true')).data;
   assert.deepEqual(cafes,[]);
   assert.deepEqual(unlinked[0].candidates.map(c=>c.cafeId),['301']);
   const confirm='/reviews/confirm-visit';
   const proof={receiptId,cafeId:'301',receiptCafeProof:unlinked[0].receiptCafeProof};
   assert.equal((await call(confirm,'POST',proof,other)).status,404);
   assert.equal((await request(confirm,{...proof,cafeId:'302'})).status,400);
   assert.equal((await request(confirm,{...proof,receiptCafeProof:undefined})).status,400);
   assert.deepEqual((await request(eligible)).data,[]);
   const results=await Promise.all([request(confirm,proof),request(confirm,proof)]);
   assert.deepEqual(results.map(r=>r.status),[200,200]);
   const ready=(await request(eligible+'?includeUnlinked=true')).data;
   assert.deepEqual(ready.unlinked,[]);
   assert.equal(ready.cafes[0].receipts[0].receiptId,receiptId);
   const month=new Date(Date.parse(paid)+9*3600000).toISOString().slice(0,7);
   const purchases=(await request('/purchases?month='+month)).data;
   assert.deepEqual(purchases.map(p=>p.cafeId),['301','301']);
   assert.equal((await request('/users/me/statistics')).data.stamps,1);
   assert.equal((await request('/coupons')).data.length,0);
   const review={receiptId,cafeId:'301',rating:5,text:'방문했어요'};
   assert.equal((await request('/reviews',review)).status,201);
   assert.equal((await request('/reviews',review)).status,409);
   assert.deepEqual((await request(eligible+'?includeUnlinked=true')).data,{cafes:[],unlinked:[]});
   assert.equal((await matchReceiptMenus(raw)).matchedCafeId,'301');
   assert.equal((await matchReceiptMenus({...raw,storeName:'메가커피'})).matchedCafeId,undefined);
  });
 } finally {
  Object.assign(gateway,originalGateway);
  if(server){server.closeAllConnections();await new Promise(r=>server.close(r));}
  await pool.end();await admin.query('DROP DATABASE IF EXISTS '+db);await admin.end();
 }
});
