import type { OwnerInviteVerifyResult } from '../../../types/owner';

export const INVITE_CODE_LENGTH = 6;

// 영문 대문자·숫자만 남깁니다. (소문자는 대문자로 바꿈)
export const sanitizeInviteCode = (text: string) =>
  text.toUpperCase().replace(/[^A-Z0-9]/g, '');

export const inviteCodeFrom = (value: string | undefined | null) =>
  sanitizeInviteCode(value ?? '').slice(0, INVITE_CODE_LENGTH);

// coffeestation://owner/invite?code=K72MQ8 → 'K72MQ8'
export function parseOwnerInviteUrl(url: string | null | undefined): string | null {
  const match = /^coffeestation:\/\/owner\/invite\/?\?([^#]*)/i.exec(url ?? '');
  if (!match) return null;
  const raw = match[1]
    .split('&')
    .map(part => part.split('='))
    .find(([key]) => key === 'code')?.[1];
  if (!raw) return null;
  let decoded: string;
  try {
    decoded = decodeURIComponent(raw);
  } catch {
    return null;
  }
  const code = sanitizeInviteCode(decoded);
  return code.length === INVITE_CODE_LENGTH ? code : null;
}

// 서버가 준 문구를 우선 보여 주고, 없으면 남은 시도 횟수를 붙인 기본 문구를 씁니다.
export function inviteErrorMessage(result: Pick<OwnerInviteVerifyResult, 'message' | 'remainingAttempts'>) {
  if (result.message) return result.message;
  return typeof result.remainingAttempts === 'number'
    ? `코드가 맞지 않아요. 다시 확인해 주세요 (남은 시도 ${result.remainingAttempts}회)`
    : '코드가 맞지 않아요. 다시 확인해 주세요';
}
