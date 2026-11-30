import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Linking,
  Pressable,
  StyleSheet,
  View,
} from 'react-native';
import { api } from '../../app/api';
import { assessMenuCaffeine, type CaffeineAssessment } from '../../api/caffeine';
import type {
  RecommendationItem,
  RecommendationResult,
} from '../../app/domain';
import {
  Button,
  Card,
  Empty,
  Notice,
  Screen,
  formatMoney,
  tokens,
} from '../../app/ui';
import type { RootStackScreenProps } from '../../navigation/types';
import { useSessionStore } from '../../store/sessionStore';
import {
  Badge,
  SocialIcon,
  SocialText as Text,
  socialStyles as s,
} from '../community/SocialParts';
import { readableError } from '../community/socialModel';
import { koreanLocalDateTime } from '../purchase/caffeineDraft';
import { useKoreanDate } from '../purchase/useKoreanDate';
import { recommendationHeading, requestLabels } from './recommendModel';
import { toProductConditions } from './recommendContract';

function MenuCaffeine({ menuId, onDecaf }: { menuId: string; onDecaf?: () => void }) {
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
  return (
    <View style={styles.caffeine}>
      <Button label={assessment ? '예상 섭취량 다시 확인' : '예상 카페인 확인'}
        variant="outline" loading={loading} onPress={check} />
      {error && <Notice>{error}</Notice>}
      {assessment && <Notice>
        {assessment.projectedCaffeineMg === null ? '메뉴 함량 미확인'
          : `오늘 기록 기준 예상 ${assessment.projectedCaffeineMg}mg`}
        {assessment.status === 'ABOVE_REFERENCE' ? ` · 기준 ${assessment.adultReferenceMg}mg 초과` : ''}
        {assessment.status === 'AT_REFERENCE' ? ' · 기준 도달' : ''}
        {assessment.unknownCount > 0 ? ` · 함량 미확인 기록 ${assessment.unknownCount}건` : ''}
      </Notice>}
      {assessment?.recommendationConditions?.tastes.includes('DECAF') && onDecaf && (
        <Button label="디카페인 대안 보기" variant="soft" onPress={onDecaf} />
      )}
    </View>
  );
}

export default function RecommendationResultScreen({
  navigation,
  route,
}: RootStackScreenProps<'RecommendationResult'>) {
  const [result, setResult] = useState<RecommendationResult | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const account = useSessionStore(state => state.user?.id);
  const date = useKoreanDate(!!account);
  const { request } = route.params;
  const requestKey = JSON.stringify(route.params.request);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);
    setResult(null);
    const request = JSON.parse(requestKey);
    let search: Promise<RecommendationResult>;
    try {
      search = route.params.proposalId
        ? api.post<RecommendationResult>('/api/recommendations/chat/confirm', {
          proposalId: route.params.proposalId, confirmed: true,
        })
        : request.query.trim()
        ? Promise.reject(new Error('자연어 조건을 먼저 확인해 주세요.'))
        : api.post<RecommendationResult>(
          '/api/recommendations/search',
          {conditions: toProductConditions(request)},
        );
    } catch (reason) {
      search = Promise.reject(reason);
    }
    search
      .then(value => {
        if (!active) return;
        if (
          !value ||
          !Array.isArray(value.items) ||
          !['ai', 'rules'].includes(value.mode)
        ) {
          throw new Error(
            '추천 응답을 확인하지 못했습니다. 다시 시도해 주세요.',
          );
        }
        setResult(value);
      })
      .catch(reason => {
        if (active) setError(readableError(reason));
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [requestKey, route.params.proposalId, attempt]);

  const directions = async (item: RecommendationItem) => {
    try {
      await Linking.openURL(
        `https://map.kakao.com/link/to/${encodeURIComponent(item.cafe.name)},${
          item.cafe.latitude
        },${item.cafe.longitude}`,
      );
    } catch (reason) {
      setError(readableError(reason));
    }
  };
  const openCafe = (item: RecommendationItem) =>
    navigation.navigate('CafeDetail', {
      cafeId: item.cafe.id,
      cafe: item.cafe,
    });
  const openKnownCaffeineResults = (decaf = false) =>
    navigation.push('RecommendationResult', {
      request: {
        ...request,
        query: '',
        knownCaffeineOnly: true,
        tastes: decaf ? [...new Set([...request.tastes, '디카페인'])] : request.tastes,
      },
    });

  return (
    <Screen
      title={
        result?.mode === 'rules' ? recommendationHeading('rules') : '추천 결과'
      }
      navigation={navigation}
      tab="recommend"
      contentStyle={styles.content}
    >
      <View style={styles.badges}>
        {requestLabels(route.params.request).map((label, index) => (
          <Badge key={`${index}-${label}`} label={label} neutral />
        ))}
      </View>
      {loading && (
        <View style={styles.loading}>
          <ActivityIndicator color={tokens.green} />
          <Text style={s.muted}>조건에 맞는 카페를 찾고 있습니다.</Text>
        </View>
      )}
      {error && (
        <Empty
          message={error}
          onRetry={() => setAttempt(previous => previous + 1)}
        />
      )}
      {result && (
        <>
          {account && (request.knownCaffeineOnly ? <Notice>함량이 확인된 메뉴만 표시하고 있어요.</Notice> :
            <Button label="함량 확인된 메뉴 보기" variant="outline" onPress={() => openKnownCaffeineResults()} />)}
          {(route.params.request.latitude === undefined ||
            route.params.request.longitude === undefined) && (
            <Notice>
              위치 정보가 없어 매장까지의 직선거리를 표시할 수 없습니다.
            </Notice>
          )}
          {result.mode === 'rules' && (
            <Notice>
              DB 시연 가격입니다. 실제 판매 가격과 확인일은 검증되지 않았습니다.
            </Notice>
          )}
          {result.items.length === 0 && (
            <Empty
              message="조건에 맞는 카페가 없습니다. 예산이나 이동 거리를 넓혀 보세요."
              onRetry={() => navigation.goBack()}
            />
          )}
          {result.items.map((item, index) => (
            <Card
              key={item.cafe.id}
              style={[styles.card, index === 0 && styles.firstCard]}
            >
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`${index + 1}위 ${
                  item.cafe.name
                } 카페 보기`}
                onPress={() => openCafe(item)}
                style={s.row}
              >
                <View style={[styles.rank, index === 0 && styles.firstRank]}>
                  <Text
                    style={[
                      styles.rankText,
                      index === 0 && styles.firstRankText,
                    ]}
                  >
                    {index + 1}
                  </Text>
                </View>
                <View style={s.grow}>
                  <Text style={styles.cafeName}>{item.cafe.name}</Text>
                  <Text style={s.muted}>
                    {item.cafe.distance === undefined
                      ? '거리 정보 없음'
                      : `${Math.round(item.cafe.distance)}m`}
                    {item.matchedMenu
                      ? ` · ${item.matchedMenu.name} ${formatMoney(
                          item.matchedMenu.price,
                        )}${item.matchedMenu.isDemo ? ' (시연 가격)' : ''}`
                      : ''}
                    {item.cafe.rating == null
                      ? ''
                      : ` · ★${item.cafe.rating.toFixed(1)}`}
                  </Text>
                </View>
                {index === 0 && (
                  <View style={styles.photo}>
                    <SocialIcon name="coffee" />
                  </View>
                )}
              </Pressable>
              {item.reasons.length > 0 && (
                <View
                  style={[styles.reason, index === 0 && styles.firstReason]}
                >
                  <SocialIcon name="sparkles" />
                  <Text style={[s.body, s.grow]}>{item.reasons.join(' ')}</Text>
                </View>
              )}
              {account && item.matchedMenu && (
                <MenuCaffeine key={`${account}:${item.matchedMenu.id}:${date}`} menuId={item.matchedMenu.id}
                  onDecaf={request.tastes.includes('디카페인') ? undefined : () => openKnownCaffeineResults(true)} />
              )}
              {index === 0 && (
                <>
                  {!!item.cafe.tags?.length && (
                    <View style={styles.badges}>
                      {item.cafe.tags.map(tag => (
                        <Badge key={tag} label={tag} />
                      ))}
                    </View>
                  )}
                  <View style={styles.buttons}>
                    <Button
                      label="카페 보기"
                      variant="outline"
                      onPress={() => openCafe(item)}
                      style={styles.smallButton}
                      textStyle={styles.smallButtonText}
                    />
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={`${item.cafe.name} 길찾기`}
                      onPress={() => directions(item)}
                      style={styles.directions}
                    >
                      <SocialIcon name="navigation" />
                      <Text style={styles.directionsText}>길찾기</Text>
                    </Pressable>
                  </View>
                </>
              )}
            </Card>
          ))}
          <View style={[s.row, styles.explanation]}>
            <SocialIcon name="shield" />
            <Text style={[s.tiny, s.grow]}>
              {result.mode === 'ai'
                ? '순위는 DB 시연 가격으로 정하고, AI는 확인된 사실 문구만 선택했습니다.'
                : '선택한 조건에 맞는 DB 시연 가격을 기준으로 정렬했습니다.'}
            </Text>
          </View>
        </>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  caffeine: { gap: 8 },
  content: { gap: 14, paddingTop: 8, paddingBottom: 24 },
  badges: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  loading: { alignItems: 'center', gap: 12, paddingVertical: 48 },
  card: { padding: 16, gap: 10, borderRadius: 16 },
  firstCard: { borderWidth: 1.5, borderColor: tokens.green },
  rank: {
    height: 28,
    width: 28,
    borderRadius: 14,
    backgroundColor: tokens.card,
    alignItems: 'center',
    justifyContent: 'center',
  },
  firstRank: { backgroundColor: tokens.green },
  rankText: { color: tokens.text, fontWeight: '700', fontSize: 14 },
  firstRankText: { color: tokens.white },
  cafeName: {
    fontWeight: '700',
    color: tokens.text,
    fontSize: 16,
    lineHeight: 23,
  },
  photo: {
    width: 56,
    height: 56,
    borderRadius: 12,
    backgroundColor: tokens.brownLight,
    alignItems: 'center',
    justifyContent: 'center',
  },
  reason: {
    flexDirection: 'row',
    gap: 8,
    padding: 12,
    backgroundColor: tokens.card,
    borderRadius: 12,
  },
  firstReason: { backgroundColor: tokens.greenLight },
  buttons: { flexDirection: 'row', gap: 8, alignItems: 'center' },
  smallButton: {
    flex: 1,
    minHeight: 36,
    paddingVertical: 8,
    paddingHorizontal: 14,
    borderRadius: 10,
  },
  smallButtonText: { color: tokens.green, fontSize: 13, lineHeight: 18 },
  directions: {
    flex: 1,
    minHeight: 38,
    paddingVertical: 8,
    paddingHorizontal: 10,
    borderRadius: 10,
    backgroundColor: tokens.green,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  directionsText: { color: tokens.white, fontSize: 13, fontWeight: '700' },
  explanation: { gap: 6 },
});
