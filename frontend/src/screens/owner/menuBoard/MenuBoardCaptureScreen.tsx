import React, { useEffect, useState } from 'react';
import { Image, StyleSheet, Text, View } from 'react-native';
import { Pressable } from '../../../components/common/Pressable';
import { Camera, Images, Info, Pencil, X } from 'lucide-react-native';
import { Screen, tokens } from '../../../app/ui';
import type { RootStackScreenProps } from '../../../navigation/types';
import { useOwnerBoardStore, useOwnerDemo } from '../ownerDemoScope';
import {
  ActionButton,
  CameraBackdrop,
  CameraHeader,
  CornerFrame,
  MenuBoardIllustration,
  menuBoardText as mb,
} from './MenuBoardParts';
import { pickMenuBoardImage } from './pickMenuBoardImage';

export const MAX_MENU_BOARD_IMAGES = 5;

// 14-2 메뉴판 촬영 / 14-7 바뀐 메뉴판 다시 촬영 (mode 만 다름).
// 앱은 기기 카메라·앨범 화면을 따로 열어 사진을 받으므로, 이 화면은 촬영 안내와 고른 사진을 보여 줍니다.
export default function MenuBoardCaptureScreen({
  navigation,
  route,
}: RootStackScreenProps<'MenuBoardCapture'>) {
  const { mode, cafe } = route.params;
  const board = useOwnerBoardStore();
  const demo = useOwnerDemo();
  const images = board(state => state.images);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const update = mode === 'update';
  const latest = images[images.length - 1];

  // 다른 매장·모드에서 들어오면 이전 사진을 비웁니다. (안내 화면에서 고른 사진은 유지)
  useEffect(() => {
    const store = board.getState();
    if (store.mode !== mode || store.cafe?.id !== cafe.id) store.start(mode, cafe);
  }, [board, mode, cafe]);

  const pick = async (camera: boolean) => {
    if (busy) return;
    if (images.length >= MAX_MENU_BOARD_IMAGES) {
      setError(`메뉴판 사진은 ${MAX_MENU_BOARD_IMAGES}장까지 올릴 수 있어요.`);
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const image = await pickMenuBoardImage(camera);
      if (image) board.getState().addImage(image);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : '사진을 가져오지 못했어요.');
    } finally {
      setBusy(false);
    }
  };
  const manual = () => {
    board.getState().setScanItems([]);
    navigation.navigate('MenuBoardReview');
  };
  const back = () => (navigation.canGoBack?.() ? navigation.goBack() : navigation.navigate('Home'));
  const read = (demo || images.length > 0) && (
    <ActionButton testID="menu-board-read" label={demo ? '예시 메뉴판 읽기' : `메뉴판 ${images.length}장 읽기`} tone="green" disabled={busy}
      onPress={() => navigation.navigate('MenuBoardProcessing')} />
  );
  const thumbs = images.length > 0 && (
    <View style={styles.thumbs}>
      {images.map((image, index) => (
        <View key={image.uri} style={styles.thumb}>
          <Image source={{ uri: image.uri }} style={styles.thumbImage} accessibilityLabel={`메뉴판 사진 ${index + 1}`} />
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`메뉴판 사진 ${index + 1} 빼기`}
            testID={`menu-board-remove-${index}`}
            hitSlop={6}
            onPress={() => board.getState().removeImage(image.uri)}
            style={styles.thumbRemove}
          >
            <X size={12} color={tokens.white} strokeWidth={3} />
          </Pressable>
        </View>
      ))}
    </View>
  );
  const preview = latest
    ? <Image source={{ uri: latest.uri }} resizeMode="contain" style={styles.photo} accessibilityLabel="선택한 메뉴판" />
    : null;

  return (
    <Screen navigation={navigation} header={false} headerTone="dark" surface="dark" contentStyle={styles.content}>
      <CameraBackdrop />
      <CameraHeader title={update ? '수정' : '메뉴판 촬영'} onBack={back} />
      {update ? (
        <View style={styles.updateStage}>
          {preview ?? <MenuBoardIllustration width={280} updated />}
        </View>
      ) : (
        <>
          <View style={styles.infoPill}>
            <Info size={16} color={tokens.white} />
            <Text style={styles.infoText}>메뉴판이 여러 면이면 나눠 찍어도 돼요</Text>
          </View>
          <View style={styles.frame}>
            {preview ?? <MenuBoardIllustration />}
            <CornerFrame />
          </View>
          <View style={styles.hintPill}>
            <Text style={styles.hintText}>메뉴판 한 면이 다 보이게 맞춰 주세요</Text>
          </View>
          <Text style={styles.tip}>흐리거나 빛이 비치면 가격을 잘못 읽을 수 있어요</Text>
        </>
      )}
      {thumbs}
      {error && (
        <Text accessibilityRole="alert" style={[mb.error, styles.error]}>
          {error}
        </Text>
      )}
      <View style={styles.spacer} />
      {update ? (
        <View style={styles.bottom}>
          {read}
          <View style={styles.buttons}>
            <ActionButton testID="menu-board-album" label="앨범에서 선택" tone="glass" size="medium" disabled={busy}
              icon={Images} onPress={() => pick(false)} style={styles.flex} />
            <ActionButton testID="menu-board-camera" label="촬영하기" tone="light" size="medium" disabled={busy}
              icon={Camera} onPress={() => pick(true)} style={styles.flex} />
          </View>
        </View>
      ) : (
        <View style={styles.bottom}>
          {read}
          <View style={styles.controls}>
            <Pressable accessibilityRole="button" accessibilityLabel="앨범에서 선택" testID="menu-board-album"
              disabled={busy} onPress={() => pick(false)} style={styles.side}>
              <View style={styles.sideIcon}><Images size={20} color={tokens.white} /></View>
              <Text style={styles.sideLabel}>앨범</Text>
            </Pressable>
            <Pressable accessibilityRole="button" accessibilityLabel={images.length ? '한 장 더 찍기' : '촬영하기'}
              testID="menu-board-camera" disabled={busy} onPress={() => pick(true)} style={styles.shutter}>
              <View style={styles.shutterFill} />
            </Pressable>
            <Pressable accessibilityRole="button" accessibilityLabel="직접 입력" testID="menu-board-manual"
              onPress={manual} style={styles.side}>
              <View style={styles.sideIcon}><Pencil size={20} color={tokens.white} /></View>
              <Text style={styles.sideLabel}>직접 입력</Text>
            </Pressable>
          </View>
        </View>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: { flexGrow: 1, paddingTop: 0, paddingBottom: tokens.space.wide, gap: 0, backgroundColor: tokens.owner.cameraEdge },
  flex: { flex: 1 },
  spacer: { flex: 1, minHeight: tokens.space.wide },
  infoPill: {
    alignSelf: 'center',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    height: 36,
    marginTop: tokens.space.xs,
    paddingHorizontal: 14,
    borderRadius: 18,
    backgroundColor: tokens.owner.onCamera,
  },
  infoText: {
    fontFamily: tokens.font,
    fontSize: 13,
    lineHeight: 18.85,
    fontWeight: '700',
    letterSpacing: -0.18,
    color: tokens.white,
  },
  frame: {
    height: 320,
    marginTop: tokens.space.page,
    marginHorizontal: tokens.space.wide,
    paddingTop: tokens.space.page,
    alignItems: 'center',
  },
  photo: { position: 'absolute', top: 14, left: 14, right: 14, bottom: 14 },
  hintPill: {
    alignSelf: 'center',
    minHeight: 36,
    justifyContent: 'center',
    marginTop: 22,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 18,
    backgroundColor: tokens.owner.cameraHint,
  },
  hintText: {
    fontFamily: tokens.font,
    fontSize: 14,
    lineHeight: 20.3,
    fontWeight: '700',
    letterSpacing: -0.18,
    color: tokens.white,
  },
  tip: {
    marginTop: 11,
    fontFamily: tokens.font,
    fontSize: 12,
    lineHeight: 17.4,
    letterSpacing: -0.18,
    textAlign: 'center',
    color: tokens.owner.cameraTip,
  },
  updateStage: { flex: 1, minHeight: 360, alignItems: 'center', justifyContent: 'center' },
  bottom: { gap: tokens.space.md },
  buttons: { flexDirection: 'row', gap: tokens.space.compact },
  controls: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: 14 },
  side: { width: 64, alignItems: 'center', gap: 5 },
  sideIcon: {
    width: 44,
    height: 44,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: tokens.owner.onCamera,
  },
  sideLabel: {
    fontFamily: tokens.fontSemibold,
    fontSize: 12,
    lineHeight: 17.4,
    letterSpacing: -0.18,
    color: tokens.white,
  },
  shutter: {
    width: 76,
    height: 76,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 38,
    borderWidth: 3,
    borderColor: tokens.white,
  },
  shutterFill: { width: 62, height: 62, borderRadius: 31, backgroundColor: tokens.white },
  error: { marginTop: tokens.space.md, textAlign: 'center' },
  thumbs: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: tokens.space.sm, marginTop: tokens.space.card },
  thumb: { width: 56, height: 56, borderRadius: 10, overflow: 'hidden', backgroundColor: tokens.inkSoft },
  thumbImage: { width: '100%', height: '100%' },
  thumbRemove: {
    position: 'absolute',
    top: 4,
    right: 4,
    width: 18,
    height: 18,
    borderRadius: 9,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: tokens.ink,
  },
});
