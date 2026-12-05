import React, { useRef, useState } from 'react';
import {
  Keyboard,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { Search, X } from 'lucide-react-native';
import type { RootStackScreenProps } from '../../navigation/types';
import { Button, Notice, Screen, tokens } from '../../app/ui';
import { fonts } from '../../components/map/ExploreParts';
import { useExploreSession } from './exploreSession';

// 지도 검색창(02 · 02-C)과 같은 모양의 입력 화면입니다. 검색하면 기존 지도로 돌아가 장소로 옮깁니다.
export default function PlaceSearchScreen({
  navigation,
}: RootStackScreenProps<'PlaceSearch'>) {
  const input = useRef<React.ElementRef<typeof TextInput>>(null);
  const [query, setQuery] = useState(useExploreSession.getState().placeName);
  const [error, setError] = useState<string | null>(null);
  const search = () => {
    if (!query.trim()) {
      setError('검색할 카페·메뉴·지역을 입력해 주세요.');
      input.current?.focus();
      return;
    }
    Keyboard.dismiss();
    useExploreSession.getState().search(query);
    navigation.popTo('Map');
  };
  return (
    <Screen
      navigation={navigation}
      title="지역 검색"
      scroll={false}
      contentStyle={styles.canvas}
    >
      <View style={styles.content}>
        <View style={styles.search}>
          <Search size={20} color={tokens.ink} strokeWidth={2} />
          <TextInput
            ref={input}
            testID="place-search-input"
            accessibilityLabel="카페 메뉴 지역 검색"
            autoFocus
            value={query}
            onChangeText={value => {
              setQuery(value);
              setError(null);
            }}
            onSubmitEditing={search}
            placeholder="카페·메뉴·지역 검색 (예: 행신역)"
            placeholderTextColor={tokens.v2.faint}
            returnKeyType="search"
            style={[fonts.p500, styles.input]}
          />
          {!!query && (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="검색어 지우기"
              onPress={() => setQuery('')}
              hitSlop={8}
              style={styles.clear}
            >
              <X size={16} color={tokens.v2.label} strokeWidth={2} />
            </Pressable>
          )}
        </View>
        <Text style={[fonts.p400, styles.guide]}>
          역이나 동네를 검색하면 해당 장소로 지도가 이동해요.
        </Text>
        {error ? <Notice>{error}</Notice> : null}
        <Button label="지도에서 찾기" onPress={search} style={styles.action} textStyle={styles.actionText} />
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  canvas: { padding: 0, paddingHorizontal: 0, paddingTop: 0, paddingBottom: 0, gap: 0 },
  content: { paddingHorizontal: 16, paddingTop: 8, gap: 14 },
  search: {
    height: 54,
    borderRadius: 18,
    backgroundColor: tokens.white,
    flexDirection: 'row',
    alignItems: 'center',
    paddingLeft: 16,
    paddingRight: 13,
    gap: 10,
    elevation: 6,
    shadowColor: tokens.ink,
    shadowOffset: { width: 0, height: 12 },
    shadowOpacity: 0.12,
    shadowRadius: 32,
  },
  input: {
    flex: 1,
    fontSize: 16,
    letterSpacing: -0.18,
    color: tokens.ink,
    paddingVertical: 0,
  },
  clear: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: tokens.v2.pale,
    alignItems: 'center',
    justifyContent: 'center',
  },
  guide: {
    marginHorizontal: 4,
    color: tokens.v2.muted,
    lineHeight: 19,
    fontSize: 13,
    letterSpacing: -0.18,
  },
  action: { marginHorizontal: 4, borderRadius: 16 },
  actionText: { letterSpacing: -0.34 },
});
