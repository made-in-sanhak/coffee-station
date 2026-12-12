/**
 * 서비스에서 의도적으로 던지는 오류
 *   throw new AppError(404, '카페를 찾을 수 없습니다.');
 *   throw new AppError(409, '이미 등록된 영수증입니다.');
 */
export class AppError extends Error {
  // code: 앱이 상황을 구분해야 할 때만 붙이는 고정 문자열입니다(예: RECEIPT_REJECTED).
  constructor(
    public readonly status: number,
    message: string,
    public readonly code?: string,
  ) {
    super(message);
    this.name = 'AppError';
  }
}
