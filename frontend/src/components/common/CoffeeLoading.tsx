import React, { useEffect, useState } from 'react';
import { Animated, Easing, StyleSheet, Text, useAnimatedValue, View } from 'react-native';
import { Coffee } from 'lucide-react-native';
import { tokens } from '../../app/ui';
import { useReducedMotion } from './Pressable';

// 응답을 늦추지 않는다. 짧은 요청에는 원이 한두 프레임만 나타났다 사라지지 않게 한다.
function CoffeeRing() {
  const reduced = useReducedMotion();
  const turn = useAnimatedValue(0);
  useEffect(() => {
    turn.setValue(0);
    if (reduced) return;
    const animation = Animated.loop(Animated.timing(turn, {
      toValue: 1, duration: 1050, easing: Easing.linear, useNativeDriver: true, isInteraction: false,
    }));
    animation.start();
    return () => animation.stop();
  }, [reduced, turn]);

  return (
    <View style={styles.cup}>
      <Animated.View style={[styles.ring, {
        transform: [{ rotate: turn.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '360deg'] }) }],
      }]} />
      <Coffee size={19} strokeWidth={2} color={tokens.green} />
    </View>
  );
}

export function CoffeeLoading({ label, children }: React.PropsWithChildren<{ label: string }>) {
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setVisible(true), 180);
    return () => clearTimeout(timer);
  }, []);

  return (
    <>
      <View style={styles.row} accessible accessibilityRole="progressbar"
        accessibilityState={{ busy: true }} accessibilityLabel={label} accessibilityLiveRegion="polite">
        {visible && (
          <>
            <CoffeeRing />
            <Text style={styles.label}>{label}</Text>
          </>
        )}
      </View>
      {visible && children}
    </>
  );
}

const styles = StyleSheet.create({
  row: { minHeight: 80, justifyContent: 'center', alignItems: 'center', gap: tokens.space.sm },
  cup: { width: 40, height: 40, justifyContent: 'center', alignItems: 'center' },
  ring: {
    position: 'absolute', width: 40, height: 40, borderRadius: 20, borderWidth: 3,
    borderColor: tokens.line, borderTopColor: tokens.deal, borderRightColor: tokens.green,
  },
  label: { fontFamily: tokens.fontMedium, fontSize: 14, lineHeight: 20, color: tokens.textSecondary, textAlign: 'center' },
});
