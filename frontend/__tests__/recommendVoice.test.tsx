import React from 'react';
import { BUSY_DELAY_MS } from '../src/components/common/useDelayedBusy';
import { Text } from 'react-native';
import Renderer, { act } from 'react-test-renderer';
import RecommendScreen from '../src/screens/recommend/RecommendScreen';
import { native } from '../src/app/native';
import { api } from '../src/app/api';
import { DEFAULT_PREFERENCES } from '../src/app/domain';
import { ActionButton, ChoiceChip, RecommendationEmptyDialog, RecommendationSummary } from '../src/screens/recommend/RecommendationUi';
import { usePersonalStore } from '../src/store/personalStore';
jest.mock('react-native-safe-area-context', () => ({
  SafeAreaView: require('react-native').View,
}));
jest.mock('../src/app/native', () => ({
  native: { recognizeSpeech: jest.fn(), requestLocation: jest.fn() },
}));
const sampleResult = {
  mode: 'rules',
  items: [{
    cafe: { id: '11', name: '행신 카페', address: '행신로 1', latitude: 37.62, longitude: 126.83 },
    score: 0, reasons: [],
  }],
};
let trees: Renderer.ReactTestRenderer[];
const render = async () => {
  let focused = true;
  const navigation = {
    navigate: jest.fn(),
    goBack: jest.fn(),
    isFocused: () => focused,
  };
  let tree!: Renderer.ReactTestRenderer;
  await act(() => {
    tree = Renderer.create(
      <RecommendScreen
        {...({ navigation } as unknown as React.ComponentProps<
          typeof RecommendScreen
        >)}
      />,
    );
  });
  trees.push(tree);
  const microphone = () =>
    tree.root.findAllByProps({ testID: 'recommend-voice' })[0];
  const input = () =>
    tree.root.findAllByProps({ testID: 'recommend-query' })[0];
  return {
    tree,
    microphone,
    input,
    blur: () => {
      focused = false;
    },
    navigation,
  };
};
beforeEach(() => {
  trees = [];
  jest.clearAllMocks();
  jest.spyOn(api, 'post').mockResolvedValue(sampleResult);
  usePersonalStore.setState({
    onboarded: false,
    preferences: DEFAULT_PREFERENCES,
  });
});
afterEach(async () => {
  await act(() => {
    trees.forEach(tree => tree.unmount());
  });
  jest.restoreAllMocks();
  jest.useRealTimers();
});

test('recognized speech becomes the editable recommendation request', async () => {
  jest
    .mocked(native.recognizeSpeech)
    .mockResolvedValue('  조용한 카페를 찾아줘  ');
  const { microphone, input, navigation } = await render();
  await act(async () => {
    await microphone().props.onPress();
  });
  expect(native.recognizeSpeech).toHaveBeenCalledTimes(1);
  expect(input().props.value).toBe('조용한 카페를 찾아줘');
  expect(navigation.navigate).not.toHaveBeenCalled();
});

test.each(['fresh', 'saved'])(
  'a new recommendation with %s preferences starts without selected chips',
  async source => {
    if (source === 'saved') {
      usePersonalStore.setState({
        onboarded: true,
        preferences: {
          ...DEFAULT_PREFERENCES,
          priceMax: 3000,
          purposes: ['매장 이용'],
          tastes: ['산미 적은'],
          travelMode: 'drive',
          travelMinutes: 10,
        },
      });
    }
    jest.mocked(native.requestLocation).mockResolvedValue({
      latitude: 37.5,
      longitude: 127,
    });
    const { tree, navigation } = await render();
    const action = (label: string) =>
      tree.root.findAll(
        node =>
          node.props.label === label &&
          typeof node.props.onPress === 'function',
      )[0].props.onPress;

    const selectedChips = () =>
      tree.root
        .findAllByType(ChoiceChip)
        .filter(chip => chip.props.selected)
        .map(chip => chip.props.label);
    expect(selectedChips()).toEqual([]);
    await act(async () => {
      await action('AI 추천 받기')();
    });
    expect(native.requestLocation).toHaveBeenCalledTimes(1);
    expect(navigation.navigate).toHaveBeenLastCalledWith(
      'RecommendationResult',
      {
        initialResult: sampleResult,
        request: expect.objectContaining({
          budget: null,
          purposes: [],
          tastes: [],
          travelMode: 'walk',
          travelMinutes: 10,
          latitude: 37.5,
          longitude: 127,
        }),
      },
    );

    await act(() => {
      action('5,000원 이하')();
      action('드라이브스루')();
      action('디카페인')();
      action('도보 5분')();
    });
    expect(selectedChips()).toEqual([
      '5,000원 이하',
      '드라이브스루',
      '디카페인',
      '도보 5분',
    ]);
    await act(async () => {
      await action('AI 추천 받기')();
    });
    expect(navigation.navigate).toHaveBeenLastCalledWith(
      'RecommendationResult',
      {
        initialResult: sampleResult,
        request: expect.objectContaining({
          budget: 5000,
          purposes: ['드라이브스루'],
          tastes: ['디카페인'],
          travelMode: 'walk',
          travelMinutes: 5,
        }),
      },
    );
  },
);

test('repeated microphone presses start one recognizer and limit input to 200 characters', async () => {
  let resolve!: (value: string) => void;
  jest.mocked(native.recognizeSpeech).mockReturnValue(
    new Promise<string>(done => {
      resolve = done;
    }),
  );
  const { microphone, input } = await render();
  const press = microphone().props.onPress;
  let recording!: Promise<void>;
  await act(() => {
    recording = press();
    press().catch(() => undefined);
  });
  expect(native.recognizeSpeech).toHaveBeenCalledTimes(1);
  expect(microphone().props.disabled).toBe(true);
  await act(async () => {
    resolve('가'.repeat(220));
    await recording;
  });
  expect(input().props.value).toHaveLength(200);
  expect(microphone().props.disabled).toBe(false);
});

test('canceling speech preserves the typed query without an error', async () => {
  jest
    .mocked(native.recognizeSpeech)
    .mockRejectedValue(
      Object.assign(new Error('인식 취소'), { code: 'E_CANCELLED' }),
    );
  const { tree, microphone, input } = await render();
  await act(() => input().props.onChangeText('기존 조건'));
  await act(async () => {
    await microphone().props.onPress();
  });
  expect(input().props.value).toBe('기존 조건');
  expect(JSON.stringify(tree.toJSON())).not.toContain('인식 취소');
});

test('speech failures remain visible and leave the query editable for retry', async () => {
  jest
    .mocked(native.recognizeSpeech)
    .mockRejectedValue(new Error('음성 인식 앱을 찾을 수 없습니다.'));
  const { tree, microphone, input } = await render();
  await act(async () => {
    await microphone().props.onPress();
  });
  expect(JSON.stringify(tree.toJSON())).toContain(
    '음성 인식 앱을 찾을 수 없습니다.',
  );
  expect(input().props.editable).toBe(true);
  expect(microphone().props.disabled).toBe(false);
});

test('a late recognition result after leaving the page does not replace the query', async () => {
  let resolve!: (value: string) => void;
  jest.mocked(native.recognizeSpeech).mockReturnValue(
    new Promise<string>(done => {
      resolve = done;
    }),
  );
  const { microphone, input, blur } = await render();
  let recording!: Promise<void>;
  await act(() => {
    recording = microphone().props.onPress();
  });
  blur();
  await act(async () => {
    resolve('늦게 도착한 조건');
    await recording;
  });
  expect(input().props.value).toBe('');
});

test('natural-language preparation sends selected chips and confirms merged conditions', async () => {
  const previous = usePersonalStore.getState().onboarded;
  usePersonalStore.setState({ onboarded: false });
  const proposal = {
    status: 'AWAITING_CONFIRMATION', proposalId: 'signed-merged-proposal',
    conditions: { maxPrice: 5000, purpose: null, tastes: ['MILK', 'DECAF'] },
    evidence: { maxPrice: '5천 원 이하', tastes: '디카페인' }, unresolved: [], extractionMode: 'mock',
  };
  const post = jest.spyOn(api, 'post').mockResolvedValueOnce(proposal).mockResolvedValue(sampleResult);
  jest.mocked(native.requestLocation).mockRejectedValueOnce(new Error('위치 없음'));
  try {
    const { tree, input, navigation } = await render();
    await act(() => {
      tree.root.findAllByType(ChoiceChip).find(node => node.props.label === '3,000원 이하')!.props.onPress();
      tree.root.findAllByType(ChoiceChip).find(node => node.props.label === '우유 들어간')!.props.onPress();
      input().props.onChangeText('5천 원 이하 디카페인 메뉴를 찾아줘');
    });
    const button = () => tree.root.findByType(ActionButton);
    expect(button().props.label).toBe('검색 조건 확인하기');
    await act(async () => {
      await button().props.onPress();
    });
    expect(post).toHaveBeenCalledWith('/api/recommendations/chat/prepare', {
      message: '5천 원 이하 디카페인 메뉴를 찾아줘',
      selectedConditions: { maxPrice: 3000, purpose: null, tastes: ['MILK'] },
      location: undefined,
    });
    expect(navigation.navigate).not.toHaveBeenCalled();
    expect(JSON.stringify(tree.toJSON())).toContain('디카페인, 우유 들어간');
    expect(button().props.label).toBe('이 조건으로 카페 찾기');
    const notice = tree.root.findAllByProps({ testID: 'recommend-confirmation' })[0];
    expect(notice.props.accessibilityLiveRegion).toBe('polite');
    expect(notice.parent?.findAllByType(ActionButton)).toHaveLength(1);
    await act(async () => {
      await Promise.all([button().props.onPress(), button().props.onPress()]);
    });
    expect(navigation.navigate).toHaveBeenCalledTimes(1);
    expect(post).toHaveBeenCalledTimes(2);
    expect(post).toHaveBeenLastCalledWith('/api/recommendations/chat/confirm', {
      proposalId: proposal.proposalId, confirmed: true,
    });
    expect(navigation.navigate).toHaveBeenCalledWith('RecommendationResult', {
      initialResult: sampleResult,
      request: expect.objectContaining({ budget: 5000, tastes: ['디카페인', '우유 들어간'] }),
      proposalId: 'signed-merged-proposal',
    });
    await act(() => {
      tree.root.findAllByType(ChoiceChip).find(node => node.props.label === '도보 5분')!.props.onPress();
    });
    expect(button().props.label).toBe('검색 조건 확인하기');
    expect(JSON.stringify(tree.toJSON())).not.toContain('최종 검색 조건');
  } finally {
    post.mockRestore();
    usePersonalStore.setState({ onboarded: previous });
  }
});


test('saved preferences preselect recommendation chips and later edits retain the typed query', async () => {
  usePersonalStore.setState({ hydrated: true, onboarded: true, preferences: {
    ...DEFAULT_PREFERENCES, priceMax: 5000, purposes: ['매장 이용'], tastes: ['디카페인'],
    travelMode: 'drive', travelMinutes: 10,
  } });
  const { tree, input } = await render();
  const selected = () => tree.root.findAllByType(ChoiceChip).filter(node => node.props.selected).map(node => node.props.label);
  expect(selected()).toEqual(['5,000원 이하', '디카페인', '차로 10분']);
  await act(() => input().props.onChangeText('입력 중인 문장'));
  await act(() => tree.root.findAllByType(ChoiceChip).find(node => node.props.label === '3,000원 이하')!.props.onPress());
  await act(() => usePersonalStore.setState({ preferences: JSON.parse(JSON.stringify(usePersonalStore.getState().preferences)) }));
  expect(selected()).toContain('3,000원 이하');
  await act(() => usePersonalStore.setState({ preferences: {
    ...usePersonalStore.getState().preferences,
    sizes: ['Large'], menus: ['카페라떼'], temperatures: ['HOT'],
    cafeTypes: ['개인 카페'], purposes: ['테이크아웃'], tastes: ['고소한', '디카페인'],
  } }));
  expect(selected()).toEqual(['3,000원 이하', '디카페인', '차로 10분']);
  expect(input().props.value).toBe('입력 중인 문장');
  await act(() => usePersonalStore.setState({ preferences: {
    ...DEFAULT_PREFERENCES, priceMax: 3000, purposes: ['테이크아웃'], tastes: ['우유 들어간'],
  } }));
  expect(selected()).toEqual(['3,000원 이하', '우유 들어간', '도보 10분']);
  expect(input().props.value).toBe('입력 중인 문장');
});

test('가격과 취향, 이동 시간과 드라이브스루를 끊어 읽을 수 있게 안내한다', async () => {
  let tree!: Renderer.ReactTestRenderer;
  await act(() => {
    tree = Renderer.create(
      <RecommendationSummary input={{
        budget: 5000, purposes: ['드라이브스루'], tastes: ['디카페인', '우유 들어간'],
        travelMode: 'drive', travelMinutes: 17,
      }} />,
    );
  });
  trees.push(tree);
  const read = (node: Renderer.ReactTestRendererJSON | string): string =>
    typeof node === 'string' ? node : (node.children ?? []).map(read)
      .join(node.type === 'Text' ? '' : ' ');
  expect(read(tree.toJSON() as Renderer.ReactTestRendererJSON)).toContain(
    '5천 원 이하 우유를 넣은 디카페인 메뉴가 있는 차로 17분 이내의 드라이브스루 카페',
  );
});

test('pressing the selected travel time removes the limit from the recommendation', async () => {
  jest.mocked(native.requestLocation).mockResolvedValueOnce({ latitude: 37.5, longitude: 127 });
  const { tree, navigation } = await render();
  const chip = () => tree.root.findAllByType(ChoiceChip).find(node => node.props.label === '도보 10분')!;
  const summaryShowsTravel = () => tree.root.findByType(RecommendationSummary)
    .findAllByType(Text).some(node => node.props.children === '도보 10분');
  await act(() => chip().props.onPress());
  expect(chip().props.selected).toBe(true);
  expect(summaryShowsTravel()).toBe(true);
  await act(() => chip().props.onPress());
  expect(chip().props.selected).toBe(false);
  expect(summaryShowsTravel()).toBe(false);

  await act(async () => {
    await tree.root.findByType(ActionButton).props.onPress();
  });
  expect(navigation.navigate).toHaveBeenCalledWith('RecommendationResult', {
    initialResult: sampleResult,
    request: expect.objectContaining({ travelMinutes: 0, latitude: 37.5, longitude: 127 }),
  });
});

test('unsupported saved tastes do not block natural language preparation', async () => {
  usePersonalStore.setState({ hydrated: true, onboarded: true, preferences: {
    ...DEFAULT_PREFERENCES, purposes: ['매장 이용'], tastes: ['고소한', '디카페인'],
  } });
  jest.mocked(native.requestLocation).mockResolvedValue({ latitude: 37.5, longitude: 127 });
  const post = jest.spyOn(api, 'post').mockResolvedValue({
    status: 'NEEDS_CLARIFICATION', proposalId: 'test', conditions: { maxPrice: 5000, purpose: null, tastes: ['DECAF'] },
    evidence: {}, unresolved: [], extractionMode: 'mock',
  });
  try {
    const { tree, input } = await render();
    await act(() => input().props.onChangeText('5천 원 이하로 찾아줘'));
    const button = tree.root.findAllByType(ActionButton).find(node => node.props.label === '검색 조건 확인하기')!;
    await act(async () => button.props.onPress());
    expect(post).toHaveBeenCalledWith('/api/recommendations/chat/prepare', expect.objectContaining({
      selectedConditions: expect.objectContaining({ purpose: null, tastes: ['DECAF'] }),
    }));
    expect(usePersonalStore.getState().preferences.tastes).toEqual(['고소한', '디카페인']);
  } finally { post.mockRestore(); }
});

test('화면에 표시되는 추천 칩은 모두 선택할 수 있다', async () => {
  const { tree } = await render();
  const chips = tree.root.findAllByType(ChoiceChip);
  expect(chips.map(node => node.props.label)).toEqual(expect.arrayContaining([
    '공부·작업', '드라이브스루', '디카페인', '우유 들어간',
  ]));
  for (const { props } of chips) {
    expect(props.disabled).toBeFalsy();
  }
  for (const label of ['테이크아웃', '대화', '고소한', '산미 적은', '달달한']) {
    expect(chips.some(node => node.props.label === label)).toBe(false);
  }
  expect(tree.root.findAllByType(ChoiceChip).filter(node => node.props.segment).map(node => node.props.label))
    .toEqual(['도보 5분', '도보 10분', '차로 10분']);
  expect(JSON.stringify(tree.toJSON())).not.toContain('추천 조건 초기화');
});

test('공부·작업 칩은 조건 검색과 자연어 조건 확인에 리뷰 특징을 전달한다', async () => {
  const { tree, input } = await render();
  const work = () => tree.root.findAllByType(ChoiceChip).find(node => node.props.label === '공부·작업')!;
  const submit = () => tree.root.findByType(ActionButton).props.onPress();
  const conditions = expect.objectContaining({ purpose: null, features: ['WORK'] });
  await act(() => work().props.onPress());
  expect(work().props.selected).toBe(true);
  await act(async () => submit());
  expect(api.post).toHaveBeenLastCalledWith('/api/recommendations/search', { conditions });

  await act(() => input().props.onChangeText('5천 원 이하로 찾아줘'));
  await act(async () => submit());
  expect(api.post).toHaveBeenLastCalledWith('/api/recommendations/chat/prepare', expect.objectContaining({
    selectedConditions: conditions,
  }));

  await act(() => work().props.onPress());
  expect(work().props.selected).toBe(false);
  await act(() => input().props.onChangeText(''));
  await act(async () => submit());
  expect(jest.mocked(api.post).mock.lastCall?.[0]).toBe('/api/recommendations/search');
  expect(jest.mocked(api.post).mock.lastCall?.[1]).not.toHaveProperty('conditions.features');
});

test('직접 입력한 이동 시간은 1~60분 정수만 허용하고 선택을 해제할 수 있다', async () => {
  const { tree, navigation } = await render();
  jest.mocked(native.requestLocation).mockResolvedValue({ latitude: 37.5, longitude: 127 });
  const chip = (label: string) => tree.root.findAllByType(ChoiceChip).find(node => node.props.label === label)!;
  const submit = () => tree.root.findByType(ActionButton).props;
  await act(() => tree.root.findByProps({ testID: 'travel-custom-toggle' }).props.onPress());
  await act(() => chip('자동차').props.onPress());
  const minutes = () => tree.root.findByProps({ testID: 'travel-minutes' }).props;
  for (const value of ['', '0', '61', '1.5', '-2', '2a']) {
    await act(() => minutes().onChangeText(value));
    expect(submit().disabled).toBe(true);
    await act(async () => submit().onPress());
    expect(navigation.navigate).not.toHaveBeenCalled();
  }
  for (const value of ['1', '17', '60']) {
    await act(() => minutes().onChangeText(value));
    expect(submit().disabled).toBe(false);
    await act(async () => submit().onPress());
    expect(navigation.navigate).toHaveBeenLastCalledWith('RecommendationResult', {
      initialResult: sampleResult,
      request: expect.objectContaining({ travelMode: 'drive', travelMinutes: Number(value) }),
    });
  }
  await act(() => tree.root.findByProps({ testID: 'travel-custom-toggle' }).props.onPress());
  expect(tree.root.findAllByProps({ testID: 'travel-minutes' })).toHaveLength(0);
  await act(async () => submit().onPress());
  expect(navigation.navigate).toHaveBeenLastCalledWith('RecommendationResult', {
    initialResult: sampleResult,
    request: expect.objectContaining({ travelMinutes: 0 }),
  });
});

test('자연어 확인 뒤 시간을 바꾸면 서명된 이전 조건을 재사용하지 않는다', async () => {
  const { tree, input } = await render();
  jest.mocked(native.requestLocation).mockResolvedValue({ latitude: 37.5, longitude: 127 });
  const post = jest.spyOn(api, 'post').mockResolvedValue({
    status: 'AWAITING_CONFIRMATION', proposalId: 'signed',
    conditions: { maxPrice: 5000, purpose: null, tastes: [], travelMode: 'walk', travelMinutes: 17, lat: 37.5, lng: 127 },
    evidence: {}, unresolved: [], extractionMode: 'mock',
  });
  try {
    const direct = tree.root.findByProps({ testID: 'travel-custom-toggle' });
    await act(() => direct.props.onPress());
    const setTime = (text: string) => tree.root.findByProps({testID: 'travel-minutes'}).props.onChangeText(text);
    await act(() => setTime('17'));
    await act(() => input().props.onChangeText('5천 원 이하'));
    const button = () => tree.root.findByType(ActionButton).props;
    await act(async () => button().onPress());
    expect(post).toHaveBeenCalledWith('/api/recommendations/chat/prepare', expect.objectContaining({
      selectedConditions: expect.objectContaining({ lat: 37.5, lng: 127, travelMode: 'walk', travelMinutes: 17 }),
    }));
    expect(button().label).toBe('이 조건으로 카페 찾기');
    await act(() => setTime('18'));
    expect(button().label).toBe('검색 조건 확인하기');
  } finally { post.mockRestore(); }
});

test('좌표 범위가 잘못되면 자연어 추천의 두 위치 필드와 이동 시간을 함께 뺀다', async () => {
  const post = jest.spyOn(api, 'post').mockResolvedValue({
    status: 'AWAITING_CONFIRMATION', proposalId: 'valid-proposal',
    conditions: { maxPrice: null, purpose: null, tastes: [] },
  });
  jest.mocked(native.requestLocation).mockResolvedValueOnce({ latitude: 92, longitude: 127 });
  try {
    const { tree, input } = await render();
    await act(() => input().props.onChangeText('커피'));
    await act(async () => tree.root.findByType(ActionButton).props.onPress());
    expect(post).toHaveBeenCalledWith('/api/recommendations/chat/prepare', {
      message: '커피', selectedConditions: { maxPrice: null, purpose: null, tastes: [] },
      location: undefined,
    });
  } finally { post.mockRestore(); }
});

test('위치 확인 중 조건을 바꾸면 이전 내용으로 자연어 분석을 요청하지 않는다', async () => {
  let locate!: (point: { latitude: number; longitude: number }) => void;
  jest.mocked(native.requestLocation).mockReturnValueOnce(new Promise(resolve => { locate = resolve; }));
  const post = jest.spyOn(api, 'post').mockResolvedValueOnce({});
  try {
    const { tree, input } = await render();
    await act(() => input().props.onChangeText('커피'));
    let pending!: Promise<void>;
    await act(() => { pending = tree.root.findByType(ActionButton).props.onPress(); });
    await act(() => tree.root.findAllByType(ChoiceChip).find(node => node.props.label === '도보 5분')!.props.onPress());
    expect(tree.root.findByType(ActionButton).props.loading).toBe(false);
    await act(async () => {
      locate({ latitude: 37.5, longitude: 127 });
      await pending;
    });
    expect(post).not.toHaveBeenCalled();
    expect(tree.root.findByType(ActionButton).props.loading).toBe(false);
  } finally { post.mockRestore(); }
});


test('위치를 기다리는 중에 재검색하면 위치는 한 번만 받고 마지막 조건만 검색한다', async () => {
  let locate!: (point: { latitude: number; longitude: number }) => void;
  jest.mocked(native.requestLocation).mockReturnValueOnce(new Promise(resolve => { locate = resolve; }));
  const { tree, navigation } = await render();
  const submit = () => tree.root.findByType(ActionButton).props.onPress();
  let first!: Promise<void>, next!: Promise<void>;
  await act(() => { first = submit(); });
  await act(() => tree.root.findAllByType(ChoiceChip).find(node => node.props.label === '도보 5분')!.props.onPress());
  await act(() => { next = submit(); });
  expect(native.requestLocation).toHaveBeenCalledTimes(1);
  expect(api.post).not.toHaveBeenCalled();
  await act(async () => {
    locate({ latitude: 37.5, longitude: 127 });
    await Promise.all([first, next]);
  });
  expect(api.post).toHaveBeenCalledTimes(1);
  expect(navigation.navigate).toHaveBeenCalledWith('RecommendationResult', expect.objectContaining({
    request: expect.objectContaining({ travelMinutes: 5, latitude: 37.5, longitude: 127 }),
  }));
});

test('결과가 비거나 실패하면 탭을 떠나지 않고 재시도에서만 한 번 이동한다', async () => {
  jest.mocked(native.requestLocation).mockResolvedValue({ latitude: 37.5, longitude: 127 });
  jest.mocked(api.post).mockResolvedValueOnce({ mode: 'rules', items: [] })
    .mockRejectedValueOnce(new Error('잠시 후 재시도'));
  const { tree, navigation } = await render();
  const submit = () => tree.root.findByType(ActionButton).props.onPress();
  await act(async () => submit());
  expect(navigation.navigate).not.toHaveBeenCalled();
  expect(JSON.stringify(tree.toJSON())).toContain('조건에 맞는 카페가 없어요');
  await act(() => tree.root.findByType(RecommendationEmptyDialog).props.onClose());
  await act(async () => submit());
  expect(navigation.navigate).not.toHaveBeenCalled();
  expect(JSON.stringify(tree.toJSON())).toContain('잠시 후 재시도');
  await act(async () => submit());
  expect(navigation.navigate).toHaveBeenCalledTimes(1);
  expect(navigation.navigate).toHaveBeenCalledWith('RecommendationResult',
    expect.objectContaining({ initialResult: sampleResult }));
});

test.each(['취소', '다른 탭', '조건 변경'])('느린 추천 중 %s 후 늦은 응답은 화면을 바꾸지 않는다', async action => {
  jest.useFakeTimers();
  let resolve!: (value: typeof sampleResult) => void;
  jest.mocked(api.post).mockReturnValueOnce(new Promise(done => { resolve = done; }));
  jest.mocked(native.requestLocation).mockResolvedValue({ latitude: 37.5, longitude: 127 });
  const { tree, navigation, blur } = await render();
  const submit = () => tree.root.findByType(ActionButton).props.onPress();
  let pending!: Promise<void>;
  await act(async () => { pending = submit(); await submit(); });
  expect(api.post).toHaveBeenCalledTimes(1);
  expect(navigation.navigate).not.toHaveBeenCalled();
  const cancel = () => tree.root.findAllByProps({ accessibilityLabel: '추천 취소' })[0];
  expect(cancel()).toBeUndefined();
  await act(() => { jest.advanceTimersByTime(BUSY_DELAY_MS); });
  expect(cancel()).toBeDefined();
  if (action === '취소') await act(() => cancel().props.onPress());
  if (action === '다른 탭') blur();
  if (action === '조건 변경') {
    await act(() => tree.root.findAllByType(ChoiceChip).find(chip => chip.props.label === '디카페인')!.props.onPress());
  }
  await act(async () => { resolve(sampleResult); await pending; });
  expect(navigation.navigate).not.toHaveBeenCalled();
  expect(tree.root.findByType(ActionButton).props.loading).toBe(false);
});

test('해석 중 문장을 바꾸면 즉시 재검색할 수 있고 먼저 보낸 문장의 결과가 새 검색을 끝내지 않는다', async () => {
  jest.useFakeTimers();
  let previous!: (value: unknown) => void;
  let current!: (value: unknown) => void;
  jest.mocked(api.post)
    .mockReturnValueOnce(new Promise(done => { previous = done; }))
    .mockReturnValueOnce(new Promise(done => { current = done; }));
  jest.mocked(native.requestLocation).mockResolvedValue({ latitude: 37.5, longitude: 127 });
  const { tree, navigation, input } = await render();
  const action = () => tree.root.findByType(ActionButton).props;
  await act(() => input().props.onChangeText('라떼'));
  let first!: Promise<void>;
  await act(async () => { first = action().onPress(); });
  await act(() => { jest.advanceTimersByTime(BUSY_DELAY_MS); });
  expect(tree.root.findAllByProps({ accessibilityLabel: '추천 취소' }).length).toBeGreaterThan(0);
  expect(input().props.editable).toBe(true);
  await act(() => input().props.onChangeText(''));
  expect(action().loading).toBe(false);
  let second!: Promise<void>;
  await act(async () => { second = action().onPress(); });
  expect(api.post).toHaveBeenCalledTimes(2);
  await act(async () => { previous({ status: 'NEEDS_CLARIFICATION', unresolved: ['예전 요청'] }); await first; });
  expect(JSON.stringify(tree.toJSON())).not.toContain('예전 요청');
  expect(navigation.navigate).not.toHaveBeenCalled();
  expect(action().loading).toBe(true);
  await act(async () => { current(sampleResult); await second; });
  expect(navigation.navigate).toHaveBeenCalledTimes(1);
  expect(action().loading).toBe(false);
});
