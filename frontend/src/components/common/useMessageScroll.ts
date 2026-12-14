import { type ComponentRef, useCallback, useEffect, useRef, useState } from 'react';
import { Keyboard, type ScrollView } from 'react-native';

// 입력·전송 때는 최신 메시지를 따라간다. 직접 위로 스크롤하면 늦게 온 답이 위치를 뺏지 않는다.
export function useMessageScroll(navigation: { isFocused?: () => boolean }) {
  const ref = useRef<ComponentRef<typeof ScrollView>>(null);
  const following = useRef(false);
  const frame = useRef<number | null>(null);
  const [keyboardOpen, setKeyboardOpen] = useState(false);
  const scroll = useCallback(() => {
    if (!following.current || frame.current !== null) return;
    // 새 메시지와 키보드가 같은 프레임에 배치될 때 최종 높이로 한 번만 내린다.
    frame.current = requestAnimationFrame(() => {
      frame.current = null;
      if (following.current) ref.current?.scrollToEnd({ animated: false });
    });
  }, []);
  useEffect(() => {
    const show = Keyboard.addListener('keyboardDidShow', () => {
      if (navigation.isFocused?.() === false) return;
      setKeyboardOpen(true);
      scroll();
    });
    const hide = Keyboard.addListener('keyboardDidHide', () => setKeyboardOpen(false));
    return () => {
      show.remove();
      hide.remove();
      if (frame.current !== null) cancelAnimationFrame(frame.current);
      frame.current = null;
    };
  }, [navigation, scroll]);
  return {
    keyboardOpen,
    followLatest() {
      following.current = true;
      scroll();
    },
    listProps: {
      ref,
      onLayout: scroll,
      onContentSizeChange: scroll,
      onScrollBeginDrag: () => { following.current = false; },
    },
  };
}
