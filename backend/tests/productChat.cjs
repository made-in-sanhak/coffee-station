const {test}=require('node:test');
const assert=require('node:assert/strict');
process.env.NODE_ENV='test';
process.env.MVP_CATALOG_MODE='mysql-seed';
const {prepareProductChat,confirmProductChat}=require('../dist/modules/recommendations/productChat');

test('selected chips fill conditions absent from natural language and survive confirmation',async()=>{
  const proposal=await prepareProductChat('1','우유 포함',async()=>({
    conditions:{maxPrice:null,purpose:null,tastes:['MILK']},evidence:{tastes:'우유 포함'},unresolved:[],
  }),{lat:37.62,lng:126.83},{maxPrice:3000,purpose:'DRIVE_THRU',tastes:['DECAF']});
  assert.equal(proposal.status,'AWAITING_CONFIRMATION');
  assert.deepEqual(confirmProductChat('1',proposal.proposalId),{
    maxPrice:3000,purpose:'DRIVE_THRU',tastes:['DECAF','MILK'],lat:37.62,lng:126.83,
  });
  assert.deepEqual(proposal.evidence,{tastes:'우유 포함'});
});

test('explicit natural-language budget overrides chips and tastes are deduplicated',async()=>{
  const proposal=await prepareProductChat('1','5천 원 이하 디카페인 메뉴를 찾아줘',undefined,undefined,
    {maxPrice:3000,purpose:null,tastes:['MILK','DECAF']});
  assert.deepEqual(confirmProductChat('1',proposal.proposalId),{
    maxPrice:5000,purpose:null,tastes:['MILK','DECAF'],
  });
});

test('사용자가 고른 이동 시간과 위치가 서명된 조건에 남는다',async()=>{
  const location={lat:37.62,lng:126.83};
  const proposal=await prepareProductChat('1','5천 원 이하 디카페인 메뉴를 찾아줘',undefined,location,
    {...location,travelMode:'walk',travelMinutes:5});
  assert.deepEqual(confirmProductChat('1',proposal.proposalId),{
    maxPrice:5000,purpose:null,tastes:['DECAF'],...location,travelMode:'walk',travelMinutes:5,
  });
});

test('invalid selected conditions fail before invoking the provider',async()=>{
  let calls=0;
  await assert.rejects(prepareProductChat('1','추천',async()=>{calls++;},undefined,
    {maxPrice:3000,tastes:['SWEET']}),e=>e.status===422);
  assert.equal(calls,0);
});

test('selected chips never bypass unresolved natural-language conditions',async()=>{
  const proposal=await prepareProductChat('1','산미 적은 커피를 찾아줘',undefined,undefined,
    {maxPrice:3000,tastes:['MILK']});
  assert.equal(proposal.conditions.maxPrice,3000);
  assert.equal(proposal.status,'NEEDS_CLARIFICATION');
  assert.throws(()=>confirmProductChat('1',proposal.proposalId),e=>e.status===409);
});

test('natural language requires confirmation and preserves supported evidence',async()=>{
  const proposal=await prepareProductChat('1','5천 원 이하 디카페인 메뉴를 찾아줘',undefined,{lat:37.62,lng:126.83});
  assert.equal(proposal.status,'AWAITING_CONFIRMATION');
  assert.deepEqual(confirmProductChat('1',proposal.proposalId),{maxPrice:5000,purpose:null,tastes:['DECAF'],lat:37.62,lng:126.83});
  assert.throws(()=>confirmProductChat('1',proposal.proposalId+'x'),e=>e.status===409);
});

test('unsupported requests stay unresolved and never search',async()=>{
  const proposal=await prepareProductChat('1','산미 적은 커피를 찾아줘');
  assert.equal(proposal.status,'NEEDS_CLARIFICATION');
  assert.throws(()=>confirmProductChat('1',proposal.proposalId),e=>e.status===409);
});

test('provider invented evidence and invalid conditions fail closed',async()=>{
  await assert.rejects(prepareProductChat('1','디카페인',async()=>({
    conditions:{maxPrice:5000,purpose:null,tastes:['DECAF']},
    evidence:{maxPrice:'5천 원',tastes:'디카페인'},unresolved:[],
  })),e=>e.status===502);
  await assert.rejects(prepareProductChat('1','산미 적은',async()=>({
    conditions:{maxPrice:null,purpose:null,tastes:['LOW_ACIDITY']},evidence:{},unresolved:[],
  })),e=>e.status===502);
});

test('매장 특징 요청은 확인 대기로 가고, 확인한 뒤에도 features가 서명된 조건에 남는다',async()=>{
  // Claude 키 없이 모의 추출(특징 사전)으로 목표 문장을 확인한다.
  const proposal=await prepareProductChat('1','콘센트 있고 조용한 곳 있으면 추천해줘');
  assert.equal(proposal.status,'AWAITING_CONFIRMATION');
  assert.deepEqual(proposal.unresolved,[]);
  assert.deepEqual(proposal.conditions.features,['OUTLET','QUIET']);
  assert.equal(proposal.evidence.features,'콘센트 있고 조용');
  assert.deepEqual(confirmProductChat('1',proposal.proposalId),{
    maxPrice:null,purpose:null,tastes:[],features:['OUTLET','QUIET'],
  });
});

test('칩으로 고른 특징과 자연어 특징을 합치고 중복은 하나로 남긴다',async()=>{
  const proposal=await prepareProductChat('1','노트북 하기 좋은 조용한 곳',async()=>({
    conditions:{maxPrice:null,purpose:null,tastes:[],features:['WORK','QUIET']},
    evidence:{features:'노트북 하기 좋은 조용'},unresolved:[],
  }),undefined,{maxPrice:4000,purpose:null,tastes:[],features:['QUIET','OUTLET']});
  assert.deepEqual(confirmProductChat('1',proposal.proposalId),{
    maxPrice:4000,purpose:null,tastes:[],features:['QUIET','OUTLET','WORK'],
  });
});

test('특징이 없으면 조건에 features 키가 생기지 않는다',async()=>{
  const proposal=await prepareProductChat('1','우유 포함',async()=>({
    conditions:{maxPrice:null,purpose:null,tastes:['MILK'],features:[]},evidence:{tastes:'우유 포함'},unresolved:[],
  }));
  assert.equal(Object.hasOwn(confirmProductChat('1',proposal.proposalId),'features'),false);
});

test('특징의 근거가 원문에 없거나 모르는 특징이면 거부한다',async()=>{
  await assert.rejects(prepareProductChat('1','조용한 곳',async()=>({
    conditions:{maxPrice:null,purpose:null,tastes:[],features:['QUIET']},evidence:{},unresolved:[],
  })),e=>e.status===502);
  await assert.rejects(prepareProductChat('1','조용한 곳',async()=>({
    conditions:{maxPrice:null,purpose:null,tastes:[],features:['QUIET']},evidence:{features:'한적한'},unresolved:[],
  })),e=>e.status===502);
  await assert.rejects(prepareProductChat('1','뷰가 좋은 곳',async()=>({
    conditions:{maxPrice:null,purpose:null,tastes:[],features:['VIEW']},evidence:{features:'뷰가 좋은'},unresolved:[],
  })),e=>e.status===502);
});

test('산미처럼 지원하지 않는 조건이 섞이면 특징이 있어도 확인 단계로 가지 않는다',async()=>{
  const proposal=await prepareProductChat('1','산미 적고 조용한 곳',async()=>({
    conditions:{maxPrice:null,purpose:null,tastes:[],features:['QUIET']},
    evidence:{features:'조용'},unresolved:['산미 적고'],
  }));
  assert.equal(proposal.status,'NEEDS_CLARIFICATION');
  assert.throws(()=>confirmProductChat('1',proposal.proposalId),e=>e.status===409);
});

test('기본 모의 추출은 특징과 함께 쓴 예산·취향을 버리지 않는다',async()=>{
  const proposal=await prepareProductChat('1','조용하고 5천 원 이하 디카페인 메뉴를 찾아줘');
  assert.equal(proposal.status,'AWAITING_CONFIRMATION');
  assert.deepEqual(proposal.evidence,{maxPrice:'5천 원 이하',tastes:'디카페인',features:'조용'});
  assert.deepEqual(confirmProductChat('1',proposal.proposalId),{
    maxPrice:5000,purpose:null,tastes:['DECAF'],features:['QUIET'],
  });
});

test('기본 모의 추출도 처리하지 못한 표현이 섞이면 되묻는다',async()=>{
  const proposal=await prepareProductChat('1','산미 적고 조용한 곳');
  assert.equal(proposal.status,'NEEDS_CLARIFICATION');
  assert.ok(proposal.unresolved.some(x=>x.includes('산미')));
  assert.throws(()=>confirmProductChat('1',proposal.proposalId),e=>e.status===409);
  for (const message of ['3천 원 이상 라떼','아이스 디카페인','우유 빼고 조용한 곳']) {
    const p=await prepareProductChat('1',message);
    assert.equal(p.status,'NEEDS_CLARIFICATION',message);
  }
});

test('근거가 일부 특징만 뒷받침하면 나머지 특징은 빼고 되묻는다',async()=>{
  const proposal=await prepareProductChat('1','조용한 카페 추천해줘',async()=>({
    conditions:{maxPrice:null,purpose:null,tastes:[],features:['QUIET','PARKING']},
    evidence:{features:'조용한'},unresolved:[],
  }));
  assert.equal(proposal.status,'NEEDS_CLARIFICATION');
  assert.deepEqual(proposal.conditions.features,['QUIET']);
  assert.ok(proposal.unresolved.some(x=>x.includes('주차')));
  assert.throws(()=>confirmProductChat('1',proposal.proposalId),e=>e.status===409);
  // 근거 문장이 특징을 원하지 않는다고 말하면 그 특징도 뺀다.
  const negated=await prepareProductChat('1','콘센트 없어도 되는 조용한 곳',async()=>({
    conditions:{maxPrice:null,purpose:null,tastes:[],features:['OUTLET','QUIET']},
    evidence:{features:'콘센트 없어도 되는 조용'},unresolved:[],
  }));
  assert.equal(negated.status,'NEEDS_CLARIFICATION');
  assert.deepEqual(negated.conditions.features,['QUIET']);
});
