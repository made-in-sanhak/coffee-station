import { createHash, randomUUID } from 'node:crypto';
import { Router } from 'express';
import type { RowDataPacket } from 'mysql2/promise';
import { AppError } from '../../common/AppError';
import { ok } from '../../common/response';
import { pool } from '../../config/db';
import { authOf, requireAuth } from '../../middlewares/requireAuth';
import { previewCaffeineIntakes } from './preview';

const router = Router();
const koreaDate = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Seoul' });
const invalid = () => new AppError(400, '섭취 기록의 입력값을 확인해 주세요.');
const orderUnavailable = () => new AppError(503, '주문 기록 불러오기를 아직 사용할 수 없어요.');

function validDate(date: string) {
  const time = Date.parse(date);
  return /^\d{4}-\d{2}-\d{2}$/.test(date) && date >= '1000-01-01'
    && Number.isFinite(time) && new Date(time).toISOString().slice(0, 10) === date;
}

function parseIntake(value: unknown) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw invalid();
  const input = value as Record<string, unknown>;
  if (input.source === 'order') throw orderUnavailable();
  const { source, menuId, menuName, consumedAt, quantity, labelCaffeineMg } = input;
  if ((source !== 'manual' && source !== 'naturalLanguage')
    || typeof menuName !== 'string' || !menuName.trim() || menuName.trim().length > 100
    || typeof consumedAt !== 'string'
    || !/^\d{4}-\d{2}-\d{2}T(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d{1,3})?(?:Z|[+-]\d{2}:[0-5]\d)$/.test(consumedAt)
    || !validDate(consumedAt.slice(0, 10)) || !Number.isFinite(Date.parse(consumedAt))
    || typeof quantity !== 'number' || !Number.isSafeInteger(quantity) || quantity < 1 || quantity > 100
    || (menuId !== undefined && (typeof menuId !== 'string' || !/^[1-9]\d{0,18}$/.test(menuId)
      || BigInt(menuId) > 9223372036854775807n))
    || (labelCaffeineMg !== undefined && (menuId !== undefined || typeof labelCaffeineMg !== 'number'
      || !Number.isFinite(labelCaffeineMg) || labelCaffeineMg < 0 || labelCaffeineMg > 3000))) throw invalid();
  const time = new Date(consumedAt);
  if (!validDate(koreaDate.format(time))) throw invalid();
  return { source, menuId, menuName: menuName.trim(), quantity, consumedAt: time.toISOString(), labelCaffeineMg };
}

type Intake = Omit<ReturnType<typeof parseIntake>, 'labelCaffeineMg'> & {
  id: string;
  caffeineMg: number | null;
  totalCaffeineMg: number | null;
  size?: string;
  temperature?: string;
};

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
    const saved: Intake[] = [];
    for (const { labelCaffeineMg, ...input } of inputs) {
      let caffeineMg = labelCaffeineMg ?? null;
      let menu: RowDataPacket | undefined;
      if (input.menuId) {
        const [rows] = await conn.execute<RowDataPacket[]>(
          `SELECT m.standard_name AS menuName, p.size, p.option_name AS temperature,
            CAST(COALESCE(n.caffeine_mg, CASE UPPER(TRIM(p.size)) WHEN 'LARGE' THEN m.caffeine_large_mg
              WHEN 'REGULAR' THEN m.caffeine_regular_mg WHEN '기본' THEN m.caffeine_regular_mg END) AS DOUBLE) AS caffeineMg
           FROM menu_prices p JOIN menus m ON m.menu_id = p.menu_id
           LEFT JOIN menu_option_caffeine n ON n.price_id = p.price_id
           WHERE p.price_id = CAST(? AS SIGNED)`,
          [input.menuId],
        );
        menu = rows[0];
        if (!menu) throw new AppError(404, '메뉴 옵션을 찾을 수 없어요.');
        caffeineMg = typeof menu.caffeineMg === 'number' && menu.caffeineMg >= 0 ? menu.caffeineMg : null;
      }
      const intake = {
        ...input, id: randomUUID(),
        ...(menu && { menuName: menu.menuName as string, size: menu.size as string, temperature: menu.temperature as string }),
        caffeineMg,
        totalCaffeineMg: caffeineMg === null ? null : Number((caffeineMg * input.quantity).toFixed(6)),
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
    res.json(ok(saved));
  } catch (error) {
    try { await conn.rollback(); } catch { broken = true; }
    throw error;
  } finally {
    if (broken) conn.destroy(); else conn.release();
  }
});

router.get('/daily', async (req, res) => {
  const date = req.query.date ?? koreaDate.format(new Date());
  if (typeof date !== 'string' || !validDate(date)) throw invalid();
  const [rows] = await pool.execute<RowDataPacket[]>('SELECT intake FROM caffeine_intakes WHERE user_id = ? AND consumed_on = ?',
    [authOf(res).userId, date]);
  const items = (rows.map(row => row.intake) as Intake[]).sort((a, b) => a.consumedAt.localeCompare(b.consumedAt) || a.id.localeCompare(b.id));
  const known = items.reduce((sum, intake) => sum + (intake.totalCaffeineMg ?? 0), 0);
  res.json(ok({ date, knownCaffeineMg: Number(known.toFixed(6)),
    unknownCount: items.filter(intake => intake.totalCaffeineMg === null).length, adultReferenceMg: 400, items }));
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
