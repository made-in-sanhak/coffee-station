import React, { useState } from 'react';
import {
  ActivityIndicator,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Pressable } from '../../components/common/Pressable';
import { Images, Pencil, Ticket, X } from 'lucide-react-native';
import { api, useResource } from '../../app/api';
import { useSessionStore } from '../../store/sessionStore';
import type { ReceiptDraft } from '../../app/domain';
import { native } from '../../app/native';
import { Screen, tokens } from '../../app/ui';
import {
  mockReceiptDraft,
  mockVerifiedProgress,
  useMockRewards,
} from '../../api/mocks/rewards';
import type { RootStackScreenProps } from '../../navigation/types';
import {
  RECEIPTS_PER_COUPON,
  receiptCouponProgress,
  type ReceiptRewardStatistics,
} from '../purchase/purchaseMath';

import { createManualDraft } from './receiptForm';
import { clovaReceiptDraft } from './clovaReceipt';
import { CameraBackdrop, ReceiptViewfinder } from './RewardVisuals';
import { useRewardPreview } from './useRewardPreview';
import { rewardStyles as s } from './RewardStyles';

// 07 영수증 찍기
export default function ReceiptScreen({
  navigation,
}: RootStackScreenProps<'Receipt'>) {
  const preview = useRewardPreview();
  const previewReceiptSaved = useMockRewards(
    state => state.purchased.length > 0,
  );
  const signedIn = useSessionStore(state => !!state.user);
  const statistics = useResource<ReceiptRewardStatistics>(
    '/api/users/me/statistics',
    undefined,
    signedIn && !preview,
  );
  const progress = preview
    ? previewReceiptSaved ? 0 : mockVerifiedProgress
    : signedIn && !statistics.error
    ? receiptCouponProgress(statistics.data)
    : undefined;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [imageUri, setImageUri] = useState<string>();
  const scan = async (camera: boolean) => {
    if (busy) return;
    if (preview && camera) {
      navigation.navigate('ReceiptReview', { draft: mockReceiptDraft() });
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const picked = await native.pickImage(camera);
      setImageUri(picked.uri);
      if (preview) {
        navigation.navigate('ReceiptReview', {
          draft: mockReceiptDraft(picked.uri),
        });
        return;
      }
      const result = await api.post<unknown>('/api/receipts/scan', {
        base64: picked.base64,
        type: picked.type,
      });
      const draft: ReceiptDraft = clovaReceiptDraft(result);
      navigation.navigate('ReceiptReview', {
        draft: { ...draft, imageUri: picked.uri },
      });
    } catch (cause) {
      if ((cause as { code?: string })?.code !== 'E_CANCELLED')
        setError(
          cause instanceof Error
            ? cause.message
            : '영수증을 읽지 못했습니다. 다시 선택하거나 직접 입력해 주세요.',
        );
    } finally {
      setBusy(false);
    }
  };
  const manual = () => {
    const form = createManualDraft();
    navigation.navigate('ReceiptReview', {
      draft: {
        storeName: '',
        purchasedAt: new Date(
          form.purchasedAt.replace(' ', 'T') + '+09:00',
        ).toISOString(),
        total: 0,
        items: [
          { menuName: '', quantity: 1, unitPrice: null, caffeineMg: null },
        ],
        verified: false,
      },
    });
  };
  const close = () =>
    navigation.canGoBack?.() ? navigation.goBack() : navigation.navigate('Home');
  return (
    <Screen
      navigation={navigation}
      header={false}
      headerTone="dark"
      surface="dark"
      scroll={false}
      contentStyle={st.body}
    >
      <CameraBackdrop />
      <View style={st.header}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="닫기"
          hitSlop={12}
          onPress={close}
          style={st.headerSide}
        >
          <X size={24} color={tokens.white} />
        </Pressable>
        <Text accessibilityRole="header" numberOfLines={1} style={st.title}>
          영수증 찍기
        </Text>
        <View style={st.headerSide} />
      </View>
      <ReceiptViewfinder
        imageUri={imageUri}
        full
        overlay={
          <CouponPill
            progress={progress}
            onPress={() => navigation.navigate('Coupons')}
          />
        }
      />
      {busy && (
        <View style={st.status}>
          <ActivityIndicator color={tokens.deal} />
          <Text style={st.whiteLabel}>영수증을 확인하고 있어요.</Text>
        </View>
      )}
      {error && (
        <Text
          accessibilityRole="alert"
          testID="receipt-scan-error"
          style={[s.error, st.error]}
        >
          {error}
        </Text>
      )}
      <View style={st.controls}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="앨범"
          onPress={() => scan(false)}
          disabled={busy}
          style={st.option}
        >
          <View style={st.optionIcon}>
            <Images size={20} color={tokens.white} />
          </View>
          <Text style={st.whiteLabel}>앨범</Text>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="촬영하기"
          onPress={() => scan(true)}
          disabled={busy}
          style={st.shutter}
        >
          <View style={st.shutterCore} />
        </Pressable>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="직접 입력"
          testID="receipt-manual"
          onPress={manual}
          disabled={busy}
          style={st.option}
        >
          <View style={st.optionIcon}>
            <Pencil size={20} color={tokens.white} />
          </View>
          <Text style={st.whiteLabel}>직접 입력</Text>
        </Pressable>
      </View>
    </Screen>
  );
}

// 카메라 위 쿠폰 알약. 진행 도장(노랑=모은 영수증)은 progress 가 있을 때만 그려요.
function CouponPill({
  progress,
  onPress,
}: {
  progress?: number;
  onPress: () => void;
}) {
  const label = progress === undefined
    ? '쿠폰함에서 인증 내역 보기'
    : `영수증 ${progress}/${RECEIPTS_PER_COUPON} · ${RECEIPTS_PER_COUPON - progress}장 더 인증하면 쿠폰 발급`;
  const stamps = Array.from(
    { length: RECEIPTS_PER_COUPON },
    (_, index) => progress !== undefined && index < progress,
  );
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityHint="쿠폰함 열기"
      onPress={onPress}
      style={st.couponStrip}
    >
      <Ticket size={16} color={tokens.white} />
      <Text style={st.stripLabel}>{label}</Text>
      {progress !== undefined && (
        <View style={st.stamps}>
          {stamps.map((done, index) => (
            <View key={index} style={[st.stamp, done && st.stampDone]} />
          ))}
        </View>
      )}
    </Pressable>
  );
}

const st = StyleSheet.create({
  body: {
    flex: 1,
    backgroundColor: tokens.reward.cameraEdge,
    paddingHorizontal: 0,
    paddingTop: 0,
    paddingBottom: 0,
    gap: 0,
  },
  header: {
    height: tokens.size.header,
    paddingHorizontal: tokens.space.card,
    flexDirection: 'row',
    alignItems: 'center',
  },
  headerSide: { width: 24, alignItems: 'center', justifyContent: 'center' },
  title: {
    flex: 1,
    color: tokens.white,
    fontFamily: tokens.font,
    fontWeight: '700',
    fontSize: 17,
    lineHeight: 24.65,
    letterSpacing: -0.18,
    textAlign: 'center',
  },
  couponStrip: {
    position: 'absolute',
    top: 6,
    alignSelf: 'center',
    zIndex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.space.sm,
    minHeight: 40,
    maxWidth: '94%',
    paddingVertical: 6,
    borderRadius: 20,
    paddingHorizontal: 14,
    backgroundColor: tokens.reward.onCamera,
  },
  stripLabel: {
    flexShrink: 1,
    color: tokens.white,
    fontFamily: tokens.font,
    fontWeight: '700',
    fontSize: 13,
    lineHeight: 18.85,
    letterSpacing: -0.18,
  },
  stamps: { flexDirection: 'row', gap: 2 },
  stamp: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: tokens.reward.stampEmpty,
  },
  stampDone: { backgroundColor: tokens.deal },
  status: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: tokens.space.sm,
  },
  error: {
    marginHorizontal: tokens.space.page,
    color: tokens.chartRed,
    textAlign: 'center',
  },
  // 앨범·직접 입력 아이콘 가운데가 양옆에서 66, 셔터 아래 36 여백 (디자인 좌표)
  controls: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 34,
    paddingTop: tokens.space.wide,
    paddingBottom: 36,
  },
  option: { alignItems: 'center', gap: 5, width: 64 },
  optionIcon: {
    width: 44,
    height: 44,
    borderRadius: 14,
    backgroundColor: tokens.reward.onCamera,
    alignItems: 'center',
    justifyContent: 'center',
  },
  whiteLabel: {
    color: tokens.white,
    fontFamily: tokens.fontSemibold,
    fontSize: 12,
    lineHeight: 17.4,
    letterSpacing: -0.18,
  },
  shutter: {
    width: 76,
    height: 76,
    borderRadius: 38,
    borderColor: tokens.white,
    borderWidth: 4,
    alignItems: 'center',
    justifyContent: 'center',
  },
  shutterCore: {
    width: 62,
    height: 62,
    borderRadius: 31,
    backgroundColor: tokens.white,
  },
});
