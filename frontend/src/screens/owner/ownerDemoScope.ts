import { createContext, useContext, useSyncExternalStore } from 'react';
import { api, useResource } from '../../app/api';
import { useMenuBoardStore } from '../../store/menuBoardStore';
import type { createOwnerDemo } from './ownerDemoData';

export const OwnerDemoScope = createContext<ReturnType<typeof createOwnerDemo> | null>(null);
const noop = () => {};
const subscribeNothing = () => noop;
const emptySnapshot = () => null;

export function useOwnerDemo() {
  return useContext(OwnerDemoScope);
}

export function useOwnerDemoState() {
  const demo = useOwnerDemo();
  return useSyncExternalStore(demo?.store.subscribe ?? subscribeNothing, demo?.store.getState ?? emptySnapshot);
}

export function useOwnerBoardStore() {
  return useOwnerDemo()?.board ?? useMenuBoardStore;
}

export function useOwnerResource<T>(path: string, query?: Parameters<typeof useResource>[1], enabled = true, interval?: number) {
  const demo = useOwnerDemo();
  useOwnerDemoState();
  const live = useResource<T>(path, query, !demo && enabled, 0, interval);
  if (!demo) return live;
  return { data: enabled ? demo.read(path, query?.cafeId) as T : undefined, loading: false,
    error: null, errorStatus: null, reload: noop, updateData: noop };
}

export function useOwnerApi(): typeof api {
  const demo = useOwnerDemo();
  if (!demo) return api;
  return {
    get: async <T>(path: string, query?: Parameters<typeof api.get>[1]) => demo.read(path, query?.cafeId) as T,
    post: async <T>(path: string, body?: unknown) => await demo.request('POST', path, body) as T,
    patch: async <T>(path: string, body?: unknown) => await demo.request('PATCH', path, body) as T,
    delete: async <T>(path: string) => await demo.request('DELETE', path) as T,
  };
}
