import { Linking } from 'react-native';
import { api } from '../src/app/api';
import { getApiBaseUrl } from '../src/api/client';
import { queryClient } from '../src/app/queryClient';
import { continuePayment } from '../src/screens/order/continuePayment';
import { useSessionStore } from '../src/store/sessionStore';

jest.mock('../src/app/api', () => ({ api: { get: jest.fn() } }));

const orderId = '735f4202-d9c8-42d0-8942-b651fa631bc9';
const path = '/api/orders/' + orderId;
const receipt = { orderId, paymentUrl: 'coffeestation://payment-return?orderId=' + orderId + '&status=success' };
let focused: boolean;
const nav = { replace: jest.fn(), isFocused: () => focused };
const run = (result = receipt) => continuePayment(nav, result, 'original-key', '42');
const get = jest.mocked(api.get);

beforeEach(() => {
  focused = true;
  jest.clearAllMocks();
  jest.spyOn(Linking, 'openURL').mockResolvedValue(undefined);
  useSessionStore.setState({ user: { id: '42', nickname: '테스트', profileImageUrl: null, role: 'USER' } });
});
afterEach(() => {
  queryClient.clear();
  useSessionStore.setState({ user: null });
  jest.restoreAllMocks();
});

test('앱 복귀 주소에서는 기존 주문서에 머물러 서버 승인을 기다리고 확인한 주문만 바로 표시한다', async () => {
  let complete!: (value: unknown) => void;
  get.mockReturnValueOnce(new Promise(done => { complete = done; }));
  const pending = run();
  expect(get).toHaveBeenCalledWith(path);
  expect(nav.replace).not.toHaveBeenCalled();
  const order = { id: orderId, status: 'PAID' };
  complete(order);
  await pending;
  expect(nav.replace).toHaveBeenCalledTimes(1);
  expect(nav.replace).toHaveBeenCalledWith('OrderComplete', { orderId });
  expect(queryClient.getQueryData(['coffee-api', getApiBaseUrl(), '42', path, {}])).toEqual(order);
  expect(Linking.openURL).not.toHaveBeenCalled();
});

test.each(['PENDING_PAYMENT', '조회 실패', '다른 주문'])('복귀 주소에 성공이 있어도 %s면 기존 주문번호로 상태만 확인한다', async status => {
  if (status === '조회 실패') get.mockRejectedValueOnce(new Error('응답 지연'));
  else get.mockResolvedValueOnce(status === '다른 주문' ? { id: 'other', status: 'PAID' } : { id: orderId, status });
  await run();
  expect(nav.replace).toHaveBeenCalledTimes(1);
  expect(nav.replace).toHaveBeenCalledWith('PaymentPending', { ...receipt, paymentRequestKey: 'original-key' });
  expect(Linking.openURL).not.toHaveBeenCalled();
});

test('복귀 주소의 주문번호가 다르면 주문 요청도 화면 이동도 하지 않는다', async () => {
  await expect(run({ ...receipt, orderId: 'other' })).rejects.toThrow('주문번호');
  expect(get).not.toHaveBeenCalled();
  expect(nav.replace).not.toHaveBeenCalled();
  expect(Linking.openURL).not.toHaveBeenCalled();
});

test('서버가 취소로 확인한 주문은 원래 요청 키를 유지한 채 실패 화면에 안내한다', async () => {
  get.mockResolvedValueOnce({ id: orderId, status: 'CANCELLED' });
  await run();
  expect(nav.replace).toHaveBeenCalledWith('PaymentFailure', {
    orderId, paymentRequestKey: 'original-key', reason: '결제가 취소되었어요.',
  });
});

test('조회 중 원래 화면을 떠나면 결과가 화면을 가로채지 않는다', async () => {
  get.mockResolvedValueOnce({ id: orderId, status: 'PAID' });
  const pending = run();
  focused = false;
  await pending;
  expect(nav.replace).not.toHaveBeenCalled();
});

test('일반 카카오페이는 기존 대기 화면과 외부 결제창을 유지한다', async () => {
  const paymentUrl = 'https://online-payment.kakaopay.com/pay/token';
  await run({ orderId, paymentUrl });
  expect(get).not.toHaveBeenCalled();
  expect(nav.replace).toHaveBeenCalledWith('PaymentPending', { orderId, paymentUrl, paymentRequestKey: 'original-key' });
  expect(Linking.openURL).toHaveBeenCalledWith(paymentUrl);
});
