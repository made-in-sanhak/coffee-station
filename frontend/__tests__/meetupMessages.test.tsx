import React from 'react';
import Renderer, { act } from 'react-test-renderer';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { Text } from 'react-native';
import MeetupDetailScreen from '../src/screens/community/MeetupDetailScreen';
import { api } from '../src/app/api';
import { useSessionStore } from '../src/store/sessionStore';
import { useConfigStore } from '../src/store/configStore';

let mockLatest: unknown[] = [];
const mockMeetup = {
  id: '1',
  title: '모임',
  description: '소개',
  startsAt: '2099-01-01T00:00:00Z',
  category: '카공',
  placeName: '카페',
  capacity: 4,
  memberCount: 2,
  joined: true,
  hostNickname: '모임장',
  hostId: '2',
  members: [],
};
jest.mock('../src/app/api', () => ({
  api: { get: jest.fn(), post: jest.fn(), delete: jest.fn() },
  useResource: (path: string) => ({
    data: path.endsWith('/messages') ? mockLatest : mockMeetup,
    loading: false,
    error: null,
    reload: jest.fn(),
  }),
}));
jest.mock('../src/screens/community/useSavedMeetup', () => ({
  useSavedMeetup: () => ({
    saved: false,
    disabled: false,
    error: null,
    toggle: jest.fn(),
    reload: jest.fn(),
  }),
}));
jest.mock('react-native-safe-area-context', () => ({
  SafeAreaView: require('react-native').View,
}));
const message = (id: number) => ({
  id: String(id),
  authorNickname: '작성자',
  text: `message-${id}`,
  createdAt: '2026-11-29T00:00:00Z',
});
const page = (first: number, last: number) =>
  Array.from({ length: last - first + 1 }, (_, i) => message(first + i));
let tree: Renderer.ReactTestRenderer;
let client: QueryClient;
const navigation = {
  navigate: jest.fn(),
  goBack: jest.fn(),
  isFocused: () => true,
  addListener: () => () => {},
};
function screen(id = '1') {
  return (
    <QueryClientProvider client={client}>
      <MeetupDetailScreen
        navigation={navigation as any}
        route={{ params: { meetupId: id } } as any}
      />
    </QueryClientProvider>
  );
}
function texts() {
  return tree.root
    .findAllByType(Text)
    .map(node => node.props.children)
    .filter(value => typeof value === 'string' && /^message-/.test(value));
}
async function loadOlder() {
  const button = tree.root.findAll(
    node =>
      node.props.accessibilityLabel === '이전 대화 보기' &&
      typeof node.props.onPress === 'function',
  )[0];
  await act(async () => {
    await button.props.onPress();
  });
}
beforeEach(() => {
  jest.clearAllMocks();
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  useConfigStore.setState({ backendUrl: 'https://coffee.example' });
  useSessionStore.setState({
    accessToken: 'session',
    user: { id: '1' } as any,
  });
  mockLatest = page(101, 200);
});
afterEach(async () => {
  if (tree) await act(() => tree.unmount());
  client.clear();
});
test('polling preserves every loaded message, deduplicates and orders numeric IDs', async () => {
  await act(() => {
    tree = Renderer.create(screen());
  });
  jest.mocked(api.get).mockResolvedValueOnce(page(1, 100));
  await loadOlder();
  mockLatest = page(102, 201);
  await act(() => tree.update(screen()));
  expect(texts()).toEqual(page(1, 201).map(value => value.text));
  mockLatest = page(103, 202);
  await act(() => tree.update(screen()));
  expect(texts()).toEqual(page(1, 202).map(value => value.text));
  jest.mocked(api.get).mockResolvedValueOnce(page(1, 100));
  await loadOlder();
  expect(texts()).toHaveLength(202);
  expect(api.get).toHaveBeenLastCalledWith('/api/meetups/1/messages', {
    before: '1',
  });
});
test('latest messages remain loaded even before any older page is requested', async () => {
  await act(() => {
    tree = Renderer.create(screen());
  });
  mockLatest = page(102, 201);
  await act(() => tree.update(screen()));
  expect(texts()).toEqual(page(101, 201).map(value => value.text));
});

test('an older-page response from the previous meetup cannot enter the next meetup', async () => {
  await act(() => {
    tree = Renderer.create(screen());
  });
  let resolvePage!: (value: any) => void;
  jest.mocked(api.get).mockImplementationOnce(
    () =>
      new Promise(resolve => {
        resolvePage = resolve;
      }),
  );
  let pending!: Promise<void>;
  const button = tree.root.findAll(
    node =>
      node.props.accessibilityLabel === '이전 대화 보기' &&
      typeof node.props.onPress === 'function',
  )[0];
  await act(() => {
    pending = button.props.onPress();
  });
  mockLatest = page(301, 302);
  await act(() => tree.update(screen('2')));
  await act(async () => {
    resolvePage(page(1, 100));
    await pending;
  });
  expect(texts()).toEqual(['message-301', 'message-302']);
});

test.each(['server', 'account', 'membership'])(
  'loaded history is cleared on %s change',
  async change => {
    await act(() => {
      tree = Renderer.create(screen());
    });
    jest.mocked(api.get).mockResolvedValueOnce(page(1, 100));
    await loadOlder();
    mockLatest = [];
    await act(() => {
      if (change === 'server')
        useConfigStore.setState({ backendUrl: 'https://another.example' });
      if (change === 'account')
        useSessionStore.setState({
          accessToken: 'another-session',
          user: { id: '3' } as any,
        });
      if (change === 'membership') mockMeetup.joined = false;
      tree.update(screen());
    });
    expect(texts()).toEqual([]);
    mockMeetup.joined = true;
  },
);
test('refreshing the token for the same member preserves loaded history', async () => {
  await act(() => {
    tree = Renderer.create(screen());
  });
  jest.mocked(api.get).mockResolvedValueOnce(page(1, 100));
  await loadOlder();
  mockLatest = page(102, 201);
  await act(() => {
    useSessionStore.setState({ accessToken: 'refreshed-session' });
    tree.update(screen());
  });
  expect(texts()).toEqual(page(1, 201).map(value => value.text));
});
