import React, { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { MapPin } from 'lucide-react-native';
import { Button, Notice, Screen, tokens } from '../../app/ui';
import { native } from '../../app/native';
import type { RootStackScreenProps } from '../../navigation/types';
import { useExploreSession } from '../map/exploreSession';

export default function LocationPermissionScreen({ navigation }: RootStackScreenProps<'LocationPermission'>) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function allow() {
    if (loading) return;
    setLoading(true);
    setError(null);
    try {
      const location = await native.requestLocation();
      useExploreSession.getState().recenter(location, true);
      navigation.popTo('Map');
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : '현재 위치를 확인하지 못했습니다.');
    } finally {
      setLoading(false);
    }
  }

  return (
    <Screen navigation={navigation} header={false} contentStyle={s.body} footer={
      <View style={s.actions}>
        <Button label="위치 권한 허용하기" loading={loading} onPress={allow} />
        <Pressable testID="location-later" accessibilityRole="button" disabled={loading}
          onPress={() => navigation.navigate('PlaceSearch')} hitSlop={10}>
          <Text style={s.later}>나중에 하기</Text>
        </Pressable>
      </View>
    }>
      <View style={s.icon}><MapPin size={28} color={tokens.green} /></View>
      <Text style={s.title}>위치 권한이 필요해요</Text>
      <Text style={s.subtitle}>{'위치는 주변 카페를 찾을 때만 쓰고,\n이동 기록은 저장하지 않아요.'}</Text>
      {error && <Notice>{error}</Notice>}
    </Screen>
  );
}

const s = StyleSheet.create({
  body: { paddingTop: 112, gap: tokens.space.card },
  icon: { width: 64, height: 64, borderRadius: tokens.radius.chip, backgroundColor: tokens.greenLight, alignItems: 'center', justifyContent: 'center' },
  title: { fontFamily: tokens.fontExtrabold, color: tokens.ink, fontSize: 28, lineHeight: 36, letterSpacing: -0.84 },
  subtitle: { fontFamily: tokens.font, color: tokens.textSecondary, fontSize: 15, lineHeight: 23 },
  actions: { backgroundColor: tokens.bg, paddingHorizontal: tokens.space.page, paddingVertical: tokens.space.md, gap: tokens.space.card },
  later: { fontFamily: tokens.font, fontWeight: '700', color: tokens.textSecondary, fontSize: 16, lineHeight: 24, paddingVertical: tokens.space.sm, textAlign: 'center' },
});
