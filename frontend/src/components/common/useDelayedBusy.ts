import { useEffect, useState } from 'react';

export const BUSY_DELAY_MS = 400;

// 입력 잠금과 접근성 상태는 즉시 적용하고 짧은 작업에서 번쩍일 진행 표시만 늦춘다.
export function useDelayedBusy(busy: boolean) {
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    if (!busy) {
      setVisible(false);
      return;
    }
    const timer = setTimeout(() => setVisible(true), BUSY_DELAY_MS);
    return () => clearTimeout(timer);
  }, [busy]);
  return busy && visible;
}
