import React, { createContext, useContext } from 'react';
import { TextInput, type TextInputProps } from 'react-native';

export const KeyboardInputEditContext = createContext(() => {});

// 값의 재렌더링과 실제 편집을 구분한다. 붙여넣기·한글 조합도 네이티브 onChange로 처리한다.
export const KeyboardTextInput = React.forwardRef<React.ComponentRef<typeof TextInput>, TextInputProps>(
  function EditableKeyboardInput({ onChange, ...props }, ref) {
    const edited = useContext(KeyboardInputEditContext);
    return <TextInput {...props} ref={ref} onChange={event => { onChange?.(event); edited(); }} />;
  },
);
