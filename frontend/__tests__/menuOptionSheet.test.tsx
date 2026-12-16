import React from 'react';
import Renderer, { act } from 'react-test-renderer';
import { Text } from 'react-native';
import MenuOptionSheet from '../src/screens/cafe/MenuOptionSheet';
import type { Menu } from '../src/app/domain';
import { Pressable } from '../src/components/common/Pressable';

const unverified: Menu = {
  id: '1', cafeId: '1', name: '아메리카노', size: 'Regular', temperature: 'ICE',
  price: 3000, caffeineMg: null, available: true, canOrder: false,
};
const verified: Menu = { ...unverified, id: '2', temperature: 'HOT', canOrder: true };

function button(tree: Renderer.ReactTestRenderer, label: string) {
  return tree.root.findAllByType(Pressable).find(item => item.props.accessibilityLabel === label)!;
}

test('매장에서 앱 주문을 받을 수 없으면 확인된 옵션도 주문서로 이동하지 않는다', async () => {
  const onSubmit = jest.fn();
  let tree!: Renderer.ReactTestRenderer;
  await act(() => {
    tree = Renderer.create(<MenuOptionSheet menu={verified} menus={[verified]} cafeName="매장"
      cafeCanOrder={false} onClose={jest.fn()} onSubmit={onSubmit} />);
  });
  expect(button(tree, '주문 불가').props.accessibilityState.disabled).toBe(true);
  expect(button(tree, '주문 불가').props.onPress).toBeUndefined();
  expect(tree.root.findAllByType(Text).some(item => item.props.children === '지금은 이 매장에서 앱 주문을 할 수 없어요.')).toBe(true);
  await act(() => tree.unmount());
});

test('주문 불가 옵션에서 점주 확인 옵션으로 바꿔 주문할 수 있다', async () => {
  const onSubmit = jest.fn();
  let tree!: Renderer.ReactTestRenderer;
  await act(() => {
    tree = Renderer.create(<MenuOptionSheet menu={unverified} menus={[unverified, verified]} cafeName="매장"
      cafeCanOrder onClose={jest.fn()} onSubmit={onSubmit} />);
  });
  expect(button(tree, '주문 불가').props.accessibilityState.disabled).toBe(true);
  await act(() => button(tree, '핫').props.onPress());
  await act(() => button(tree, '3,000원 · 주문서로').props.onPress());
  expect(onSubmit).toHaveBeenCalledWith(verified, 1);
  await act(() => tree.unmount());
});
