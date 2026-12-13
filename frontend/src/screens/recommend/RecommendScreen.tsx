import React, { useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, TextInput, useWindowDimensions, View } from 'react-native';
import { Car, RefreshCw, Sparkles } from 'lucide-react-native';
import { Notice, Screen, tokens } from '../../app/ui';
import { native } from '../../app/native';
import { api } from '../../app/api';
import { mockPrepareRecommendation } from '../../api/mocks/recommendationChat';
import { isParkMockToken } from '../../integration/parkSession';
import { useAuthStore } from '../../store/authStore';
import { usePersonalStore } from '../../store/personalStore';
import { env } from '../../utils/env';
import {
  DEFAULT_PREFERENCES,
  type Coordinate,
  type RecommendationRequest,
} from '../../app/domain';
import type { RootStackScreenProps } from '../../navigation/types';
import { SocialIcon, SocialText as Text } from '../community/SocialParts';
import { makeRecommendationRequest } from './recommendModel';
import { ActionButton, ChoiceChip, RecommendationEmptyDialog, RecommendationSummary } from './RecommendationUi';
import {fromProductConditions, toProductConditions, type ProductProposal} from './recommendContract';

const purposes = ['테이크아웃', '공부·작업', '대화', '드라이브스루'];
const tastes = ['산미 적은', '고소한', '달달한', '디카페인', '우유 들어간'];

const defaultTravel = {
  travelMode: DEFAULT_PREFERENCES.travelMode,
  travelMinutes: DEFAULT_PREFERENCES.travelMinutes,
};

type RecommendationDraft = Pick<
  RecommendationRequest,
  'purposes' | 'tastes' | 'query'
> & {
  budget?: RecommendationRequest['budget'];
  travel?: Pick<RecommendationRequest, 'travelMode' | 'travelMinutes'> | null;
};

export default function RecommendScreen({
  navigation,
  route,
}: RootStackScreenProps<'Recommend'>) {
  const { fontScale } = useWindowDimensions();
  const resetLabelWidth = Math.ceil(52 * Math.max(1, fontScale));

  const preferences = usePersonalStore(state => state.preferences);
  const previewSession = useAuthStore(state => state.sessionRevision);
  const previewToken = useAuthStore(state => state.accessToken);
  const preview = __DEV__ && env.useMockApi && isParkMockToken(previewToken);
  const personalReady = usePersonalStore(state => state.hydrated);
  const onboarded = usePersonalStore(state => state.onboarded);
  const [request, setRequest] = useState<RecommendationDraft>({
    budget: undefined,
    purposes: [],
    tastes: [],
    query: '',
  });
  const [locating, setLocating] = useState(false);
  const [empty, setEmpty] = useState(false);
  useEffect(() => {
    if (route?.params?.emptyResult) {
      setEmpty(true);
      navigation.setParams({ emptyResult: undefined });
    }
  }, [route?.params?.emptyResult, navigation]);
  const [listening, setListening] = useState(false);
  const [hint, setHint] = useState<string | null>(null);
  const [proposal, setProposal] = useState<ProductProposal | null>(null);
  const mounted = useRef(true);
  const recording = useRef(false);
  const submitting = useRef(false);
  const inputVersion = useRef(0);
  const appliedPreferences = useRef<string | null>(null);
  // 다른 화면이 넘긴 취향 조건. 저장된 취향이 나중에 적용돼도 지워지지 않게 따로 기억합니다.
  const requestedTastes = useRef<string[]>([]);
  useEffect(() => {
    const asked = route?.params?.tastes;
    if (!asked?.length) return;
    requestedTastes.current = [...new Set([...requestedTastes.current, ...asked])];
    setProposal(null);
    inputVersion.current++;
    setRequest(previous => ({ ...previous, tastes: [...new Set([...previous.tastes, ...asked])] }));
    navigation.setParams({ tastes: undefined });
  }, [route?.params?.tastes, navigation]);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  useEffect(() => {
    if (!personalReady || !onboarded) return;
    const savedCriteria = {
      budget: preferences.priceMax,
      purposes: preferences.purposes.filter(value => value === '드라이브스루'),
      tastes: [...new Set([
        ...preferences.tastes.filter(value => value === '디카페인' || value === '우유 들어간'),
        ...requestedTastes.current,
      ])],
      travel: { travelMode: preferences.travelMode, travelMinutes: preferences.travelMinutes },
    };
    const signature = JSON.stringify(savedCriteria);
    if (appliedPreferences.current === signature) return;
    appliedPreferences.current = signature;
    setProposal(null);
    inputVersion.current++;
    setRequest(previous => ({
      ...previous,
      ...savedCriteria,
    }));
  }, [preferences, personalReady, onboarded]);

  const voiceInput = async () => {
    if (recording.current || submitting.current) return;
    recording.current = true;
    setListening(true);
    setHint(null);
    try {
      const words = await native.recognizeSpeech();
      if (!mounted.current || navigation.isFocused?.() === false) return;
      const query = words.trim().slice(0, 200);
      if (!query)
        throw new Error(
          '음성을 확인하지 못했습니다. 다시 말하거나 글자로 입력해 주세요.',
        );
      setProposal(null);
      inputVersion.current++;
      setRequest(previous => ({ ...previous, query }));
    } catch (reason) {
      if (
        mounted.current &&
        navigation.isFocused?.() !== false &&
        (reason as { code?: string })?.code !== 'E_CANCELLED'
      )
        setHint(
          reason instanceof Error
            ? reason.message
            : '음성 입력을 시작하지 못했습니다. 글자로 입력해 주세요.',
        );
    } finally {
      recording.current = false;
      if (mounted.current) setListening(false);
    }
  };

  const changeList = (name: 'purposes' | 'tastes', value: string) => {
    inputVersion.current++;
    setProposal(null);
    setRequest(previous => ({
      ...previous,
      [name]: previous[name].includes(value)
        ? previous[name].filter(item => item !== value)
        : name === 'purposes' ? [value] : [...previous[name], value],
    }));
  };

  const { budget, travel, ...criteria } = request;
  const effectiveTravel = travel === null
    ? { ...defaultTravel, travelMinutes: 0 }
    : travel ?? defaultTravel;

  const submit = async () => {
    if (submitting.current || recording.current) return;

    submitting.current = true;
    const submittedVersion = inputVersion.current;
    setHint(null);
    setLocating(true);

    let location: Coordinate | undefined;

    try {
      location = await (preview ? native.getLocation() : native.requestLocation());
    } catch {
      // 위치 권한이 없어도 검색 가능
    }

    try {
      const normalizedRequest = makeRecommendationRequest({
        ...criteria,
        budget: budget ?? null,
        ...effectiveTravel,
        ...location,
      });

      if (request.query.trim()) {
        const input = {
          message: request.query.trim(),
          selectedConditions: toProductConditions(normalizedRequest),
          location: location && { lat: location.latitude, lng: location.longitude },
        };
        const prepared = preview
          ? mockPrepareRecommendation(input, previewSession)
          : await api.post<ProductProposal>('/api/recommendations/chat/prepare', input);

        if (
          mounted.current &&
          inputVersion.current === submittedVersion &&
          navigation.isFocused?.() !== false
        ) {
          setProposal(prepared);
        }
      } else if (
        mounted.current &&
        inputVersion.current === submittedVersion &&
        navigation.isFocused?.() !== false
      ) {
        navigation.navigate('RecommendationResult', {
          request: normalizedRequest,
        });
      }
    } catch (reason) {
      if (mounted.current) {
        setHint(
          reason instanceof Error
            ? reason.message
            : '조건을 분석하지 못했습니다.',
        );
      }
    } finally {
      submitting.current = false;
      if (mounted.current) setLocating(false);
    }
  };

  const confirmedProposal =
    proposal?.status === 'AWAITING_CONFIRMATION' ? proposal : null;
  const actionLabel = confirmedProposal
    ? '이 조건으로 카페 찾기'
    : request.query.trim()
    ? '검색 조건 확인하기'
    : 'AI 추천 받기';

  const reset = () => {
    inputVersion.current++;
    setProposal(null);
    setHint(null);
    setRequest({ budget: undefined, purposes: [], tastes: [], query: '' });
  };

  return (
    <Screen
      navigation={navigation}
      header={false}
      tab="recommend"
      contentStyle={styles.content}
      footer={
        <View style={styles.cta}>
          <ActionButton
            label={actionLabel}
            Icon={Sparkles}
            onPress={confirmedProposal
              ? () => navigation.navigate('RecommendationResult', {
                  request: fromProductConditions(confirmedProposal.conditions, request.query),
                  proposalId: confirmedProposal.proposalId,
                })
              : submit}
            loading={locating}
            disabled={listening}
          />
        </View>
      }
    >
      <View style={styles.top}>
        <View style={styles.headingRow}>
          <Text accessibilityRole="header" style={styles.heading}>AI 추천</Text>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="추천 조건 초기화"
            onPress={reset}
            hitSlop={8}
            style={styles.reset}
          >
            <RefreshCw size={16} color={tokens.muted} />
            <Text
              numberOfLines={1}
              style={[styles.resetText, { width: resetLabelWidth }]}
            >
              초기화
            </Text>
          </Pressable>
        </View>
        <RecommendationSummary input={{
          budget: request.budget ?? null, purposes: request.purposes, tastes: request.tastes,
          ...effectiveTravel,
        }} />
      </View>

      {proposal?.status === 'NEEDS_CLARIFICATION' && (
        <Notice>추가 확인이 필요합니다: {proposal.unresolved.join(', ')}</Notice>
      )}

      <View style={[styles.group, styles.firstGroup]}>
        <Text style={styles.label}>예산</Text>
        <View style={styles.chips}>
          {[
            { label: '3,000원 이하', value: 3000 },
            { label: '5,000원 이하', value: 5000 },
            { label: '상관없음', value: null },
          ].map(item => (
            <ChoiceChip
              key={item.label}
              label={item.label}
              selected={request.budget === item.value}
              onPress={() => {
                inputVersion.current++;
                setProposal(null);
                setRequest(previous => ({ ...previous, budget: item.value }));
              }}
            />
          ))}
        </View>
      </View>

      <View style={styles.group}>
        <Text style={styles.label}>방문 목적</Text>
        <View style={styles.chips}>
          {[...new Set([...purposes, ...request.purposes])].map(label => (
            <ChoiceChip
              key={label}
              label={label}
              Icon={label === '드라이브스루' ? Car : undefined}
              selected={request.purposes.includes(label)}
              onPress={() => changeList('purposes', label)}
            />
          ))}
        </View>
      </View>

      <View style={styles.group}>
        <View style={styles.headingRow}>
          <Text style={styles.label}>커피 취향</Text>
          <Text style={styles.optional}>여러 개 고를 수 있어요</Text>
        </View>
        <View style={styles.chips}>
          {tastes.map(label => (
            <ChoiceChip
              key={label}
              label={label}
              multi
              selected={request.tastes.includes(label)}
              onPress={() => changeList('tastes', label)}
            />
          ))}
        </View>
      </View>

      <View style={styles.group}>
        <Text style={styles.label}>이동 시간</Text>
        <View style={styles.segment}>
          {[
            { label: '도보 5분', mode: 'walk' as const, minutes: 5 },
            { label: '도보 10분', mode: 'walk' as const, minutes: 10 },
            { label: '차로 10분', mode: 'drive' as const, minutes: 10 },
          ].map(item => (
            <ChoiceChip
              key={item.label}
              label={item.label}
              segment
              selected={
                request.travel?.travelMode === item.mode &&
                request.travel.travelMinutes === item.minutes
              }
              onPress={() => {
                inputVersion.current++;
                setProposal(null);
                setRequest(previous => ({
                  ...previous,
                  travel: previous.travel?.travelMode === item.mode &&
                    previous.travel.travelMinutes === item.minutes
                    ? null
                    : { travelMode: item.mode, travelMinutes: item.minutes },
                }));
              }}
            />
          ))}
        </View>
        {(!request.travel || !preview) && (
          <Text style={styles.travelHint}>
            {request.travel === null && '이동 시간 제한 없이 찾아요.'}
            {request.travel === undefined && `선택하지 않으면 ${defaultTravel.travelMode === 'walk' ? '도보' : '차로'} ${defaultTravel.travelMinutes}분을 기준으로 찾아요.`}
            {!preview && `${request.travel ? '' : ' '}이동 범위는 현재 위치에서 매장까지의 직선거리로 어림해요.`}
          </Text>
        )}
      </View>

      <View style={styles.group}>
        <View style={styles.headingRow}>
          <Text style={styles.label}>추가 요청</Text>
          <Text style={styles.optional}>선택</Text>
        </View>
        <View style={styles.request}>
          <TextInput
            testID="recommend-query"
            accessibilityLabel="추천 요청"
            value={request.query}
            onChangeText={query => {
              inputVersion.current++;
              setProposal(null);
              setHint(null);
              setRequest(previous => ({ ...previous, query }));
            }}
            placeholder={'분위기나 필요한 시설을 적어 주세요\n예) 콘센트, 조용한 곳'}
            placeholderTextColor={tokens.v2.faint}
            multiline
            editable={!listening && !locating}
            style={styles.query}
            maxLength={200}
          />
          <Pressable
            testID="recommend-voice"
            accessibilityLabel={
              listening ? '음성 입력 중' : '음성으로 추천 조건 입력'
            }
            accessibilityRole="button"
            accessibilityState={{
              busy: listening,
              disabled: listening || locating,
            }}
            disabled={listening || locating}
            onPress={voiceInput}
            hitSlop={12}
          >
            <SocialIcon name="mic" />
          </Pressable>
        </View>
      </View>

      {hint && <Notice>{hint}</Notice>}

      {confirmedProposal && (
        <Notice>
          {`최종 검색 조건: ${confirmedProposal.conditions.maxPrice === null ? '예산 제한 없음' : `${confirmedProposal.conditions.maxPrice}원 이하`}, ${confirmedProposal.conditions.purpose === 'DRIVE_THRU' ? '드라이브스루' : '목적 제한 없음'}, ${fromProductConditions(confirmedProposal.conditions, '').tastes.join(', ') || '취향 제한 없음'}. 자연어 근거: ${Object.values(confirmedProposal.evidence).join(', ') || '없음'}`}
        </Notice>
      )}

      <RecommendationEmptyDialog visible={empty} onClose={() => setEmpty(false)} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  // 05: 제목 → 12 → 가격판 → 24 → 질문 묶음(라벨 → 8 → 칩)이 20씩 띄워진다. 버튼은 탭 바 위에 고정한다.
  content: {
    gap: tokens.space.page,
    flexGrow: 1,
    paddingTop: 14,
    paddingBottom: tokens.space.card,
  },
  top: {
    gap: tokens.space.md,
  },
  firstGroup: {
    marginTop: tokens.space.xs,
  },
  headingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  heading: {
    fontFamily: tokens.font,
    color: tokens.ink,
    fontWeight: '800',
    fontSize: 22,
    lineHeight: 28.6,
    letterSpacing: -0.55,
  },
  reset: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.space.xs,
    flexShrink: 0,
  },
  resetText: {
    fontFamily: tokens.font,
    fontWeight: '700',
    color: tokens.muted,
    fontSize: 14,
    lineHeight: 20.3,
    letterSpacing: -0.18,
    flexShrink: 0,
  },
  optional: {
    fontFamily: tokens.fontMedium,
    color: tokens.muted,
    fontSize: 13,
    lineHeight: 18.85,
    letterSpacing: -0.18,
  },
  request: {
    minHeight: 96,
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
    paddingLeft: 14.5,
    paddingRight: 12.5,
    paddingVertical: 11.5,
    borderWidth: 1.5,
    borderColor: tokens.line,
    borderRadius: tokens.radius.control,
    backgroundColor: tokens.white,
  },
  query: {
    flex: 1,
    fontFamily: tokens.font,
    fontSize: 15,
    lineHeight: 21.75,
    letterSpacing: -0.18,
    color: tokens.text,
    minHeight: 70,
    padding: 0,
    textAlignVertical: 'top',
  },
  group: {
    gap: tokens.space.sm,
  },
  label: {
    color: tokens.textSecondary,
    fontSize: 14,
    fontWeight: '700',
    lineHeight: 20.3,
    letterSpacing: -0.18,
  },
  chips: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  segment: {
    flexDirection: 'row',
    gap: 2,
    padding: 4,
    borderRadius: 14,
    backgroundColor: tokens.surfaceTint,
  },
  travelHint: {
    color: tokens.muted,
    fontSize: 12,
    lineHeight: 18,
  },
  cta: {
    paddingHorizontal: tokens.space.page,
    paddingVertical: tokens.space.md,
    backgroundColor: tokens.bg,
  },
});