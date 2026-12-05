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
    // 연결이 끝나면 14-0-9 승인 완료와 같은 모양(머리 없이 초록 원 + 큰 제목)으로 보여 줍니다.
    <Screen navigation={navigation} title="매장 확인" header={!completed} headerTone="dark"
      contentStyle={[styles.content, completed && styles.completedContent]}
      footer={<View style={styles.footer}>
        <Button testID={completed ? 'owner-store-complete' : 'owner-store-confirm'}
          label={completed ? '점주 센터로 가기' : '네, 우리 매장이에요'} loading={busy}
          onPress={completed ? openOwnerCenter : confirm} style={o.darkButton}
        />
        {!completed && <Button testID="owner-store-reject" label="아니에요, 다른 매장이에요"
          variant="outline" style={styles.rejectButton} textStyle={styles.rejectLabel} disabled={busy}
          onPress={() => navigation.goBack()}
        />}
      </View>}
    >
      {completed && <>
        <View style={styles.approvedMark}><Check size={28} color={tokens.white} /></View>
        <Text style={styles.approvedTitle}>점주 인증이 끝났어요</Text>
      </>}
      <View style={[styles.card, styles.storeCard]}>
        <View style={styles.storeMark}>
          <Text style={styles.storeInitial}>{cafe.name.charAt(0)}</Text>
        </View>
        <View style={styles.cardText}>
          <Text style={styles.name}>{cafe.name}</Text>
          <Text style={styles.sub}>{cafe.address}</Text>
        </View>
        {!completed && <View style={styles.badge}>
          <Text style={styles.badgeLabel}>코드 확인됨</Text>
        </View>}
      </View>
      <View style={styles.connector}>
        <ArrowUpDown size={20} color={tokens.textFaint} />
      </View>
      <View style={[styles.card, styles.accountCard]}>
        <View style={styles.kakaoMark}>
          <MessageCircle size={22} color={tokens.kakaoInk} />
        </View>
        <View style={styles.cardText}>
          <Text style={styles.name}>{account}</Text>
          <Text style={styles.sub}>{completed ? '연결된 계정' : '지금 로그인한 계정'}</Text>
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

const text = { fontFamily: tokens.font, letterSpacing: -0.18 };
// 14-0-4 치수: 카드는 테두리 없는 흰 판(모서리 20), 매장 로고 48·카카오 표시 44(모서리 14).
const styles = StyleSheet.create({
  content: { paddingTop: 24, gap: 8 },
  completedContent: { paddingTop: 32 },
  footer: { paddingHorizontal: 20, paddingTop: 12, paddingBottom: 16, gap: 8, backgroundColor: tokens.sand },
  card: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 16, borderRadius: 20, backgroundColor: tokens.white },
  storeCard: { minHeight: 80 },
  accountCard: { minHeight: 76 },
  cardText: { flex: 1, gap: 1 },
  name: { fontFamily: tokens.fontExtrabold, fontSize: 16, lineHeight: 23, letterSpacing: -0.18, color: tokens.ink, flexShrink: 1 },
  sub: { ...text, fontSize: 13, lineHeight: 19, color: tokens.muted },
  storeMark: { width: 48, height: 48, borderRadius: 14, alignItems: 'center', justifyContent: 'center', backgroundColor: tokens.inkSoft },
  kakaoMark: { width: 44, height: 44, borderRadius: 14, alignItems: 'center', justifyContent: 'center', backgroundColor: tokens.kakao },
  storeInitial: { fontFamily: tokens.fontExtrabold, fontSize: 19, letterSpacing: -0.18, color: tokens.white },
  badge: { borderRadius: 6, paddingHorizontal: 7, paddingVertical: 2.5, backgroundColor: tokens.greenLight },
  badgeLabel: { fontFamily: tokens.font, fontWeight: '700', fontSize: 12, lineHeight: 17, letterSpacing: -0.12, color: tokens.green },
  connector: { alignItems: 'center', height: 20 },
  approvedMark: { width: 60, height: 60, borderRadius: 30, justifyContent: 'center', alignItems: 'center', backgroundColor: tokens.green },
  approvedTitle: { fontFamily: tokens.fontExtrabold, fontSize: 28, lineHeight: 36, letterSpacing: -0.84, color: tokens.ink, marginTop: 7, marginBottom: 13 },
  permissions: { marginTop: 16, gap: 8 },
  permissionLabel: { ...text, fontWeight: '700', fontSize: 14, lineHeight: 20, color: tokens.textSecondary },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { borderRadius: 16, minHeight: 32, justifyContent: 'center', paddingHorizontal: 10.5, borderWidth: 1.5, borderColor: tokens.line, backgroundColor: tokens.white },
  chipLabel: { ...text, fontFamily: tokens.fontSemibold, fontSize: 13.5, lineHeight: 19.5, color: tokens.textSecondary },
  rejectButton: { minHeight: 50, borderRadius: 14, borderWidth: 1.5, borderColor: tokens.line, backgroundColor: tokens.white },
  rejectLabel: { color: tokens.ink, fontSize: 16, letterSpacing: -0.32 },
});
