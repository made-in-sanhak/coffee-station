import React, { createContext, useCallback, useContext, useEffect, useRef } from 'react';
import { Keyboard, ScrollView, TextInput, type ScrollViewProps } from 'react-native';
import { KeyboardInputEditContext } from './KeyboardTextInput';

type Props = ScrollViewProps & {
  navigation?: { isFocused?: () => boolean };
  keyboardOffset?: number;
};
export const KeyboardScrollOffset = createContext(12);

// 화면 크기만 줄이면 아래쪽의 여러 줄 입력칸은 여전히 가려질 수 있다.
// 키보드 표시와 최종 레이아웃 뒤, 이 스크롤 안에서 선택한 입력칸을 다시 보이게 한다.
type Scroll = React.ComponentRef<typeof ScrollView>;
export const KeyboardScrollView = React.forwardRef<Scroll, Props>(function KeyboardScrollBody({
  navigation, keyboardOffset, onFocus, onLayout, onContentSizeChange, onScrollBeginDrag, ...props
}, forwardedRef) {
  const inheritedOffset = useContext(KeyboardScrollOffset);
  const offset = keyboardOffset ?? inheritedOffset;
  const scroll = useRef<Scroll | null>(null);
  const focused = useRef<ReturnType<typeof TextInput.State.currentlyFocusedInput>>(null);
  const open = useRef(Keyboard.isVisible());
  const frame = useRef<number | null>(null);
  const generation = useRef(0);
  const followContent = useRef(true);
  const cancelPending = useCallback(() => {
    generation.current++;
    if (frame.current !== null) cancelAnimationFrame(frame.current);
    frame.current = null;
  }, []);
  const reveal = useCallback(() => {
    if (!open.current || frame.current !== null) return;
    const current = generation.current;
    frame.current = requestAnimationFrame(() => {
      frame.current = null;
      const input = focused.current;
      // 다른 화면·바닥 입력창으로 포커스가 옮겨졌다면 본문을 움직이지 않는다.
      if (!open.current || current !== generation.current || navigation?.isFocused?.() === false || !input ||
        input !== TextInput.State.currentlyFocusedInput()) return;
      const list = scroll.current;
      // RN의 보조 메서드는 화면 전체를 쓰는 스크롤을 전제로 한다.
      // 실제 머리글·안전 영역 아래의 시작 좌표도 더해야 입력칸이 가려지지 않는다.
      list?.getNativeScrollRef()?.measureInWindow((_x, y) => {
        if (open.current && current === generation.current && scroll.current === list &&
          navigation?.isFocused?.() !== false && input === TextInput.State.currentlyFocusedInput())
          list.scrollResponderScrollNativeHandleToKeyboard(input, y + offset, true);
      });
    });
  }, [navigation, offset]);
  const resumeEditing = useCallback(() => {
    const input = focused.current;
    if (!open.current || !input || input !== TextInput.State.currentlyFocusedInput() ||
      navigation?.isFocused?.() === false) return;
    followContent.current = true;
    reveal();
  }, [navigation, reveal]);
  useEffect(() => {
    const show = Keyboard.addListener('keyboardDidShow', () => {
      open.current = true;
      followContent.current = true;
      reveal();
    });
    const hide = Keyboard.addListener('keyboardDidHide', () => {
      open.current = false;
      cancelPending();
    });
    reveal();
    return () => {
      show.remove(); hide.remove();
      cancelPending();
    };
  }, [reveal, cancelPending]);
  return (
    <KeyboardInputEditContext.Provider value={resumeEditing}>
    <ScrollView
      {...props}
      ref={node => {
        scroll.current = node;
        if (typeof forwardedRef === 'function') forwardedRef(node);
        else if (forwardedRef) forwardedRef.current = node;
      }}
      onFocus={event => {
        focused.current = TextInput.State.currentlyFocusedInput();
        followContent.current = true;
        onFocus?.(event);
        reveal();
      }}
      onLayout={event => { onLayout?.(event); reveal(); }}
      onContentSizeChange={(width, height) => {
        onContentSizeChange?.(width, height);
        if (followContent.current) reveal();
      }}
      onScrollBeginDrag={event => {
        // 이전 대화를 직접 읽는 동안 늦게 온 메시지가 위치를 빼앗지 않도록 한다.
        followContent.current = false;
        cancelPending();
        onScrollBeginDrag?.(event);
      }}
      keyboardShouldPersistTaps={props.keyboardShouldPersistTaps ?? 'handled'}
    />
    </KeyboardInputEditContext.Provider>
  );
});
