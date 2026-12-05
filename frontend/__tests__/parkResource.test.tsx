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
  useAuthStore.getState().setSession({ accessToken: 'service-token', refreshToken: 'service-refresh',
    user: { id: 42, nickname: '회원', profileImageUrl: null } });
  useConfigStore.setState({ backendUrl: '', hydrated: true });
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

test('switching servers keeps cached responses separate for the same account', async () => {
  const emulatorUrl = 'http://10.0.2.2:8080';
  const usbUrl = 'http://127.0.0.1:8080';
  const sessionRevision = useAuthStore.getState().sessionRevision;
  let resolveUsbResponse!: (response: Response) => void;
  const usbResponse = new Promise<Response>(resolve => { resolveUsbResponse = resolve; });

  notifyManager.setScheduler(callback => Promise.resolve().then(callback));
  try {
    const client = await open(Infinity);
    expect(result.data).toEqual(['actual-service-response']);

    const fetch = jest.mocked(globalThis.fetch);
    fetch.mockReturnValueOnce(usbResponse);
    await act(async () => { await useConfigStore.getState().setBackendUrl(usbUrl); });
    expect(fetch).toHaveBeenNthCalledWith(2, `${usbUrl}/api/cafes`, expect.anything());
    expect(result.loading).toBe(true);
    expect(result.data).toBeUndefined();

    await act(async () => {
      resolveUsbResponse({
        ok: true,
        json: async () => ({ success: true, data: ['usb-service-response'], message: null }),
      } as Response);
    });
    expect(result.data).toEqual(['usb-service-response']);
    expect(client.getQueryData(['coffee-api', emulatorUrl, '42', '/api/cafes', {}]))
      .toEqual(['actual-service-response']);
    expect(client.getQueryData(['coffee-api', usbUrl, '42', '/api/cafes', {}]))
      .toEqual(['usb-service-response']);
    expect(useAuthStore.getState()).toMatchObject({ accessToken: 'service-token', sessionRevision });
  } finally {
    notifyManager.setScheduler(defaultScheduler);
  }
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
