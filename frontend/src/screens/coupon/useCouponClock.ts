import { useEffect, useReducer } from 'react';
import { AppState } from 'react-native';
import type { Coupon } from '../../app/domain';
import { couponStatus, koreanDateKey } from '../purchase/purchaseMath';

// 쿠폰을 보고 있는 동안에도 만료 여부와 남은 날짜가 바뀐다.
// 매초 조회하지 않고 다음 만료 시각 또는 한국 자정에 한 번만 다시 그린다.
export function useCouponClock(coupons: readonly Coupon[] | undefined) {
  const [, refresh] = useReducer((count: number) => count + 1, 0);
  const now = new Date();
  const midnight = Date.parse(koreanDateKey(now) + 'T00:00:00+09:00') + 86400000;
  let next = Infinity;
  for (const coupon of coupons ?? []) {
    if (couponStatus(coupon, now) !== 'available') continue;
    const expiry = coupon.expiresAt.includes('T') ? Date.parse(coupon.expiresAt) : midnight;
    next = Math.min(next, expiry, midnight);
  }

  useEffect(() => {
    if (!Number.isFinite(next)) return;
    const timer = setTimeout(refresh, Math.max(0, next - Date.now()));
    const subscription = AppState.addEventListener('change', state => {
      if (state === 'active') refresh();
    });
    return () => {
      clearTimeout(timer);
      subscription.remove();
    };
  }, [next]);
  return now;
}
