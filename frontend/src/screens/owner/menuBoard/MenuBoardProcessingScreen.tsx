import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Animated, Image, StyleSheet, Text, View } from 'react-native';
import {
  diffMenuBoard,
  scanMenuBoard,
} from '../../../api/endpoints/menuBoard';
import { Screen, tokens } from '../../../app/ui';
import type { RootStackScreenProps } from '../../../navigation/types';
import { useOwnerBoardStore, useOwnerDemo } from '../ownerDemoScope';
import { ActionButton, MenuBoardIllustration, ScanLine, menuBoardText as mb } from './MenuBoardParts';

// 14-3 메뉴판 인식 중: 업로드 → 읽기 → 분류. 결과가 오면 자동으로 다음 화면으로 갑니다.
export default function MenuBoardProcessingScreen({
  navigation,
}: RootStackScreenProps<'MenuBoardProcessing'>) {
  const board = useOwnerBoardStore();
  const demo = useOwnerDemo();
  const images = board(state => state.images);
  const [error, setError] = useState<string | null>(null);
  const [height, setHeight] = useState(0);
  const progress = useRef(new Animated.Value(0)).current;
  const cancelled = useRef(false);

  const run = useCallback(async () => {
    const { cafe, mode, images: selected } = board.getState();
    setError(null);
    try {
      if (!cafe) throw new Error('매장 정보를 찾지 못했어요. 처음부터 다시 시도해 주세요.');
      if (!demo && selected.length === 0) throw new Error('메뉴판 사진을 먼저 골라 주세요.');
      if (demo) {
        await new Promise<void>(resolve => setTimeout(resolve, 800));
        if (cancelled.current) return;
      }
      if (mode === 'update') {
        const diff = demo ? demo.diff(cafe.id) : await diffMenuBoard(cafe.id, selected);
        if (cancelled.current) return;
        board.getState().setDiff(diff);
        navigation.replace('MenuBoardDiff');
      } else {
        const result = demo ? demo.scan(cafe.id) : await scanMenuBoard(cafe.id, selected);
        if (cancelled.current) return;
        board.getState().setScanItems(result.items);
        navigation.replace('MenuBoardReview');
      }
    } catch (cause) {
      if (!cancelled.current)
        setError(cause instanceof Error ? cause.message : '메뉴판을 읽지 못했어요. 다시 시도해 주세요.');
    }
  }, [board, demo, navigation]);

  useEffect(() => {
    cancelled.current = false;
    run();
    return () => {
      cancelled.current = true;
    };
  }, [run]);

  useEffect(() => {
    if (error) return;
    const sweep = Animated.loop(Animated.sequence([
      Animated.timing(progress, { toValue: 1, duration: 1800, useNativeDriver: true }),
      Animated.timing(progress, { toValue: 0, duration: 1800, useNativeDriver: true }),
    ]));
    sweep.start();
    return () => sweep.stop();
  }, [error, progress]);

  const cancel = () => {
    cancelled.current = true;
    navigation.goBack();
  };
  return (
    <Screen navigation={navigation} title={demo ? '메뉴판 인식 시연' : '메뉴판 인식'} headerTone="dark" scroll={false} contentStyle={styles.content}
      footer={<View style={mb.footer}>
        {error && <ActionButton testID="menu-board-retry" label="다시 시도" onPress={run} />}
        <ActionButton testID="menu-board-cancel" label="취소" tone="white" onPress={cancel} />
      </View>}
    >
      <View style={styles.preview} accessibilityLabel="메뉴판 인식 진행 중" accessibilityState={{ busy: !error }}
        onLayout={event => setHeight(event.nativeEvent.layout.height)}>
        {images[0]?.uri
          ? <Image source={{ uri: images[0].uri }} resizeMode="contain" style={styles.photo} accessibilityLabel="읽고 있는 메뉴판" />
          : <MenuBoardIllustration width={280} />}
        {!error && <Animated.View style={[styles.scan, {
          transform: [{ translateY: progress.interpolate({ inputRange: [0, 1], outputRange: [0, Math.max(0, height - 24)] }) }],
        }]}>
          <ScanLine />
        </Animated.View>}
      </View>
      {error && (
        <Text accessibilityRole="alert" testID="menu-board-processing-error" style={mb.error}>
          {error}
        </Text>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: { flexGrow: 1, paddingTop: tokens.space.card, gap: tokens.space.md },
  preview: {
    flex: 1,
    minHeight: 220,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
    borderRadius: 24,
    backgroundColor: tokens.owner.camera,
  },
  photo: { position: 'absolute', top: tokens.space.card, left: tokens.space.card, right: tokens.space.card, bottom: tokens.space.card },
  scan: { position: 'absolute', left: 0, right: 0, top: 0, height: 24 },
});
