import React from 'react';
import Renderer, { act } from 'react-test-renderer';
import { coachReport } from '../../api/mocks/caffeineCoach';
import { useAuthStore } from '../../store/authStore';
import CalendarScreen from './CalendarScreen';

jest.mock('../../utils/env', () => ({ env: { useMockApi: true } }));
jest.mock('../../app/api', () => ({
  api: { delete: jest.fn() },
  useResource: () => ({ data: undefined, error: null, loading: false, reload: jest.fn() }),
}));
jest.mock('react-native-safe-area-context', () => ({
  SafeAreaView: require('react-native').View,
}));

afterEach(() => useAuthStore.getState().logout());

test('카페인 달력의 코치 리포트 카드는 보고 있는 달과 상관없이 여는 리포트의 달을 말한다', async () => {
  useAuthStore.getState().setSession({
    accessToken: 'mock-access-token',
    refreshToken: 'mock-refresh-token',
    user: { id: 1, nickname: '미리보기', profileImageUrl: null },
  });
  const navigate = jest.fn();
  let tree!: Renderer.ReactTestRenderer;
  await act(() => {
    tree = Renderer.create(
      <CalendarScreen navigation={{ navigate, goBack: jest.fn() } as any} route={{} as any} />,
    );
  });
  const press = async (match: (props: Record<string, unknown>) => boolean) => {
    const node = tree.root.findAll(
      item => typeof item.props.onPress === 'function' && match(item.props),
    )[0];
    await act(() => node.props.onPress());
  };
  try {
    await press(props => props.accessibilityLabel === '카페인');
    await press(props => props.testID === 'calendar-next-month');
    const rendered = JSON.stringify(tree.toJSON());
    expect(rendered).toContain(`${coachReport.month} 카페인 리포트가 나왔어요`);
    expect(
      rendered.match(/(\d+)월 카페인 리포트가 나왔어요/g),
    ).toEqual([`${coachReport.month} 카페인 리포트가 나왔어요`]);
    await press(props => props.accessibilityLabel === `${coachReport.month} 카페인 리포트 보기`);
    expect(navigate).toHaveBeenLastCalledWith('CaffeineCoach', { view: 'report' });
  } finally {
    await act(() => tree.unmount());
  }
});
