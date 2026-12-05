import React, { useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Images, Pencil, Ticket } from 'lucide-react-native';
import { api } from '../../app/api';
import type { ReceiptDraft } from '../../app/domain';
import { native } from '../../app/native';
import { Screen, tokens } from '../../app/ui';
import { mockReceiptDraft } from '../../api/mocks/rewards';
import type { RootStackScreenProps } from '../../navigation/types';

import { createManualDraft } from './receiptForm';
import { clovaReceiptDraft } from './clovaReceipt';
import { ReceiptViewfinder } from './RewardVisuals';
import { useRewardPreview } from './useRewardPreview';
import { rewardStyles as s } from './RewardStyles';

export default function ReceiptScreen({
  navigation,
}: RootStackScreenProps<'Receipt'>) {
  const preview = useRewardPreview();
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
  return (
    <Screen
      title="영수증 찍기"
      navigation={navigation}
      headerTone="dark"
      scroll={false}
      contentStyle={st.body}
    >
      <ReceiptViewfinder
        imageUri={imageUri}
        full
        overlay={
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="영수증 한 장이면 쿠폰이 나와요"
            onPress={() => navigation.navigate('Coupons')}
            style={st.couponStrip}
          >
            <Ticket size={16} color={tokens.white} />
            <Text style={st.stripLabel}>영수증 한 장이면 쿠폰이 나와요</Text>
          </Pressable>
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

const st = StyleSheet.create({
  body: { flex: 1, backgroundColor: tokens.ink, padding: 0, gap: 0 },
  couponStrip: {
    position: 'absolute',
    top: tokens.space.xs,
    alignSelf: 'center',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: tokens.space.sm,
    backgroundColor: tokens.onDarkCard,
    minHeight: 34,
    borderRadius: tokens.radius.chip,
    paddingHorizontal: tokens.space.card,
  },
  stripLabel: {
    color: tokens.white,
    fontFamily: tokens.font,
    fontWeight: '700',
    fontSize: 13,
  },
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
  controls: {
    flexDirection: 'row',
    justifyContent: 'space-around',
    alignItems: 'center',
    minHeight: 130,
    paddingHorizontal: tokens.space.page,
  },
  option: { alignItems: 'center', gap: tokens.space.xs, width: 64 },
  optionIcon: {
    width: 44,
    height: 44,
    borderRadius: 14,
    backgroundColor: tokens.onDarkCard,
    alignItems: 'center',
    justifyContent: 'center',
  },
  whiteLabel: {
    color: tokens.white,
    fontFamily: tokens.fontSemibold,
    fontSize: 12,
    lineHeight: 17.4,
  },
  shutter: {
    width: 84,
    height: 84,
    borderRadius: 42,
    borderColor: tokens.white,
    borderWidth: 4,
    alignItems: 'center',
    justifyContent: 'center',
  },
  shutterCore: {
    width: 64,
    height: 64,
    borderRadius: 32,
    backgroundColor: tokens.white,
  },
});
