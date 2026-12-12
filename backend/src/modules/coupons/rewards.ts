import { createHash, randomInt, randomUUID } from 'node:crypto';
import type { PoolConnection, RowDataPacket } from 'mysql2/promise';
import { pool } from '../../config/db';
import { AppError } from '../../common/AppError';

// 영수증 인증 보상 규칙. 앱의 RECEIPTS_PER_COUPON(3)과 같은 값을 써야 진행도 표시가 맞습니다.
export const RECEIPTS_PER_COUPON = 3;
export const RECEIPT_COUPON = { title: '영수증 인증 쿠폰', value: 1000, validDays: 30 } as const;
// 인증할 수 있는 영수증: 결제 후 30일 이내. 스캔 결과는 24시간 안에 저장해야 인증됩니다.
export const RECEIPT_MAX_AGE_DAYS = 30;
export const SCAN_VALID_HOURS = 24;

type Db = Pick<typeof pool, 'query'>;
type ScannedReceipt = {
  storeName: string;
  purchasedAt: string;
  total: number | null;
  transactionRef?: string;
};
export type ScanVerification = { id: string } | { verificationNote: string };

const normalize = (text: string) =>
  text.normalize('NFKC').toLowerCase().replace(/[\s\p{P}\p{S}]/gu, '');
const dayMs = 86400000;
const isDuplicate = (error: unknown) => (error as { code?: string })?.code === 'ER_DUP_ENTRY';

// 같은 영수증 판단: 매장명·결제 시각(초)·합계·승인번호. 사용자가 고친 값이 아니라 OCR 값만 씁니다.
export function receiptFingerprint(receipt: Required<Pick<ScannedReceipt, 'storeName' | 'purchasedAt'>> & { total: number; transactionRef?: string }) {
  return createHash('sha256')
    .update([normalize(receipt.storeName), new Date(receipt.purchasedAt).toISOString().slice(0, 19), receipt.total, receipt.transactionRef ?? ''].join('|'))
    .digest('hex');
}

// OCR 직후 호출합니다. 인증할 수 있으면 영수증 행을 PENDING으로 남기고 앱에 id를 줍니다.
// 인증할 수 없으면 id 없이 이유만 돌려주고, 앱은 미인증 기록으로 저장합니다.
export async function registerReceiptScan(
  userId: number | null,
  receipt: ScannedReceipt,
  imageHash: string,
  now = new Date(),
  db: Db = pool,
): Promise<ScanVerification> {
  if (!userId) return { verificationNote: '로그인하면 영수증 인증 도장을 받을 수 있어요.' };
  const paidAt = receipt.purchasedAt ? new Date(receipt.purchasedAt) : null;
  if (!receipt.storeName || !paidAt || !Number.isFinite(paidAt.getTime()) || !receipt.total || receipt.total <= 0)
    return { verificationNote: '매장·결제 일시·합계를 모두 읽지 못해 인증할 수 없어요. 기록으로는 저장할 수 있어요.' };
  if (paidAt.getTime() > now.getTime() + 10 * 60000)
    return { verificationNote: '결제 일시가 지금보다 늦어 인증할 수 없어요. 기록으로는 저장할 수 있어요.' };
  if (paidAt.getTime() < now.getTime() - RECEIPT_MAX_AGE_DAYS * dayMs)
    return { verificationNote: `결제한 지 ${RECEIPT_MAX_AGE_DAYS}일이 지난 영수증은 인증할 수 없어요. 기록으로는 저장할 수 있어요.` };
  const dedupeHash = receiptFingerprint({ ...receipt, total: receipt.total });
  const [confirmed] = await db.query<RowDataPacket[]>(
    "SELECT 1 FROM receipts WHERE confirmed_hash=? LIMIT 1", [dedupeHash]);
  if (confirmed.length) return { verificationNote: '이미 인증된 영수증이에요. 같은 영수증은 한 번만 인증할 수 있어요.' };
  const id = randomUUID();
  await db.query(
    'INSERT INTO receipts(receipt_id,user_id,image_hash,store_name_raw,paid_at,total_amount,transaction_ref,dedupe_hash,created_at) VALUES(?,?,?,?,?,?,?,?,?)',
    [id, userId, imageHash, receipt.storeName.slice(0, 100), paidAt, receipt.total, receipt.transactionRef || null, dedupeHash, now],
  );
  return { id };
}

export function receiptIdOf(value: unknown) {
  if (typeof value !== 'string' || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(value))
    throw new AppError(400, '영수증 인식 결과를 확인해 주세요.');
  return value;
}

// 구매 기록 저장 트랜잭션 안에서 호출합니다. 영수증을 인증하고, 3장째마다 쿠폰을 한 장 발급합니다.
export async function confirmReceipt(
  conn: PoolConnection,
  userId: number,
  receiptId: string,
  requestKey: string,
  now = new Date(),
) {
  // 같은 회원의 인증·발급을 한 줄로 세워 n번째 쿠폰이 두 번 계산되지 않게 합니다.
  await conn.query('SELECT user_id FROM users WHERE user_id=? FOR UPDATE', [userId]);
  const [rows] = await conn.query<RowDataPacket[]>(
    'SELECT status,dedupe_hash dedupeHash,created_at createdAt FROM receipts WHERE receipt_id=? AND user_id=? FOR UPDATE',
    [receiptId, userId],
  );
  const receipt = rows[0];
  if (!receipt) throw new AppError(404, '영수증 인식 결과를 찾을 수 없어요. 다시 촬영해 주세요.');
  if (receipt.status !== 'PENDING') throw new AppError(409, '이미 인증에 사용한 영수증이에요.');
  if (new Date(receipt.createdAt).getTime() < now.getTime() - SCAN_VALID_HOURS * 3600000)
    throw new AppError(409, '영수증을 읽은 지 오래되어 인증할 수 없어요. 다시 촬영해 주세요.');
  try {
    await conn.query(
      "UPDATE receipts SET status='CONFIRMED',confirmed_hash=dedupe_hash,request_key=?,confirmed_at=? WHERE receipt_id=?",
      [requestKey, now, receiptId],
    );
  } catch (error) {
    if (isDuplicate(error)) throw new AppError(409, '같은 영수증은 한 번만 인증할 수 있어요.');
    throw error;
  }
  const [[count]] = await conn.query<RowDataPacket[]>(
    "SELECT COUNT(*) total FROM receipts WHERE user_id=? AND status='CONFIRMED'", [userId]);
  const total = Number(count.total);
  if (total % RECEIPTS_PER_COUPON === 0)
    await issueReceiptCoupon(conn, userId, total / RECEIPTS_PER_COUPON, now);
}

async function issueReceiptCoupon(conn: PoolConnection, userId: number, nth: number, now: Date) {
  const issueKey = `RECEIPT:${userId}:${nth}`;
  const [existing] = await conn.query<RowDataPacket[]>('SELECT 1 FROM coupons WHERE issue_key=?', [issueKey]);
  if (existing.length) return;
  // 한국 시간으로 발급일부터 30일째 되는 날 23:59:59까지 쓸 수 있습니다.
  const kstDay = new Date(now.getTime() + 9 * 3600000).toISOString().slice(0, 10);
  const validUntil = new Date(Date.parse(kstDay + 'T23:59:59+09:00') + (RECEIPT_COUPON.validDays - 1) * dayMs);
  for (let attempt = 0; ; attempt++) {
    const code = String(randomInt(1e6, 1e7)) + String(randomInt(1e6, 1e7)); // 14자리 숫자(바코드)
    try {
      await conn.query(
        "INSERT INTO coupons(user_id,coupon_type,title,issue_key,discount_type,discount_value,min_spend,coupon_code,issued_at,valid_until) VALUES(?,'VERIFICATION',?,?,'FIXED',?,0,?,?,?)",
        [userId, RECEIPT_COUPON.title, issueKey, RECEIPT_COUPON.value, code, now, validUntil],
      );
      return;
    } catch (error) {
      if (!isDuplicate(error) || attempt >= 4) throw error;
    }
  }
}

export async function receiptReward(userId: number, db: Db = pool) {
  const [[row]] = await db.query<RowDataPacket[]>(
    "SELECT COUNT(*) total FROM receipts WHERE user_id=? AND status='CONFIRMED'", [userId]);
  const total = Number(row.total);
  return { total, progress: total % RECEIPTS_PER_COUPON, target: RECEIPTS_PER_COUPON };
}
