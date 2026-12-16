import React from 'react';
import Renderer, { act } from 'react-test-renderer';
import { Text } from 'react-native';
import { OrderIntakeRecord } from '../src/screens/order/OrderIntakeRecord';
import { sampleCaffeineOrder, useMockCaffeine } from '../src/api/mocks/caffeine';

jest.mock('react-native-safe-area-context', () => ({
  SafeAreaView: require('react-native').View,
}));

const navigation = {
  navigate: jest.fn(),
  goBack: jest.fn(),
  replace: jest.fn(),
  getState: () => ({
    routes: [
      { name: 'Caffeine', params: undefined },
      { name: 'Caffeine', params: { orderId: sampleCaffeineOrder.orderId } },
    ],
  }),
};
type Props = React.ComponentProps<typeof OrderIntakeRecord>;
const props = (overrides: Partial<Props> = {}) => ({
  navigation: navigation as unknown as Props['navigation'],
  orderId: sampleCaffeineOrder.orderId,
  menuName: sampleCaffeineOrder.menuName,
  quantity: sampleCaffeineOrder.quantity,
  previewMode: true,
  todayMg: 225,
  referenceMg: 400,
  ...overrides,
});
const text = (tree: Renderer.ReactTestRenderer) =>
  tree.root.findAllByType(Text).map(node => node.props.children).flat(Infinity)
    .filter(value => typeof value === 'string' || typeof value === 'number').join(' ');
const press = (tree: Renderer.ReactTestRenderer, label: string) =>
  tree.root.findAll(node => (node.props.label === label || node.props.accessibilityLabel === label)
    && typeof node.props.onPress === 'function')[0].props.onPress();

beforeEach(() => {
  jest.clearAllMocks();
  useMockCaffeine.setState({ items: [], orders: {} });
});

test('a real session only says that recording from an order is not ready', async () => {
  let tree!: Renderer.ReactTestRenderer;
  await act(() => { tree = Renderer.create(<OrderIntakeRecord {...props({ previewMode: false })} />); });
  expect(text(tree)).toContain('주문에서 마신 양 기록은 준비 중이에요.');
  expect(text(tree)).not.toContain('몇 잔을 마셨나요');
  await act(() => tree.unmount());
});

test('the sample order warns before crossing the reference and records once', async () => {
  let tree!: Renderer.ReactTestRenderer;
  await act(() => { tree = Renderer.create(<OrderIntakeRecord {...props()} />); });
  expect(text(tree)).toContain('2잔 중 몇 잔을 마셨나요?');
  expect(text(tree)).toContain('앱 주문(타임딜)');
  expect(text(tree)).toContain('425mg');
  expect(text(tree)).toContain('25mg');
  await act(() => press(tree, '2잔 다 마셨어요'));
  const button = tree.root.findAll(node => typeof node.props.label === 'string'
    && node.props.label.startsWith('2잔 기록하기') && typeof node.props.onPress === 'function')[0];
  expect(button.props.label).toBe('2잔 기록하기 · 400mg');
  await act(() => button.props.onPress());
  expect(useMockCaffeine.getState().orders[sampleCaffeineOrder.orderId]).toMatchObject({ quantity: 2, totalCaffeineMg: 400 });
  expect(text(tree)).toContain('이미 기록한 주문이에요');
  await act(() => press(tree, '오늘 카페인 보기'));
  expect(navigation.goBack).toHaveBeenCalled();
  await act(() => press(tree, '기록 지우고 다시 기록'));
  expect(useMockCaffeine.getState().orders[sampleCaffeineOrder.orderId]).toBeUndefined();
  expect(text(tree)).toContain('몇 잔을 마셨나요');
  await act(() => tree.unmount());
});

test('an unknown caffeine amount is never counted as zero and a bad time is rejected', async () => {
  let tree!: Renderer.ReactTestRenderer;
  await act(() => { tree = Renderer.create(<OrderIntakeRecord {...props({ orderId: 'other-order', dealId: null, quantity: 1 })} />); });
  expect(text(tree)).toContain('앱 주문');
  expect(text(tree)).not.toContain('앱 주문(타임딜)');
  expect(text(tree)).toContain('함량 미확인');
  expect(text(tree)).toContain('합계에는 더하지 않고');
  expect(text(tree)).not.toContain('0mg');
  const time = tree.root.findAll(node => node.props.accessibilityLabel === '마신 시각'
    && typeof node.props.onChangeText === 'function')[0];
  await act(() => time.props.onChangeText('25:00'));
  await act(() => press(tree, '1잔 기록하기'));
  expect(useMockCaffeine.getState().orders['other-order']).toBeUndefined();
  expect(text(tree)).toContain('시각을 확인해 주세요');
  await act(() => tree.unmount());
});
