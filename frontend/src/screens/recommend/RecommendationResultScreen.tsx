import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Linking, Pressable, StyleSheet, View } from 'react-native';
import { CircleAlert, Info, Moon, RefreshCw, Route, Sparkles } from 'lucide-react-native';
import { api } from '../../app/api';
import { mockExploreRecommendation } from '../../api/mocks/explore';
import { mockConfirmRecommendation } from '../../api/mocks/recommendationChat';
import { assessMenuCaffeine, type CaffeineAssessment } from '../../api/caffeine';
import type { RecommendationItem, RecommendationResult } from '../../app/domain';
import { Notice, Screen, V2StoreLogo, tokens } from '../../app/ui';
import type { RootStackScreenProps } from '../../navigation/types';
import { isParkMockToken } from '../../integration/parkSession';
import { useAuthStore } from '../../store/authStore';
import { useSessionStore } from '../../store/sessionStore';
import { env } from '../../utils/env';
import { SocialText as Text } from '../community/SocialParts';
import { readableError } from '../community/socialModel';
import { koreanLocalDateTime } from '../purchase/caffeineDraft';
import { useKoreanDate } from '../purchase/useKoreanDate';
import { recommendationHeading, requestLabels } from './recommendModel';
import { toProductConditions } from './recommendContract';
import {
  ActionButton,
  RecommendationEmptyDialog,
  RecommendationStatusHeader,
  RecommendationSummary,
} from './RecommendationUi';
import { distanceLabel } from '../map/exploreLogic';

// 21-8: 함량을 모르는 매장은 회색 표로 따로 알린다.
function UnknownCaffeine() {
  return (
    <View style={styles.unknownCaffeine}>
      <Info size={16} color={tokens.textSecondary} />
      <Text style={styles.unknownCaffeineText}>카페인 함량 미확인</Text>
    </View>
  );
}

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
  const width = (value: number) => (Math.max(0, value) / graphMax) * 100 + '%';
  return (
    <View style={styles.caffeine}>
      {assessment && total != null && reference != null ? (
        <View style={[styles.caffeineCard, above && styles.caffeineWarning]}>
          <View style={styles.caffeineHeading}>
            <Text style={[styles.warningTitle, above && styles.warningInk]}>이 메뉴를 마시면 오늘</Text>
            <Text style={[styles.mg, above && styles.warningRed]}>{total}<Text style={styles.mgUnit}> mg</Text></Text>
          </View>
          {/* 오늘 기록은 검정, 이 메뉴는 노랑, 기준을 넘는 부분만 빨강으로 칠한다. */}
          <View style={styles.caffeineGraph} accessibilityLabel={'예상 ' + total + 'mg, 기준 ' + reference + 'mg'}>
            <View style={styles.caffeineTrack}>
              <View style={[styles.caffeineRecorded, { width: width(Math.min(assessment.knownCaffeineMg, reference)) }]} />
              <View style={[styles.caffeineMenu, {
                width: width(Math.min(total, reference) - Math.min(assessment.knownCaffeineMg, reference)),
              }]} />
              {total > reference && <View style={[styles.caffeineOver, { width: width(total - reference) }]} />}
            </View>
            <Text style={[styles.referenceText, above && styles.warningInk, { left: width(reference) }]}>기준 {reference}</Text>
          </View>
          <Text style={[styles.caffeineMeta, above && styles.warningInk]}>
            오늘 기록 {assessment.knownCaffeineMg}mg + {menuLabel} {Math.max(0, total - assessment.knownCaffeineMg)}mg
            {assessment.unknownCount > 0 ? ' · 함량 미확인 ' + assessment.unknownCount + '건 제외' : ''}
          </Text>
        </View>
      ) : (
        <ActionButton label="예상 카페인 확인" variant="line" compact loading={loading} onPress={check} />
      )}
      {assessment && total === null && <UnknownCaffeine />}
      {error && <Notice>{error}</Notice>}
      {assessment?.recommendationConditions?.tastes.includes('DECAF') && onDecaf &&
        <ActionButton label="디카페인으로 다시 찾기" variant="line" compact Icon={Moon} onPress={onDecaf} />}
    </View>
  );
}

function Price({ amount, lead }: { amount: number; lead?: boolean }) {
  return (
    <Text numberOfLines={1} style={[styles.price, lead && styles.leadPrice]}>
      {Math.round(amount).toLocaleString('ko-KR')}
      <Text style={[styles.priceUnit, lead && styles.leadPriceUnit]}>{' 원'}</Text>
    </Text>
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
  const locationUnavailable = request.latitude === undefined || request.longitude === undefined;
  const displayedTravelMinutes = !preview && locationUnavailable ? 0 : request.travelMinutes;
  const summaryRequest = { ...request, travelMinutes: displayedTravelMinutes };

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

  const retry = () => setAttempt(previousAttempt => previousAttempt + 1);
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

  // 05-L(찾는 중)과 05-E(서버 오류): 고른 조건은 위에 그대로 두고 아래 버튼만 바뀐다.
  if (loading || (!result && error)) {
    return (
      <Screen navigation={navigation} header={false} scroll={false} contentStyle={styles.statusContent}
        footer={<View style={styles.footer}>
          {loading ? <ActionButton label="취소" variant="line" onPress={() => navigation.goBack()} /> : (
            <>
              <ActionButton label="다시 시도" Icon={RefreshCw} onPress={retry} />
              <ActionButton label="조건 바꾸기" variant="text" onPress={() => navigation.goBack()} />
            </>
          )}
        </View>}>
        <RecommendationStatusHeader onClose={() => navigation.goBack()} />
        <View style={styles.statusBody}>
          <RecommendationSummary input={summaryRequest} compact />
          {loading ? (
            <>
              <View style={styles.loadingRow} accessibilityLiveRegion="polite">
                <ActivityIndicator size={28} color={tokens.green} />
                <Text style={styles.loadingLabel}>조건에 맞는 카페를 고르고 있어요</Text>
              </View>
              {[136, 116, 97].map(width => (
                <View key={width} style={styles.skeleton} accessible={false}>
                  <View style={styles.skeletonIcon} />
                  <View style={styles.skeletonLines}>
                    <View style={[styles.skeletonTitle, { width }]} />
                    <View style={styles.skeletonSubtitle} />
                  </View>
                  <View style={styles.skeletonPrice} />
                </View>
              ))}
            </>
          ) : (
            <View style={styles.errorBody} accessibilityRole="alert">
              <View style={styles.errorIcon}><CircleAlert size={32} color={tokens.sale} /></View>
              <Text style={styles.errorTitle}>추천을 불러오지 못했어요</Text>
              <Text style={styles.errorText}>잠시 뒤에 다시 시도해 주세요</Text>
              <Text style={styles.detailError}>{error}</Text>
            </View>
          )}
        </View>
      </Screen>
    );
  }
  const conditions = [
    ...requestLabels(request),
    ...(displayedTravelMinutes > 0 ? [(request.travelMode === 'drive' ? '차로 ' : '도보 ') + displayedTravelMinutes + '분'] : []),
  ];

  return (
    <Screen title="추천 결과" navigation={navigation} tab="recommend" contentStyle={styles.content}
      headerRight={
        <Pressable accessibilityRole="button" accessibilityLabel="추천 다시 받기" hitSlop={12} onPress={retry} style={styles.headerAction}>
          <RefreshCw size={20} color={tokens.ink} />
        </Pressable>
      }>
      <View style={styles.conditionBlock}>
        <View style={styles.badges}>
          {conditions.map((label, index) => (
            <Text key={index + '-' + label} style={styles.condition}>{label}</Text>
          ))}
        </View>
        <Pressable accessibilityRole="button" onPress={() => navigation.goBack()} style={styles.edit}>
          <Text style={styles.editText}>조건 바꾸기</Text>
        </Pressable>
      </View>
      {error && <Notice>{error}</Notice>}
      {result && !!result.items.length && (
        <>
          <Text style={styles.title}>조건에 맞는 카페 {result.items.length}곳</Text>
          {result.items.map((item, index) => (
            <View key={item.cafe.id} style={[styles.card, index === 0 && styles.leadCard]}>
              <Pressable accessibilityRole="button" accessibilityLabel={(index + 1) + '위 ' + item.cafe.name + ' 카페 보기'}
                onPress={() => openCafe(item)} style={styles.resultHeading}>
                <Text style={[styles.rank, index === 0 && styles.leadRank]}>{index + 1}</Text>
                <View style={index === 0 && styles.leadLogo}>
                  <V2StoreLogo name={item.cafe.brand ?? item.cafe.name} size={index === 0 ? 48 : 40} />
                </View>
                <View style={styles.resultInfo}>
                  <Text style={[styles.cafeName, index === 0 && styles.leadCafeName]}>{item.cafe.name}</Text>
                  <Text style={styles.resultMeta}>{distanceLabel(item.cafe.distance)}
                    {item.matchedMenu ? ' · ' + item.matchedMenu.name : ''}
                    {item.cafe.rating == null ? '' : ' · ★ ' + item.cafe.rating.toFixed(1)}
                    {item.matchedMenu?.isDemo ? ' · 시연 가격' : ''}
                  </Text>
                </View>
                {item.matchedMenu && <Price amount={item.matchedMenu.price} lead={index === 0} />}
              </Pressable>
              {item.reasons.length > 0 && (
                <View style={styles.reason}>
                  <Sparkles size={18} color={tokens.recommend.reasonInk} style={styles.reasonIcon} />
                  <Text style={styles.reasonText}>{item.reasons.join(' ')}</Text>
                </View>
              )}
              {item.matchedMenu?.caffeineMg === null ? <UnknownCaffeine /> : (account || preview) && item.matchedMenu && (
                <MenuCaffeine key={(account ?? 'preview') + ':' + item.matchedMenu.id + ':' + date}
                  menuId={item.matchedMenu.id} menuLabel={item.matchedMenu.name}
                  onDecaf={request.tastes.includes('디카페인') ? undefined : () => openKnownCaffeineResults(true)} />
              )}
              {index === 0 && (
                <>
                  {!!item.cafe.tags?.length && (
                    <View style={styles.tags}>
                      {item.cafe.tags.map(tag => <Text key={tag} style={styles.tag}>{tag}</Text>)}
                    </View>
                  )}
                  <View style={styles.buttons}>
                    <ActionButton label="카페 보기" variant="line" compact onPress={() => openCafe(item)} style={styles.cardAction} />
                    <ActionButton label="경유 길찾기" variant="green" compact Icon={Route}
                      accessibilityLabel={item.cafe.name + ' 길찾기'}
                      onPress={() => directions(item)} style={styles.cardAction} />
                  </View>
                </>
              )}
            </View>
          ))}
          {(account || preview) && (request.knownCaffeineOnly ? <Notice>함량이 확인된 메뉴만 표시하고 있어요.</Notice>
            : <ActionButton label="함량 확인된 메뉴 보기" variant="line" compact onPress={() => openKnownCaffeineResults()} />)}
          {locationUnavailable && (
            <Notice>{preview ? '위치 정보가 없어 매장까지의 직선거리를 표시할 수 없습니다.' : '현재 위치를 확인하지 못해 이동 시간 조건을 적용하지 못했어요.'}</Notice>
          )}
          {result.mode === 'rules' && (
            <Notice>{recommendationHeading('rules')} · DB 시연 가격입니다. 실제 판매 가격과 확인일은 검증되지 않았습니다.</Notice>
          )}
          <View style={styles.explanation}>
            <Info size={16} color={tokens.muted} />
            <Text style={styles.explanationText}>
              {result.mode === 'ai' ? '순위는 DB 시연 가격으로 정하고, AI는 확인된 사실 문구만 선택했습니다.'
                : '선택한 조건에 맞는 DB 시연 가격을 기준으로 정렬했습니다.'}
            </Text>
          </View>
        </>
      )}
      {empty && (
        <>
          <RecommendationSummary input={summaryRequest} compact />
          {result?.mode === 'rules' && <Notice>{recommendationHeading('rules')}</Notice>}
          <RecommendationEmptyDialog visible={previousRoute !== 'Recommend' && previousRoute !== 'Recommendation'}
            onClose={() => navigation.goBack()} />
        </>
      )}
    </Screen>
  );
}

const font = { fontFamily: tokens.font };
const styles = StyleSheet.create({
  content: { gap: tokens.space.md, paddingTop: 0, paddingBottom: tokens.space.wide },
  headerAction: { width: 24, alignItems: 'center', justifyContent: 'center' },
  statusContent: { paddingHorizontal: 0, paddingTop: 0, paddingBottom: 0, gap: 0 },
  statusBody: { flex: 1, paddingHorizontal: tokens.space.page, gap: tokens.space.md },
  conditionBlock: { gap: 6 },
  badges: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  condition: {
    height: 32,
    lineHeight: 29,
    paddingHorizontal: 10.5,
    borderWidth: 1.5,
    borderColor: tokens.line,
    borderRadius: 16,
    backgroundColor: tokens.white,
    overflow: 'hidden',
    color: tokens.textSecondary,
    fontWeight: '600',
    fontSize: 13.5,
    letterSpacing: -0.18,
  },
  edit: { alignSelf: 'flex-start', paddingHorizontal: 4, paddingVertical: 2 },
  editText: {
    color: tokens.textSecondary,
    fontWeight: '700',
    fontSize: 14,
    lineHeight: 20.3,
    letterSpacing: -0.18,
    textDecorationLine: 'underline',
  },
  title: { marginTop: tokens.space.sm, color: tokens.ink, fontWeight: '800', fontSize: 22, lineHeight: 28.6, letterSpacing: -0.55 },
  loadingRow: { marginTop: tokens.space.md, alignItems: 'center', flexDirection: 'row', gap: 10 },
  loadingLabel: { color: tokens.ink, fontWeight: '800', fontSize: 17, lineHeight: 24.65, letterSpacing: -0.18 },
  skeleton: {
    height: 76,
    paddingHorizontal: 16,
    borderRadius: 20,
    backgroundColor: tokens.white,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  skeletonIcon: { width: 44, height: 44, borderRadius: 14, backgroundColor: tokens.surfaceTint },
  skeletonLines: { flex: 1, gap: 8 },
  skeletonTitle: { height: 14, borderRadius: 7, backgroundColor: tokens.surfaceTint },
  skeletonSubtitle: { width: 87, height: 12, borderRadius: 6, backgroundColor: tokens.surfaceTint },
  skeletonPrice: { width: 56, height: 22, borderRadius: 10, backgroundColor: tokens.surfaceTint },
  errorBody: { marginTop: 60, alignItems: 'center' },
  errorIcon: { width: 60, height: 60, borderRadius: 30, alignItems: 'center', justifyContent: 'center', backgroundColor: tokens.errorBg },
  errorTitle: { marginTop: 16, color: tokens.ink, fontWeight: '800', fontSize: 22, lineHeight: 28.6, letterSpacing: -0.55, textAlign: 'center' },
  errorText: { marginTop: 8, color: tokens.textSecondary, fontSize: 15, lineHeight: 22.5, letterSpacing: -0.18, textAlign: 'center' },
  detailError: { marginTop: 8, color: tokens.muted, fontSize: 13, lineHeight: 18.85, textAlign: 'center' },
  footer: { gap: 7, paddingHorizontal: tokens.space.page, paddingVertical: tokens.space.md },
  card: { padding: 16, gap: 14, borderRadius: tokens.radius.card, backgroundColor: tokens.surface },
  leadCard: {
    padding: 18,
    gap: 12,
    elevation: 3,
    shadowColor: tokens.ink,
    shadowOpacity: 0.06,
    shadowRadius: 7,
    shadowOffset: { width: 0, height: 4 },
  },
  resultHeading: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  resultInfo: { flex: 1 },
  leadLogo: { borderRadius: 14, overflow: 'hidden' },
  cafeName: { color: tokens.ink, fontWeight: '800', fontSize: 16, lineHeight: 23.2, letterSpacing: -0.18 },
  leadCafeName: { fontSize: 17, lineHeight: 24.65 },
  resultMeta: { color: tokens.muted, fontSize: 13, lineHeight: 18.85, letterSpacing: -0.18, flexShrink: 1 },
  rank: { width: 20, fontFamily: tokens.fontNumbersStrong, color: tokens.textFaint, fontSize: 32, lineHeight: 32, includeFontPadding: false },
  leadRank: { width: 26, color: tokens.green, fontSize: 44, lineHeight: 44 },
  price: { fontFamily: tokens.fontNumbers, color: tokens.ink, fontSize: 24, lineHeight: 24, includeFontPadding: false },
  leadPrice: { fontSize: 28, lineHeight: 28 },
  priceUnit: { ...font, fontWeight: '700', fontSize: 12, letterSpacing: -0.24 },
  leadPriceUnit: { fontSize: 14, letterSpacing: -0.28 },
  reason: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
    paddingHorizontal: 14,
    paddingVertical: 12,
    backgroundColor: tokens.greenLight,
    borderRadius: 14,
  },
  reasonIcon: { marginTop: 2 },
  reasonText: { flex: 1, color: tokens.recommend.reasonInk, fontSize: 14, lineHeight: 21.7, letterSpacing: -0.18 },
  tags: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  tag: {
    height: 22,
    lineHeight: 20,
    paddingHorizontal: 6,
    borderWidth: 1,
    borderColor: tokens.line,
    borderRadius: 6,
    overflow: 'hidden',
    color: tokens.textSecondary,
    fontWeight: '700',
    fontSize: 12,
    letterSpacing: -0.12,
  },
  buttons: { flexDirection: 'row', gap: 8, alignItems: 'center' },
  cardAction: { flex: 1, paddingHorizontal: 6 },
  explanation: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  explanationText: { flex: 1, color: tokens.muted, fontSize: 12, lineHeight: 16.8, letterSpacing: -0.18 },
  caffeine: { gap: tokens.space.md },
  caffeineCard: { backgroundColor: tokens.greenLight, borderRadius: 14, padding: 14 },
  caffeineWarning: { backgroundColor: tokens.errorBg },
  caffeineHeading: { flexDirection: 'row', alignItems: 'flex-end', gap: 8 },
  warningTitle: { flex: 1, color: tokens.green, fontWeight: '800', fontSize: 15, lineHeight: 21.75, letterSpacing: -0.18 },
  warningInk: { color: tokens.errorInk },
  warningRed: { color: tokens.sale },
  mg: { fontFamily: tokens.fontNumbersStrong, color: tokens.green, fontSize: 28, lineHeight: 28, includeFontPadding: false },
  mgUnit: { ...font, fontWeight: '700', fontSize: 13, letterSpacing: -0.18 },
  caffeineGraph: { marginTop: 14, height: 33 },
  caffeineTrack: { flexDirection: 'row', height: 14, borderRadius: 7, overflow: 'hidden', backgroundColor: tokens.white },
  caffeineRecorded: { backgroundColor: tokens.ink },
  caffeineMenu: { backgroundColor: tokens.deal },
  caffeineOver: { backgroundColor: tokens.sale },
  referenceText: {
    position: 'absolute',
    top: 15.6,
    width: 60,
    marginLeft: -30,
    textAlign: 'center',
    color: tokens.textSecondary,
    fontSize: 12,
    lineHeight: 16.8,
    fontWeight: '700',
    letterSpacing: -0.18,
  },
  caffeineMeta: { marginTop: 1, color: tokens.textSecondary, fontSize: 12, lineHeight: 17.4, letterSpacing: -0.18 },
  unknownCaffeine: {
    alignSelf: 'flex-start',
    height: 22,
    paddingHorizontal: 7,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    borderRadius: 6,
    backgroundColor: tokens.surfaceTint,
  },
  unknownCaffeineText: { color: tokens.textSecondary, fontWeight: '700', fontSize: 12, lineHeight: 17.4, letterSpacing: -0.12 },
});
