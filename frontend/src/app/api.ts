import { useQueries, useQuery, useQueryClient } from '@tanstack/react-query';
import { useCallback } from 'react';
import { ApiError, apiFetch, getApiBaseUrl } from '../api/client';
import { useConfigStore } from '../store/configStore';
import { useSessionStore } from '../store/sessionStore';
type Query = Record<string, string | number | boolean | null | undefined>;
function pathWithQuery(path: string, query?: Query): string {
  const entries = Object.entries(query ?? {}).filter(
    ([, value]) => value !== undefined && value !== null,
  );
  return (
    path +
    (entries.length
      ? '?' +
        entries
          .map(
            ([key, value]) =>
              `${encodeURIComponent(key)}=${encodeURIComponent(String(value))}`,
          )
          .join('&')
      : '')
  );
}
export const api = {
  get: <T>(path: string, query?: Query) =>
    apiFetch<T>(pathWithQuery(path, query)),
  post: <T>(path: string, body?: unknown) =>
    apiFetch<T>(path, { method: 'POST', body: JSON.stringify(body ?? {}) }),
  patch: <T>(path: string, body?: unknown) =>
    apiFetch<T>(path, { method: 'PATCH', body: JSON.stringify(body ?? {}) }),
  delete: <T>(path: string) => apiFetch<T>(path, { method: 'DELETE' }),
};
export function useResource<T>(
  path: string, query?: Query, enabled = true, staleTime = 0, refetchInterval?: number,
) {
  const baseUrl = useConfigStore(getApiBaseUrl);
  const account = useSessionStore(state => state.user?.id ?? 'anonymous');
  const client = useQueryClient();
  const queryKey = ['coffee-api', baseUrl, account, path, query ?? {}];
  const result = useQuery<T>({
    queryKey,
    queryFn: () => api.get<T>(path, query),
    enabled: enabled && !!baseUrl,
    staleTime,
    refetchInterval,
    retry: false,
  });
  const refetch = result.refetch;
  const reload = useCallback(() => {
    void refetch();
  }, [refetch]);
  return {
    data: result.data,
    // 성공이 확인된 변경만 같은 서버·계정·조건의 다른 화면에 알린다.
    updateData: (update: (current: T) => T) =>
      client.setQueryData<T>(queryKey, current => current == null ? undefined : update(current)),
    loading: enabled && !!baseUrl && result.isPending,
    error: !baseUrl
      ? '서비스 서버에 연결할 수 없습니다.'
      : result.error instanceof Error
      ? result.error.message
      : null,
    errorStatus: result.error instanceof ApiError ? result.error.status : null,
    reload,
  };
}
// 같은 경로를 조건만 바꿔 여러 번 읽습니다(예: 사이즈 묶음에 속한 사이즈마다 가격 비교).
// 캐시 키는 useResource 와 같아서 한 번 읽은 조건은 서로 나눠 씁니다.
export function useResources<T>(path: string, queries: Query[], enabled = true) {
  const baseUrl = useConfigStore(getApiBaseUrl);
  const account = useSessionStore(state => state.user?.id ?? 'anonymous');
  const results = useQueries({
    queries: queries.map(query => ({
      queryKey: ['coffee-api', baseUrl, account, path, query],
      queryFn: () => api.get<T>(path, query),
      enabled: enabled && !!baseUrl,
      retry: false,
    })),
  });
  // 조건 개수가 바뀔 수 있어 useCallback 으로 고정하지 않습니다.
  const reload = () => results.forEach(result => { result.refetch(); });
  const failure = results.find(result => result.error instanceof Error)?.error;
  return {
    data: results.map(result => result.data),
    loading: enabled && !!baseUrl && results.some(result => result.isPending),
    error: !baseUrl
      ? '서비스 서버에 연결할 수 없습니다.'
      : failure instanceof Error
      ? failure.message
      : null,
    reload,
  };
}
