process.env.NODE_ENV = 'test';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { randomBytes, randomUUID } = require('node:crypto');
const { once } = require('node:events');
const fs = require('node:fs/promises');
const path = require('node:path');
const mysql = require('mysql2/promise');
const { deploy } = require('../scripts/production-db.cjs');
const port = process.env.PRODUCTION_DEMO_TEST_PORT;
const db = 'coffee_test_store_caffeine_' + process.pid;
if (port) Object.assign(process.env, { DB_HOST:'127.0.0.1', DB_PORT:port, DB_USER:'root',
  DB_PASSWORD:'production-demo-test-only', DB_NAME:db });
process.env.JWT_SECRET = randomBytes(32).toString('hex');
process.env.EXTRACTION_MODE = 'mock';

const ids = ['53130023913113','133380769460077','86211899913106','52762201556517'];
test('test-store one-time registration: empty/existing DB, menu read, intake, known values and owner deletion',
  {skip: !port, timeout:60000}, async () => {
    assert.match(db,/^coffee_test_store_caffeine_\d+$/);
    const conn = await mysql.createConnection({host:'127.0.0.1',port:Number(port),user:'root',
      password:'production-demo-test-only',multipleStatements:true});
    let pool,server;
    try {
      await conn.query(`CREATE DATABASE ${db} CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`);
      await conn.changeUser({database:db});
      const opts={apply:true,database:db,backup:'isolated-test-only',maintenance:true,seed:false};
      await deploy(conn,opts,()=>{});
      assert.equal((await conn.query('SELECT COUNT(*) n FROM menu_option_caffeine'))[0][0].n,0);
      ({pool}=require('../dist/config/db'));
      const {userStore}=require('../dist/modules/auth/userStore');
      const {newRefreshToken,signAccessToken}=require('../dist/modules/auth/tokens');
      const owner=await userStore.upsertKakaoUser({kakaoId:'test-store-owner',nickname:'owner',profileImageUrl:null});
      const sessionId=randomUUID(),refresh=newRefreshToken();
      await userStore.saveRefreshToken(owner.id,refresh.hash,refresh.expiresAt,sessionId);
      const token=signAccessToken({userId:owner.id,role:owner.role,sessionId});
      await conn.query("INSERT INTO cafes(cafe_id,owner_id,name,address,latitude,longitude) VALUES(990101,?,'Made_In_Sanhak','주소',37.61255,126.83415),(990102,NULL,'다른 매장','주소',37.6,126.8)",[owner.id]);
      await conn.query("INSERT INTO menus(menu_id,standard_name,category) VALUES(1,'아메리카노','COFFEE'),(2,'카페라떼','LATTE'),(3,'에스프레소','COFFEE'),(4,'아이스티','TEA')");
      await conn.query(`INSERT INTO menu_prices(price_id,cafe_id,menu_id,size,option_name,price,source,owner_verified,verified_at) VALUES
        (${ids[0]},990101,1,'Regular','HOT',1700,'OWNER',1,CURRENT_DATE),
        (${ids[1]},990101,1,'Regular','ICE',2000,'OWNER',1,CURRENT_DATE),
        (${ids[2]},990101,2,'Regular','HOT',2200,'OWNER',1,CURRENT_DATE),
        (${ids[3]},990101,3,'Regular','HOT',3000,'OWNER',1,CURRENT_DATE),
        (100695525993254,990101,2,'Regular','ICE',2500,'OWNER',1,CURRENT_DATE),
        (10159664735571,990101,4,'Regular','ICE',3500,'OWNER',1,CURRENT_DATE),
        (700,990102,1,'Regular','HOT',1900,'OWNER',1,CURRENT_DATE)`);
      await conn.query(`INSERT INTO menu_option_caffeine(price_id,caffeine_mg,verified_at) VALUES
        (100695525993254,100,CURRENT_DATE),(10159664735571,0,CURRENT_DATE)`);
      const before=(await conn.query('SELECT * FROM menu_prices ORDER BY price_id'))[0];
      const sql=await fs.readFile(path.join(__dirname,'../sql/migrations/020_test_store_caffeine.sql'),'utf8');
      // ID alone cannot apply to a renamed/different store.
      await conn.query("UPDATE cafes SET name='다른 매장' WHERE cafe_id=990101");
      await conn.query(sql);
      assert.equal((await conn.query('SELECT COUNT(*) n FROM menu_option_caffeine WHERE caffeine_mg IS NOT NULL'))[0][0].n,2);
      await conn.query("UPDATE cafes SET name='Made_In_Sanhak' WHERE cafe_id=990101");
      // Simulate a pre-020 existing DB, preserving every earlier schema/history entry.
      await conn.query("DELETE FROM app_migrations WHERE id='020_test_store_caffeine'; DELETE FROM deployment_schema_steps WHERE id='020_test_store_caffeine'");
      await deploy(conn,opts,()=>{});
      assert.deepEqual((await conn.query('SELECT * FROM menu_prices ORDER BY price_id'))[0],before);
      const nutrition=(await conn.query('SELECT CAST(price_id AS CHAR) id,CAST(caffeine_mg AS DOUBLE) mg FROM menu_option_caffeine'))[0];
      for(let i=0;i<ids.length;i++) assert.equal(nutrition.find(n=>n.id===ids[i]).mg,i===3?63:126);
      assert.equal(nutrition.find(n=>n.id==='100695525993254').mg,100);
      assert.equal(nutrition.find(n=>n.id==='10159664735571').mg,0);
      assert.ok(!nutrition.some(n=>n.id==='700'));
      const {app}=require('../dist/app');server=app.listen(0,'127.0.0.1');await once(server,'listening');
      async function call(url,method='GET',body){
        const r=await fetch('http://127.0.0.1:'+server.address().port+url,{method,headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},...(body===undefined?{}:{body:JSON.stringify(body)})});
        const data=await r.json();assert.equal(r.status,200,JSON.stringify(data));return data.data;
      }
      const menus=()=>call('/api/cafes/990101/menus');
      for(const menu of await menus()) assert.ok(Number.isInteger(menu.caffeineMg));
      assert.equal((await menus()).find(m=>m.id===ids[0]).caffeineMg,126);
      const consumedAt=new Date(Date.now()-60000).toISOString();
      const saved=await call('/api/caffeine/intakes/batch','POST',{idempotencyKey:randomUUID(),items:[{source:'manual',menuId:ids[0],menuName:'아메리카노',quantity:1,consumedAt}]});
      assert.equal(saved[0].caffeineMg,126);assert.equal(saved[0].totalCaffeineMg,126);
      // P1: before the first 020 step, existing menu-level amounts must remain authoritative.
      await conn.query('DELETE FROM menu_option_caffeine WHERE price_id IN(?,?)',[ids[0],ids[1]]);
      await conn.query('UPDATE menus SET caffeine_regular_mg=110 WHERE menu_id=1');
      async function firstApply020() {
        // Isolated fixture only: model a database where 020 has not been applied.
        await conn.query("DELETE FROM app_migrations WHERE id='020_test_store_caffeine'; DELETE FROM deployment_schema_steps WHERE id='020_test_store_caffeine'");
        await deploy(conn,opts,()=>{});
      }
      await firstApply020();
      for(const priceId of ids.slice(0,2)) {
        assert.equal((await menus()).find(m=>m.id===priceId).caffeineMg,110);
        assert.equal((await conn.query('SELECT COUNT(*) n FROM menu_option_caffeine WHERE price_id=?',[priceId]))[0][0].n,0);
      }
      const preserved=await call('/api/caffeine/intakes/batch','POST',{idempotencyKey:randomUUID(),items:[{source:'manual',menuId:ids[0],menuName:'아메리카노',quantity:1,consumedAt}]});
      assert.equal(preserved[0].caffeineMg,110);assert.equal(preserved[0].totalCaffeineMg,110);
      // Zero is a known menu-level amount too, not a missing value.
      await conn.query('UPDATE menus SET caffeine_regular_mg=0 WHERE menu_id=1');
      await firstApply020();
      assert.equal((await menus()).find(m=>m.id===ids[0]).caffeineMg,0);
      assert.equal((await conn.query('SELECT COUNT(*) n FROM menu_option_caffeine WHERE price_id IN(?,?)',[ids[0],ids[1]]))[0][0].n,0);
      // P2: owner 110 -> null BEFORE first application must not be filled again.
      let latte=(await menus()).find(m=>m.id===ids[2]);
      latte=await call('/api/owner/menus/'+ids[2],'PATCH',{caffeineMg:110,revision:latte.revision});
      assert.equal(latte.caffeineMg,110);
      latte=await call('/api/owner/menus/'+ids[2],'PATCH',{caffeineMg:null,revision:latte.revision});
      assert.equal(latte.caffeineMg,null);
      const clearedBefore=(await conn.query('SELECT * FROM menu_option_caffeine WHERE price_id=?',[ids[2]]))[0];
      assert.equal(clearedBefore[0].caffeine_mg,null);
      assert.equal(clearedBefore[0].caffeine_present,null);
      assert.equal(clearedBefore[0].source_url,null);
      await firstApply020();
      assert.equal((await menus()).find(m=>m.id===ids[2]).caffeineMg,null);
      assert.deepEqual((await conn.query('SELECT * FROM menu_option_caffeine WHERE price_id=?',[ids[2]]))[0],clearedBefore);
      await conn.query(sql);
      assert.equal((await menus()).find(m=>m.id===ids[2]).caffeineMg,null);
      assert.deepEqual((await conn.query('SELECT * FROM menu_option_caffeine WHERE price_id=?',[ids[2]]))[0],clearedBefore);
      let menu=(await menus()).find(m=>m.id===ids[2]);
      await call('/api/owner/menus/'+ids[2],'PATCH',{caffeineMg:null,revision:menu.revision});
      await deploy(conn,opts,()=>{});
      assert.equal((await menus()).find(m=>m.id===ids[2]).caffeineMg,null);
      // Direct SQL replay must preserve a later known owner value, including zero.
      await conn.query('UPDATE menu_option_caffeine SET caffeine_mg=0 WHERE price_id=?',[ids[3]]);
      await conn.query(sql);
      assert.equal((await menus()).find(m=>m.id===ids[3]).caffeineMg,0);
    }finally{
      if(server){server.closeAllConnections();await new Promise(resolve=>server.close(resolve));}
      if(pool)await pool.end();
      await conn.query(`DROP DATABASE IF EXISTS ${db}`);await conn.end();
    }
  });
