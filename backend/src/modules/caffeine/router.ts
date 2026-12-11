import { createHash, randomUUID } from 'node:crypto';
import { Router } from 'express';
import type { RowDataPacket } from 'mysql2/promise';
import { AppError } from '../../common/AppError';
import { ok } from '../../common/response';
import { pool } from '../../config/db';
import { authOf, requireAuth } from '../../middlewares/requireAuth';
import { previewCaffeineIntakes } from './preview';
import { koreaDate, parseConsumedAt, validDate } from './dates';
import { menuCaffeineMgSql } from './menuCaffeine';
import { afterIntakesSaved } from '../caffeineCoach/alerts';
import { monthlyCaffeine } from '../caffeineCoach/report';
import { settingsStore } from '../caffeineCoach/settings';

const router = Router();
const adultReferenceMg = 400;
const invalid = () => new AppError(400, '섭취 기록의 입력값을 확인해 주세요.');
const orderUnavailable = () => new AppError(503, '주문 기록 불러오기를 아직 사용할 수 없어요.');

function requestDate(value: unknown) {
  const date = value ?? koreaDate.format(new Date());
  if (typeof date !== 'string' || !validDate(date)) throw invalid();
  return date;
}

function validMenuId(value: unknown): value is string {
  return typeof value === 'string' && /^[1-9]\d{0,18}$/.test(value) && BigInt(value) <= 9223372036854775807n;
}

function parseIntake(value: unknown) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw invalid();
  const input = value as Record<string, unknown>;
  if (input.source === 'order') throw orderUnavailable();
  const { source, menuId, menuName, consumedAt, quantity, labelCaffeineMg } = input;
  const time = parseConsumedAt(consumedAt);
  if ((source !== 'manual' && source !== 'naturalLanguage')
    || typeof menuName !== 'string' || !menuName.trim() || menuName.trim().length > 100
    || !time
    || typeof quantity !== 'number' || !Number.isSafeInteger(quantity) || quantity < 1 || quantity > 100
    || (menuId !== undefined && !validMenuId(menuId))
    || (labelCaffeineMg !== undefined && (menuId !== undefined || typeof labelCaffeineMg !== 'number'
      || !Number.isFinite(labelCaffeineMg) || labelCaffeineMg < 0 || labelCaffeineMg > 3000))) throw invalid();
  return { source, menuId, menuName: menuName.trim(), quantity, consumedAt: time.toISOString(), labelCaffeineMg };
}

type Intake = Omit<ReturnType<typeof parseIntake>, 'labelCaffeineMg'> & {
  id: string;
  caffeineMg: number | null;
  totalCaffeineMg: number | null;
  size?: string;
  temperature?: string;
};

async function readMenuOption(db: Pick<typeof pool, 'execute'>, menuId: string) {
  const [rows] = await db.execute<RowDataPacket[]>(
    `SELECT m.standard_name AS menuName, p.size, p.option_name AS temperature,
        ${menuCaffeineMgSql} AS caffeineMg
     FROM menu_prices p JOIN menus m ON m.menu_id = p.menu_id
     LEFT JOIN menu_option_caffeine n ON n.price_id = p.price_id
     WHERE p.price_id = CAST(? AS SIGNED)`,
    [menuId],
  );
  const menu = rows[0];
  if (!menu) throw new AppError(404, '메뉴 옵션을 찾을 수 없어요.');
  return {
    menuName: menu.menuName as string, size: menu.size as string, temperature: menu.temperature as string,
    caffeineMg: typeof menu.caffeineMg === 'number' && menu.caffeineMg >= 0 ? menu.caffeineMg : null,
  };
}

const roundMg = (value: number) => Number(value.toFixed(6));

async function readDay(userId: number, date: string) {
  const [rows] = await pool.execute<RowDataPacket[]>(
    'SELECT intake FROM caffeine_intakes WHERE user_id = ? AND consumed_on = ?', [userId, date],
  );
  const items = rows.map(row => row.intake as Intake);
  const knownCaffeineMg = roundMg(items.reduce((sum, intake) => sum + (intake.totalCaffeineMg ?? 0), 0));
  const differenceMg = roundMg(adultReferenceMg - knownCaffeineMg);
  const summary = {
    date, knownCaffeineMg, adultReferenceMg,
    unknownCount: items.filter(intake => intake.totalCaffeineMg === null).length,
    remainingCaffeineMg: Math.max(0, differenceMg),
    overReferenceMg: Math.max(0, -differenceMg),
  };
  return { summary, items };
}

router.use(requireAuth);

router.post('/intakes/preview', async (req, res) => {
  const { message, orderId } = req.body ?? {};
  if (orderId !== undefined) {
    if (message !== undefined || typeof orderId !== 'string' || !orderId.trim()) throw invalid();
    throw orderUnavailable();
  }
  if (typeof message !== 'string' || !message.trim() || message.length > 200) throw invalid();
  res.json(ok(await previewCaffeineIntakes(message.trim(), String(authOf(res).userId), koreaDate.format(new Date()))));
});

router.post('/intakes/batch', async (req, res) => {
  const { idempotencyKey, items } = req.body ?? {};
  if (typeof idempotencyKey !== 'string' || !/^[A-Za-z0-9._:-]{1,100}$/.test(idempotencyKey)
    || !Array.isArray(items) || items.length < 1 || items.length > 20) throw invalid();
  const inputs = items.map(parseIntake);
  const requestHash = createHash('sha256').update(JSON.stringify(inputs)).digest('hex');
  const userId = authOf(res).userId;
  const conn = await pool.getConnection();
  let broken = false;
  // 새로 저장한 기록. 연결을 돌려준 뒤에 코치 판단을 실행하려고 밖에 둡니다.
  let saved: Intake[];
  try {
    await conn.beginTransaction();
    await conn.execute('SELECT user_id FROM users WHERE user_id = ? FOR UPDATE', [userId]);
    const [batches] = await conn.execute<RowDataPacket[]>(
      'SELECT request_hash, intake_ids FROM caffeine_intake_batches WHERE user_id = ? AND idempotency_key = ?',
      [userId, idempotencyKey],
    );
    const batch = batches[0];
    if (batch) {
      if (batch.request_hash !== requestHash) throw new AppError(409, '다른 섭취 기록에 사용한 저장 키예요.');
      const ids = batch.intake_ids as string[];
      const [previous] = await conn.execute<RowDataPacket[]>(
        `SELECT id, intake FROM caffeine_intakes WHERE user_id = ? AND id IN (${ids.map(() => '?').join(',')})`,
        [userId, ...ids],
      );
      if (previous.length !== ids.length) throw new AppError(409, '삭제된 섭취 기록이 포함된 저장 요청이에요.');
      const byId = new Map(previous.map(row => [row.id, row.intake]));
      await conn.commit();
      res.json(ok(ids.map(id => byId.get(id))));
      return;
    }
    saved = [];
    for (const { labelCaffeineMg, ...input } of inputs) {
      const menu = input.menuId ? await readMenuOption(conn, input.menuId) : undefined;
      const caffeineMg = menu ? menu.caffeineMg : labelCaffeineMg ?? null;
      const intake = {
        ...input, ...menu, id: randomUUID(),
        caffeineMg,
        totalCaffeineMg: caffeineMg === null ? null : roundMg(caffeineMg * input.quantity),
      };
      await conn.execute('INSERT INTO caffeine_intakes (id, user_id, consumed_on, intake) VALUES (?, ?, ?, ?)',
        [intake.id, userId, koreaDate.format(new Date(intake.consumedAt)), JSON.stringify(intake)]);
      saved.push(intake);
    }
    await conn.execute(
      'INSERT INTO caffeine_intake_batches (user_id, idempotency_key, request_hash, intake_ids) VALUES (?, ?, ?, ?)',
      [userId, idempotencyKey, requestHash, JSON.stringify(saved.map(intake => intake.id))],
    );
    await conn.commit();
  } catch (error) {
    try { await conn.rollback(); } catch { broken = true; }
    throw error;
  } finally {
    if (broken) conn.destroy(); else conn.release();
  }
  // 트랜잭션 연결을 쥔 채로 코치가 연결을 더 빌리면, 동시 저장이 풀 크기를 넘을 때 서로를 기다리며 멈춥니다.
  // 그래서 연결을 돌려준 뒤에 판단합니다. 새로 저장한 경우에만 실행합니다(같은 요청 재전송은 위에서 이미 응답).
  await afterIntakesSaved(userId, saved.map(intake => intake.consumedAt));
  res.json(ok(saved));
});

router.get('/daily', async (req, res) => {
  const { summary, items } = await readDay(authOf(res).userId, requestDate(req.query.date));
  items.sort((a, b) => a.consumedAt.localeCompare(b.consumedAt) || a.id.localeCompare(b.id));
  res.json(ok({ ...summary, items }));
});

// 구매 캘린더 카페인 보기: 한 달의 날짜별 합계·기록과 요약(기준은 내 코치 설정)
router.get('/monthly', async (req, res) => {
  const month = req.query.month;
  if (typeof month !== 'string' || !/^\d{4}-(?:0[1-9]|1[0-2])$/.test(month) || month < '2000-01') throw invalid();
  const userId = authOf(res).userId;
  res.json(ok(await monthlyCaffeine(userId, month, (await settingsStore.read(userId)).dailyLimitMg)));
});

router.get('/assessment', async (req, res) => {
  const { menuId } = req.query;
  if (!validMenuId(menuId)) throw invalid();
  const date = requestDate(req.query.date);
  const [{ summary }, menu] = await Promise.all([
    readDay(authOf(res).userId, date),
    readMenuOption(pool, menuId),
  ]);
  const projectedCaffeineMg = menu.caffeineMg === null ? null : roundMg(summary.knownCaffeineMg + menu.caffeineMg);
  let status = 'UNKNOWN';
  if (projectedCaffeineMg !== null) {
    if (projectedCaffeineMg > summary.adultReferenceMg) status = 'ABOVE_REFERENCE';
    else status = projectedCaffeineMg === summary.adultReferenceMg ? 'AT_REFERENCE' : 'BELOW_REFERENCE';
  }
  res.json(ok({
    ...summary, candidate: { menuId, ...menu }, projectedCaffeineMg, status,
    recommendationConditions: status === 'ABOVE_REFERENCE' ? { tastes: ['DECAF'] } : null,
  }));
});

router.delete('/intakes/:intakeId', async (req, res) => {
  const id = req.params.intakeId;
  if (!/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(id)) throw invalid();
  const userId = authOf(res).userId;
  const [rows] = await pool.execute<RowDataPacket[]>('SELECT user_id = ? AS owned FROM caffeine_intakes WHERE id = ?', [userId, id]);
  if (!rows.length) throw new AppError(404, '섭취 기록을 찾을 수 없어요.');
  if (!rows[0].owned) throw new AppError(403, '본인의 섭취 기록만 삭제할 수 있어요.');
  await pool.execute('DELETE FROM caffeine_intakes WHERE id = ? AND user_id = ?', [id, userId]);
  res.json(ok(null));
});

export default router;
