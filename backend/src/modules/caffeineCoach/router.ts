import { Router } from 'express';
import { AppError } from '../../common/AppError';
import { ok } from '../../common/response';
import { authOf, requireAuth } from '../../middlewares/requireAuth';
import { chat, readAdvice, readMessages, type Location } from './coach';
import { weeklyReport } from './report';
import { parseSettingsPatch, settingsStore } from './settings';

// /api/caffeine/coach — 모두 로그인 필요, 본인 데이터만 읽고 씁니다.
const router = Router();
router.use(requireAuth);

function parseLocation(body: Record<string, unknown>): Location | undefined {
  const { lat, lng } = body;
  if (lat === undefined && lng === undefined) return undefined;
  if (typeof lat !== 'number' || typeof lng !== 'number' || !Number.isFinite(lat) || !Number.isFinite(lng)
    || Math.abs(lat) > 90 || Math.abs(lng) > 180) throw new AppError(400, '위치 값을 확인해 주세요.');
  return { lat, lng };
}

router.get('/advice', async (_req, res) => {
  res.json(ok(await readAdvice(authOf(res).userId)));
});

router.post('/chat', async (req, res) => {
  const body = (req.body ?? {}) as Record<string, unknown>;
  const message = typeof body.message === 'string' ? body.message.trim() : '';
  if (!message || message.length > 200) throw new AppError(400, '질문은 1~200자로 적어 주세요.');
  res.json(ok(await chat(authOf(res).userId, message, parseLocation(body))));
});

router.get('/messages', async (_req, res) => {
  res.json(ok(await readMessages(authOf(res).userId)));
});

// 지난주(월~일) 리포트. 없으면 지금 만들어 저장하고, 있으면 저장된 것을 돌려줍니다.
router.get('/reports/weekly', async (_req, res) => {
  const userId = authOf(res).userId;
  const { created: _created, ...report } = await weeklyReport(userId, new Date(), (await settingsStore.read(userId)).dailyLimitMg);
  res.json(ok(report));
});

router.get('/settings', async (_req, res) => {
  res.json(ok(await settingsStore.read(authOf(res).userId)));
});

router.patch('/settings', async (req, res) => {
  const patch = parseSettingsPatch(req.body);
  res.json(ok(await settingsStore.update(authOf(res).userId, patch)));
});

export default router;
