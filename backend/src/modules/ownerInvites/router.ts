import { createHash, randomInt, randomUUID, timingSafeEqual } from 'node:crypto';
import { json, Router, type Request } from 'express';
import type { RowDataPacket } from 'mysql2/promise';
import { AppError } from '../../common/AppError';
import { ok } from '../../common/response';
import { env } from '../../config/env';
import { pool } from '../../config/db';
import { transaction } from '../../config/transaction';
import { requireAuth } from '../../middlewares/requireAuth';
import { object, id } from '../community/validation';
import { userStore } from '../auth/userStore';
import { newRefreshToken, signAccessToken, assertAccessTokenSigner } from '../auth/tokens';

export const DEV_OWNER_IDENTITY = 'dev-owner-local';
export const DEV_CAFE_ID = 990101;
export const DEV_CAFE_NAME = 'Made_In_Sanhak';
// Synthetic local test marker on the station forecourt, away from seeded cafe markers.
export const DEV_CAFE_LOCATION = { latitude: 37.61255, longitude: 126.83415 };
const DEV_CAFE_ADDRESS = '행신역 앞 · 로컬 개발 전용 · 실제 매장 아님';
const digest = (value: string) => createHash('sha256').update(value).digest('hex');
export function inviteCode(value: unknown): string {
  if (typeof value !== 'string' || !/^[A-Z0-9]{6}$/.test(value.trim().toUpperCase()))
    throw new AppError(400, '영문 대문자와 숫자 6자리 코드를 입력해 주세요.');
  return value.trim().toUpperCase();
}
export function developmentOwnerAllowed(req: Pick<Request, 'socket'>): boolean {
  return env.nodeEnv === 'development' && process.env.DEV_OWNER_ACCESS === 'true' &&
    ['127.0.0.1', 'localhost', '::1'].includes(env.host) &&
    ['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(req.socket.remoteAddress ?? '');
}
function matchesDevelopmentCode(code: string) {
  const expected = process.env.DEV_OWNER_CODE ?? '';
  return /^[A-Z0-9]{6}$/.test(expected) &&
    timingSafeEqual(Buffer.from(digest(code)), Buffer.from(digest(expected)));
}
const localAttempts = new Map<string, { count: number; until: number }>();
export const developmentOwnerRouter = Router();
developmentOwnerRouter.post('/dev/owner', json({ limit: '4kb' }), async (req, res) => {
  if (!developmentOwnerAllowed(req)) throw new AppError(404, '경로를 찾을 수 없습니다.');
  const now = Date.now();
  for (const [key, value] of localAttempts) if (value.until <= now) localAttempts.delete(key);
  const key = req.socket.remoteAddress!;
  const attempt = localAttempts.get(key) ?? { count: 0, until: now + 15 * 60000 };
  if (attempt.count >= 10) throw new AppError(429, '15분 뒤 다시 시도해 주세요.');
  attempt.count++;
  localAttempts.set(key, attempt);
  const code = inviteCode(object(req.body).code);
  if (!matchesDevelopmentCode(code)) throw new AppError(401, '개발용 점주 코드가 맞지 않습니다.');
  assertAccessTokenSigner();
  const user = await userStore.upsertKakaoUser({ kakaoId: DEV_OWNER_IDENTITY, nickname: '개발용 점주', profileImageUrl: null });
  await transaction(async conn => {
    await conn.query('SELECT user_id FROM users WHERE user_id=? FOR UPDATE', [user.id]);
    const [existing] = await conn.query<RowDataPacket[]>('SELECT name,owner_id FROM cafes WHERE cafe_id=? FOR UPDATE', [DEV_CAFE_ID]);
    if (existing.length && (!['개발용 점주 테스트 매장', DEV_CAFE_NAME].includes(existing[0].name) ||
        (existing[0].owner_id !== null && Number(existing[0].owner_id) !== user.id)))
      throw new AppError(409, '개발용 매장 ID가 이미 사용 중입니다.');
    if (!existing.length) {
      await conn.query(`INSERT INTO cafes(cafe_id,name,address,latitude,longitude)
        VALUES(?,?,?,?,?)`, [DEV_CAFE_ID, DEV_CAFE_NAME, DEV_CAFE_ADDRESS, DEV_CAFE_LOCATION.latitude, DEV_CAFE_LOCATION.longitude]);
    }
    // Upgrade old development installations while preserving their cafe ID, menus and orders.
    if (existing.length) await conn.query(
      'UPDATE cafes SET name=?,address=?,latitude=?,longitude=?,updated_at=CURRENT_TIMESTAMP WHERE cafe_id=?',
      [DEV_CAFE_NAME, DEV_CAFE_ADDRESS, DEV_CAFE_LOCATION.latitude, DEV_CAFE_LOCATION.longitude, DEV_CAFE_ID],
    );
    const [count] = await conn.query<RowDataPacket[]>('SELECT COUNT(*) n FROM menu_prices WHERE cafe_id=?', [DEV_CAFE_ID]);
    if (!Number(count[0].n)) {
      const [prices] = await conn.query<RowDataPacket[]>("SELECT menu_id,size,option_name,price,sale_status FROM menu_prices WHERE cafe_id=9003 AND sale_status<>'DELETED' ORDER BY price_id LIMIT 1000");
      if (!prices.length) {
        const menuId = randomInt(1, 2 ** 47 - 1);
        await conn.query("INSERT INTO menus(menu_id,standard_name,category) VALUES(?,'개발용 아메리카노','COFFEE')", [menuId]);
        prices.push({ menu_id: menuId, size: 'Regular', option_name: 'ICE', price: 2000, sale_status: 'ON_SALE' } as RowDataPacket);
      }
      for (const p of prices) await conn.query(`INSERT INTO menu_prices
        (price_id,cafe_id,menu_id,size,option_name,price,sale_status,source,verified_at)
        VALUES(?,?,?,?,?,?,?,'DEMO',CURRENT_DATE)`,
      [randomInt(1, 2 ** 47 - 1), DEV_CAFE_ID, p.menu_id, p.size, p.option_name, p.price, p.sale_status]);
    }
  });
  const sessionId = randomUUID(), refresh = newRefreshToken();
  await userStore.saveRefreshToken(user.id, refresh.hash, refresh.expiresAt, sessionId);
  const accessToken = signAccessToken({ userId: user.id, role: user.role, sessionId });
  localAttempts.delete(key);
  res.set('Cache-Control', 'no-store').json(ok({
    accessToken,
    refreshToken: refresh.token,
    user: { id: user.id, nickname: user.nickname, profileImageUrl: null },
  }));
});

const router = Router();
router.use('/invites', json({ limit: '8kb' }), requireAuth);
router.post('/invites', async (req, res) => {
  if (res.locals.user.role !== 'ADMIN') throw new AppError(403, '관리자만 초대 코드를 발급할 수 있습니다.');
  const cafeId = id(object(req.body).cafeId, '매장 ID');
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const result = await transaction(async conn => {
    const [cafes] = await conn.query<RowDataPacket[]>('SELECT owner_id FROM cafes WHERE cafe_id=? FOR UPDATE', [cafeId]);
    if (!cafes.length) throw new AppError(404, '매장을 찾을 수 없습니다.');
    if (cafes[0].owner_id !== null) throw new AppError(409, '이미 점주가 연결된 매장입니다.');
    await conn.query('UPDATE owner_invites SET revoked_at=NOW() WHERE cafe_id=? AND used_at IS NULL AND revoked_at IS NULL', [cafeId]);
    for (let retry = 0; retry < 5; retry++) {
      const code = Array.from({ length: 6 }, () => alphabet[randomInt(alphabet.length)]).join('');
      if (code === process.env.DEV_OWNER_CODE) continue;
      try {
        await conn.query('INSERT INTO owner_invites(code_hash,cafe_id,created_by,expires_at) VALUES(?,?,?,DATE_ADD(NOW(),INTERVAL 7 DAY))',
          [digest(code), cafeId, res.locals.user.id]);
        return { code, cafeId, expiresInDays: 7 };
      } catch (error) { if ((error as { code?: string }).code !== 'ER_DUP_ENTRY') throw error; }
    }
    throw new AppError(503, '초대 코드를 발급하지 못했습니다. 다시 시도해 주세요.');
  });
  res.set('Cache-Control', 'no-store').status(201).json(ok(result));
});

for (const action of ['verify', 'accept'] as const) router.post('/invites/' + action, async (req, res) => {
  const code = inviteCode(object(req.body).code), userId = res.locals.user.id;
  const result = await transaction(async conn => {
    const [users] = await conn.query<RowDataPacket[]>('SELECT kakao_id FROM users WHERE user_id=? AND active=1 FOR UPDATE', [userId]);
    if (!users.length) throw new AppError(401, '로그인이 필요합니다.');
    await conn.query('INSERT IGNORE INTO owner_invite_attempts(user_id,window_until) VALUES(?,DATE_ADD(NOW(),INTERVAL 15 MINUTE))', [userId]);
    await conn.query('UPDATE owner_invite_attempts SET failures=0,window_until=DATE_ADD(NOW(),INTERVAL 15 MINUTE) WHERE user_id=? AND window_until<=NOW()', [userId]);
    const [attempts] = await conn.query<RowDataPacket[]>('SELECT failures FROM owner_invite_attempts WHERE user_id=? FOR UPDATE', [userId]);
    const failures = Number(attempts[0].failures);
    const invalid = (message: string, remainingAttempts: number) => ({ valid: false as const, cafe: null, remainingAttempts, message });
    if (failures >= 5) return invalid('시도 횟수를 모두 사용했어요. 15분 뒤 다시 시도해 주세요.', 0);
    const dev = users[0].kakao_id === DEV_OWNER_IDENTITY && developmentOwnerAllowed(req) && matchesDevelopmentCode(code);
    const [invites] = await conn.query<RowDataPacket[]>(`SELECT invite_id,cafe_id FROM owner_invites
      WHERE code_hash=? AND used_at IS NULL AND revoked_at IS NULL AND expires_at>NOW()`, [digest(code)]);
    const cafeId = dev ? DEV_CAFE_ID : invites[0]?.cafe_id;
    const [cafes] = cafeId ? await conn.query<RowDataPacket[]>('SELECT CAST(cafe_id AS CHAR) id,name,address,owner_id FROM cafes WHERE cafe_id=? FOR UPDATE', [cafeId]) : [[]];
    const cafe = cafes[0];
    // Match issuance's lock order (cafe -> invitation), then recheck after waiting.
    // A reissued or concurrently consumed code must never link a stale invitation.
    let validInvite = dev;
    if (!dev && cafe) {
      const [current] = await conn.query<RowDataPacket[]>(`SELECT invite_id FROM owner_invites
        WHERE code_hash=? AND used_at IS NULL AND revoked_at IS NULL AND expires_at>NOW() FOR UPDATE`, [digest(code)]);
      validInvite = current.length === 1;
    }
    if (!cafe || !validInvite || (cafe.owner_id !== null && Number(cafe.owner_id) !== userId)) {
      await conn.query('UPDATE owner_invite_attempts SET failures=failures+1 WHERE user_id=?', [userId]);
      return invalid('코드가 없거나 만료·사용됐어요. 코드를 다시 확인해 주세요.', 4 - failures);
    }
    const value = { id: String(cafe.id), name: String(cafe.name), address: String(cafe.address) };
    if (action === 'verify') return { valid: true as const, cafe: value, remainingAttempts: 5 - failures, development: dev };
    await conn.query('UPDATE cafes SET owner_id=?,updated_at=NOW() WHERE cafe_id=?', [userId, cafeId]);
    await conn.query("UPDATE users SET role=IF(role='USER','OWNER',role) WHERE user_id=?", [userId]);
    if (!dev) await conn.query('UPDATE owner_invites SET used_by=?,used_at=NOW() WHERE invite_id=?', [userId, invites[0].invite_id]);
    await conn.query('DELETE FROM owner_invite_attempts WHERE user_id=?', [userId]);
    const [menus] = await conn.query<RowDataPacket[]>("SELECT COUNT(*) n FROM menu_prices WHERE cafe_id=? AND sale_status<>'DELETED'", [cafeId]);
    return { valid: true as const, cafe: value, remainingAttempts: 5, menuCount: Number(menus[0].n), development: dev };
  });
  if (action === 'accept' && !result.valid) throw new AppError(result.remainingAttempts === 0 ? 429 : 409, result.message);
  res.set('Cache-Control', 'no-store').json(ok(result));
});
export default router;
