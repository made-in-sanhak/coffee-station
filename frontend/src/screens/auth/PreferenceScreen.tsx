import React, { useState } from 'react';
import { ScrollView, View, Text, StyleSheet, StatusBar } from 'react-native';
import { Pressable } from '../../components/common/Pressable';
import { mapMenuChoices } from '../map/exploreLogic';
import { ScreenInsets } from '../../components/common/ScreenInsets';
import { Check, ChevronLeft, Coffee, CupSoda, Moon } from 'lucide-react-native';
import { Button, Chip, tokens } from '../../app/ui';
import type { UserPreferences } from '../../store/preferenceStore';

type PreferenceScreenProps = {
  onSkip: () => void;
  onStart: (preferences: UserPreferences) => void | Promise<void>;
  initialPreferences?: UserPreferences | null;
  editing?: boolean;
  saving?: boolean;
  saveError?: string | null;
};

const menus = [
  '아이스 아메리카노', '카페라떼', '콜드브루', '바닐라라떼', '카푸치노',
  '디카페인 아메리카노', '카라멜 마끼아또', '아인슈페너',
];
const sizes = ['Regular', 'Large'];
const orderMethods = ['테이크아웃', '매장 이용', '드라이브스루'];
const cafeTypes = ['저가 브랜드', '프랜차이즈', '개인 카페'];
const tastes = ['산미 적은', '고소한', '달달한', '디카페인', '우유 들어간'];
const { space, radius } = tokens;

function Choices({ title, items, selected, onChange, disabled }: {
  title: string;
  items: string[];
  selected: string[];
  onChange: (item: string) => void;
  disabled: boolean;
}) {
  return (
    <View style={s.section}>
      <Text style={s.sectionHeading}>{title}</Text>
      <View style={s.chips}>
        {items.map(item => <Chip key={item} label={item} disabled={disabled} selected={selected.includes(item)} onPress={() => onChange(item)} />)}
      </View>
    </View>
  );
}

const toggle = (items: string[], item: string) =>
  items.includes(item) ? items.filter(value => value !== item) : [...items, item];

export default function PreferenceScreen({
  onSkip, onStart, initialPreferences, editing = false, saving = false, saveError,
}: PreferenceScreenProps) {
  const [step, setStep] = useState(1);
  const [brands, setBrands] = useState(initialPreferences?.brands ?? []);
  // 개인 취향은 여덟 가지 모두 보존하고, 지도 기본 표시만 가격 조회가 가능한 메뉴에 붙인다.
  const mapDefault = mapMenuChoices(brands)[0];
  const [size, setSize] = useState(initialPreferences?.size ?? '');
  const [orderMethod, setOrderMethod] = useState(initialPreferences?.orderMethod ?? '');
  const [cafeType, setCafeType] = useState(initialPreferences?.cafeType ?? '');
  const [selectedTastes, setTastes] = useState(initialPreferences?.tastes ?? []);

  function next() {
    if (editing || step === 3) return onStart({ brands, size, orderMethod, cafeType, tastes: selectedTastes });
    setStep(step + 1);
  }

  return (
    <ScreenInsets style={s.safe} edges={['top', 'bottom']}>
      <StatusBar barStyle="dark-content" />
      <View style={s.header}>
        <Pressable accessibilityRole="button" accessibilityLabel="이전 화면" hitSlop={8} disabled={saving}
          onPress={() => editing || step === 1 ? onSkip() : setStep(step - 1)}>
          <ChevronLeft size={24} color={tokens.ink} />
        </Pressable>
        {editing && <Text style={s.headerTitle}>커피 취향 수정</Text>}
        <Pressable accessibilityRole="button" hitSlop={8} disabled={saving} onPress={onSkip}>
          <Text style={s.skip}>{editing ? '취소' : '건너뛰기'}</Text>
        </Pressable>
      </View>
      <ScrollView contentContainerStyle={s.body} showsVerticalScrollIndicator={false}>
        {!editing && <View style={s.progress}>
          {[1, 2, 3].map(number => <View key={number} style={[s.step, number <= step && s.stepActive]} />)}
          <Text style={s.stepLabel}>{step}/3</Text>
        </View>}
        {(editing || step === 1) && (
          <>
            <Text style={s.title}>{'자주 마시는 메뉴를\n골라 주세요'}</Text>
            <Text style={s.subtitle}>{'지도에서는 아메리카노와 카페라떼 중\n먼저 고른 메뉴의 가격을 보여 드려요.'}</Text>
            <View style={s.tiles}>
              {menus.map((item, index) => {
                const active = brands.includes(item);
                const Icon = index === 5 ? Moon : index === 0 || index === 2 ? CupSoda : Coffee;
                const label = index === 0 ? '아메리카노' : index === 6 ? '카라멜 마키아또' : item;
                const first = active && mapDefault === label;
                return (
                  <Pressable key={item} accessibilityRole="button" accessibilityState={{ selected: active, disabled: saving }}
                    accessibilityLabel={label} disabled={saving} onPress={() => setBrands(toggle(brands, item))}
                    style={[s.tile, active && s.tileActive]}>
                    <View style={s.tileTop}>
                      <View style={s.tileLead}>
                        <Icon size={24} color={active ? tokens.white : tokens.ink} />
                        {first && <Text style={s.first}>지도 기본</Text>}
                      </View>
                      <View style={[s.check, active && s.checkActive]}>{active && <Check size={16} color={tokens.ink} />}</View>
                    </View>
                    <Text numberOfLines={1} adjustsFontSizeToFit style={[s.menu, active && s.menuActive]}>{label}</Text>
                  </Pressable>
                );
              })}
            </View>
          </>
        )}
        {(editing || step === 2) && (
          <>
            {!editing && <Text style={s.title}>주로 어떻게 드세요?</Text>}
            <Choices title="사이즈 (하나만 선택 가능)" items={sizes} selected={[size]}
              onChange={item => setSize(item === size ? '' : item)} disabled={saving} />
            <Choices title="주로 이용하는 방식 (하나만 선택 가능)" items={orderMethods} selected={[orderMethod]}
              onChange={item => setOrderMethod(item === orderMethod ? '' : item)} disabled={saving} />
          </>
        )}
        {(editing || step === 3) && (
          <>
            {!editing && <Text style={s.title}>좋아하는 커피 취향을 골라 주세요</Text>}
            <Choices title="선호 카페 유형 (하나만 선택 가능)" items={cafeTypes} selected={[cafeType]}
              onChange={item => setCafeType(item === cafeType ? '' : item)} disabled={saving} />
            <Choices title="취향 (여러 개 선택 가능)" items={tastes} selected={selectedTastes}
              onChange={item => setTastes(toggle(selectedTastes, item))} disabled={saving} />
          </>
        )}
      </ScrollView>
      <View style={s.footer}>
        {saveError && <Text accessibilityRole="alert" style={s.error}>{saveError}</Text>}
        {!editing && step === 1 ? (
          // 01-B: '다음' 옆에 고른 개수를 작은 알약으로 붙입니다.
          <Pressable accessibilityRole="button" accessibilityLabel={`다음, ${brands.length}개 선택`}
            accessibilityState={{ disabled: saving }} disabled={saving} onPress={next}
            style={[s.next, saving && s.disabled]}>
            <Text style={s.nextLabel}>다음</Text>
            <View style={s.countPill}><Text style={s.countLabel}>{brands.length}개 선택</Text></View>
          </Pressable>
        ) : (
          <Button
            label={editing ? '저장하기' : step === 3 ? '시작하기' : '다음'}
            onPress={next} loading={saving} style={s.button}
          />
        )}
        {!editing && step === 1 && <Text style={s.footerNote}>사이즈·이용 방식·취향은 다음 단계에서 골라요</Text>}
      </View>
    </ScreenInsets>
  );
}

const s = StyleSheet.create({
  safe: { flex: 1, backgroundColor: tokens.bg },
  header: { height: tokens.size.header, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: space.card },
  headerTitle: { fontFamily: tokens.font, fontWeight: '700', fontSize: 17, letterSpacing: -0.18, color: tokens.ink },
  skip: { fontFamily: tokens.font, fontWeight: '700', color: tokens.muted, fontSize: 15, letterSpacing: -0.18, paddingRight: space.xs },
  body: { paddingHorizontal: space.page, paddingBottom: space.wide },
  progress: { flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 18 },
  step: { height: 4, flex: 1, borderRadius: 2, backgroundColor: tokens.line },
  stepActive: { backgroundColor: tokens.ink },
  stepLabel: { fontFamily: tokens.fontNumbers, fontSize: 16, lineHeight: 16, color: tokens.muted, marginLeft: space.xs },
  title: { fontFamily: tokens.fontExtrabold, fontSize: 28, lineHeight: 36, letterSpacing: -0.84, color: tokens.ink, marginBottom: 9 },
  subtitle: { fontFamily: tokens.font, color: tokens.textSecondary, fontSize: 15, lineHeight: 22.5, letterSpacing: -0.18, marginBottom: space.wide },
  tiles: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', rowGap: space.compact },
  // 01-B 타일: 아이콘은 왼쪽 14·위 14, 체크는 오른쪽 12·위 12, 메뉴 이름은 아래 15에 둡니다.
  tile: { flexBasis: '48.5%', minHeight: 84, backgroundColor: tokens.white, borderWidth: 1.5, borderColor: tokens.line, borderRadius: radius.tile, paddingTop: space.md, paddingRight: space.md, paddingBottom: 15, paddingLeft: 14, gap: space.sm, justifyContent: 'space-between' },
  tileActive: { backgroundColor: tokens.ink, borderColor: tokens.ink },
  tileTop: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between' },
  tileLead: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 2, flexShrink: 1 },
  menu: { fontFamily: tokens.font, fontWeight: '700', color: tokens.ink, fontSize: 15, lineHeight: 22, letterSpacing: -0.18 },
  menuActive: { color: tokens.white },
  first: { fontFamily: tokens.font, fontWeight: '700', fontSize: 12, lineHeight: 16, letterSpacing: -0.12, color: tokens.ink, backgroundColor: tokens.deal, borderRadius: 6, paddingHorizontal: 7, paddingVertical: 3, overflow: 'hidden' },
  check: { width: 24, height: 24, borderRadius: 8, borderWidth: 1.8, borderColor: tokens.textFaint, alignItems: 'center', justifyContent: 'center' },
  checkActive: { backgroundColor: tokens.deal, borderColor: tokens.deal },
  section: { gap: space.compact, marginTop: space.page },
  sectionHeading: { fontFamily: tokens.font, fontWeight: '700', fontSize: 16, color: tokens.ink },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  footer: { paddingHorizontal: space.page, paddingTop: space.md, paddingBottom: space.card, gap: space.compact },
  button: { backgroundColor: tokens.ink },
  next: { minHeight: tokens.size.action, borderRadius: radius.control, backgroundColor: tokens.ink, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: space.sm },
  nextLabel: { fontFamily: tokens.font, fontWeight: '700', fontSize: 17, letterSpacing: -0.34, color: tokens.white },
  countPill: { minHeight: 25, borderRadius: 12.5, paddingHorizontal: 9, justifyContent: 'center', backgroundColor: tokens.onDarkCard },
  countLabel: { fontFamily: tokens.font, fontWeight: '700', fontSize: 13, lineHeight: 19, letterSpacing: -0.34, color: tokens.white },
  disabled: { opacity: 0.8 },
  footerNote: { fontFamily: tokens.font, fontSize: 13, lineHeight: 19, letterSpacing: -0.18, color: tokens.muted, textAlign: 'center' },
  error: { fontFamily: tokens.font, fontSize: 13, color: tokens.errorInk, textAlign: 'center' },
});
