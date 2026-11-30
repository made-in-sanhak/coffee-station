import { useEffect, useState } from 'react';
import { AppState } from 'react-native';
import { koreanLocalDateTime } from './caffeineDraft';

export function useKoreanDate(enabled: boolean) {
  const [date, setDate] = useState(() => koreanLocalDateTime().slice(0, 10));

  useEffect(() => {
    if (!enabled) return;
    let timer: ReturnType<typeof setTimeout>;
    const refreshDate = () => {
      clearTimeout(timer);
      const now = Date.now();
      const today = koreanLocalDateTime(now).slice(0, 10);
      setDate(today);
      const nextMidnight = Date.parse(today + 'T00:00:00+09:00') + 24 * 3600_000;
      timer = setTimeout(refreshDate, nextMidnight - now);
    };
    refreshDate();
    const subscription = AppState.addEventListener('change', state => {
      if (state === 'active') refreshDate();
    });
    return () => {
      clearTimeout(timer);
      subscription.remove();
    };
  }, [enabled]);

  return date;
}
