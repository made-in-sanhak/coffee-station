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

test('자연어 메뉴 검색은 메뉴 단독과 가격·매장 특징을 함께 서명한다', async () => {
  const menuOnly = await prepareProductChat('1', '아메리카노 파는 카페');
  assert.equal(menuOnly.status, 'AWAITING_CONFIRMATION');
  assert.equal(confirmProductChat('1', menuOnly.proposalId).menuName, '아메리카노');

  const combined = await prepareProductChat('1', '바닐라 라떼 5천 원 이하인 조용한 카페 찾아줘');
  assert.equal(combined.status, 'AWAITING_CONFIRMATION');
  assert.equal(combined.evidence.menuName, '바닐라 라떼');
  assert.deepEqual(confirmProductChat('1', combined.proposalId), {
    maxPrice: 5000, purpose: null, tastes: [], menuName: '바닐라 라떼', features: ['QUIET'],
  });
});

test('메뉴명이 원문 근거와 다르면 거부하고, 모의 모드는 여러 메뉴와 제외 요청을 되묻는다', async () => {
  await assert.rejects(prepareProductChat('1', '아메리카노 파는 카페', async () => ({
    conditions: {maxPrice: null, purpose: null, tastes: [], menuName: '카페라떼'},
    evidence: {menuName: '아메리카노'}, unresolved: [],
  })), error => error.status === 502);
  for (const message of ['아메리카노랑 카페라떼 파는 카페', '아메리카노 빼고 추천해줘']) {
    const proposal = await prepareProductChat('1', message);
    assert.equal(proposal.status, 'NEEDS_CLARIFICATION');
    assert.throws(() => confirmProductChat('1', proposal.proposalId), error => error.status === 409);
  }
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

test('기본 모의 추출은 금액 전체를 읽고, 해석할 수 없는 금액은 확정하지 않는다',async()=>{
  for (const [message,maxPrice] of [['1.5만 원 이하 조용한 곳',15000],['1만 5천 원 이하 조용한 곳',15000],
    ['15,000원 이하 넓은 카페 찾아줘',15000],['4,500원 미만 라떼',4499],['디카페인 라떼 만 원 이하',10000],['조용한 곳만 5천원 이하',5000]]) {
    const proposal=await prepareProductChat('1',message);
    assert.equal(proposal.status,'AWAITING_CONFIRMATION',message);
    assert.equal(proposal.conditions.maxPrice,maxPrice,message);
  }
  const broken=await prepareProductChat('1','1.2.3만원 이하 조용한 곳');
  assert.equal(broken.status,'NEEDS_CLARIFICATION');
  assert.equal(broken.conditions.maxPrice,null);
  assert.throws(()=>confirmProductChat('1',broken.proposalId),e=>e.status===409);
});

test('기본 모의 추출은 인식한 구간 밖에 처리하지 못한 조건이 남으면 되묻는다',async()=>{
  const proposal=await prepareProductChat('1','창가 자리 있는 조용한 카페');
  assert.equal(proposal.status,'NEEDS_CLARIFICATION');
  assert.ok(proposal.unresolved.some(x=>x.includes('창가')));
  assert.throws(()=>confirmProductChat('1',proposal.proposalId),e=>e.status===409);
  for (const message of ['오후 3시까지 여는 곳','콘센트 없어도 되는 조용한 곳','시끄러운 곳'])
    assert.equal((await prepareProductChat('1',message)).status,'NEEDS_CLARIFICATION',message);
  // 일반 표현만 남으면 띄어쓰기가 없어도 확인 단계로 간다.
  for (const message of ['조용한곳 추천','콘센트랑 와이파이 있는 곳','공부하기 좋은 카페 추천해줘','주차 가능한 카페 있을까요?'])
    assert.equal((await prepareProductChat('1',message)).status,'AWAITING_CONFIRMATION',message);
});

test('특징 근거는 원문의 해당 절 문맥으로 다시 판정한다',async()=>{
  const quiet=await prepareProductChat('1','시끄럽지 않은 곳 추천해줘');
  assert.equal(quiet.status,'AWAITING_CONFIRMATION');
  assert.deepEqual(quiet.conditions.features,['QUIET']);
  assert.equal(quiet.evidence.features,'시끄럽지 않');
  // 추출기가 근거를 잘라 보내도 원문 문맥이 긍정이면 남긴다.
  const cut=await prepareProductChat('1','시끄럽지 않은 곳 추천해줘',async()=>({
    conditions:{maxPrice:null,purpose:null,tastes:[],features:['QUIET']},evidence:{features:'시끄'},unresolved:[],
  }));
  assert.equal(cut.status,'AWAITING_CONFIRMATION');
  assert.deepEqual(cut.conditions.features,['QUIET']);
  // 근거가 명사만 가리켜도 원문 문맥이 부정이면 뺀다.
  const outlet=await prepareProductChat('1','콘센트는 필요 없고 조용한 곳 추천해줘',async()=>({
    conditions:{maxPrice:null,purpose:null,tastes:[],features:['OUTLET','QUIET']},evidence:{features:'콘센트는 필요 없고 조용'},unresolved:[],
  }));
  assert.equal(outlet.status,'NEEDS_CLARIFICATION');
  assert.deepEqual(outlet.conditions.features,['QUIET']);
  const bare=await prepareProductChat('1','콘센트는 필요 없고 조용한 곳 추천해줘',async()=>({
    conditions:{maxPrice:null,purpose:null,tastes:[],features:['OUTLET']},evidence:{features:'콘센트'},unresolved:[],
  }));
  assert.equal(bare.status,'NEEDS_CLARIFICATION');
  assert.throws(()=>confirmProductChat('1',bare.proposalId),e=>e.status===409);
});

test('인식한 서술어의 활용 어미는 미지원 조건으로 보지 않고, 실제로 남은 조건만 되묻는다',async()=>{
  const wifi=await prepareProductChat('1','와이파이가 있어요?');
  assert.equal(wifi.status,'AWAITING_CONFIRMATION');
  assert.deepEqual(wifi.conditions.features,['WIFI']);
  const three=await prepareProductChat('1','콘센트와 와이파이가 있어서 조용한 곳 추천해줘');
  assert.equal(three.status,'AWAITING_CONFIRMATION');
  assert.deepEqual(three.conditions.features,['OUTLET','QUIET','WIFI']);
  assert.deepEqual(three.unresolved,[]);
  for (const message of ['주차 되나요?','조용한 곳 있을까요?','노트북 하기 좋아요?','콘센트, 와이파이 있는 카페','시끄럽지 않았으면 좋겠어요'])
    assert.equal((await prepareProductChat('1',message)).status,'AWAITING_CONFIRMATION',message);
  for (const message of ['창가 자리 있는 조용한 카페','콘센트 있는 창가 자리 있어요?']) {
    const proposal=await prepareProductChat('1',message);
    assert.equal(proposal.status,'NEEDS_CLARIFICATION',message);
    assert.ok(proposal.unresolved.some(x=>x.includes('창가')),message);
  }
});

test('인식한 특징의 서술어 전체(잘 되나요·했으면)를 처리하고, 다른 조건은 계속 되묻는다',async()=>{
  for (const [message,features] of [['와이파이가 잘 되나요?',['WIFI']],['조용했으면 좋겠어요',['QUIET']],
    ['와이파이 잘 터지나요?',['WIFI']],['주차가 됐으면 해요',['PARKING']],['콘센트 많았으면 해요',['OUTLET']]]) {
    const proposal=await prepareProductChat('1',message);
    assert.equal(proposal.status,'AWAITING_CONFIRMATION',message);
    assert.deepEqual(proposal.conditions.features,features,message);
    assert.deepEqual(proposal.unresolved,[],message);
  }
  for (const message of ['와이파이가 잘 되는 창가 자리','창가 자리가 있으면 좋겠어요 조용한 곳','고기 맛있는 조용한 곳']) {
    const proposal=await prepareProductChat('1',message);
    assert.equal(proposal.status,'NEEDS_CLARIFICATION',message);
    assert.throws(()=>confirmProductChat('1',proposal.proposalId),e=>e.status===409);
  }
});
