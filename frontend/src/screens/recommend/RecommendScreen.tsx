import React, { useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, TextInput, View } from 'react-native';
import { Button, Chip, Notice, Screen, tokens } from '../../app/ui';
import { native } from '../../app/native';
import { api } from '../../app/api';
import { usePersonalStore } from '../../store/personalStore';
import {
  DEFAULT_PREFERENCES,
  type RecommendationRequest,
} from '../../app/domain';
import type { RootStackScreenProps } from '../../navigation/types';
import {
  PageTitle,
  SocialIcon,
  SocialText as Text,
} from '../community/SocialParts';
import { makeRecommendationRequest } from './recommendModel';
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
  travel?: Pick<RecommendationRequest, 'travelMode' | 'travelMinutes'>;
};

export default function RecommendScreen({
  navigation,
}: RootStackScreenProps<'Recommend'>) {
  const preferences = usePersonalStore(state => state.preferences);
  const personalReady = usePersonalStore(state => state.hydrated);
  const onboarded = usePersonalStore(state => state.onboarded);
  const [request, setRequest] = useState<RecommendationDraft>({
    budget: undefined,
    purposes: [],
    tastes: [],
    query: '',
  });
  const [locating, setLocating] = useState(false);
  const [listening, setListening] = useState(false);
  const [hint, setHint] = useState<string | null>(null);
  const [proposal, setProposal] = useState<ProductProposal | null>(null);
  const mounted = useRef(true);
  const recording = useRef(false);
  const submitting = useRef(false);
  const inputVersion = useRef(0);
  const appliedPreferences = useRef<string | null>(null);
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
      tastes: preferences.tastes.filter(value => value === '디카페인' || value === '우유 들어간'),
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
        : [...previous[name], value],
    }));
  };
  const submit = async () => {
    if (submitting.current || recording.current) return;

    submitting.current = true;
    const submittedVersion = inputVersion.current;
    setHint(null);
    setLocating(true);

    let location = {};

    try {
      location = await native.getLocation();
    } catch {
      // 위치 권한이 없어도 검색 가능
    }

    try {
      const { budget, travel, ...criteria } = request;

      const normalizedRequest = makeRecommendationRequest({
        ...criteria,
        budget: budget ?? null,
        ...(travel ?? defaultTravel),
        ...location,
      });

      if (request.query.trim()) {
        const prepared = await api.post<ProductProposal>(
          '/api/recommendations/chat/prepare',
          {
            message: request.query.trim(),
            selectedConditions: toProductConditions(normalizedRequest),
            location: Object.keys(location).length
              ? {
                  lat: (location as { latitude: number }).latitude,
                  lng: (location as { longitude: number }).longitude,
                }
              : undefined,
          },
        );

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
    : '카페 찾기';

  return (
    <Screen
      navigation={navigation}
      tab="recommend"
      contentStyle={styles.content}
    >
      <PageTitle
        title="어떤 커피가 필요하세요?"
        subtitle="예산과 확인 가능한 메뉴 조건으로 카페를 찾아드려요"
      />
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
          placeholder="예: 5천 원 이하 디카페인 메뉴를 찾아줘"
          placeholderTextColor={tokens.muted}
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
      {hint && <Notice>{hint}</Notice>}
      {proposal?.status === 'NEEDS_CLARIFICATION' && (
        <Notice>추가 확인이 필요합니다: {proposal.unresolved.join(', ')}</Notice>
      )}
      <Notice>자연어를 입력해도 선택한 조건을 유지합니다. 문장에 명시한 예산·목적은 우선 적용하고, 취향은 선택한 항목과 합칩니다. 조건을 해제하려면 칩에서 변경해 주세요.</Notice>
      <View style={styles.group}>
        <Text style={styles.label}>예산</Text>
        <View style={styles.chips}>
          {[
            { label: '3천원 이하', value: 3000 },
            { label: '5천원 이하', value: 5000 },
            { label: '상관없음', value: null },
          ].map(item => (
            <Chip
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
        <Text style={styles.label}>이용 목적</Text>
        <View style={styles.chips}>
          {[...new Set([...purposes, ...request.purposes])].map(label => (
            <Chip
              key={label}
              label={label}
              selected={request.purposes.includes(label)}
              onPress={() => changeList('purposes', label)}
            />
          ))}
        </View>
      </View>
      <View style={styles.group}>
        <Text style={styles.label}>취향</Text>
        <View style={styles.chips}>
          {tastes.map(label => (
            <Chip
              key={label}
              label={label}
              selected={request.tastes.includes(label)}
              onPress={() => changeList('tastes', label)}
            />
          ))}
        </View>
      </View>
      <View style={styles.group}>
        <Text style={styles.label}>이동 거리</Text>
        <View style={styles.chips}>
          {[
            { label: '도보 5분', mode: 'walk' as const, minutes: 5 },
            { label: '도보 10분', mode: 'walk' as const, minutes: 10 },
            { label: '차로 10분', mode: 'drive' as const, minutes: 10 },
          ].map(item => (
            <Chip
              key={item.label}
              label={item.label}
              selected={
                request.travel?.travelMode === item.mode &&
                request.travel.travelMinutes === item.minutes
              }
              onPress={() => {
                inputVersion.current++;
                setProposal(null);
                setRequest(previous => ({
                  ...previous,
                  travel: {
                    travelMode: item.mode,
                    travelMinutes: item.minutes,
                  },
                }));
              }}
            />
          ))}
        </View>
        {request.travel ? null : (
          <Text style={styles.travelHint}>
            선택하지 않으면{' '}
            {defaultTravel.travelMode === 'walk' ? '도보' : '차로'}{' '}
            {defaultTravel.travelMinutes}분을 기준으로 찾아요.
          </Text>
        )}
      </View>
      <View style={styles.spacer} />
      {confirmedProposal && (
        <Notice>
          {`최종 검색 조건: ${confirmedProposal.conditions.maxPrice === null ? '예산 제한 없음' : `${confirmedProposal.conditions.maxPrice}원 이하`}, ${confirmedProposal.conditions.purpose === 'DRIVE_THRU' ? '드라이브스루' : '목적 제한 없음'}, ${fromProductConditions(confirmedProposal.conditions, '').tastes.join(', ') || '취향 제한 없음'}. 자연어 근거: ${Object.values(confirmedProposal.evidence).join(', ') || '없음'}`}
        </Notice>
      )}
      <Button
        label={actionLabel}
        onPress={confirmedProposal
          ? () => navigation.navigate('RecommendationResult', {
              request: fromProductConditions(confirmedProposal.conditions, request.query),
              proposalId: confirmedProposal.proposalId,
            })
          : submit}
        loading={locating}
        disabled={listening}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: { gap: 18, flexGrow: 1, paddingTop: 8, paddingBottom: 14 },
  request: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
    padding: 14,
    borderWidth: 1.5,
    borderColor: tokens.green,
    borderRadius: 16,
    backgroundColor: tokens.white,
  },
  query: {
    flex: 1,
    fontFamily: tokens.font,
    fontSize: 14,
    lineHeight: 22,
    color: tokens.text,
    minHeight: 44,
    padding: 0,
    textAlignVertical: 'top',
  },
  group: { gap: 10 },
  label: {
    color: tokens.text,
    fontSize: 14,
    fontWeight: '700',
    lineHeight: 20,
  },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  travelHint: { color: tokens.muted, fontSize: 12, lineHeight: 18 },
  spacer: { flexGrow: 1, minHeight: 2 },
});
