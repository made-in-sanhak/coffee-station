import React, { useEffect, useState } from 'react';
import { Image, Pressable, StyleSheet, Text, View } from 'react-native';
import { Camera, Images, Pencil, X } from 'lucide-react-native';
import { Button, Screen, tokens } from '../../../app/ui';
import type { RootStackScreenProps } from '../../../navigation/types';
import { useMenuBoardStore } from '../../../store/menuBoardStore';
import { ReceiptViewfinder } from '../../receipt/RewardVisuals';
import { ownerOnboardingStyles as o } from '../invite/ownerOnboardingStyles';
import { MenuBoardIllustration } from './MenuBoardParts';
import { pickMenuBoardImage } from './pickMenuBoardImage';

export const MAX_MENU_BOARD_IMAGES = 5;

// 14-2 메뉴판 촬영 / 14-7 바뀐 메뉴판 다시 촬영 (mode 만 다름). 영수증 촬영 화면의 뷰파인더를 그대로 씁니다.
export default function MenuBoardCaptureScreen({
  navigation,
  route,
}: RootStackScreenProps<'MenuBoardCapture'>) {
  const { mode, cafe } = route.params;
  const images = useMenuBoardStore(state => state.images);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const update = mode === 'update';

  // 다른 매장·모드에서 들어오면 이전 사진을 비웁니다. (안내 화면에서 고른 사진은 유지)
  useEffect(() => {
    const store = useMenuBoardStore.getState();
    if (store.mode !== mode || store.cafe?.id !== cafe.id) store.start(mode, cafe);
  }, [mode, cafe]);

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
      if (image) useMenuBoardStore.getState().addImage(image);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : '사진을 가져오지 못했어요.');
    } finally {
      setBusy(false);
    }
  };
  const manual = () => {
    useMenuBoardStore.getState().setScanItems([]);
    navigation.navigate('MenuBoardReview');
  };

  return (
    <Screen navigation={navigation} title={update ? '수정' : '메뉴판 촬영'} headerTone="dark" contentStyle={[o.content, !update && styles.cameraContent]}
      footer={!update ? <View style={styles.cameraFooter}>
        {images.length > 0 && (
          <Button testID="menu-board-read" label={`메뉴판 ${images.length}장 읽기`} disabled={busy}
            onPress={() => navigation.navigate('MenuBoardProcessing')} />
        )}
        <View style={styles.cameraControls}>
          <Pressable accessibilityRole="button" accessibilityLabel="앨범에서 선택" testID="menu-board-album"
            disabled={busy} onPress={() => pick(false)} style={styles.cameraSide}>
            <View style={styles.cameraIcon}><Images size={20} color={tokens.white} /></View>
            <Text style={styles.cameraLabel}>앨범</Text>
          </Pressable>
          <Pressable accessibilityRole="button" accessibilityLabel={images.length ? '한 장 더 찍기' : '촬영하기'}
            testID="menu-board-camera" disabled={busy} onPress={() => pick(true)} style={styles.shutter}>
            <View style={styles.shutterFill} />
          </Pressable>
          <Pressable accessibilityRole="button" testID="menu-board-manual" onPress={manual} style={styles.cameraSide}>
            <View style={styles.cameraIcon}><Pencil size={20} color={tokens.white} /></View>
            <Text style={styles.cameraLabel}>직접 입력</Text>
          </Pressable>
        </View>
      </View> : <View style={styles.updateFooter}>
        {images.length > 0 && (
          <Button testID="menu-board-read" label={`메뉴판 ${images.length}장 읽기`} disabled={busy}
            onPress={() => navigation.navigate('MenuBoardProcessing')} />
        )}
        <View style={styles.buttons}>
          <Button testID="menu-board-album" label="앨범에서 선택" variant="outline"
            disabled={busy} onPress={() => pick(false)} style={[styles.flex, o.whiteButton]} textStyle={o.darkLabel} />
          <Button testID="menu-board-camera" label="촬영하기" disabled={busy} onPress={() => pick(true)}
            style={[styles.flex, o.darkButton]} />
        </View>
      </View>}
    >
      {!update && <View style={styles.cameraTip}>
        <Camera size={18} color={tokens.white} />
        <Text style={styles.cameraLabel}>메뉴판이 여러 면이면 나눠 찍어도 돼요</Text>
      </View>}
      {update ? <View style={styles.updatePreview}>
        {images.length > 0 ? (
          <Image source={{ uri: images[images.length - 1].uri }} resizeMode="contain" style={StyleSheet.absoluteFill} accessibilityLabel="선택한 메뉴판" />
        ) : <MenuBoardIllustration updated />}
      </View> : <ReceiptViewfinder
        imageUri={images[images.length - 1]?.uri}
        imageLabel="선택한 메뉴판"
        hint="메뉴판 한 면이 다 보이게 맞춰 주세요"
        placeholder={
          <View style={styles.placeholder}>
            <MenuBoardIllustration />
          </View>
        }
      />}
      {!update && <Text style={styles.lightTip}>흐리거나 빛이 비치면 가격을 잘못 읽을 수 있어요</Text>}
      {images.length > 0 && (
        <View style={styles.thumbs}>
          {images.map((image, index) => (
            <View key={image.uri} style={styles.thumb}>
              <Image source={{ uri: image.uri }} style={styles.thumbImage} accessibilityLabel={`메뉴판 사진 ${index + 1}`} />
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`메뉴판 사진 ${index + 1} 빼기`}
                testID={`menu-board-remove-${index}`}
                hitSlop={6}
                onPress={() => useMenuBoardStore.getState().removeImage(image.uri)}
                style={styles.thumbRemove}
              >
                <X size={12} color={tokens.white} strokeWidth={3} />
              </Pressable>
            </View>
          ))}
        </View>
      )}
      {error && (
        <Text accessibilityRole="alert" style={o.error}>
          {error}
        </Text>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  cameraContent: { backgroundColor: tokens.ink, paddingTop: tokens.space.sm },
  placeholder: { position: 'absolute', top: 32, left: 44, right: 44, alignItems: 'center' },
  updatePreview: { flex: 1, minHeight: 340, alignItems: 'center', justifyContent: 'center', overflow: 'hidden', backgroundColor: tokens.inkSoft, borderRadius: tokens.radius.card, padding: tokens.space.page },
  cameraTip: { alignSelf: 'center', flexDirection: 'row', alignItems: 'center', gap: tokens.space.sm, paddingHorizontal: tokens.space.md, paddingVertical: tokens.space.sm, backgroundColor: tokens.onDarkCard, borderRadius: tokens.radius.chip },
  lightTip: { fontFamily: tokens.font, fontSize: 12, color: tokens.onDarkMuted, textAlign: 'center' },
  cameraFooter: { paddingHorizontal: tokens.space.wide, paddingBottom: tokens.space.wide, paddingTop: tokens.space.card, backgroundColor: tokens.ink, gap: tokens.space.sm },
  cameraControls: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  cameraSide: { alignItems: 'center', gap: tokens.space.xs, minWidth: 64 },
  cameraIcon: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', backgroundColor: tokens.onDarkCard },
  cameraLabel: { fontFamily: tokens.fontSemibold, fontSize: 13, color: tokens.white },
  shutter: { width: 76, height: 76, alignItems: 'center', justifyContent: 'center', borderRadius: 38, borderWidth: 3, borderColor: tokens.white },
  shutterFill: { width: 60, height: 60, borderRadius: 30, backgroundColor: tokens.white },
  updateFooter: { paddingHorizontal: tokens.space.page, paddingVertical: tokens.space.md, backgroundColor: tokens.sand, gap: tokens.space.sm },
  buttons: { flexDirection: 'row', gap: 8 },
  thumbs: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  thumb: { width: 56, height: 56, borderRadius: 10, overflow: 'hidden', backgroundColor: tokens.card },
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
    backgroundColor: tokens.text,
  },
});
