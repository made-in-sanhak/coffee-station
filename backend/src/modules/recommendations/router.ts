import { aiPolicy } from '../../config/aiPolicy';
import { Router, type RequestHandler } from 'express';
import { env } from '../../config/env';
import { AppError } from '../../common/AppError';
import { ok } from '../../common/response';
import { authOf, requireAuth } from '../../middlewares/requireAuth';
import { conditions, prepare, recommend, validateConfirmation } from './service';
import midtermRouter from './midtermRouter';
import { searchProducts } from './productSearch';
import {prepareProductChat, confirmProductChat} from './productChat';
import { assertProductionDemo } from '../../config/productionDemo';

const router = Router();
const rates = new Map<string, { count: number; until: number }>();
const limitIp: RequestHandler = (req, _res, next) => {
  const now = Date.now();
  for (const [key, item] of rates) { if (item.until <= now) { rates.delete(key); } }
  const key = req.ip ?? 'local';
  const item = rates.get(key) ?? { count: 0, until: now + aiPolicy.localRateWindowMs };
  if (item.count >= aiPolicy.localRateRequests || rates.size >= aiPolicy.localRateKeys && !rates.has(key)) { throw new AppError(429, '잠시 후 다시 시도하세요.'); }
  item.count++; rates.set(key, item); next();
};
router.use((_req, _res, next) => {
  // 운영 추천 활성화는 #13에서 진행한다.
  // 코치의 메뉴 후보(recommendations/availability.ts)도 같은 조건을 씁니다.
  if (env.nodeEnv === 'production') assertProductionDemo('recommendations');
  next();
});
router.post('/search', requireAuth, limitIp, async (req, res) => {
  res.json(ok(await searchProducts(req.body?.conditions)));
});
router.post('/chat/prepare', requireAuth, async (req, res) => {
  res.json(ok(await prepareProductChat(String(authOf(res).userId), req.body?.message, undefined,
    req.body?.location, req.body?.selectedConditions)));
});
router.post('/chat/confirm', requireAuth, limitIp, async (req, res) => {
  if (req.body?.confirmed !== true) throw new AppError(409, '조건 확인이 필요합니다.');
  res.json(ok(await searchProducts(confirmProductChat(String(authOf(res).userId), req.body?.proposalId))));
});
router.use(limitIp);
// 과거 모의·MVP 경로는 제품 기능을 켜더라도 운영에서 공개하지 않는다.
router.use((_req, _res, next) => {
  if (env.nodeEnv === 'production') throw new AppError(503, '개발용 추천 경로는 운영에서 사용할 수 없습니다.');
  next();
});
router.use('/mvp', midtermRouter);
router.post('/prepare', async (req, res) => { res.json(ok(await prepare(req.body?.message, req.body?.location))); });
router.post('/confirm', async (req, res) => {
  if (req.body?.confirmed !== true) { throw new AppError(409, '명시적 확인이 필요합니다.'); }
  const c = conditions(req.body.constraints);
  validateConfirmation(req.body.proposal_id);
  res.json(ok(await recommend(c)));
});
router.post('/', async (req, res) => { res.json(ok(await recommend(conditions(req.body?.constraints)))); });
export default router;
