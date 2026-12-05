import { isParkMockToken } from '../../integration/parkSession';
import { useAuthStore } from '../../store/authStore';
import { env } from '../../utils/env';

export function useRewardPreview() {
  const mockSession = useAuthStore(state => isParkMockToken(state.accessToken));
  return env.useMockApi && mockSession;
}
