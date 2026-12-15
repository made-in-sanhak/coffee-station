import { api, useResource } from '../../app/api';
import type { Order } from '../../app/domain';

const mismatch = '주문번호가 일치하지 않아요. 다시 확인해 주세요.';
const orderPath = (id: string) => '/api/orders/' + encodeURIComponent(id);

export function useOrder(id?: string, interval?: number) {
  // 수동 타이머로 refetch를 반복하면 주기보다 오래 걸리는 응답이 취소된다.
  const order = useResource<Order>(orderPath(id ?? ''), undefined, !!id, 0, interval);
  if (order.data && order.data.id !== id) return { ...order, data: undefined, error: mismatch };
  return order;
}

export async function getCurrentOrder(id: string) {
  const order = await api.get<Order>(orderPath(id));
  if (order.id !== id) throw new Error(mismatch);
  return order;
}
