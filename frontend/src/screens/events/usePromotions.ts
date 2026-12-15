import { useResource } from '../../app/api';
import type { Deal, Event } from '../../app/domain';

// 주문서에서 돌아오거나 앱을 다시 열면 즉시 갱신한다. 다른 기기의 주문도 화면을 보고 있을 때 반영한다.
const REFRESH_MS = 15000;

export function usePromotions(active: boolean) {
  const events = useResource<Event[]>('/api/events', undefined, active, 0, REFRESH_MS);
  const deals = useResource<Deal[]>('/api/deals', undefined, active, 0, REFRESH_MS);
  return { events, deals };
}
