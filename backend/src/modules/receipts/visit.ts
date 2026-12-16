import type { RowDataPacket } from 'mysql2/promise';
import { pool } from '../../config/db';
import { transaction } from '../../config/transaction';
import { AppError } from '../../common/AppError';
import { lockRewardUser } from '../coupons/rewards';
import { matchesStoreName, receiptStoreKey, receiptStores } from './menuMatching';
import { signStoreCandidates, storeCandidateAllowed } from './storeProof';

// 도장을 받은 영수증 중 구매 내역은 남았지만 방문 매장이 확인되지 않은 건만 다룬다.
// 015 재실행으로 receipt_cafes만 복원된 건도 사용자가 다시 확인하기 전에는 리뷰에 노출하지 않는다.
const pendingVisit = `FROM receipts r
  LEFT JOIN receipt_cafes rc ON rc.receipt_id=r.receipt_id
  WHERE r.user_id=? AND r.status='CONFIRMED'
    AND EXISTS (SELECT 1 FROM user_purchases p WHERE p.user_id=r.user_id AND p.request_key=r.request_key
      AND (p.cafe_id IS NULL OR rc.cafe_id IS NULL))
    AND NOT EXISTS (SELECT 1 FROM review_receipts rr WHERE rr.receipt_id=r.receipt_id)`;

export async function unlinkedVisits(userId: string) {
  const [rows] = await pool.execute<RowDataPacket[]>(`
    SELECT r.receipt_id receiptId, r.store_name_raw storeName, r.paid_at purchasedAt, r.total_amount total
    ${pendingVisit} ORDER BY r.paid_at DESC,r.receipt_id DESC LIMIT 200`, [userId]);
  if (!rows.length) return [];
  const cafes = await receiptStores();
  const storesByName = new Map<string, (typeof cafes)[number] | null>();
  for (const cafe of cafes) {
    const key = receiptStoreKey(cafe.name);
    if (matchesStoreName(cafe, key)) storesByName.set(key, storesByName.has(key) ? null : cafe);
  }
  return rows.map(row => {
    // 구매 기록의 매장명은 사용자가 편집할 수 있다. 서버에 남긴 OCR 원문만 비교한다.
    const key = receiptStoreKey(row.storeName);
    const cafe = storesByName.get(key);
    const receiptCafeProof = cafe && signStoreCandidates(row.receiptId, [cafe.id]);
    return {
      ...row, receiptCafeProof,
      candidates: cafe && receiptCafeProof ? [{ cafeId: cafe.id, name: cafe.name, address: cafe.address }] : [],
    };
  });
}

// 저장된 영수증과 같은 사진에 한해 OCR 주소로 지점을 다시 확인한다. 새 영수증을 만들지 않는다.
export async function checkVisitPhoto(userId: number, receiptId: string, hash: string) {
  const [rows] = await pool.execute<RowDataPacket[]>(`SELECT 1 ${pendingVisit}
    AND r.receipt_id=? AND r.image_hash=?`, [userId, receiptId, hash]);
  if (!rows.length) throw new AppError(400, '처음 인증할 때 사용한 영수증 사진을 선택해 주세요.');
}

export async function confirmVisit(userId: number, receiptId: string, cafeId: string, proof: unknown) {
  if (!storeCandidateAllowed(receiptId, proof, cafeId))
    throw new AppError(400, '영수증에서 확인한 매장만 선택할 수 있어요.');
  return transaction(async conn => {
    await lockRewardUser(conn, userId);
    const [receipts] = await conn.execute<RowDataPacket[]>(`
      SELECT r.request_key requestKey, CAST(rc.cafe_id AS CHAR) linked
      FROM receipts r LEFT JOIN receipt_cafes rc ON rc.receipt_id=r.receipt_id
      WHERE r.user_id=? AND r.receipt_id=? AND r.status='CONFIRMED' FOR UPDATE`, [userId, receiptId]);
    const receipt = receipts[0];
    if (!receipt) throw new AppError(404, '인증한 영수증을 찾을 수 없어요.');
    const [used] = await conn.execute<RowDataPacket[]>(
      'SELECT 1 FROM review_receipts WHERE receipt_id=?', [receiptId]);
    if (used.length) throw new AppError(409, '이미 리뷰를 작성한 영수증이에요.');
    const [items] = await conn.execute<RowDataPacket[]>(`
      SELECT CAST(cafe_id AS CHAR) cafeId FROM user_purchases
      WHERE user_id=? AND request_key=? FOR UPDATE`, [userId, receipt.requestKey]);
    if (!items.length) throw new AppError(404, '구매 기록을 찾을 수 없어요.');
    if ((receipt.linked && receipt.linked !== cafeId) || items.some(p => p.cafeId && p.cafeId !== cafeId))
      throw new AppError(409, '이미 다른 매장에 연결된 영수증이에요.');
    const [cafes] = await conn.execute<RowDataPacket[]>('SELECT name FROM cafes WHERE cafe_id=? FOR UPDATE', [cafeId]);
    if (!cafes.length) throw new AppError(404, '매장을 찾을 수 없어요.');
    if (!receipt.linked) await conn.execute('INSERT INTO receipt_cafes(receipt_id,cafe_id) VALUES(?,?)', [receiptId, cafeId]);
    // 여러 음료를 한 번에 저장한 경우에도 같은 영수증의 모든 항목을 한 트랜잭션에서 연결한다.
    await conn.execute(`UPDATE user_purchases SET cafe_id=?,cafe_name=?
      WHERE user_id=? AND request_key=? AND cafe_id IS NULL`, [cafeId, cafes[0].name, userId, receipt.requestKey]);
    return { receiptId, cafeId };
  });
}
