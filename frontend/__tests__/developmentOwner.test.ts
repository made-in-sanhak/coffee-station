import { canUseDevelopmentOwner, loginDevelopmentOwner } from '../src/api/endpoints/developmentOwner';
const mockFetch = jest.fn();
let mockBaseUrl = 'http://10.0.2.2:8080';
jest.mock('../src/api/client', () => ({
  getApiBaseUrl: () => mockBaseUrl,
  apiFetch: (...args: unknown[]) => mockFetch(...args),
}));
// 서버 경로를 검사하므로 모의 모드를 끕니다. 모의 경로는 mockOwnerTimeDeal.test.tsx에서 봅니다.
jest.mock('../src/utils/env', () => ({ env: { useMockApi: false } }));

test('developer owner access is limited to local HTTP debug endpoints', async () => {
  const original = __DEV__;
  try {
    (globalThis as any).__DEV__ = true;
    mockBaseUrl = 'http://10.0.2.2:8080';
    expect(canUseDevelopmentOwner()).toBe(true);
    await loginDevelopmentOwner(' devown ');
    expect(mockFetch).toHaveBeenCalledWith('/auth/dev/owner', expect.objectContaining({ authentication: 'none', body: '{"code":"DEVOWN"}' }));
    mockFetch.mockClear();
    for (const address of ['https://app.example.com', 'http://192.168.0.2:8080', 'http://localhost.evil.com', 'https://localhost:8080']) {
      mockBaseUrl = address;
      expect(canUseDevelopmentOwner()).toBe(false);
      await expect(loginDevelopmentOwner('DEVOWN')).rejects.toThrow();
    }
    mockBaseUrl = 'http://127.0.0.1:8080';
    (globalThis as any).__DEV__ = false;
    expect(canUseDevelopmentOwner()).toBe(false);
    await expect(loginDevelopmentOwner('DEVOWN')).rejects.toThrow();
    expect(mockFetch).not.toHaveBeenCalled();
  } finally { (globalThis as any).__DEV__ = original; }
});
