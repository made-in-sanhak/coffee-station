import { useEffect, useState } from 'react';
import { AppState } from 'react-native';

type Navigation = {
  isFocused?: () => boolean;
  addListener?: (event: 'focus' | 'blur', listener: () => void) => () => void;
};

// 스택에 남은 화면과 백그라운드에서는 주문·재고를 주기적으로 조회하지 않는다.
export function useScreenActive(navigation: Navigation) {
  const [focused, setFocused] = useState(() => navigation.isFocused?.() !== false);
  const [foreground, setForeground] = useState(() => AppState.currentState !== 'background' && AppState.currentState !== 'inactive');
  useEffect(() => {
    const focus = navigation.addListener?.('focus', () => setFocused(true));
    const blur = navigation.addListener?.('blur', () => setFocused(false));
    const subscription = AppState.addEventListener('change', state => setForeground(state === 'active'));
    return () => {
      focus?.();
      blur?.();
      subscription.remove();
    };
  }, [navigation]);
  return focused && foreground;
}
