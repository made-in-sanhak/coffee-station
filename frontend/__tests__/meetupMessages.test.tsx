import React from 'react';
import Renderer, { act } from 'react-test-renderer';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { Text, TextInput } from 'react-native';
import MeetupDetailScreen from '../src/screens/community/MeetupDetailScreen';
import { api } from '../src/app/api';
import { ApiError } from '../src/api/client';
import { useSessionStore } from '../src/store/sessionStore';
import { useConfigStore } from '../src/store/configStore';

let mockLatest: unknown[] = [];
let mockMessagesLoading = false;
let mockErrorStatus: number | null = null;
const mockReloadDetail = jest.fn();
const mockReloadMessages = jest.fn();
const mockMessageEnabled = jest.fn();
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
  useResource: (path: string, _query: unknown, enabled: boolean) => {
    if (path.endsWith('/messages')) mockMessageEnabled(enabled);
    return {
      data: path.endsWith('/messages') ? mockLatest : mockMeetup,
      loading: path.endsWith('/messages') && mockMessagesLoading,
      error: path.endsWith('/messages') && mockErrorStatus ? '접근 종료' : null,
      errorStatus: path.endsWith('/messages') ? mockErrorStatus : null,
      reload: path.endsWith('/messages')
        ? mockReloadMessages
        : mockReloadDetail,
    };
  },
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
  mockErrorStatus = null;
  mockMessagesLoading = false;
  mockMeetup.joined = true;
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
test('첫 대화와 0건 안내는 빈 응답이 확인된 뒤에만 보인다', async () => {
  const chatText = () => tree.root.findAllByType(Text)
    .map(node => [node.props.children].flat().join('')).join(' ');
  mockMessagesLoading = true;
  mockLatest = [];
  await act(() => { tree = Renderer.create(screen()); });
  expect(chatText()).not.toMatch(/모임 대화 0|참여자와 대화를 나눠|아직 대화가/);
  mockMessagesLoading = false;
  mockErrorStatus = 500;
  await act(() => tree.update(screen()));
  expect(chatText()).not.toMatch(/모임 대화 0|참여자와 대화를 나눠|아직 대화가/);
  mockErrorStatus = null;
  await act(() => tree.update(screen()));
  expect(chatText()).toContain('모임 대화 0');
  expect(chatText()).toContain('아직 대화가 없습니다');
  mockLatest = page(1, 2);
  await act(() => tree.update(screen()));
  expect(chatText()).toContain('모임 대화 2');
  expect(chatText()).not.toContain('아직 대화가 없습니다');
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

test('returning after more than one page of messages fills every gap without duplicate IDs', async () => {
  mockLatest = page(1, 100);
  const listeners = new Map<string, () => void>();
  const listen = jest.spyOn(navigation, 'addListener').mockImplementation(
    (...args: unknown[]) => {
      listeners.set(args[0] as string, args[1] as () => void);
      return () => {};
    },
  );
  try {
    await act(() => { tree = Renderer.create(screen()); });
    await act(() => listeners.get('blur')?.());

    // IDs are shared across meetups and do not have to be consecutive.
    const middle = page(101, 300).map(value => message(Number(value.id) * 2));
    const newest = page(301, 400).map(value => message(Number(value.id) * 2));
    jest.mocked(api.get)
      .mockResolvedValueOnce(middle.slice(100))
      .mockResolvedValueOnce(middle.slice(0, 100))
      .mockResolvedValueOnce(page(1, 100));
    mockLatest = newest;
    await act(async () => {
      listeners.get('focus')?.();
      tree.update(screen());
    });

    expect(texts()).toEqual([...page(1, 100), ...middle, ...newest].map(value => value.text));
    expect(api.get).toHaveBeenCalledTimes(3);
    for (const [index, before] of ['602', '402', '202'].entries()) {
      expect(api.get).toHaveBeenNthCalledWith(index + 1, '/api/meetups/1/messages', { before });
    }
  } finally {
    listen.mockRestore();
  }
});

test('gap lookup access denial clears chat and reloads the meetup', async () => {
  mockLatest = page(1, 100);
  await act(() => { tree = Renderer.create(screen()); });
  jest.mocked(api.get).mockRejectedValueOnce(new ApiError(403, '접근 종료'));
  mockLatest = page(201, 300);
  await act(async () => { tree.update(screen()); });
  expect(texts()).toEqual([]);
  expect(tree.root.findAllByType(TextInput)).toHaveLength(0);
  expect(mockMessageEnabled).toHaveBeenLastCalledWith(false);
  expect(mockReloadDetail).toHaveBeenCalledTimes(1);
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

test.each([403, 404])(
  'polling %s clears chat, disables input and polling, and reloads detail',
  async status => {
    jest.useFakeTimers();
    try {
      const key = [
        'coffee-api',
        'https://coffee.example',
        '1',
        '/api/meetups/1/messages',
        {},
      ];
      client.setQueryData(key, page(101, 200));
      await act(() => {
        tree = Renderer.create(screen());
      });
      jest.mocked(api.get).mockResolvedValueOnce(page(1, 100));
      await loadOlder();
      expect(texts()).toHaveLength(200);
      mockErrorStatus = status;
      await act(() => tree.update(screen()));
      expect(texts()).toEqual([]);
      expect(tree.root.findAllByType(TextInput)).toHaveLength(0);
      expect(mockMessageEnabled).toHaveBeenLastCalledWith(false);
      expect(client.getQueryData(key)).toBeUndefined();
      expect(mockReloadDetail).toHaveBeenCalledTimes(1);
      await act(() => {
        jest.advanceTimersByTime(15000);
      });
      expect(mockReloadMessages).not.toHaveBeenCalled();
      mockErrorStatus = null;
      await act(() => tree.update(screen()));
      expect(texts()).toEqual([]);
      expect(tree.root.findAllByType(TextInput)).toHaveLength(0);
    } finally {
      jest.useRealTimers();
    }
  },
);
test('a temporary server failure preserves chat and polling', async () => {
  jest.useFakeTimers();
  try {
    await act(() => {
      tree = Renderer.create(screen());
    });
    mockErrorStatus = 500;
    await act(() => tree.update(screen()));
    expect(texts()).toHaveLength(100);
    expect(tree.root.findAllByType(TextInput)).toHaveLength(1);
    await act(() => {
      jest.advanceTimersByTime(5000);
    });
    expect(mockReloadMessages).toHaveBeenCalledTimes(1);
    expect(mockReloadDetail).not.toHaveBeenCalled();
  } finally {
    jest.useRealTimers();
  }
});

test.each([403, 404])('older-page %s revokes chat access', async status => {
  await act(() => {
    tree = Renderer.create(screen());
  });
  jest.mocked(api.get).mockRejectedValueOnce(new ApiError(status, '접근 종료'));
  await loadOlder();
  expect(texts()).toEqual([]);
  expect(tree.root.findAllByType(TextInput)).toHaveLength(0);
  expect(mockReloadDetail).toHaveBeenCalledTimes(1);
});
test('모임 전송 중에는 새 글을 쓰고, 실패하면 보낸 글과 새 초안을 따로 복구한다', async () => {
  let reject!: (reason: Error) => void;
  jest.mocked(api.post).mockReturnValueOnce(new Promise((_, fail) => { reject = fail; }));
  await act(() => { tree = Renderer.create(screen()); });
  const input = () => tree.root.findByType(TextInput).props;
  const press = (label: string) => tree.root.findAll(node =>
    node.props.accessibilityLabel === label && typeof node.props.onPress === 'function')[0].props.onPress();
  act(() => input().onChangeText('첫 문장'));
  let pending!: Promise<void>;
  act(() => { pending = press('대화 보내기'); });
  expect(input().value).toBe('');
  act(() => input().onChangeText('두 번째 글'));
  await act(async () => { reject(new Error('통신 오류')); await pending; });
  expect(input().value).toBe('두 번째 글');
  act(() => press('보관한 글과 바꾸기'));
  expect(input().value).toBe('첫 문장');
  act(() => press('보관한 글과 바꾸기'));
  expect(input().value).toBe('두 번째 글');
});

test.each([403, 404])('sending %s revokes chat access', async status => {
  await act(() => {
    tree = Renderer.create(screen());
  });
  await act(() =>
    tree.root.findByType(TextInput).props.onChangeText('입력 중'),
  );
  jest
    .mocked(api.post)
    .mockRejectedValueOnce(new ApiError(status, '접근 종료'));
  const send = tree.root.findAll(
    node =>
      node.props.accessibilityLabel === '대화 보내기' &&
      typeof node.props.onPress === 'function',
  )[0];
  await act(async () => {
    await send.props.onPress();
  });
  expect(texts()).toEqual([]);
  expect(tree.root.findAllByType(TextInput)).toHaveLength(0);
  expect(mockReloadDetail).toHaveBeenCalledTimes(1);
  expect(mockReloadMessages).not.toHaveBeenCalled();
});

test('a pending older page cannot restore chat after polling revokes access', async () => {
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
  const older = tree.root.findAll(
    node =>
      node.props.accessibilityLabel === '이전 대화 보기' &&
      typeof node.props.onPress === 'function',
  )[0];
  let pending!: Promise<void>;
  await act(() => {
    pending = older.props.onPress();
  });
  mockErrorStatus = 403;
  await act(() => tree.update(screen()));
  await act(async () => {
    resolvePage(page(1, 100));
    await pending;
  });
  expect(texts()).toEqual([]);
  expect(tree.root.findAllByType(TextInput)).toHaveLength(0);
});
test('a successful rejoin restores chat with fresh messages only', async () => {
  await act(() => {
    tree = Renderer.create(screen());
  });
  mockErrorStatus = 403;
  await act(() => tree.update(screen()));
  mockMeetup.joined = false;
  mockErrorStatus = null;
  mockLatest = [];
  await act(() => tree.update(screen()));
  jest.mocked(api.post).mockResolvedValueOnce({ ...mockMeetup, joined: true });
  const join = tree.root.findAll(
    node =>
      node.props.accessibilityLabel === '참여하기 · 2자리 남음' &&
      typeof node.props.onPress === 'function',
  )[0];
  await act(async () => {
    await join.props.onPress();
  });
  mockLatest = page(201, 202);
  await act(() => tree.update(screen()));
  expect(texts()).toEqual(['message-201', 'message-202']);
  expect(tree.root.findAllByType(TextInput)).toHaveLength(1);
});
