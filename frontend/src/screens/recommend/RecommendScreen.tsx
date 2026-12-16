import React, { useEffect, useRef, useState } from 'react';
import { Keyboard, StyleSheet, View } from 'react-native';
import { KeyboardTextInput as TextInput } from '../../components/common/KeyboardTextInput';
import { Pressable } from '../../components/common/Pressable';
import { Car, Sparkles } from 'lucide-react-native';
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
import { loadRecommendation } from './loadRecommendation';
import { useDelayedBusy } from '../../components/common/useDelayedBusy';
import { makeRecommendationRequest } from './recommendModel';
import { ActionButton, ChoiceChip, RecommendationEmptyDialog, RecommendationSummary } from './RecommendationUi';
import {
  featureLabels, fromProductConditions, toProductConditions, SEARCH_PURPOSES, SEARCH_TASTES,
  recommendationLocation, validPriceLimit, validTravelMinutes, type ProductProposal,
} from './recommendContract';
import { TravelPicker, travelOptions, type Travel } from './TravelPicker';

// 시안의 선택지 순서는 유지하되 서버가 해석할 수 있는 항목만 활성화한다.
const purposes = ['테이크아웃', '공부·작업', '대화', ...SEARCH_PURPOSES];
const tastes = ['산미 적은', '고소한', '달달한', ...SEARCH_TASTES];

const defaultTravel = {
  travelMode: DEFAULT_PREFERENCES.travelMode,
  travelMinutes: DEFAULT_PREFERENCES.travelMinutes,
};

type RecommendationDraft = Pick<
  RecommendationRequest,
  'purposes' | 'tastes' | 'query'
> & {
  budget?: RecommendationRequest['budget'];
  travel?: Travel | null;
};

export default function RecommendScreen({
  navigation,
  route,
}: RootStackScreenProps<'Recommend'>) {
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
  // 입력 중인 빈 문자열과 제한 해제(0분)를 구분합니다.
  const [customMinutes, setCustomMinutes] = useState<string | null>(null);
  const [stage, setStage] = useState<'location' | 'prepare' | 'search' | null>(null);
  const locating = stage !== null;
  const showCancel = useDelayedBusy(locating);
  const attempt = useRef(0);
  const locationRequest = useRef<Promise<Coordinate> | null>(null);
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
  const submittedProposal = useRef<string | null>(null);
  useEffect(() => navigation.addListener?.('focus', () => {
    submittedProposal.current = null;
  }), [navigation]);
  const cancel = React.useCallback(() => {
    attempt.current++;
    submitting.current = false;
    submittedProposal.current = null;
    setStage(null);
  }, []);
  const changeConditions = React.useCallback(() => {
    // 위치·해석·검색 응답을 기다리지 않고 새 조건으로 다시 요청할 수 있게 한다.
    inputVersion.current++;
    cancel();
    setProposal(null);
    setHint(null);
  }, [cancel]);
  useEffect(() => navigation.addListener?.('blur', cancel), [navigation, cancel]);
  const appliedPreferences = useRef<string | null>(null);
  // 다른 화면이 넘긴 취향 조건. 저장된 취향이 나중에 적용돼도 지워지지 않게 따로 기억합니다.
  const requestedTastes = useRef<string[]>([]);
  useEffect(() => {
    const requested = route?.params?.tastes;
    if (!requested?.length) return;
    const asked = requested.filter(value => SEARCH_TASTES.includes(value));
    requestedTastes.current = [...new Set([...requestedTastes.current, ...asked])];
    changeConditions();
    setRequest(previous => ({ ...previous, tastes: [...new Set([...previous.tastes, ...asked])] }));
    navigation.setParams({ tastes: undefined });
  }, [route?.params?.tastes, navigation, changeConditions]);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  useEffect(() => {
    if (!personalReady || !onboarded) return;
    const savedCriteria = {
      budget: validPriceLimit(preferences.priceMax) ? preferences.priceMax : null,
      purposes: preferences.purposes.filter(value => SEARCH_PURPOSES.includes(value)).slice(0, 1),
      tastes: [...new Set([
        ...preferences.tastes.filter(value => SEARCH_TASTES.includes(value)),
        ...requestedTastes.current,
      ])],
      travel: validTravelMinutes(preferences.travelMinutes)
        ? { travelMode: preferences.travelMode, travelMinutes: preferences.travelMinutes }
        : null,
    };
    const signature = JSON.stringify(savedCriteria);
    if (appliedPreferences.current === signature) return;
    appliedPreferences.current = signature;
    const saved = savedCriteria.travel;
    setCustomMinutes(saved && !travelOptions.some(option =>
      option.travelMode === saved.travelMode && option.travelMinutes === saved.travelMinutes)
      ? String(saved.travelMinutes) : null);
    changeConditions();
    setRequest(previous => ({
      ...previous,
      ...savedCriteria,
    }));
  }, [preferences, personalReady, onboarded, changeConditions]);
  const voiceInput = async () => {
    if (recording.current || submitting.current) return;
    recording.current = true;
    Keyboard.dismiss();
    const version = inputVersion.current;
    setListening(true);
    setHint(null);
    try {
      const words = await native.recognizeSpeech();
      if (!mounted.current || version !== inputVersion.current || navigation.isFocused?.() === false) return;
      const query = words.trim().slice(0, 200);
      if (!query)
        throw new Error(
          '음성을 확인하지 못했습니다. 다시 말하거나 글자로 입력해 주세요.',
        );
      changeConditions();
      setRequest(previous => ({ ...previous, query }));
    } catch (reason) {
      if (
        mounted.current && version === inputVersion.current &&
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
    changeConditions();
    setRequest(previous => ({
      ...previous,
      [name]: previous[name].includes(value)
        ? previous[name].filter(item => item !== value)
        : name === 'purposes' ? [value] : [...previous[name], value],
    }));
  };
  const { budget, travel, ...criteria } = request;
  const invalidTime = customMinutes !== null &&
    (!/^\d{1,2}$/.test(customMinutes) || !validTravelMinutes(Number(customMinutes)));
  const effectiveTravel: Travel = customMinutes !== null
    ? { travelMode: travel?.travelMode ?? 'walk', travelMinutes: invalidTime ? 0 : Number(customMinutes) }
    : travel === null ? { ...defaultTravel, travelMinutes: 0 } : travel ?? defaultTravel;
  const changeTravel = (next: Travel | null, custom: string | null = null) => {
    changeConditions();
    setCustomMinutes(custom);
    setRequest(previous => ({ ...previous, travel: next }));
  };
  const confirmedProposal = proposal?.status === 'AWAITING_CONFIRMATION' ? proposal : null;
  const submit = async () => {
    if (submitting.current || recording.current || invalidTime || navigation.isFocused?.() === false) return;
    if (confirmedProposal && submittedProposal.current === confirmedProposal.proposalId) return;
    const id = ++attempt.current;
    const stillCurrent = () => mounted.current && id === attempt.current &&
      navigation.isFocused?.() !== false;
    submitting.current = true;
    Keyboard.dismiss();
    setHint(null);

    // 잠깐 결과 화면에 갔다가 되돌아오지 않도록 조건 화면에서 첫 응답까지 기다린다.
    const search = async (normalized: RecommendationRequest, proposalId?: string) => {
      setStage('search');
      const initialResult = await loadRecommendation(normalized, proposalId, preview ? previewSession : undefined);
      if (!stillCurrent()) return;
      if (!initialResult.items.length) {
        submittedProposal.current = null;
        setEmpty(true);
        return;
      }
      navigation.navigate('RecommendationResult', { request: normalized, proposalId, initialResult });
    };

    try {
      if (confirmedProposal) {
        submittedProposal.current = confirmedProposal.proposalId;
        await search(fromProductConditions(confirmedProposal.conditions, request.query), confirmedProposal.proposalId);
        return;
      }
      setStage('location');
      let location: Coordinate | undefined;
      try {
        // Android는 동시에 두 번 요청하면 E_BUSY로 거절한다. 아직 끝나지 않은 위치 확인만
        // 다음 검색과 공유하고 어떤 조건으로 조회할지는 아래에서 다시 확인한다.
        locationRequest.current ??= (preview ? native.getLocation() : native.requestLocation())
          .finally(() => { locationRequest.current = null; });
        location = recommendationLocation(await locationRequest.current);
      } catch {
        // 위치 권한이 없어도 검색 가능
      }
      if (!stillCurrent()) return;
      const normalized = makeRecommendationRequest({
        ...criteria, budget: budget ?? null, ...effectiveTravel, ...location,
      });
      if (!request.query.trim()) {
        await search(normalized);
        return;
      }
      setStage('prepare');
      const input = {
        message: request.query.trim(),
        selectedConditions: toProductConditions(normalized),
        location: location && { lat: location.latitude, lng: location.longitude },
      };
      const prepared = preview
        ? mockPrepareRecommendation(input, previewSession)
        : await api.post<ProductProposal>('/api/recommendations/chat/prepare', input);
      if (stillCurrent()) {
        submittedProposal.current = null;
        setProposal(prepared);
      }
    } catch (reason) {
      if (stillCurrent()) {
        submittedProposal.current = null;
        setHint(reason instanceof Error ? reason.message : '추천을 불러오지 못했어요. 다시 시도해 주세요.');
      }
    } finally {
      if (id === attempt.current) {
        submitting.current = false;
        if (mounted.current) setStage(null);
      }
    }
  };
  const actionLabel = confirmedProposal
    ? '이 조건으로 카페 찾기'
    : request.query.trim()
    ? '검색 조건 확인하기'
    : 'AI 추천 받기';
  return (
    <Screen
      navigation={navigation}
      header={false}
      tab="recommend"
      hideFooterOnKeyboard
      contentStyle={styles.content}
      footer={
        <View style={styles.cta}>
          {proposal?.status === 'NEEDS_CLARIFICATION' && (
            <Notice>추가 확인이 필요합니다: {proposal.unresolved.join(', ')}</Notice>
          )}
          {hint && <Notice>{hint}</Notice>}
          {confirmedProposal && (
            <View testID="recommend-confirmation" accessibilityLiveRegion="polite" style={styles.confirmation}>
              <Text style={styles.confirmationText}>
                {`최종 검색 조건 · ${confirmedProposal.conditions.maxPrice === null ? '예산 제한 없음' : `${confirmedProposal.conditions.maxPrice.toLocaleString('ko-KR')}원 이하`}`}
                {confirmedProposal.conditions.purpose && ' · 드라이브스루'}
                {confirmedProposal.conditions.tastes.length > 0 &&
                ` · ${fromProductConditions(confirmedProposal.conditions, '').tastes.join(', ')}`}
                {!!confirmedProposal.conditions.features?.length &&
                ` · ${featureLabels(confirmedProposal.conditions.features).join(', ')}`}
                {confirmedProposal.conditions.travelMinutes
                  ? ` · ${confirmedProposal.conditions.travelMode === 'drive' ? '차로' : '도보'} ${confirmedProposal.conditions.travelMinutes}분`
                  : effectiveTravel.travelMinutes > 0 ? ' · 위치를 확인하지 못해 이동 시간은 제외했어요.' : ''}
              </Text>
            </View>
          )}
          {showCancel && (
            <Pressable accessibilityRole="button" accessibilityLabel="추천 취소" hitSlop={8} onPress={cancel}>
              <Text style={styles.cancel}>취소</Text>
            </Pressable>
          )}
          <ActionButton
            label={actionLabel}
            Icon={Sparkles}
            onPress={submit}
            loadingLabel={stage === 'search' ? '조건에 맞는 카페를 고르고 있어요'
              : stage === 'prepare' ? '검색 조건을 정리하고 있어요' : '위치를 확인하고 있어요'}
            loading={locating}
            disabled={listening || invalidTime}
          />
        </View>
      }
    >
      <View style={styles.top}>
        <Text accessibilityRole="header" style={styles.heading}>AI 추천</Text>
        <RecommendationSummary input={{
          budget: request.budget ?? null, purposes: request.purposes, tastes: request.tastes,
          ...effectiveTravel,
        }} />
      </View>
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
                changeConditions();
                setRequest(previous => ({ ...previous, budget: item.value }));
              }}
            />
          ))}
        </View>
      </View>
      <View style={styles.group}>
        <Text style={styles.label}>방문 목적</Text>
        <View style={styles.chips}>
          {purposes.map(label => (
            <ChoiceChip
              key={label}
              label={label}
              Icon={label === '드라이브스루' ? Car : undefined}
              disabled={!SEARCH_PURPOSES.includes(label)}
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
              disabled={!SEARCH_TASTES.includes(label)}
              selected={request.tastes.includes(label)}
              onPress={() => changeList('tastes', label)}
            />
          ))}
        </View>
      </View>
      <View style={styles.group}>
        <View style={styles.headingRow}>
          <Text style={styles.label}>이동 시간</Text>
          <Pressable accessibilityRole="button" hitSlop={10} testID="travel-custom-toggle"
            accessibilityState={{ expanded: customMinutes !== null }}
            onPress={() => customMinutes === null
              ? changeTravel(travel ?? defaultTravel, String((travel ?? defaultTravel).travelMinutes))
              : changeTravel(null)}>
            <Text style={styles.optional}>{customMinutes === null ? '직접 입력' : '제한 해제'}</Text>
          </Pressable>
        </View>
        <TravelPicker value={travel} custom={customMinutes} invalid={invalidTime}
          onChange={changeTravel} />
      </View>
      <View style={styles.group}>
        <View style={styles.headingRow}>
          <Text style={styles.label}>추가 요청</Text><Text style={styles.optional}>선택</Text>
        </View>
        <View style={styles.request}>
          <TextInput
            testID="recommend-query"
            accessibilityLabel="추천 요청"
            value={request.query}
            onChangeText={query => {
              changeConditions();
              setRequest(previous => ({ ...previous, query }));
            }}
            placeholder="예) 콘센트 있고 조용한 곳 추천해줘"
            placeholderTextColor={tokens.v2.faint}
            multiline
            editable={!listening}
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
      <RecommendationEmptyDialog visible={empty} onClose={() => setEmpty(false)} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  // 05: 제목 → 12 → 가격판 → 24 → 질문 묶음(라벨 → 8 → 칩)이 20씩 띄워진다. 버튼은 탭 바 위에 고정한다.
  content: { gap: tokens.space.page, flexGrow: 1, paddingTop: 14, paddingBottom: tokens.space.card },
  top: { gap: tokens.space.md },
  firstGroup: { marginTop: tokens.space.xs },
  headingRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  heading: { fontFamily: tokens.font, color: tokens.ink, fontWeight: '800', fontSize: 22, lineHeight: 28.6, letterSpacing: -0.55 },
  optional: { fontFamily: tokens.fontMedium, color: tokens.muted, fontSize: 13, lineHeight: 18.85, letterSpacing: -0.18 },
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
  group: { gap: tokens.space.sm },
  label: {
    color: tokens.textSecondary,
    fontSize: 14,
    fontWeight: '700',
    lineHeight: 20.3,
    letterSpacing: -0.18,
  },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  confirmation: { paddingHorizontal: tokens.space.md, paddingVertical: 10, backgroundColor: tokens.greenLight, borderRadius: 14 },
  confirmationText: { fontFamily: tokens.fontSemibold, fontSize: 14, lineHeight: 20, color: tokens.green },
  cancel: { textAlign: 'center', color: tokens.green, fontFamily: tokens.fontSemibold, fontSize: 15, padding: 6 },
  cta: { gap: tokens.space.sm, paddingHorizontal: tokens.space.page, paddingVertical: tokens.space.md, backgroundColor: tokens.bg },
});
