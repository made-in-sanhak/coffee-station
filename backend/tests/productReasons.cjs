const {test,afterEach}=require('node:test');
const assert=require('node:assert/strict');
process.env.NODE_ENV='test';
process.env.EXTRACTION_MODE='claude';
process.env.ANTHROPIC_API_KEY='test-key';
const {llm}=require('../dist/common/llm');
const {explainProducts}=require('../dist/modules/recommendations/productReasons');

const original=llm.extract;
afterEach(()=>{llm.extract=original;});
const base={mode:'rules',notice:'시연 가격',items:[{
  cafe:{id:'11',name:'카페',distance:100},
  matchedMenu:{id:'101',price:3000},reasons:['DB 확인 가격 3000원'],score:0,
}]};
const provider=reason=>{
  llm.extract=async request=>{
    assert.equal(request.user.includes('test-key'),false);
    return {reasons:[{id:'101',reason}]};
  };
};

test('AI can select an evidenced sentence without changing rank or price',async()=>{
  provider('매장까지의 직선거리는 약 100m입니다.');
  const result=await explainProducts(base);
  assert.equal(result.mode,'ai');
  assert.equal(result.items[0].matchedMenu.price,3000);
  assert.equal(result.items[0].reasons[0],'매장까지의 직선거리는 약 100m입니다.');
});

test('invented reason and provider failure fall back to DB sentence',async()=>{
  provider('오늘 50% 할인합니다.');
  assert.deepEqual(await explainProducts(base),base);
  llm.extract=async()=>{throw Error('provider');};
  assert.deepEqual(await explainProducts(base),base);
  llm.extract=async()=>null;
  assert.deepEqual(await explainProducts(base),base);
});

const withoutLocation={...base,items:base.items.map(item=>({...item,cafe:{id:'11',name:'카페'}}))};

test('missing reason without location falls back instead of returning an empty AI reason',async()=>{
  provider(undefined);
  const result=await explainProducts(withoutLocation);
  assert.deepEqual(result,withoutLocation);
  assert.deepEqual(JSON.parse(JSON.stringify(result)).items[0].reasons,['DB 확인 가격 3000원']);
});

test('blank and non-string reasons always fall back with and without location',async()=>{
  for (const result of [base,withoutLocation]) {
    for (const reason of [undefined,null,'','   ',0,false,{},[]]) {
      provider(reason);
      assert.deepEqual(await explainProducts(result),result);
    }
  }
});

test('valid price reason without location still succeeds without changing DB facts',async()=>{
  provider('DB 확인 가격 3000원');
  const result=await explainProducts(withoutLocation);
  assert.equal(result.mode,'ai');
  assert.deepEqual(result.items,withoutLocation.items);
});

test('one missing reason discards the entire AI selection and preserves all DB results',async()=>{
  const result={...withoutLocation,items:[...withoutLocation.items,{
    cafe:{id:'12',name:'두 번째 카페'},matchedMenu:{id:'102',price:4000},
    reasons:['DB 확인 가격 4000원'],score:0,
  }]};
  llm.extract=async()=>({reasons:[{id:'101',reason:'DB 확인 가격 3000원'},{id:'102'}]});
  assert.deepEqual(await explainProducts(result),result);
});
