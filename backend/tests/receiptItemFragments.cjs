process.env.NODE_ENV = 'test';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { parseReceipt } = require('../dist/modules/receipts/model');
const { mergeReceiptItemFragments } = require('../dist/modules/receipts/itemFragments');
const f = (value, y) => ({text:String(value),formatted:{value},...(y===undefined?{}:{boundingPolys:[{vertices:[{x:10,y},{x:90,y},{x:90,y:y+20},{x:10,y:y+20}]}]})});
const payload = (...groups) => ({images:[{inferResult:'SUCCESS',receipt:{result:{
  storeInfo:{name:f('메가MGC커피 행신역점')}, totalPrice:{price:f(1700)},
  subResults:groups.map(items=>({items})),
}}}]});
const parse = (...groups) => parseReceipt(payload(...groups)).items;
const parseStrict = (...groups) => { const input=payload(...groups); delete input.images[0].receipt.result.totalPrice; return parseReceipt(input).items; };
const expected = (menuName,quantity,unitPrice) => ({menuName,quantity,unitPrice,caffeineMg:null});

test('screenshot regression: name-only and count/amount-only become one editable item',()=>{
  const input=payload([{name:f('(HOT)아메리카노')},{count:f(1),price:{price:f('1,700')}}]);
  const before=structuredClone(input);
  const draft=parseReceipt(input);
  assert.deepEqual(draft.items,[expected('(HOT)아메리카노',1,1700)]);
  assert.equal(draft.total,1700);
  assert.equal(draft.verified,false);
  assert.deepEqual(input,before);
  // Existing APK form reads menuName, quantity, and unitPrice*quantity without a new field.
  assert.equal(draft.items[0].quantity*draft.items[0].unitPrice,1700);
});
test('one group, three complementary fragments and reverse order preserve quantity and zero',()=>{
  assert.deepEqual(parse([{price:{price:f(6000)}},{name:f('라떼')},{count:f(2)}]),[expected('라떼',2,3000)]);
  assert.deepEqual(parse([{name:f('무료 샷')},{count:f(1)},{price:{price:f(0)}}]),[expected('무료 샷',1,0)]);
  assert.deepEqual(parse([{name:f('라떼'),count:f(2)},{price:{price:f(6000)}}]),[expected('라떼',2,3000)]);
});
test('column-order OCR uses geometry rather than nearest array index, even across groups',()=>{
  const a={name:f('아메리카노',100)},b={name:f('라떼',180)};
  const pa={count:f(1,100),price:{price:f(1700,100)}};
  const pb={count:f(2,180),price:{price:f(6000,180)}};
  assert.deepEqual(parse([a,b],[pb,pa]),[expected('아메리카노',1,1700),expected('라떼',2,3000)]);
});
test('missing quantity or a non-divisible total stays explicit, never invent a quantity/rounded unit price',()=>{
  assert.deepEqual(parse([{name:f('커피')},{price:{price:f(1700)}}]),[{...expected('커피',null,null),lineTotal:1700}]);
  assert.deepEqual(parse([{name:f('커피')},{count:f(3),price:{price:f(1700)}}]),[{...expected('커피',3,null),lineTotal:1700}]);
});
test('ambiguous multi-menu groups without geometry do not pair by order',()=>{
  const input=[{name:f('아메리카노')},{name:f('라떼')},{count:f(1),price:{price:f(1700)}},{count:f(2),price:{price:f(6000)}}];
  assert.equal(parse(input).length,4);
  assert.deepEqual(parse(input)[0],expected('아메리카노',null,null));
});
test('conflicting numeric candidates, another group, and contradictory geometry remain separate',()=>{
  assert.equal(parse([{name:f('커피')},{price:{price:f(1700)}},{price:{price:f(2000)}}]).length,3);
  assert.equal(parseStrict([{name:f('커피')}],[{count:f(1),price:{price:f(1700)}}]).length,2);
  assert.equal(parseStrict([{name:f('커피',100)},{count:f(1,180),price:{price:f(1700,180)}}]).length,2);
  assert.equal(parseStrict([{name:f('커피',100)},{count:f(1,100),price:{price:f(1700,180)}}]).length,2);
});
test('complete items are not enriched with another item price, and exclusions block coordinate-free guesses',()=>{
  assert.equal(parse([{name:f('커피'),count:f(1),price:{price:f(1700)}},{price:{unitPrice:f(2000)}}]).length,2);
  assert.equal(parse([{name:f('커피')},{name:f('합계')},{count:f(1),price:{price:f(1700)}}]).length,2);
  assert.equal(parse([{name:f('커피')},{name:f('일회용 컵'),count:f(1),price:{price:f(100)}}]).length,1);
});
test('two same-line anchors and duplicate quantity fragments remain unresolved',()=>{
  assert.equal(parse([{name:f('커피',100)},{name:f('라떼',100)},{count:f(1,100),price:{price:f(1700,100)}}]).length,3);
  assert.equal(parse([{name:f('커피')},{count:f(1)},{count:f(2)}]).length,3);
});
test('a complete same-line menu still makes the destination ambiguous',()=>{
  const input=[{name:f('커피',100),count:f(1,100),price:{price:f(1700,100)}},
    {name:f('라떼',100)},{count:f(2,100),price:{price:f(6000,100)}}];
  const items=parse(input);
  assert.equal(items.length,3);
  assert.deepEqual(items[1],expected('라떼',null,null));
});
test('missing name geometry does not permit contradictory numeric rows',()=>{
  assert.equal(parseStrict([{name:f('커피')},{count:f(1,100),price:{price:f(1700,180)}}]).length,2);
  assert.equal(parseStrict([{name:f('커피')},{count:f(1,100)},{price:{price:f(1700,180)}}]).length,3);
  // Consistent numeric positions still allow the existing single-menu fallback.
  assert.deepEqual(parse([{name:f('커피')},{count:f(1,100)},{price:{price:f(1700,100)}}]),[expected('커피',1,1700)]);
});
test('separate unit-price and total fragments never discard a conflicting amount',()=>{
  const items=parse([{name:f('커피'),count:f(2)},{price:{price:f(6000)}},{price:{unitPrice:f(1700)}}]);
  assert.deepEqual(items,[expected('커피',2,null),{...expected('',null,null),lineTotal:6000},expected('',null,1700)]);
});
test('invalid or oversized fragments stay untouched and never bypass item checks',()=>{
  assert.equal(parse([{name:f('커피')},{count:f(101),price:{price:f(1700)}}]).length,2);
  const large=Array.from({length:501},()=>({name:f('커피')}));
  assert.deepEqual(mergeReceiptItemFragments([large]),large);
});

test('scan service returns grouped legacy fields after one mocked OCR request',async()=>{
  const {scanReceipt}=require('../dist/routes/receipts');
  const {mkdtemp,rm,rmdir}=require('node:fs/promises');
  const os=require('node:os'),path=require('node:path');
  const directory=await mkdtemp(path.join(os.tmpdir(),'coffee-fragments-'));
  const month='2026-12';let calls=0;
  try{
    const draft=await scanReceipt({type:'image/jpeg',base64:Buffer.from([255,216,255,217]).toString('base64')},
      {url:new URL('https://fixture.apigw.ntruss.com/document/receipt'),secret:'test-only',budget:{directory,month,limit:1}},
      async()=>{calls++;return Response.json(payload([{name:f('(HOT)아메리카노')},{count:f(1),price:{price:f(1700)}}]));});
    assert.equal(calls,1);
    assert.deepEqual(draft.items,[expected('(HOT)아메리카노',1,1700)]);
    assert.equal(draft.total,1700);
  }finally{
    await rm(path.join(directory,month,'1'),{force:true});
    await rmdir(path.join(directory,month));await rmdir(directory);
  }
});

test('excluded names block same-line cross-group numeric reassignment to a drink',()=>{
  const positioned=(value,x)=>({text:String(value),formatted:{value},boundingPolys:[{vertices:[
    {x,y:100},{x:x+80,y:100},{x:x+80,y:120},{x,y:120}]}]});
  for(const excluded of ['일회용컵','할인','합계']){
    const before=payload([{name:positioned('아메리카노',10)}],[
      {name:positioned(excluded,300)},
      {count:positioned(1,500),price:{price:positioned(100,600)}},
    ]);
    const snapshot=structuredClone(before);
    assert.deepEqual(parseReceipt(before).items,[expected('아메리카노',null,null),expected('',1,100)]);
    assert.deepEqual(before,snapshot);
  }
});
test('a uniquely positioned excluded fragment is reconstructed then excluded, while the drink stays correct',()=>{
  const groups=[{name:f('아메리카노',100)},{name:f('일회용컵',180)}];
  const fragments=[{count:f(1,180),price:{price:f(100,180)}},{count:f(1,100),price:{price:f(1700,100)}}];
  assert.deepEqual(parse(groups,fragments),[expected('아메리카노',1,1700)]);
});
test('a full excluded row also blocks a competing fragment from an incomplete same-line drink',()=>{
  const items=parse([{name:f('아메리카노',100)}],[
    {name:f('일회용컵',100),count:f(1,100),price:{price:f(100,100)}},
    {count:f(1,100),price:{price:f(100,100)}},
  ]);
  assert.deepEqual(items,[expected('아메리카노',null,null),expected('',1,100)]);
});

test('single-product receipt reconciles cross-group and vertically separated fragments for existing APK',()=>{
  for (const groups of [
    [[{count:f(1),price:{price:f(1700)}}],[{name:f('(HOT)아메리카노')}]],
    [[{name:f('(HOT)아메리카노',100)}],[{count:f(1,180)}],[{price:{price:f(1700,240)}}]],
  ]) {
    const input=payload(...groups), before=structuredClone(input);
    const draft=parseReceipt(input);
    assert.deepEqual(draft.items,[expected('(HOT)아메리카노',1,1700)]);
    assert.deepEqual(input,before);
    assert.equal(draft.verified,false);
  }
});

test('single-product fallback preserves observed multiple cups and consistent unit/line prices',()=>{
  const groups=[[{name:f('라떼',100)}],[{count:f(2,200)}],[{price:{price:f(6000,300),unitPrice:f(3000,300)}}]];
  assert.deepEqual(mergeReceiptItemFragments(groups,6000).map(i=>[i.name.text,i.count.text,i.price.price.text,i.price.unitPrice.text]),
    [['라떼','2','6000','3000']]);
  assert.equal(mergeReceiptItemFragments([[{name:f('무료커피')}],[{count:f(1),price:{price:f(0)}}]],0).length,1);
  assert.equal(mergeReceiptItemFragments([[{name:f('라떼')}],[{count:f(2),price:{unitPrice:f(3000)}}]],6000).length,1);
});

test('receipt-wide fallback refuses ambiguous or unsupported evidence',()=>{
  const name={name:f('커피')}, number={count:f(1),price:{price:f(1700)}};
  for (const [groups,total] of [
    [[[name],[number]],1800],
    [[[name],[number]],null],
    [[[name],[{price:{price:f(1700)}}]],1700],
    [[[name],[{count:f(1)}]],1700],
    [[[name],[number,{count:f(2)}]],1700],
    [[[name],[number,{price:{unitPrice:f(2000)}}]],1700],
    [[[name],[{...number,code:f('another-sku')}]],1700],
    [[[name,{name:f('라떼')}],[number]],1700],
    [[[name,{name:f('할인')}],[number]],1700],
    [[[name,{name:f('일회용컵')}],[number]],1700],
  ]) {
    const before=structuredClone(groups);
    assert.ok(mergeReceiptItemFragments(groups,total).length>1);
    assert.deepEqual(groups,before);
  }
});