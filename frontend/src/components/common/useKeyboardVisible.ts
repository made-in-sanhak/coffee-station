import { useEffect, useState } from 'react';
import { Keyboard } from 'react-native';

export function useKeyboardVisible(navigation: {
  isFocused?: () => boolean;
}, enabled = true) {
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    if (!enabled) return;
    const show = () => {
      if (navigation.isFocused?.() !== false) setVisible(true);
    };
    if (Keyboard.isVisible()) show();
    const shown = Keyboard.addListener('keyboardDidShow', show);
    const hidden = Keyboard.addListener('keyboardDidHide', () => setVisible(false));
    return () => { shown.remove(); hidden.remove(); };
  }, [navigation, enabled]);
  return enabled && visible;
}
