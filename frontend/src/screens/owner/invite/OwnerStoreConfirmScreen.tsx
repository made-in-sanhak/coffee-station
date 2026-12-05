import React, { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { ArrowUpDown, Check, MessageCircle } from 'lucide-react-native';
import { acceptOwnerInvite } from '../../../api/endpoints/ownerInvite';
import { Button, Screen, tokens } from '../../../app/ui';
import type { RootStackScreenProps } from '../../../navigation/types';
import { useSessionStore } from '../../../store/sessionStore';
import { ownerOnboardingStyles as o } from './ownerOnboardingStyles';

// 14-0-4 매장 확인: 맞으면 지금 로그인한 카카오 계정을 이 매장의 점주로 연결합니다.
export default function OwnerStoreConfirmScreen({
  navigation,
  route,
}: RootStackScreenProps<'OwnerStoreConfirm'>) {
  const { code, cafe } = route.params;
  const nickname = useSessionStore(state => state.user?.nickname);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [completed, setCompleted] = useState<{ cafe: typeof cafe; menuCount: number } | null>(null);
  const confirm = async () => {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      const result = await acceptOwnerInvite(code);
      setCompleted(result);
      // 연결 뒤에는 뒤로 가기로 코드 입력 화면에 돌아오지 않게 쌓인 화면을 정리합니다.
      // 등록된 메뉴가 없으면 메뉴판 등록 안내를 반드시 거칩니다.
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : '매장을 연결하지 못했어요. 다시 시도해 주세요.');
    } finally {
      setBusy(false);
    }
  };
  const openOwnerCenter = () => {
    if (!completed) return;
    navigation.reset({
        index: 1,
        routes: [
          { name: 'Map' },
          completed.menuCount === 0
            ? { name: 'OwnerMenuOnboarding', params: { cafe: completed.cafe } }
            : { name: 'Owner' },
        ],
      });
  };
  const account = `${route.params.development ? '로컬 개발 계정' : '카카오'} · ${nickname ?? '로그인한 계정'}`;
  return (
    <Screen navigation={navigation} title={completed ? '' : '매장 확인'} headerTone="dark" contentStyle={styles.content}
      footer={<View style={styles.footer}>
        <Button testID={completed ? 'owner-store-complete' : 'owner-store-confirm'}
          label={completed ? '점주 센터로 가기' : '네, 우리 매장이에요'} loading={busy}
          onPress={completed ? openOwnerCenter : confirm} style={o.darkButton}
        />
        {!completed && <Button testID="owner-store-reject" label="아니에요, 다른 매장이에요"
          variant="outline" style={o.whiteButton} textStyle={o.darkLabel} disabled={busy}
          onPress={() => navigation.goBack()}
        />}
      </View>}
    >
      {completed && <>
        <View style={styles.approvedMark}><Check size={28} color={tokens.white} /></View>
        <Text style={[o.pageTitle, styles.approvedTitle]}>점주 인증이 끝났어요</Text>
      </>}
      <View style={[o.card, o.row, styles.storeCard]}>
        <View style={styles.storeMark}>
          <Text style={styles.storeInitial}>{cafe.name.charAt(0)}</Text>
        </View>
        <View style={styles.storeText}>
          <Text style={o.storeName}>{cafe.name}</Text>
          <Text style={o.muted}>{cafe.address}</Text>
        </View>
        {!completed && <View style={styles.badge}>
          <Text style={o.badgeText}>코드 확인됨</Text>
        </View>}
      </View>
      <View style={styles.connector}>
        <ArrowUpDown size={20} color={tokens.textFaint} />
      </View>
      <View style={[o.card, o.row, styles.accountCard]}>
        <View style={styles.kakaoMark}>
          <MessageCircle size={22} color={tokens.kakaoInk} fill={tokens.kakaoInk} />
        </View>
        <View style={styles.storeText}>
          <Text style={o.storeName}>{account}</Text>
          <Text style={o.muted}>{completed ? '연결된 계정' : '지금 로그인한 계정'}</Text>
        </View>
      </View>
      {!completed && <View style={styles.permissions}>
        <Text style={styles.permissionLabel}>받게 될 권한</Text>
        <View style={styles.chips}>
          {['메뉴·가격 관리', '이벤트 관리', '방문 통계'].map(label => (
            <View key={label} style={styles.chip}>
              <Text style={styles.chipLabel}>{label}</Text>
            </View>
          ))}
        </View>
      </View>}
      {error && (
        <Text accessibilityRole="alert" style={o.error}>
          {error}
        </Text>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: { paddingTop: 24, gap: 8 },
  footer: { paddingHorizontal: 20, paddingTop: 12, paddingBottom: 16, gap: 8, backgroundColor: tokens.sand },
  storeCard: { minHeight: 80, padding: 16, gap: 12 },
  accountCard: { minHeight: 76, padding: 16, gap: 12 },
  storeText: { flex: 1, gap: 2 },
  storeMark: { width: 48, height: 48, borderRadius: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: tokens.inkSoft },
  kakaoMark: { width: 44, height: 44, borderRadius: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: tokens.kakao },
  storeInitial: { fontFamily: tokens.fontExtrabold, fontSize: 19, color: tokens.white },
  badge: { borderRadius: 6, paddingHorizontal: 7, paddingVertical: 3, backgroundColor: tokens.greenLight },
  connector: { alignItems: 'center', height: 20 },
  approvedMark: { width: 60, height: 60, borderRadius: 18, justifyContent: 'center', alignItems: 'center', backgroundColor: tokens.green },
  approvedTitle: { fontSize: 28, lineHeight: 40, marginBottom: 6 },
  permissions: { marginTop: 12, gap: 10 },
  permissionLabel: { fontFamily: tokens.fontSemibold, fontSize: 14, color: tokens.textSecondary },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { borderRadius: 999, minHeight: 32, justifyContent: 'center', paddingHorizontal: 12, borderWidth: 1, borderColor: tokens.line, backgroundColor: tokens.white },
  chipLabel: { fontFamily: tokens.fontSemibold, fontSize: 13.5, color: tokens.textSecondary },
});
