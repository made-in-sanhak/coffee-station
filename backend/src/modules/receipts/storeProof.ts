import { createHmac, timingSafeEqual } from 'node:crypto';
import { purposeKey } from '../auth/tokens';

// 영수증 스캔 때 서버가 찾은 매장 후보에 서명합니다. 구매 저장 때 이 후보 안의 매장만
// 영수증 인증 매장(리뷰 자격·점주 집계)으로 연결할 수 있습니다. 앱이 보낸 임의의 매장은 받지 않습니다.
const PURPOSE = 'coffee-station/receipt-store-candidates/v1';
const ID = /^[1-9]\d{0,17}$/;

function mac(key: Buffer, receiptId: string, cafeIds: string[]) {
  return createHmac('sha256', key).update(receiptId + '|' + cafeIds.join(',')).digest('base64url');
}

export function signStoreCandidates(receiptId: string, cafeIds: string[]): string | undefined {
  const key = purposeKey(PURPOSE);
  if (!key || !cafeIds.length || !cafeIds.every(id => ID.test(id))) return undefined;
  return cafeIds.join(',') + '.' + mac(key, receiptId, cafeIds);
}

// 서명이 맞고 cafeId가 그 후보 안에 있을 때만 true입니다.
export function storeCandidateAllowed(receiptId: string, proof: unknown, cafeId: string): boolean {
  const key = purposeKey(PURPOSE);
  if (!key || typeof proof !== 'string' || proof.length > 300) return false;
  const dot = proof.lastIndexOf('.');
  if (dot < 1) return false;
  const cafeIds = proof.slice(0, dot).split(',');
  if (!cafeIds.every(id => ID.test(id)) || !cafeIds.includes(cafeId)) return false;
  const expected = Buffer.from(mac(key, receiptId, cafeIds));
  const actual = Buffer.from(proof.slice(dot + 1));
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}

// 스캔 응답에 붙입니다. 인증할 수 있는 영수증(id가 있음)이고 후보가 있을 때만 서명을 줍니다.
export function storeCandidatesProof(
  draft: { storeCandidates?: { cafeId: string }[] },
  verification: { id: string } | { verificationNote: string },
): { storeCandidatesProof?: string } {
  if (!('id' in verification) || !draft.storeCandidates?.length) return {};
  const proof = signStoreCandidates(verification.id, draft.storeCandidates.map(c => c.cafeId));
  return proof ? { storeCandidatesProof: proof } : {};
}
