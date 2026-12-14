import React from 'react';
import Renderer, { act } from 'react-test-renderer';
import { StyleSheet, View } from 'react-native';
import { House, Map, Sparkles, MessageCircle, User } from 'lucide-react-native';
import BottomTabBar from '../src/navigation/BottomTabBar';
import { Screen, TabBar, tokens, type AppTab } from '../src/app/ui';

jest.mock('react-native-safe-area-context', () => ({ SafeAreaView: require('react-native').View }));
const trees: Renderer.ReactTestRenderer[] = [];
const navigation = () => ({ navigate: jest.fn(), goBack: jest.fn(), popTo: jest.fn() });
async function renderBar(active: AppTab = 'map', nav = navigation()) {
  let tree!: Renderer.ReactTestRenderer;
  await act(() => { tree = Renderer.create(<TabBar active={active} navigation={nav} />); });
  trees.push(tree);
  return { tree, nav };
}
const press = (tree: Renderer.ReactTestRenderer, label: string) => tree.root.findAll(node =>
  node.props.accessibilityLabel === label && typeof node.props.onPress === 'function')[0].props.onPress();
afterEach(async () => { await act(() => { trees.splice(0).forEach(tree => tree.unmount()); }); });

test('shared bar renders the five v2 tabs with the selected price-board pill', async () => {
  const { tree } = await renderBar('recommend');
  expect(tree.root.findAllByType(BottomTabBar)).toHaveLength(1);
  const bar = tree.root.findByType(BottomTabBar);
  const container = bar.findAllByType(View).find(node => StyleSheet.flatten(node.props.style)?.height === 62)!;
  expect(StyleSheet.flatten(container.props.style)).toMatchObject({ height: 62, backgroundColor: '#FFFFFF', borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: tokens.line });
  expect(StyleSheet.flatten(container.props.style).paddingBottom).toBeUndefined();
  for (const Icon of [House, Map, Sparkles, MessageCircle, User])
    expect(bar.findByType(Icon).props.size).toBe(22);
  expect(bar.findByType(Sparkles).props.strokeWidth).toBe(2.4);
  expect(bar.findByType(Sparkles).props.color).toBe(tokens.deal);
  expect(bar.findByType(Map).props.strokeWidth).toBe(1.8);
  const labels = [...new Set(bar.findAll(node => node.props.accessibilityRole === 'tab').map(node => node.props.accessibilityLabel))];
  expect(labels).toEqual(['홈', '지도', 'AI 추천', '휴게소', '내 기록']);
  const selected = bar.findAll(node => node.props.accessibilityLabel === 'AI 추천' && node.props.accessibilityRole === 'tab')[0];
  expect(selected.props.accessibilityState).toEqual({ selected: true });
});

test('all five tabs keep working destinations and Map returns to the existing stack entry', async () => {
  const { tree, nav } = await renderBar('community');
  await act(() => { for (const label of ['홈','지도','AI 추천','휴게소','내 기록']) press(tree,label); });
  expect(nav.popTo.mock.calls).toEqual([['Map']]);
  expect(nav.navigate.mock.calls).toEqual([
    ['Home', undefined, { pop: true }], ['Recommend'], ['Community'], ['Calendar', undefined, { pop: true }],
  ]);
});

test('selected group labels on detail screens still return to their root destination', async () => {
  const map = await renderBar('map');
  await act(() => press(map.tree,'지도'));
  expect(map.nav.popTo).toHaveBeenCalledWith('Map');
  const record = await renderBar('record');
  await act(() => press(record.tree,'내 기록'));
  expect(record.nav.navigate).toHaveBeenCalledWith('Calendar', undefined, { pop: true });
});

test('Map falls back to navigate when popTo is unavailable and the record tab selects 내 기록', async () => {
  const nav = { navigate: jest.fn(), goBack: jest.fn() };
  let tree!: Renderer.ReactTestRenderer;
  await act(() => { tree = Renderer.create(<TabBar active="record" navigation={nav} />); });
  trees.push(tree);
  await act(() => press(tree,'지도'));
  expect(nav.navigate).toHaveBeenCalledWith('Map');
  const selected = tree.root.findAll(node => node.props.accessibilityRole === 'tab' && node.props.accessibilityLabel === '내 기록')[0];
  expect(selected.props.accessibilityState).toEqual({ selected: true });
});

test('shared Screen includes one canonical footer and keeps bottom safe area ownership', async () => {
  let tree!: Renderer.ReactTestRenderer;
  await act(() => { tree = Renderer.create(<Screen navigation={navigation()} tab="record"><View /></Screen>); });
  trees.push(tree);
  expect(tree.root.findAllByType(BottomTabBar)).toHaveLength(1);
  const safe = tree.root.findAll(node => Array.isArray(node.props.edges) && node.props.edges.includes('bottom'));
  expect(safe.length).toBeGreaterThan(0);
  const footer = tree.root.findByType(BottomTabBar);
  expect(footer.findAll(node => Array.isArray(node.props.edges))).toHaveLength(0);
});

test('현재 탭을 다시 눌러도 다음 화면이 생기지 않고 기존 추천 화면을 재사용한다', async () => {
  const nav = {
    ...navigation(),
    getState: () => ({ index: 2, routes: [{ name: 'Home' }, { name: 'Recommend' }, { name: 'Community' }] }),
  };
  const { tree } = await renderBar('community', nav);
  await act(() => press(tree, '휴게소'));
  expect(nav.navigate).not.toHaveBeenCalled();
  await act(() => press(tree, 'AI 추천'));
  expect(nav.navigate).toHaveBeenCalledWith('Recommend', undefined, { pop: true });
});
