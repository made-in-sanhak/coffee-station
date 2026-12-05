import { canPreviewOwnerVerification, mockOwnerVerification } from '../src/api/mocks/ownerVerification';

const sample = {
  businessNumber: '123-45-67890',
  representative: '홍길동',
  openedOn: '2021.03.15',
  consent: true,
};

test('사업자 인증 시연은 모의 모드의 미리보기 세션에서만 열립니다', () => {
  expect(canPreviewOwnerVerification(false, 'mock-owner')).toBe(false);
  expect(canPreviewOwnerVerification(true, 'server-token')).toBe(false);
  expect(canPreviewOwnerVerification(true, 'mock-owner')).toBe(true);
});

test('필수 정보와 동의가 필요하며 개업일자 오류를 고쳐 다시 신청할 수 있습니다', () => {
  expect(mockOwnerVerification.submit({ ...sample, consent: false })).toBe('incomplete');
  expect(mockOwnerVerification.submit({ ...sample, openedOn: '2021.02.29' })).toBe('incomplete');
  expect(mockOwnerVerification.submit({ ...sample, openedOn: '2021.03.16' })).toBe('mismatch');
  expect(mockOwnerVerification.submit(sample)).toBe('pending');
});

test('시연 매장에 따라 승인과 반려를 모두 확인할 수 있습니다', () => {
  expect(mockOwnerVerification.review(mockOwnerVerification.cafes[0].id)).toBe('approved');
  expect(mockOwnerVerification.review(mockOwnerVerification.cafes[1].id)).toBe('rejected');
  expect(mockOwnerVerification.review('server-cafe')).toBe('rejected');
});
