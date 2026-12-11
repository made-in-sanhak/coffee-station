import React from 'react';
import Renderer, { act } from 'react-test-renderer';
import RecommendScreen from '../src/screens/recommend/RecommendScreen';
import { DEFAULT_PREFERENCES } from '../src/app/domain';
import { ChoiceChip } from '../src/screens/recommend/RecommendationUi';
import { usePersonalStore } from '../src/store/personalStore';

jest.mock('react-native-safe-area-context', () => ({ SafeAreaView: require('react-native').View }));
jest.mock('../src/app/native', () => ({ native: { recognizeSpeech: jest.fn(), requestLocation: jest.fn() } }));

afterEach(() => usePersonalStore.setState({ onboarded: false, hydrated: false, preferences: DEFAULT_PREFERENCES }));

test.each(['none', 'saved'] as const)(
  '카페인 코치가 넘긴 디카페인 조건은 선택된 채로 열리고, 저장된 취향(%s)이 적용돼도 남는다',
  async source => {
    if (source === 'saved') {
      usePersonalStore.setState({
        hydrated: true, onboarded: true,
        preferences: { ...DEFAULT_PREFERENCES, tastes: ['우유 들어간'] },
      });
    }
    const navigation = { navigate: jest.fn(), goBack: jest.fn(), isFocused: () => true, setParams: jest.fn() };
    let tree!: Renderer.ReactTestRenderer;
    await act(() => {
      tree = Renderer.create(
        <RecommendScreen {...({ navigation, route: { key: 'r', name: 'Recommend', params: { tastes: ['디카페인'] } } } as unknown as React.ComponentProps<typeof RecommendScreen>)} />,
      );
    });
    const selected = tree.root.findAllByType(ChoiceChip).filter(chip => chip.props.selected).map(chip => chip.props.label);
    expect(selected).toContain('디카페인');
    if (source === 'saved') expect(selected).toContain('우유 들어간');
    // 한 번 적용한 조건은 화면 인자에서 지워, 다시 그려도 중복 적용되지 않는다.
    expect(navigation.setParams).toHaveBeenCalledWith({ tastes: undefined });
    await act(() => tree.unmount());
  },
);
