import { mockVerifiedProgress, useMockRewards } from '../../api/mocks/rewards';
import { useResource } from '../../app/api';
import {
  receiptCouponProgress,
  type ReceiptRewardStatistics,
} from '../purchase/purchaseMath';

type Statistics = ReceiptRewardStatistics & { reviewCount?: number };

export function useReceiptStatistics({
  enabled,
  preview = false,
  staleTime = 0,
}: {
  enabled: boolean;
  preview?: boolean;
  staleTime?: number;
}) {
  const previewSaved = useMockRewards(
    state => preview && state.purchased.length > 0,
  );
  const live = enabled && !preview;
  const statistics = useResource<Statistics>(
    '/api/users/me/statistics',
    undefined,
    live,
    staleTime,
  );
  // 재조회가 실패해도 이전 data가 캐시에 남는다. 그 값으로 발급을 예고하지 않는다.
  const data = live && !statistics.error && !statistics.loading
    ? statistics.data
    : undefined;
  const progress = preview
    ? previewSaved ? 0 : mockVerifiedProgress
    : receiptCouponProgress(data);
  return {
    progress,
    reviewCount: data?.reviewCount,
    error: live ? statistics.error : null,
    reload: statistics.reload,
  };
}
