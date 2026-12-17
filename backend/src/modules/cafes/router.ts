import { assertProductionDemo } from '../../config/productionDemo';
import {Router} from 'express';
import {pool} from '../../config/db';
import {env} from '../../config/env';
import {AppError} from '../../common/AppError';
import {ok} from '../../common/response';
import {menuCaffeineMgSql} from '../caffeine/menuCaffeine';
import {getCafeCaffeineReferences} from './caffeineReferences';
import {distanceMeters} from '../recommendations/repository';
import {getCafe,getCafeMenus,listCafes} from './directory';

type Select = (sql:string,params:(string|number)[])=>Promise<Record<string,unknown>[]>;
const select:Select = async(sql,params)=>{
  const [rows]=await pool.query({sql,timeout:5000},params);
  return rows as Record<string,unknown>[];
};
// 취향 화면과 지도에서 함께 쓰는 메뉴만 허용한다. 다른 라떼·콜드브루 상품은 섞지 않는다.
const mapMenus = [
  '아메리카노', '카페라떼', '바닐라라떼', '콜드브루', '카푸치노',
  '디카페인 아메리카노', '카라멜 마키아또', '아인슈페너',
] as const;

function mapMenu(value: unknown, temperature: unknown) {
  if (typeof value !== 'string' || value.length > 40) return;
  const name = value.trim().replace(/ /g, '');
  const iced = name.startsWith('아이스');
  if (iced && temperature !== 'ICE') return;
  const key = name.replace(/^아이스/, '').replace(/^카라멜마끼아또$/, '카라멜마키아또');
  return mapMenus.find(menu => menu.replace(/ /g, '') === key);
}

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
  const menu = mapMenu(q.menu, q.temperature);
  if (!menu || (q.temperature !== 'HOT' && q.temperature !== 'ICE')
    || (q.size !== undefined && (typeof q.size !== 'string' || !q.size.trim() || q.size.length > 40))
    || (q.sort !== undefined && q.sort !== 'price' && q.sort !== 'distance'))
    throw new AppError(422,'메뉴·온도·사이즈·정렬을 확인하세요.');
  // Bounding square first; exact radius below. Fetch cap+1 and reject rather than silently truncate stores.
  const latDelta=radius/110000, lngDelta=radius/(110000*Math.max(0.001,Math.cos(latitude*Math.PI/180)));
  const sizeFilter=q.size===undefined?'':' AND BINARY p.size=BINARY ?';
  // 디카페인은 전용 이름 또는 일반 이름에 is_decaf가 설정된 경우만 비교한다.
  const decaf = menu === '디카페인 아메리카노';
  const names = [menu.replace(/ /g, '')];
  if (decaf) names.push('아메리카노');
  if (menu === '카라멜 마키아또') names.push('카라멜마끼아또');
  const params:(string|number)[]=[...names, q.temperature];
  if(typeof q.size==='string') params.push(q.size);
  params.push(latitude-latDelta,latitude+latDelta,longitude-lngDelta,longitude+lngDelta);
  let rows:Record<string,unknown>[];
  try { rows=await query(`SELECT CAST(c.cafe_id AS CHAR) AS cafe_id,c.name,c.address,
    c.latitude,c.longitude,c.kakao_place_id,c.has_drive_thru,CAST(p.price_id AS CHAR) AS offer_id,
    ${menuCaffeineMgSql} AS caffeine_mg,
    p.size,p.option_name,p.price,p.price_scope,p.source,DATE_FORMAT(p.verified_at,'%Y-%m-%d') checkedAt FROM cafes c
    JOIN menu_prices p ON p.cafe_id=c.cafe_id JOIN menus m ON m.menu_id=p.menu_id
    LEFT JOIN menu_option_caffeine n ON n.price_id=p.price_id
    WHERE p.source IN ('DEMO','OWNER') AND p.sale_status='ON_SALE' AND p.price>=0
    AND REPLACE(m.standard_name,' ','') IN (${names.map(() => '?').join(',')})
    AND (m.brand_id IS NULL OR m.brand_id=c.brand_id) AND m.is_decaf=${decaf ? 1 : 0}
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
    const caffeineMg = typeof r.caffeine_mg === 'number' && r.caffeine_mg >= 0 ? r.caffeine_mg : null;
    const offer={id:r.offer_id,cafeId:r.cafe_id,name:menu,size:r.size,temperature:r.option_name,
      price,caffeineMg,available:true,source:owner?'OWNER':'DEMO',isDemo:!owner,checkedAt:owner?r.checkedAt:null,priceScope:r.price_scope};
    const cafe=cafes.get(r.cafe_id)??{id:r.cafe_id,name:r.name,address:r.address,latitude:lat,longitude:lng,
      distance,minPrice:price,verified:false,tags:Number(r.has_drive_thru) === 1 ? ['DT'] : [],menus:[],
      placeUrl:r.kakao_place_id?`https://place.map.kakao.com/${encodeURIComponent(String(r.kakao_place_id))}`:undefined};
    cafe.minPrice=Math.min(cafe.minPrice,price);cafe.menus.push(offer);cafes.set(r.cafe_id,cafe);
  }
  return [...cafes.values()].sort((a,b)=>(q.sort==='distance'?a.distance-b.distance:a.minPrice-b.minPrice)||a.id.localeCompare(b.id));
}
// /api/cafes 의 매장 API는 이 라우터 한 곳에서만 정의합니다. (리뷰 요약만 reviewSummaries/router.ts)
// '/options' 는 '/:id' 보다 먼저 정의해야 'options' 가 매장 ID로 잡히지 않습니다.
const router=Router();
router.get('/options',async(req,res)=>{
  if(env.nodeEnv==='production') assertProductionDemo('map');
  if(env.catalogMode!=='mysql-seed') throw new AppError(503,'DB 지도 조회를 활성화하세요.');
  const {includeMenus} = req.query;
  if (includeMenus !== undefined && includeMenus !== 'true' && includeMenus !== 'false')
    throw new AppError(422, 'includeMenus는 true 또는 false로 지정하세요.');
  try {
    // 기존 앱이 받던 기본 메뉴 사이즈 목록을 그대로 유지한다.
    const rows=await select(`SELECT DISTINCT p.size FROM menu_prices p JOIN menus m ON m.menu_id=p.menu_id
      WHERE p.source IN ('DEMO','OWNER') AND p.sale_status='ON_SALE' AND m.brand_id IS NULL AND m.is_decaf=0
      AND m.standard_name IN ('아메리카노','카페라떼') ORDER BY p.size`,[]);
    const sizes = rows.map(row => String(row.size));
    res.json(ok(includeMenus === 'true' ? {sizes, menus: mapMenus} : sizes));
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
router.get('/:id/caffeine-references',async(req,res)=>{res.json(ok(await getCafeCaffeineReferences(req.params.id)));});
router.get('/:id/menus',async(req,res)=>{res.json(ok(await getCafeMenus(req.params.id)));});
router.get('/:id',async(req,res)=>{res.json(ok(await getCafe(req.params.id)));});
export default router;
