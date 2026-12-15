import { Linking } from 'react-native';
import { getApiBaseUrl } from '../../api/client';
import { api } from '../../app/api';
import type { Order } from '../../app/domain';
import { queryClient } from '../../app/queryClient';
import type { RootStackScreenProps } from '../../navigation/types';
import { useSessionStore } from '../../store/sessionStore';
import { isMockPaymentUrl, isPaymentReturn, paymentDestination, trustedPaymentUrl } from './orderFlow';

type Navigation = Pick<RootStackScreenProps<'Order'>['navigation'], 'replace' | 'isFocused'>;

// 신규 결제와 재시도에서 같은 검증을 거친다. 앱 복귀 주소는 승인 증빙이 아니다.
export async function continuePayment(
  navigation: Navigation,
  result: { orderId: string; paymentUrl: string },
  paymentRequestKey: string,
  account: string,
) {
  const { orderId, paymentUrl } = result;
  const current = () => navigation.isFocused?.() !== false && useSessionStore.getState().user?.id === account;
  if (!current()) return;
  if (isMockPaymentUrl(paymentUrl)) {
    if (!isPaymentReturn(paymentUrl, orderId)) throw new Error('결제 주문번호를 확인하지 못했어요.');
    const path = '/api/orders/' + encodeURIComponent(orderId);
    const server = getApiBaseUrl();
    // 복귀 응답 직후에는 원래 화면에서 조회한다. 확인되지 않으면 기존 조회·복구 흐름으로 넘긴다.
    const order = await api.get<Order>(path).catch(() => undefined);
    if (!current() || getApiBaseUrl() !== server) return;
    if (order?.id === orderId) {
      queryClient.setQueryData(['coffee-api', server, account, path, {}], order);
      const destination = paymentDestination(order.status);
      if (destination === 'OrderComplete') {
        navigation.replace('OrderComplete', { orderId });
        return;
      }
      if (destination === 'PaymentFailure') {
        navigation.replace('PaymentFailure', {
          orderId, paymentRequestKey,
          reason: order.status === 'CANCELLED' ? '결제가 취소되었어요.' : '결제가 승인되지 않았어요.',
        });
        return;
      }
    }
    navigation.replace('PaymentPending', { ...result, paymentRequestKey });
    return;
  }
  if (!trustedPaymentUrl(paymentUrl)) throw new Error('안전한 카카오페이 결제 주소를 확인하지 못했습니다.');
  navigation.replace('PaymentPending', { ...result, paymentRequestKey });
  await Linking.openURL(paymentUrl);
}
