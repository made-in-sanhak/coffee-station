import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Linking, Pressable, StyleSheet, View } from 'react-native';
import { api } from '../../app/api';
import { mockExploreRecommendation } from '../../api/mocks/explore';
import { mockConfirmRecommendation } from '../../api/mocks/recommendationChat';
import { assessMenuCaffeine, type CaffeineAssessment } from '../../api/caffeine';
import type { RecommendationItem, RecommendationResult } from '../../app/domain';
import { Button, Card, Notice, Screen, V2Price, V2StoreLogo, tokens } from '../../app/ui';
import type { RootStackScreenProps } from '../../navigation/types';
import { isParkMockToken } from '../../integration/parkSession';
import { useAuthStore } from '../../store/authStore';
import { useSessionStore } from '../../store/sessionStore';
import { env } from '../../utils/env';
import { SocialIcon, SocialText as Text } from '../community/SocialParts';
import { readableError } from '../community/socialModel';
import { koreanLocalDateTime } from '../purchase/caffeineDraft';
import { useKoreanDate } from '../purchase/useKoreanDate';
import { recommendationHeading, requestLabels } from './recommendModel';
import { toProductConditions } from './recommendContract';
import { RecommendationEmptyDialog, RecommendationSummary } from './RecommendationUi';
import { distanceLabel } from '../map/exploreLogic';

function MenuCaffeine({ menuId, menuLabel, onDecaf }: { menuId: string; menuLabel: string; onDecaf?: () => void }) {
  const [assessment, setAssessment] = useState<CaffeineAssessment | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const check = async () => {
    setLoading(true);
    setError(null);
    setAssessment(null);
    try {
      const response = await assessMenuCaffeine(menuId);
      if (response.date === koreanLocalDateTime().slice(0, 10)) setAssessment(response);
    } catch (reason) {
      setError(readableError(reason));
    } finally {
      setLoading(false);
    }
  };
  const total = assessment?.projectedCaffeineMg;
  const reference = assessment?.adultReferenceMg;
  const above = assessment?.status === 'ABOVE_REFERENCE';
  const graphMax = total != null && reference != null ? Math.max(reference * 1.1, total) : 1;
  return (
    <View style={styles.caffeine}>
      {assessment && total != null && reference != null ? (
        <View style={[styles.caffeineCard, above && styles.caffeineWarning]}>
          <View style={styles.resultHeading}>
            <Text style={[styles.warningTitle, above && styles.warningRed]}>이 메뉴를 마시면 오늘</Text>
            <Text style={[styles.mg, above && styles.warningRed]}>{total}<Text style={styles.mgUnit}> mg</Text></Text>
          </View>
          <View style={styles.caffeineGraph} accessibilityLabel={'예상 ' + total + 'mg, 기준 ' + reference + 'mg'}>
            <View style={styles.caffeineTrack}>
              <View style={[styles.caffeineKnown, { width: (Math.min(total, reference) / graphMax) * 100 + '%' }]} />
              {above && <View style={[styles.caffeineOver, { width: ((total - reference) / graphMax) * 100 + '%' }]} />}
            </View>
            <View style={[styles.reference, { left: (reference / graphMax) * 100 + '%' }]}>
              <Text style={[styles.referenceText, above && styles.warningRed]}>기준 {reference}</Text>
            </View>
          </View>
          <Text style={[styles.caffeineMeta, above && styles.warningRed]}>
            오늘 기록 {assessment.knownCaffeineMg}mg + {menuLabel} {Math.max(0, total - assessment.knownCaffeineMg)}mg
            {assessment.unknownCount > 0 ? ' · 함량 미확인 ' + assessment.unknownCount + '건 제외' : ''}
          </Text>
        </View>
      ) : (
        <Button label="예상 카페인 확인" variant="outline" loading={loading} onPress={check} style={styles.smallButton} />
      )}
      {assessment && total === null && <Text style={styles.unknownCaffeine}>카페인 함량 미확인</Text>}
      {error && <Notice>{error}</Notice>}
      {assessment?.recommendationConditions?.tastes.includes('DECAF') && onDecaf &&
        <Button label="디카페인으로 다시 찾기" variant="soft" onPress={onDecaf} />}
    </View>
  );
}

export default function RecommendationResultScreen({ navigation, route }: RootStackScreenProps<'RecommendationResult'>) {
  const [result, setResult] = useState<RecommendationResult | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const account = useSessionStore(state => state.user?.id);
  const previewToken = useAuthStore(state => state.accessToken);
  const previewSession = useAuthStore(state => state.sessionRevision);
  const preview = __DEV__ && env.useMockApi && isParkMockToken(previewToken);
  const date = useKoreanDate(!!account || preview);
  const { request } = route.params;
  const requestKey = JSON.stringify(request);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);
    setResult(null);
    const submitted: typeof request = JSON.parse(requestKey);
    let search: Promise<RecommendationResult>;
    try {
      const proposalId = route.params.proposalId;
      if (proposalId) {
        search = preview
          ? mockConfirmRecommendation(proposalId, previewSession)
          : api.post<RecommendationResult>('/api/recommendations/chat/confirm', { proposalId, confirmed: true });
      } else if (submitted.query.trim()) {
        search = Promise.reject(new Error('자연어 조건을 먼저 확인해 주세요.'));
      } else {
        const conditions = toProductConditions(submitted);
        search = preview
          ? mockExploreRecommendation(conditions)
          : api.post<RecommendationResult>('/api/recommendations/search', { conditions });
      }
    } catch (reason) {
      search = Promise.reject(reason);
    }
    search.then(value => {
      if (!active) return;
      if (!value || !Array.isArray(value.items) || !['ai', 'rules'].includes(value.mode)) {
        throw new Error('추천 응답을 확인하지 못했습니다. 다시 시도해 주세요.');
      }
      setResult(value);
    }).catch(reason => {
      if (active) setError(readableError(reason));
    }).finally(() => {
      if (active) setLoading(false);
    });
    return () => { active = false; };
  }, [requestKey, route.params.proposalId, attempt, preview, previewSession]);

  const empty = !loading && result?.items.length === 0;
  const previous = navigation.getState?.();
  const previousRoute = previous?.routes[previous.index - 1]?.name;
  useEffect(() => {
    if (!empty) return;
    if (previousRoute === 'Recommend') navigation.popTo('Recommend', { emptyResult: true });
    if (previousRoute === 'Recommendation') navigation.popTo('Recommendation', { emptyResult: true });
  }, [empty, previousRoute, navigation]);

  const directions = async (item: RecommendationItem) => {
    try {
      await Linking.openURL('https://map.kakao.com/link/to/' + encodeURIComponent(item.cafe.name) +
        ',' + item.cafe.latitude + ',' + item.cafe.longitude);
    } catch (reason) {
      setError(readableError(reason));
    }
  };
  const openCafe = (item: RecommendationItem) =>
    navigation.navigate('CafeDetail', { cafeId: item.cafe.id, cafe: item.cafe });
  const openKnownCaffeineResults = (decaf = false) =>
    navigation.push('RecommendationResult', {
      request: {
        ...request, query: '', knownCaffeineOnly: true,
        tastes: decaf ? [...new Set([...request.tastes, '디카페인'])] : request.tastes,
      },
    });

  if (loading || (!result && error)) {
    return (
      <Screen title="AI 추천" navigation={navigation} scroll={false} contentStyle={styles.statusContent}
        footer={<View style={styles.footer}>
          {loading ? <Button label="취소" variant="outline" onPress={() => navigation.goBack()} /> : (
            <>
              <Button label="다시 시도" onPress={() => setAttempt(previousAttempt => previousAttempt + 1)} />
              <Button label="조건 바꾸기" variant="quiet" onPress={() => navigation.goBack()} />
            </>
          )}
        </View>}>
        <RecommendationSummary input={request} compact />
        {loading ? (
          <>
            <View style={styles.loadingRow} accessibilityLiveRegion="polite">
              <ActivityIndicator color={tokens.green} />
              <Text style={styles.loadingLabel}>조건에 맞는 카페를 고르고 있어요</Text>
            </View>
            {[0, 1, 2].map(index => (
              <View key={index} style={[styles.skeleton, index === 0 && styles.skeletonLead]} accessible={false}>
                <View style={styles.skeletonIcon} />
                <View style={styles.skeletonLines}><View style={styles.skeletonTitle} /><View style={styles.skeletonSubtitle} /></View>
              </View>
            ))}
          </>
        ) : (
          <View style={styles.errorBody} accessibilityRole="alert">
            <Text style={styles.title}>추천을 불러오지 못했어요</Text>
            <Text style={styles.errorText}>잠시 뒤에 다시 시도해 주세요</Text>
            <Text style={styles.detailError}>{error}</Text>
          </View>
        )}
      </Screen>
    );
  }
  const conditions = [
    ...requestLabels(request),
    ...(request.travelMinutes > 0 ? [(request.travelMode === 'drive' ? '차로 ' : '도보 ') + request.travelMinutes + '분'] : []),
  ];

  return (
    <Screen title="추천 결과" navigation={navigation} tab="recommend" contentStyle={styles.content}>
      <View style={styles.badges}>
        {conditions.map((label, index) => (
          <Text key={index + '-' + label} style={styles.condition}>{label}</Text>
        ))}
      </View>
      <Pressable accessibilityRole="button" onPress={() => navigation.goBack()} style={styles.edit}>
        <Text style={styles.editText}>조건 바꾸기 ›</Text>
      </Pressable>
      {error && <Notice>{error}</Notice>}
      {result && !!result.items.length && (
        <>
          <Text style={styles.title}>조건에 맞는 카페 {result.items.length}곳</Text>
          {result.items.map((item, index) => (
            <Card key={item.cafe.id} style={[styles.card, index === 0 && styles.firstCard]}>
              <Pressable accessibilityRole="button" accessibilityLabel={(index + 1) + '위 ' + item.cafe.name + ' 카페 보기'}
                onPress={() => openCafe(item)} style={styles.resultHeading}>
                <Text style={[styles.rank, index === 0 && styles.firstRank]}>{index + 1}</Text>
                <V2StoreLogo name={item.cafe.brand ?? item.cafe.name} size={index === 0 ? 48 : 40} />
                <View style={styles.resultInfo}>
                  <Text style={styles.cafeName}>{item.cafe.name}</Text>
                  <Text style={styles.resultMeta}>{distanceLabel(item.cafe.distance)}
                    {item.matchedMenu ? ' · ' + item.matchedMenu.name : ''}
                    {item.cafe.rating == null ? '' : ' · ★ ' + item.cafe.rating.toFixed(1)}
                    {item.matchedMenu?.isDemo ? ' · 시연 가격' : ''}
                  </Text>
                </View>
                {item.matchedMenu && <V2Price amount={item.matchedMenu.price} size={index === 0 ? 28 : 24} />}
              </Pressable>
              {item.reasons.length > 0 && (
                <View style={styles.reason}>
                  <SocialIcon name="sparkles" />
                  <Text style={styles.reasonText}>{item.reasons.join(' ')}</Text>
                </View>
              )}
              {(account || preview) && item.matchedMenu && (
                <MenuCaffeine key={(account ?? 'preview') + ':' + item.matchedMenu.id + ':' + date}
                  menuId={item.matchedMenu.id} menuLabel={item.matchedMenu.name}
                  onDecaf={request.tastes.includes('디카페인') ? undefined : () => openKnownCaffeineResults(true)} />
              )}
              {item.matchedMenu?.caffeineMg === null && <Text style={styles.unknownCaffeine}>카페인 함량 미확인</Text>}
              {index === 0 && (
                <>
                  {!!item.cafe.tags?.length && (
                    <View style={styles.badges}>
                      {item.cafe.tags.map(tag => <Text key={tag} style={styles.condition}>{tag}</Text>)}
                    </View>
                  )}
                  <View style={styles.buttons}>
                    <Button label="카페 보기" variant="outline" onPress={() => openCafe(item)} style={styles.cardAction} />
                    <Button label="경유 길찾기" accessibilityLabel={item.cafe.name + ' 길찾기'}
                      onPress={() => directions(item)} style={styles.cardAction} />
                  </View>
                </>
              )}
            </Card>
          ))}
          {(account || preview) && (request.knownCaffeineOnly ? <Notice>함량이 확인된 메뉴만 표시하고 있어요.</Notice>
            : <Button label="함량 확인된 메뉴 보기" variant="outline" onPress={() => openKnownCaffeineResults()} />)}
          {(request.latitude === undefined || request.longitude === undefined) && (
            <Notice>위치 정보가 없어 매장까지의 직선거리를 표시할 수 없습니다.</Notice>
          )}
          {result.mode === 'rules' && (
            <Notice>{recommendationHeading('rules')} · DB 시연 가격입니다. 실제 판매 가격과 확인일은 검증되지 않았습니다.</Notice>
          )}
          <View style={styles.explanation}>
            <SocialIcon name="shield" />
            <Text style={styles.resultMeta}>
              {result.mode === 'ai' ? '순위는 DB 시연 가격으로 정하고, AI는 확인된 사실 문구만 선택했습니다.'
                : '선택한 조건에 맞는 DB 시연 가격을 기준으로 정렬했습니다.'}
            </Text>
          </View>
        </>
      )}
      {empty && (
        <>
          <RecommendationSummary input={request} compact />
          {result?.mode === 'rules' && <Notice>{recommendationHeading('rules')}</Notice>}
          <RecommendationEmptyDialog visible={previousRoute !== 'Recommend' && previousRoute !== 'Recommendation'}
            onClose={() => navigation.goBack()} />
        </>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: { gap: 12, paddingTop: 8, paddingBottom: 24 },
  statusContent: { gap: 12 },
  badges: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  condition: { color: tokens.v2.label, fontWeight: '600', fontSize: 13, paddingVertical: 4, paddingHorizontal: 10,
    borderRadius: 14, backgroundColor: tokens.v2.pale, overflow: 'hidden' },
  edit: { alignSelf: 'flex-start', paddingVertical: 4 },
  editText: { color: tokens.v2.label, fontWeight: '700', fontSize: 14 },
  title: { color: tokens.ink, fontWeight: '800', fontSize: 22, lineHeight: 27 },
  loadingRow: { alignItems: 'center', flexDirection: 'row', gap: 10, marginVertical: 8 },
  loadingLabel: { color: tokens.ink, fontWeight: '800', fontSize: 17 },
  skeleton: { backgroundColor: tokens.white, borderRadius: 16, flexDirection: 'row', gap: 12, alignItems: 'flex-start', padding: 16, minHeight: 80 },
  skeletonLead: { minHeight: 146 },
  skeletonIcon: { width: 44, height: 44, borderRadius: 10, backgroundColor: tokens.v2.pale },
  skeletonLines: { flex: 1, paddingTop: 4, gap: 8 },
  skeletonTitle: { width: '62%', height: 14, borderRadius: 5, backgroundColor: tokens.v2.pale },
  skeletonSubtitle: { width: '38%', height: 12, borderRadius: 5, backgroundColor: tokens.v2.pale },
  errorBody: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 8 },
  errorText: { color: tokens.v2.label, fontSize: 15, textAlign: 'center' },
  detailError: { color: tokens.v2.muted, fontSize: 13, textAlign: 'center' },
  footer: { gap: 6, paddingHorizontal: 20, paddingTop: 8, paddingBottom: 14 },
  card: { padding: 14, gap: 10, borderRadius: 18 },
  firstCard: { borderWidth: 1.5, borderColor: tokens.green },
  resultHeading: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  resultInfo: { flex: 1 },
  cafeName: { color: tokens.ink, fontWeight: '800', fontSize: 17, lineHeight: 23 },
  resultMeta: { color: tokens.v2.muted, fontSize: 13, lineHeight: 18, flexShrink: 1 },
  rank: { color: tokens.v2.faint, fontWeight: '800', fontSize: 32 },
  firstRank: { color: tokens.green, fontSize: 44 },
  reason: { flexDirection: 'row', alignItems: 'center', gap: 8, padding: 12, backgroundColor: tokens.v2.greenTint, borderRadius: 12 },
  reasonText: { flex: 1, color: tokens.board, fontSize: 14, lineHeight: 20 },
  buttons: { flexDirection: 'row', gap: 8, alignItems: 'center' },
  cardAction: { flex: 1, minHeight: 46, paddingHorizontal: 5 },
  smallButton: { minHeight: 40, paddingVertical: 7 },
  explanation: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  caffeine: { gap: 8 },
  caffeineCard: { backgroundColor: tokens.v2.greenTint, borderRadius: 12, padding: 12, gap: 8 },
  caffeineWarning: { backgroundColor: tokens.saleSoft },
  warningTitle: { flex: 1, color: tokens.green, fontWeight: '800', fontSize: 15 },
  warningRed: { color: tokens.sale },
  mg: { color: tokens.green, fontWeight: '800', fontSize: 28 },
  mgUnit: { fontSize: 13 },
  caffeineGraph: { height: 34, paddingTop: 4 },
  caffeineTrack: { flexDirection: 'row', height: 11, borderRadius: 7, overflow: 'hidden', backgroundColor: tokens.v2.stroke },
  caffeineKnown: { backgroundColor: tokens.green },
  caffeineOver: { backgroundColor: tokens.sale },
  reference: { position: 'absolute', width: 1, height: 19, top: 0, backgroundColor: tokens.v2.muted },
  referenceText: { position: 'absolute', width: 68, right: 0, top: 19, textAlign: 'right', color: tokens.v2.label, fontSize: 12, fontWeight: '700' },
  caffeineMeta: { color: tokens.v2.label, fontSize: 12, lineHeight: 17 },
  unknownCaffeine: { color: tokens.v2.label, fontSize: 12, backgroundColor: tokens.v2.pale, padding: 6, borderRadius: 8 },
});
