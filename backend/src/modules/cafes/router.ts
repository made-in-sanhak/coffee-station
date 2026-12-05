import { assertProductionDemo } from '../../config/productionDemo';
import {Router} from 'express';
import {pool} from '../../config/db';
import {env} from '../../config/env';
import {AppError} from '../../common/AppError';
import {ok} from '../../common/response';
import {distanceMeters} from '../recommendations/repository';
import {getCafe,getCafeMenus,listCafes} from './directory';

type Select = (sql:string,params:(string|number)[])=>Promise<Record<string,unknown>[]>;
const select:Select = async(sql,params)=>{
  const [rows]=await pool.query({sql,timeout:5000},params);
  return rows as Record<string,unknown>[];
};
export async function nearby(q:Record<string,unknown>,query:Select=select) {
  const number=(key:string,min:number,max:number)=>{
    const raw=q[key];
    if(typeof raw!=='string'||!raw.trim()||!Number.isFinite(Number(raw))||Number(raw)<min||Number(raw)>max)
      throw new AppError(422,`잘못된 지도 조건: ${key}`);
    return Number(raw);
  };
  if(Object.keys(q).some(k=>!['latitude','longitude','radius','menu','size','temperature','sort'].includes(k)))
    throw new AppError(422,'지원하지 않는 지도 조건입니다.');
  const latitude=number('latitude',-90,90),longitude=number('longitude',-180,180),radius=number('radius',1,5000);
  const names:Record<string,string>={'아메리카노':'아메리카노','아이스 아메리카노':'아메리카노','카페라떼':'카페라떼','아이스 카페라떼':'카페라떼'};
  if(typeof q.menu!=='string'||!names[q.menu]||!['HOT','ICE'].includes(String(q.temperature))
    ||q.size!==undefined&&(typeof q.size!=='string'||!q.size.trim()||q.size.length>40)||!['price','distance'].includes(String(q.sort??'price'))
    ||String(q.menu).startsWith('아이스')&&q.temperature!=='ICE') throw new AppError(422,'메뉴·온도·사이즈·정렬을 확인하세요.');
  // Bounding square first; exact radius below. Fetch cap+1 and reject rather than silently truncate stores.
  const latDelta=radius/110000, lngDelta=radius/(110000*Math.max(0.001,Math.cos(latitude*Math.PI/180)));
  const sizeFilter=q.size===undefined?'':' AND BINARY p.size=BINARY ?';
  const params:(string|number)[]=[names[q.menu],String(q.temperature)];
  if(typeof q.size==='string') params.push(q.size);
  params.push(latitude-latDelta,latitude+latDelta,longitude-lngDelta,longitude+lngDelta);
  let rows:Record<string,unknown>[];
  try { rows=await query(`SELECT CAST(c.cafe_id AS CHAR) AS cafe_id,c.name,c.address,
    c.latitude,c.longitude,c.kakao_place_id,CAST(p.price_id AS CHAR) AS offer_id,m.standard_name,
    p.size,p.option_name,p.price,p.price_scope,p.source,DATE_FORMAT(p.verified_at,'%Y-%m-%d') checkedAt FROM cafes c
    JOIN menu_prices p ON p.cafe_id=c.cafe_id JOIN menus m ON m.menu_id=p.menu_id
    WHERE p.source IN ('DEMO','OWNER') AND p.sale_status='ON_SALE' AND p.price>=0
    AND m.standard_name=? AND m.brand_id IS NULL AND m.is_decaf=0
    AND p.option_name=?${sizeFilter}
    AND c.latitude BETWEEN ? AND ? AND c.longitude BETWEEN ? AND ?
    ORDER BY c.cafe_id,p.price,p.price_id LIMIT 1001`,
    params);
  } catch {throw new AppError(503,'지도 매장 정보를 조회할 수 없습니다.');}
  if(rows.length>1000) throw new AppError(422,'조회 반경을 줄여주세요.');
  const cafes=new Map<string,any>();
  for(const r of rows){
    const lat=Number(r.latitude),lng=Number(r.longitude),price=Number(r.price);
    if(!Number.isFinite(lat)||Math.abs(lat)>90||!Number.isFinite(lng)||Math.abs(lng)>180
      ||!Number.isSafeInteger(price)||price<0||typeof r.cafe_id!=='string'||typeof r.offer_id!=='string')
      throw new AppError(503,'지도 데이터 형식을 확인하세요.');
    const distance=distanceMeters({latitude,longitude},{latitude:lat,longitude:lng});
    if(distance>radius) continue;
    const owner = r.source === 'OWNER';
    const menu={id:r.offer_id,cafeId:r.cafe_id,name:r.standard_name,size:r.size,temperature:r.option_name,
      price,caffeineMg:null,available:true,source:owner?'OWNER':'DEMO',isDemo:!owner,checkedAt:owner?r.checkedAt:null,priceScope:r.price_scope};
    const cafe=cafes.get(r.cafe_id)??{id:r.cafe_id,name:r.name,address:r.address,latitude:lat,longitude:lng,
      distance,minPrice:price,verified:false,tags:[],menus:[],
      placeUrl:r.kakao_place_id?`https://place.map.kakao.com/${encodeURIComponent(String(r.kakao_place_id))}`:undefined};
    if (!owner && !cafe.tags.includes('시연 가격')) cafe.tags.push('시연 가격');
    cafe.minPrice=Math.min(cafe.minPrice,price);cafe.menus.push(menu);cafes.set(r.cafe_id,cafe);
  }
  return [...cafes.values()].sort((a,b)=>(q.sort==='distance'?a.distance-b.distance:a.minPrice-b.minPrice)||a.id.localeCompare(b.id));
}
// /api/cafes 의 매장 API는 이 라우터 한 곳에서만 정의합니다. (리뷰 요약만 reviewSummaries/router.ts)
// '/options' 는 '/:id' 보다 먼저 정의해야 'options' 가 매장 ID로 잡히지 않습니다.
const router=Router();
router.get('/options',async(_req,res)=>{
  if(env.nodeEnv==='production') assertProductionDemo('map');
  if(env.catalogMode!=='mysql-seed') throw new AppError(503,'DB 지도 조회를 활성화하세요.');
  try {
    const rows=await select(`SELECT DISTINCT p.size FROM menu_prices p JOIN menus m ON m.menu_id=p.menu_id
      WHERE p.source IN ('DEMO','OWNER') AND p.sale_status='ON_SALE' AND m.brand_id IS NULL AND m.is_decaf=0
      AND m.standard_name IN ('아메리카노','카페라떼') ORDER BY p.size`,[]);
    res.json(ok(rows.map(row=>String(row.size))));
  } catch {throw new AppError(503,'매장 사이즈 정보를 조회할 수 없습니다.');}
});
// GET /api/cafes 는 menu 파라미터로 두 가지 요청을 구분합니다.
//  - menu 있음: 지도 가격 조회 (지도 화면). 개발용 DB 시드 모드에서만 동작합니다.
//  - menu 없음: 매장 목록·이름 검색(query) (이벤트·리뷰 작성·모임 화면).
router.get('/',async(req,res)=>{
  if(req.query.menu===undefined){res.json(ok(await listCafes(req.query)));return;}
  if(env.nodeEnv==='production') assertProductionDemo('map');
  if(env.catalogMode!=='mysql-seed') throw new AppError(503,'DB 지도 조회를 활성화하세요.');
  res.json(ok(await nearby(req.query)));
});
router.get('/:id/menus',async(req,res)=>{res.json(ok(await getCafeMenus(req.params.id)));});
router.get('/:id',async(req,res)=>{res.json(ok(await getCafe(req.params.id)));});
export default router;
