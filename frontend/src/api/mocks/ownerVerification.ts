import { isParkMockToken } from '../../integration/parkSession';
import type { OwnerInviteCafe } from '../../types/owner';

export const canPreviewOwnerVerification = (useMockApi: boolean, token: string | null) =>
  useMockApi && isParkMockToken(token);

interface VerificationDraft {
  businessNumber: string;
  representative: string;
  openedOn: string;
  consent: boolean;
}

const cafes: (OwnerInviteCafe & { distance: string })[] = [
  { id: 'mock-owner-cafe-1', name: '메가MGC커피 OO역점', address: '서울 중구 세종대로 110', distance: '180m' },
  { id: 'mock-verification-cafe-2', name: '메가MGC커피 OO역2번출구점', address: '서울 중구 남대문로 9', distance: '420m' },
  { id: 'mock-verification-cafe-3', name: '메가MGC커피 시청점', address: '서울 중구 무교로 21', distance: '650m' },
];
const sample = {
  businessNumber: '123-45-67890',
  representative: '홍길동',
  openedOn: '2021.03.15',
  consent: false,
};

export function formatBusinessNumber(value: string) {
  const digits = value.replace(/\D/g, '').slice(0, 10);
  return [digits.slice(0, 3), digits.slice(3, 5), digits.slice(5)].filter(Boolean).join('-');
}

export function formatBusinessDate(value: string) {
  const digits = value.replace(/\D/g, '').slice(0, 8);
  return [digits.slice(0, 4), digits.slice(4, 6), digits.slice(6)].filter(Boolean).join('.');
}

export const mockOwnerVerification = {
  cafes,
  query: '메가MGC커피 OO역',
  sample,
  attachment: '시연용 사업자등록증.jpg',
  maxAttempts: 5,
  reviewDelay: 7000,
  submit(draft: VerificationDraft) {
    const date = draft.openedOn.replace(/\./g, '-');
    const time = new Date(date + 'T00:00:00Z');
    if (!draft.consent || !draft.representative.trim() ||
      !/^\d{3}-\d{2}-\d{5}$/.test(draft.businessNumber) ||
      !/^\d{4}-\d{2}-\d{2}$/.test(date) ||
      Number.isNaN(time.getTime()) || time.toISOString().slice(0, 10) !== date) {
      return 'incomplete';
    }
    return draft.openedOn === sample.openedOn ? 'pending' : 'mismatch';
  },
  review(cafeId: string) {
    return cafeId === cafes[0].id ? 'approved' : 'rejected';
  },
};
