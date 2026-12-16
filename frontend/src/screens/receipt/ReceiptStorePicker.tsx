import React, { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Check } from 'lucide-react-native';
import { Pressable } from '../../components/common/Pressable';
import { useResource } from '../../app/api';
import type { Cafe, ReceiptStoreCandidate } from '../../app/domain';
import { Empty, Field, tokens } from '../../app/ui';
import { rewardStyles as s } from './RewardStyles';

// 영수증 인증 때 사용자가 확인한 방문 매장. 'none'은 등록되지 않은 매장(리뷰 불가)입니다.
export type ReceiptStoreChoice = { cafeId: string; name: string } | 'none' | null;

interface Props {
  candidates: ReceiptStoreCandidate[];
  matchedCafeId?: string;
  // 인증 매장으로 고를 수 있는(서버가 서명한) 후보. 나머지 후보는 확인용이라 리뷰를 쓸 수 없어요.
  certifiedIds?: string[];
  choice: ReceiptStoreChoice;
  onChoose: (choice: Exclude<ReceiptStoreChoice, null>) => void;
  disabled?: boolean;
}

// 서버가 영수증에서 찾은 후보를 먼저 보여 주고, 없으면 등록 매장을 검색해 고르게 합니다.
const REVIEW_UNAVAILABLE = '구매 기록에만 남아요 · 리뷰 불가';

export default function ReceiptStorePicker({ candidates, matchedCafeId, certifiedIds = [], choice, onChoose, disabled }: Props) {
  const [query, setQuery] = useState('');
  const search = query.trim();
  const results = useResource<Cafe[]>('/api/cafes', { query: search || undefined }, search.length > 0);
  const candidateIds = new Set(candidates.map(candidate => candidate.cafeId));
  const found = (results.data ?? []).filter(cafe => !candidateIds.has(cafe.id)).slice(0, 5);
  const option = (cafeId: string, name: string, address: string, note?: string) => {
    const active = choice !== null && choice !== 'none' && choice.cafeId === cafeId;
    return (
      <Pressable
        key={cafeId}
        accessibilityRole="radio"
        accessibilityLabel={`${name} 선택`}
        accessibilityState={{ selected: active, checked: active, disabled: !!disabled }}
        disabled={disabled}
        onPress={() => onChoose({ cafeId, name })}
        style={[st.option, active && st.active]}
      >
        <View style={s.flex}>
          <Text style={st.name}>{name}</Text>
          {!!address && <Text style={s.muted}>{address}</Text>}
          {note && <Text style={[s.muted, note !== REVIEW_UNAVAILABLE && s.green]}>{note}</Text>}
        </View>
        {active && <Check size={18} color={tokens.green} />}
      </Pressable>
    );
  };
  const none = choice === 'none';
  return (
    <View style={st.box} testID="receipt-store-picker">
      <Text style={st.title}>방문한 매장이 맞나요?</Text>
      <Text style={s.muted}>
        {candidates.some(candidate => certifiedIds.includes(candidate.cafeId))
          ? '리뷰 가능 표시가 있는 매장을 선택하면 방문이 인증돼요.'
          : '영수증에서 지점을 확인하지 못했어요. 도장은 적립되지만 리뷰를 쓰려면 매장 확인이 필요해요.'}
      </Text>
      {candidates.map(candidate => option(
        candidate.cafeId, candidate.name, candidate.address,
        certifiedIds.includes(candidate.cafeId)
          ? candidate.cafeId === matchedCafeId ? '영수증에서 찾은 매장 · 리뷰 가능' : '리뷰 가능'
          : REVIEW_UNAVAILABLE,
      ))}
      <Field
        label="다른 매장 찾기"
        value={query}
        onChangeText={setQuery}
        placeholder="매장 이름을 입력해 주세요"
        returnKeyType="search"
        editable={!disabled}
      />
      {results.error && search.length > 0 && <Empty message={results.error} onRetry={results.reload} />}
      {found.map(cafe => option(cafe.id, cafe.name, cafe.address, REVIEW_UNAVAILABLE))}
      {search.length > 0 && !results.loading && !results.error && found.length === 0 && (
        <Text style={s.muted}>검색한 매장이 없어요.</Text>
      )}
      <Pressable
        accessibilityRole="radio"
        accessibilityLabel="목록에 없는 매장이에요"
        accessibilityState={{ selected: none, checked: none, disabled: !!disabled }}
        disabled={disabled}
        onPress={() => onChoose('none')}
        style={[st.option, none && st.active]}
      >
        <View style={s.flex}>
          <Text style={st.name}>목록에 없는 매장이에요</Text>
          <Text style={s.muted}>구매 기록과 도장은 저장되지만 리뷰는 쓸 수 없어요.</Text>
        </View>
        {none && <Check size={18} color={tokens.green} />}
      </Pressable>
    </View>
  );
}

const st = StyleSheet.create({
  box: { gap: tokens.space.sm },
  title: { fontFamily: tokens.fontExtrabold, fontSize: 16, color: tokens.ink },
  name: { fontFamily: tokens.fontSemibold, fontSize: 15, color: tokens.ink },
  option: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.space.sm,
    paddingVertical: 12,
    paddingHorizontal: 14,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: tokens.line,
    backgroundColor: tokens.white,
  },
  active: { borderColor: tokens.green, borderWidth: 2 },
});
