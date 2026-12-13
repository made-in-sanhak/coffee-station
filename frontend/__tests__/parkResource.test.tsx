import React from 'react';
import Renderer, { act } from 'react-test-renderer';
import { defaultScheduler, notifyManager, QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useResource } from '../src/app/api';
import { getApiBaseUrl } from '../src/api/client';
import { useExploreSession } from '../src/screens/map/exploreSession';
import { useConfigStore } from '../src/store/configStore';
import { useAuthStore } from '../src/store/authStore';

jest.mock('../src/app/native', () => ({ native: { secureSet: async () => {} } }));
const originalFetch = globalThis.fetch;
const clients: QueryClient[] = [];
const trees: Renderer.ReactTestRenderer[] = [];
const requests: string[] = [];
let enabled = true;
let result: ReturnType<typeof useResource<string[]>>;
function Probe() { result = useResource<string[]>('/api/cafes', undefined, enabled); return null; }
async function open(gcTime = 0) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime } } });
  clients.push(client);
  await act(async () => {
    trees.push(Renderer.create(<QueryClientProvider client={client}><Probe /></QueryClientProvider>));
  });
  await act(async () => { await new Promise<void>(resolve => setTimeout(resolve, 20)); });
  return client;
}
beforeEach(() => {
  requests.length = 0; enabled = true;
  // 서버 주소를 먼저 되돌립니다. 앞 테스트가 다른 주소로 바꿔 둔 상태에서 세션을 먼저 만들면,
  // 주소를 되돌리는 순간이 '서버 변경'이 되어 방금 만든 세션이 로그아웃됩니다.
  useConfigStore.setState({ backendUrl: '', hydrated: true });
  useAuthStore.getState().setSession({ accessToken: 'service-token', refreshToken: 'service-refresh',
    user: { id: 42, nickname: '회원', profileImageUrl: null } });
  globalThis.fetch = jest.fn(async (url: string | URL | Request) => {
    requests.push(String(url));
    return { ok: true, json: async () => ({ success: true, data: ['actual-service-response'], message: null }) } as Response;
  });
});
afterEach(async () => {
  await act(() => { trees.splice(0).forEach(tree => tree.unmount()); });
  clients.splice(0).forEach(client => client.clear());
  globalThis.fetch = originalFetch; useAuthStore.getState().logout();
});

test('fresh Park default enables real GET resources without a settings override', async () => {
  await open();
  expect(requests).toEqual(['http://10.0.2.2:8080/api/cafes']);
  expect(result!.data).toEqual(['actual-service-response']);
  expect(result!.error).toBeNull();
});

test('custom HTTPS base is shared by resource gating and transport', async () => {
  await useConfigStore.getState().setBackendUrl('https://coffee.example/');
  await open();
  expect(requests).toEqual(['https://coffee.example/api/cafes']);
  expect(result!.data).toEqual(['actual-service-response']);
});

test('emulator address can replace a saved USB server override', async () => {
  await useConfigStore.getState().setBackendUrl('http://127.0.0.1:8080');
  await useConfigStore.getState().setBackendUrl('http://10.0.2.2:8080');
  await open();
  expect(requests).toEqual(['http://10.0.2.2:8080/api/cafes']);
  expect(result!.data).toEqual(['actual-service-response']);
});

test('switching servers ends the real session so the old token never reaches the new server', async () => {
  const usbUrl = 'http://127.0.0.1:8080';
  const authorization = (call: unknown[]) => new Headers((call[1] as RequestInit).headers).get('Authorization');

  notifyManager.setScheduler(callback => Promise.resolve().then(callback));
  try {
    await open(Infinity);
    expect(result.data).toEqual(['actual-service-response']);
    const fetch = jest.mocked(globalThis.fetch);
    expect(authorization(fetch.mock.calls[0])).toBe('Bearer service-token');

    await act(async () => { await useConfigStore.getState().setBackendUrl(usbUrl); });
    await act(async () => { await new Promise<void>(resolve => setTimeout(resolve, 20)); });
    // 이전 서버(에뮬레이터 주소)가 발급한 세션은 새 주소로 넘어가지 않습니다.
    expect(useAuthStore.getState()).toMatchObject({ accessToken: null, refreshToken: null, user: null });
    const usbCalls = fetch.mock.calls.filter(([url]) => String(url).startsWith(usbUrl));
    expect(usbCalls.length).toBeGreaterThan(0);
    for (const call of usbCalls) expect(authorization(call)).toBeNull();
    expect(result.data).toEqual(['actual-service-response']);
  } finally {
    notifyManager.setScheduler(defaultScheduler);
  }
});

test('re-saving the same server address keeps the session', async () => {
  await useConfigStore.getState().setBackendUrl('http://10.0.2.2:8080');
  expect(useAuthStore.getState().accessToken).toBe('service-token');
});

test('switching servers keeps a screen-preview session, which never sends its token', async () => {
  useAuthStore.getState().setSession({ accessToken: 'mock-access', refreshToken: 'mock-refresh',
    user: { id: 1, nickname: '미리보기', profileImageUrl: null } });
  await useConfigStore.getState().setBackendUrl('http://127.0.0.1:8080');
  expect(useAuthStore.getState().accessToken).toBe('mock-access');
});

test('switching servers clears comparison fallback cafes and keeps map location', async () => {
  const center = { latitude: 37.6, longitude: 126.8 };
  const cafes = [{ id: 'old-cafe', name: '이전 카페', address: '주소', ...center }];
  useExploreSession.setState({ center, cafes });
  await useConfigStore.getState().setBackendUrl(getApiBaseUrl());
  expect(useExploreSession.getState().cafes).toEqual(cafes);

  await useConfigStore.getState().setBackendUrl('http://127.0.0.1:8080');
  expect(useExploreSession.getState()).toMatchObject({ center, cafes: [] });
});

test('invalid override is rejected and disabled resources do not make default requests', async () => {
  await expect(useConfigStore.getState().setBackendUrl('not-a-service-url')).rejects.toThrow();
  expect(getApiBaseUrl()).toBe('http://10.0.2.2:8080');
  enabled = false;
  await open();
  expect(requests).toEqual([]);
  expect(result!.loading).toBe(false);
});

test.each([403, 404])('resource preserves HTTP %s for access-control handling', async status => {
  globalThis.fetch = jest.fn(async () => ({
    ok: false, status,
    json: async () => ({ success: false, data: null, message: '접근할 수 없습니다.' }),
  } as Response));
  await open();
  expect(result!.errorStatus).toBe(status);
  expect(result!.error).toBe('접근할 수 없습니다.');
});

test('월별 기록은 처음 열 때 조회하고 재방문 때 재사용하며 변경 후에는 바로 갱신한다', async () => {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } });
  clients.push(client);
  function Month({ active, month }: { active: boolean; month: string }) {
    useResource('/api/caffeine/monthly', { month }, active, 60_000);
    return null;
  }
  const screen = (active: boolean, month = '2026-12') => (
    <QueryClientProvider client={client}><Month active={active} month={month} /></QueryClientProvider>
  );
  let tree!: Renderer.ReactTestRenderer;
  await act(() => { tree = Renderer.create(screen(false)); });
  trees.push(tree);
  expect(requests).toHaveLength(0);
  await act(async () => tree.update(screen(true)));
  await act(async () => tree.update(screen(false)));
  await act(async () => tree.update(screen(true)));
  expect(requests).toHaveLength(1);
  await act(async () => tree.update(screen(true, '2026-11')));
  expect(requests[1]).toContain('month=2026-11');
  await act(async () => tree.update(screen(false)));
  await act(async () => { await client.invalidateQueries(); });
  await act(async () => tree.update(screen(true)));
  expect(requests).toHaveLength(3);
  expect(requests[2]).toContain('month=2026-12');
});
