process.env.NODE_ENV='test';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {discountFor}=require('../dist/modules/commerce/coupons');
const {isReceiptNonMenu}=require('../dist/modules/receipts/lineItems');
test('쿠폰 할인은 소유자·매장·유효기간·예약·최소금액을 검증하고 1원 이상을 결제한다',()=>{
 const coupon={user_id:1,cafe_id:10,status:'ACTIVE',valid_until:new Date(Date.now()+86400000),min_spend:2000,discount_type:'FIXED',discount_value:1000};
 assert.equal(discountFor(coupon,1,'10',2500),1000);
 assert.equal(discountFor({...coupon,discount_value:9999},1,'10',2500),2499);
 assert.equal(discountFor({...coupon,discount_type:'PERCENT',discount_value:10},1,'10',2501),250);
 for(const change of [{user_id:2},{cafe_id:11},{status:'USED'},{claimed_order:'order'},{valid_until:new Date(0)},{min_spend:3000},{discount_type:'FREE_ITEM'}])
  assert.throws(()=>discountFor({...coupon,...change},1,'10',2500));
});
test('포장용품·할인·합계는 제외하고 실제 상품명은 보존한다',()=>{
 for(const name of ['일회용 컵','1회용컵','컵 보증금','멤버십 할인','총합계']) assert.equal(isReceiptNonMenu(name),true,name);
 for(const name of ['컵빙수','아메리카노','캐리어 라떼','컵케이크']) assert.equal(isReceiptNonMenu(name),false,name);
});
