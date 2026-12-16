import React, { useEffect, useRef, useState } from 'react';
import {
  Alert,
  Keyboard,
  KeyboardAvoidingView,
  Modal,
  Platform,
  ScrollView,
  StyleSheet,
  TextInput,
  View,
} from 'react-native';
import { CoffeeLoading } from '../../components/common/CoffeeLoading';
import { Pressable } from '../../components/common/Pressable';
import { getApiBaseUrl } from '../../api/client';
import { native } from '../../app/native';
import { queryClient } from '../../app/queryClient';
import { useSessionStore } from '../../store/sessionStore';
import { sizeLabel, temperatureLabel } from '../map/exploreLogic';
import { koreanDealTime, parseDealTime, moveDealStart } from './dealForm';
import { DealField, DealMenuPicker, DealTimePicker, dealMenuName } from './DealPicker';
import { useOwnerApi, useOwnerDemo, useOwnerResource } from './ownerDemoScope';
import { Board, Button, Empty, Field, Screen, SheetBottomInset, formatMoney, tokens } from '../../app/ui';
import type {
  Deal,
  DealInput,
  Menu,
  MenuInput,
  OwnerDashboard,
} from '../../app/domain';
import type { RootStackScreenProps } from '../../navigation/types';
import { BadgeCheck, Camera, Megaphone, Plus, Search } from 'lucide-react-native';
import { Asset, P, Row, Tag, Txt, ownerType as t, s } from './ownerUi';
import { ActionButton, MenuToggle } from './menuBoard/MenuBoardParts';
import { getMenuCategory, MENU_CATEGORIES, type MenuCategory } from '../cafe/menuCategory';

type DealChoice = 'menu' | 'startsAt' | 'endsAt';
const timeLabels = { startsAt: '시작 시간 (한국 시간)', endsAt: '종료 시간 (한국 시간)' };

type Draft = Omit<MenuInput, 'caffeineMg'> & { id?: string; caffeineText: string };
const blank: Draft = {
  name: '',
  category: 'COFFEE',
  size: 'Regular',
  temperature: 'ICE',
  price: 0,
  caffeineText: '',
  available: true,
};
function dealDraft(menu?: Menu, deal?: Deal) {
  const price = deal?.price ?? menu?.price;
  const now = Date.now();
  return {
    id: deal?.id,
    revision: deal?.revision,
    menuId: deal?.menuId ?? menu?.id ?? '',
    originalPrice: deal?.originalPrice ?? menu?.price ?? 0,
    price: price == null ? '' : String(price),
    stock: String(deal?.stock ?? 1),
    startsAt: koreanDealTime(deal?.startsAt ?? now),
    endsAt: koreanDealTime(deal?.endsAt ?? now + 15 * 60000),
    active: deal?.active ?? true,
  };
}

export default function OwnerMenusScreen({
  navigation,
  route,
}: RootStackScreenProps<'OwnerMenus'>) {
  const api = useOwnerApi();
  const demo = useOwnerDemo();
  const dashboard = useOwnerResource<OwnerDashboard>('/api/owner/dashboard', {
    cafeId: route.params?.cafeId,
  });
  const cafeId = route.params?.cafeId ?? dashboard.data?.cafes[0]?.id;
  const menus = useOwnerResource<Menu[]>(
    `/api/cafes/${encodeURIComponent(cafeId ?? '')}/menus`,
    undefined,
    !!cafeId,
  );
  const deals = useOwnerResource<Deal[]>('/api/owner/deals', { cafeId }, !!cafeId);
  const [search, setSearch] = useState(''),
    [categoryFilter, setCategoryFilter] = useState<MenuCategory | '전체' | '품절'>('전체'),
    [searchOpen, setSearchOpen] = useState(false),
    [changes, setChanges] = useState<Record<string, Partial<MenuInput>>>({});
  const [editor, setEditor] = useState<Draft | null>(null),
    [error, setError] = useState<string | null>(null),
    [busy, setBusy] = useState(false);
  const [choice, setChoice] = useState<DealChoice | null>(null);
  const caffeineText = editor?.caffeineText.trim() ?? '';
  const enteredCaffeineMg = caffeineText ? Number(caffeineText) : null;
  const caffeineSelection = editor?.caffeinePresent
    ?? (enteredCaffeineMg === null || !Number.isFinite(enteredCaffeineMg) ? null : enteredCaffeineMg > 0);
  const firstMenu = menus.data?.find(menu => menu.available !== false);
  // 점주센터에서 바로 등록할 때는 메뉴 응답을 기다리는 동안에도 같은 편집창을 유지한다.
  const [dealEditor, setDealEditor] = useState<ReturnType<typeof dealDraft> | null>(
    () => route.params?.mode === 'event' ? dealDraft(firstMenu) : null,
  );
  const waitingForMenu = !!dealEditor && !dealEditor.menuId;
  const dealWorking = useRef(false);
  const dealKey = useRef<string | null>(null);
  useEffect(() => {
    if (waitingForMenu && firstMenu) {
      setDealEditor(current => current && !current.menuId ? {
        ...current,
        menuId: firstMenu.id,
        originalPrice: firstMenu.price,
        price: String(firstMenu.price),
      } : current);
    }
  }, [waitingForMenu, firstMenu]);
  const count = Object.keys(changes).length;
  function refresh() {
    menus.reload();
    deals.reload();
    dashboard.reload();
  }
  // 메뉴판으로 갱신을 반영하고 돌아오면 목록을 다시 불러옵니다.
  const refreshedAt = route.params?.refreshedAt;
  useEffect(() => {
    if (refreshedAt) {
      menus.reload();
      dashboard.reload();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [refreshedAt]);
  const selectedCafe = dashboard.data?.cafes.find(cafe => cafe.id === cafeId);
  async function saveChanges() {
    setBusy(true);
    setError(null);
    try {
      for (const [id, value] of Object.entries(changes)) {
        if (
          value.price !== undefined &&
          (!Number.isInteger(value.price) || value.price < 1)
        )
          throw new Error('가격은 1원 이상의 정수로 입력해 주세요.');
        const original = menus.data?.find(menu => menu.id === id);
        if (!original)
          throw new Error('메뉴 정보가 변경되었습니다. 다시 불러와 주세요.');
        const input = { ...value, revision: original.revision };
        await api.patch<Menu>(
          `/api/owner/menus/${encodeURIComponent(id)}`,
          input,
        );
        setChanges(old => {
          const next = { ...old };
          delete next[id];
          return next;
        });
      }
      refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : '저장하지 못했습니다.');
    } finally {
      setBusy(false);
    }
  }
  async function saveMenu() {
    if (!editor || !cafeId) return;
    setBusy(true);
    setError(null);
    try {
      if (!editor.name.trim()) throw new Error('메뉴 이름을 입력해 주세요.');
      if (!Number.isInteger(editor.price) || editor.price < 1)
        throw new Error('가격은 1원 이상의 정수로 입력해 주세요.');
      const { id, caffeineText: rawCaffeine, ...data } = editor;
      const caffeineMg = data.caffeinePresent === false || !rawCaffeine.trim() ? null : Number(rawCaffeine);
      if (caffeineMg !== null && (!Number.isFinite(caffeineMg) || caffeineMg < 0 ||
        caffeineMg > 2000 || Number(caffeineMg.toFixed(3)) !== caffeineMg))
        throw new Error('카페인 함량은 0~2000 mg 범위에서 소수점 셋째 자리까지 입력해 주세요.');
      if (data.caffeinePresent === true && caffeineMg === 0)
        throw new Error('카페인 포함 여부와 함량이 일치하는지 확인해 주세요.');
      if (id) {
        const original = menus.data?.find(menu => menu.id === id);
        if (!original)
          throw new Error('메뉴 정보가 변경되었습니다. 다시 불러와 주세요.');
        await api.patch<Menu>(`/api/owner/menus/${encodeURIComponent(id)}`, {
          ...data,
          caffeineMg: caffeineMg === original.caffeineMg ||
            (data.caffeinePresent === false && original.caffeinePresent === false) ? undefined : caffeineMg,
          caffeinePresent: data.caffeinePresent === original.caffeinePresent ? undefined : data.caffeinePresent,
        });
      } else
        await api.post<Menu>(
          `/api/owner/cafes/${encodeURIComponent(cafeId)}/menus`,
          { ...data, caffeineMg },
        );
      setEditor(null);
      refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : '메뉴를 저장하지 못했습니다.');
    } finally {
      setBusy(false);
    }
  }
  async function removeMenu() {
    if (!editor?.id) return;
    setBusy(true);
    try {
      await api.delete(`/api/owner/menus/${encodeURIComponent(editor.id)}`);
      setEditor(null);
      refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : '삭제하지 못했습니다.');
    } finally {
      setBusy(false);
    }
  }
  function openDeal(deal?: Deal) {
    dealKey.current = null;
    if (!firstMenu && !deal) {
      setError('판매 중인 메뉴를 먼저 등록해 주세요.');
      return;
    }
    setError(null);
    setDealEditor(dealDraft(firstMenu, deal));
  }
  const selectedMenu = menus.data?.find(menu => menu.id === dealEditor?.menuId);
  function choose(field: DealChoice) {
    Keyboard.dismiss();
    setError(null);
    setChoice(field);
  }
  function closeDeal() {
    if (dealWorking.current) return;
    if (choice) return setChoice(null);
    setError(null);
    setDealEditor(null);
  }
  async function saveDeal() {
    if (!dealEditor?.menuId || !cafeId || dealWorking.current) return;
    dealWorking.current = true;
    setBusy(true);
    setError(null);
    try {
      const price = Number(dealEditor.price),
        stock = Number(dealEditor.stock);
      if (!/^\d+$/.test(dealEditor.price) || price < 1 || price > 1000000)
        throw new Error('판매 가격은 1원부터 1,000,000원까지 입력해 주세요.');
      if (price > dealEditor.originalPrice)
        throw new Error('판매 가격은 정가 ' + formatMoney(dealEditor.originalPrice) + ' 이하여야 해요.');
      if (!/^\d+$/.test(dealEditor.stock) || stock > 100000)
        throw new Error('재고는 0개부터 100,000개까지 입력해 주세요.');
      const startsAt = parseDealTime(dealEditor.startsAt);
      const endsAt = parseDealTime(dealEditor.endsAt);
      if (Date.parse(endsAt) <= Math.max(Date.parse(startsAt), Date.now()))
        throw new Error('종료 시간은 시작 시간과 현재 시간보다 늦어야 해요.');
      const data: DealInput & { revision?: number; idempotencyKey?: string } = {
        revision: dealEditor.revision,
        cafeId,
        menuId: dealEditor.menuId,
        price,
        stock,
        startsAt,
        endsAt,
        active: dealEditor.active,
      };
      if (dealEditor.id)
        await api.patch<Deal>(
          `/api/owner/deals/${encodeURIComponent(dealEditor.id)}`,
          data,
        );
      else {
        dealKey.current ??= await native.randomHex(20);
        data.idempotencyKey = dealKey.current;
        await api.post<Deal>('/api/owner/deals', data);
      }
      setDealEditor(null);
      refresh();
    } catch (e) {
      setError(
        e instanceof Error ? e.message : '이벤트를 저장하지 못했습니다.',
      );
    } finally {
      dealWorking.current = false;
      setBusy(false);
    }
  }
  async function endDeal() {
    if (!dealEditor?.id || dealWorking.current) return;
    const dealId = dealEditor.id;
    const pathId = encodeURIComponent(dealId);
    const baseUrl = getApiBaseUrl();
    const account = useSessionStore.getState().user?.id ?? 'anonymous';
    dealWorking.current = true;
    setBusy(true);
    setError(null);
    try {
      await api.delete(`/api/owner/deals/${pathId}`);
      deals.updateData(current => current.filter(deal => deal.id !== dealId));
      setDealEditor(null);
      if (!demo) {
        void queryClient.invalidateQueries({
          predicate: ({ queryKey: [kind, server, user, path] }) =>
            kind === 'coffee-api' && server === baseUrl && (
              path === '/api/events' || path === '/api/deals' || path === `/api/deals/${pathId}` ||
              (user === account && (path === '/api/owner/dashboard' || path === '/api/owner/deals'))
            ),
        });
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : '종료하지 못했습니다.');
    } finally {
      dealWorking.current = false;
      setBusy(false);
    }
  }
  const activeDeals = deals.data?.filter(d => d.cafeId === cafeId) ?? [];
  const liveDeals = activeDeals.filter(
    d =>
      d.active &&
      d.stock > 0 &&
      Date.parse(d.startsAt) <= Date.now() &&
      Date.parse(d.endsAt) > Date.now(),
  );
  const visibleMenus = (menus.data ?? []).filter(menu => menu.name.includes(search));
  const menusLoading = menus.loading || (!cafeId && dashboard.loading);
  const dealLocked = busy || waitingForMenu;
  const matches = (menu: Menu, filter: typeof categoryFilter) =>
    filter === '전체' || (filter === '품절' ? (changes[menu.id]?.available ?? menu.available) === false : getMenuCategory(menu) === filter);
  const filters = ['전체', ...MENU_CATEGORIES, '품절'] as const;
  function openBoardUpdate() {
    if (!selectedCafe) return;
    navigation.navigate('MenuBoardCapture', {
      mode: 'update',
      cafe: {
        id: selectedCafe.id,
        name: selectedCafe.name,
        address: selectedCafe.address,
      },
    });
  }
  return (
    <Screen
      navigation={navigation}
      title="메뉴·가격 관리"
      headerTone="dark"
      headerRight={
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={searchOpen ? '메뉴 검색 닫기' : '메뉴 검색 열기'}
          accessibilityState={{ expanded: searchOpen }}
          onPress={() => {
            if (searchOpen) setSearch('');
            setSearchOpen(open => !open);
          }}
          style={styles.headerAction}
          hitSlop={8}
        >
          <Search size={20} color={tokens.white} />
        </Pressable>
      }
      contentStyle={styles.content}
      footer={
        <View style={styles.footer}>
          <Button
            testID="owner-save-menu-changes"
            label={count ? '바꾼 ' + count + '건 저장하기' : '변경 사항 저장'}
            loading={busy}
            disabled={!count}
            onPress={() => {
              void saveChanges();
            }}
            style={styles.save}
            textStyle={styles.saveLabel}
          />
          <Txt size={13} color={tokens.muted} style={styles.footerNote}>
            저장하면 지도와 가격 비교에 바로 반영돼요
          </Txt>
        </View>
      }
    >
      {/* 저장하지 않은 수정이 있으면 반영 안내(14)를, 없으면 메뉴판으로 한 번에 갱신하는 카드(14-6)를 맨 위에 둡니다.
          저장 전 수정과 메뉴판 갱신이 섞이지 않게 둘 중 하나만 보여 줍니다. */}
      {count ? (
        <View style={styles.notice}>
          <BadgeCheck size={18} color={tokens.owner.noticeInk} style={styles.noticeIcon} />
          <Txt size={14} color={tokens.owner.noticeInk} style={styles.noticeText}>
            바꾼 가격에는 ‘점주 확인’ 표시와 확인 날짜가 손님에게 같이 보여요
          </Txt>
        </View>
      ) : (
        <Pressable
          accessibilityRole="button"
          testID="owner-menus-board-update"
          disabled={!selectedCafe}
          onPress={openBoardUpdate}
        >
          <Board style={styles.boardCard}>
            <View style={styles.boardIcon}>
              <Camera size={20} color={tokens.deal} />
            </View>
            <View style={s.grow}>
              <Txt size={15} color={tokens.white} style={[t.p800, styles.boardTitle]}>
                메뉴판이 바뀌었나요?
              </Txt>
              <Txt size={13} color={tokens.v2.onBoardSubtle} style={styles.boardText}>
                사진 한 장으로 바뀐 가격만 골라 반영해요
              </Txt>
            </View>
            <View style={styles.boardAction}>
              <Txt size={13} bold style={styles.smallLabel}>
                수정
              </Txt>
            </View>
          </Board>
        </Pressable>
      )}
      {searchOpen && (
        <Row style={styles.search}>
          <Search size={18} color={tokens.muted} />
          <TextInput
            accessibilityLabel="메뉴 검색"
            placeholder="메뉴 검색"
            value={search}
            onChangeText={setSearch}
            autoFocus
            placeholderTextColor={tokens.muted}
            style={styles.searchInput}
          />
        </Row>
      )}
      {(dashboard.error || menus.error || deals.error) && (
        <Empty
          message={dashboard.error ?? menus.error ?? deals.error!}
          onRetry={refresh}
        />
      )}
      <View style={styles.listGroup}>
        {menusLoading && <CoffeeLoading label="메뉴를 불러오는 중" />}
        {menus.data && (
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            style={styles.chips}
            contentContainerStyle={styles.filters}
          >
            {filters.map(filter => {
              const active = categoryFilter === filter;
              return (
                <Pressable
                  accessibilityRole="button"
                  accessibilityState={{ selected: active }}
                  key={filter}
                  onPress={() => setCategoryFilter(filter)}
                  style={[styles.filter, active && styles.filterActive]}
                >
                  <Txt
                    size={13.5}
                    color={active ? tokens.white : tokens.textSecondary}
                    style={[t.p600, styles.filterLabel]}
                  >
                    {filter === '에이드·음료' ? '음료' : filter}{' '}
                    {visibleMenus.filter(menu => matches(menu, filter)).length}
                  </Txt>
                </Pressable>
              );
            })}
          </ScrollView>
        )}
        <View>
          {visibleMenus
            .filter(menu => matches(menu, categoryFilter))
            .map((menu, index) => {
              const change = changes[menu.id],
                m = { ...menu, ...change },
                soldOut = m.available === false,
                priceChanged = change?.price !== undefined;
              return (
                <Row
                  key={menu.id}
                  style={[styles.menuRow, index > 0 && styles.menuDivider]}
                >
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={`${menu.name} 상세 수정`}
                    onPress={() => {
                      setError(null);
                      setEditor({
                        ...m,
                        caffeineText: m.caffeinePresent === false || m.caffeineMg == null ? '' : String(m.caffeineMg),
                      });
                    }}
                    style={[s.grow, soldOut && styles.soldOut]}
                  >
                    <Row style={styles.menuNameRow}>
                      <Txt size={16} style={[t.p800, styles.menuName]}>
                        {m.name}
                      </Txt>
                      {change ? (
                        <Tag tone="amber">바꿈</Tag>
                      ) : soldOut ? (
                        <Tag tone="gray">품절</Tag>
                      ) : null}
                    </Row>
                    <Txt size={13} color={tokens.muted} style={styles.menuMeta}>
                      {[m.size && sizeLabel(m.size), m.temperature && temperatureLabel(m.temperature)].filter(Boolean).join(' · ')}
                      {priceChanged ? ` · 이전 ${formatMoney(menu.price)}` : ''}
                    </Txt>
                  </Pressable>
                  <View
                    style={[
                      styles.price,
                      priceChanged && styles.priceChanged,
                      soldOut && styles.soldOut,
                    ]}
                  >
                    <TextInput
                      accessibilityLabel={`${menu.name} 가격`}
                      keyboardType="number-pad"
                      value={m.price ? m.price.toLocaleString('ko-KR') : ''}
                      onChangeText={value =>
                        setChanges(old => ({
                          ...old,
                          [menu.id]: {
                            ...old[menu.id],
                            price: Number(value.replace(/[^0-9]/g, '')),
                          },
                        }))
                      }
                      style={styles.priceInput}
                    />
                    <Txt size={12} color={tokens.muted} style={t.p700}>
                      원
                    </Txt>
                  </View>
                  <MenuToggle
                    value={!soldOut}
                    label={`${menu.name} 판매`}
                    onChange={available =>
                      setChanges(old => ({
                        ...old,
                        [menu.id]: { ...old[menu.id], available },
                      }))
                    }
                  />
                </Row>
              );
            })}
          {menus.data?.length === 0 && (
            <Txt color={tokens.muted} style={styles.empty}>
              등록된 메뉴가 없습니다.
            </Txt>
          )}
        </View>
        <ActionButton
          label="메뉴 추가"
          tone="white"
          size="medium"
          icon={Plus}
          disabled={!cafeId}
          onPress={() => {
            setError(null);
            setEditor({ ...blank });
          }}
        />
      </View>
      <View style={styles.eventCard}>
        <Megaphone size={20} color={tokens.ink} />
        <View style={s.grow}>
          <Txt size={15} bold style={styles.eventTitle}>
            진행 중인 이벤트 {liveDeals.length}개
          </Txt>
          <Txt size={13} color={tokens.muted} style={styles.eventText}>
            {activeDeals[0]
              ? dealSummary(activeDeals[0])
              : '타임딜을 등록해 보세요'}
          </Txt>
        </View>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={activeDeals.length ? '이벤트 수정' : '이벤트 등록'}
          onPress={() => openDeal(activeDeals[0])}
          style={styles.eventButton}
        >
          <Txt size={13} bold style={styles.smallLabel}>
            {activeDeals.length ? '수정' : '등록'}
          </Txt>
        </Pressable>
      </View>
      {activeDeals.slice(1).map(d => (
        <Button
          key={d.id}
          label={`${d.menuName} · 재고 ${d.stock}개 수정`}
          variant="outline"
          onPress={() => openDeal(d)}
        />
      ))}
      {!!activeDeals.length && (
        <Button
          label="새 타임딜 등록"
          variant="quiet"
          onPress={() => openDeal()}
        />
      )}
      {error && !editor && !dealEditor && (
        <Txt size={12} color={P.red}>
          {error}
        </Txt>
      )}
      <Modal
        transparent
        visible={!!editor}
        onRequestClose={() => setEditor(null)}
      >
        <KeyboardAvoidingView
          style={styles.dim}
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        >
          <View style={styles.sheet}>
            <ScrollView keyboardShouldPersistTaps="handled">
              <View style={{ gap: 14 }}>
                <Txt size={19} bold>
                  {editor?.id ? '메뉴 수정' : '메뉴 추가'}
                </Txt>
                <Field
                  label="메뉴 이름"
                  value={editor?.name ?? ''}
                  onChangeText={name =>
                    setEditor(v => (v ? { ...v, name } : v))
                  }
                />
                <Field
                  label="크기"
                  value={sizeLabel(editor?.size ?? '')}
                  onChangeText={size =>
                    setEditor(v => (v ? { ...v, size } : v))
                  }
                />
                <Txt size={13} bold>
                  메뉴 분류
                </Txt>
                <Row style={{ flexWrap: 'wrap' }}>
                  {(
                    [
                      ['COFFEE', '커피'],
                      ['LATTE', '라떼'],
                      ['DECAF', '디카페인'],
                      ['TEA', '차'],
                      ['ETC', '기타'],
                    ] as const
                  ).map(([category, label]) => (
                    <Pressable
                      key={category}
                      accessibilityRole="button"
                      accessibilityLabel={`메뉴 분류 ${label}`}
                      accessibilityState={{
                        selected: editor?.category === category,
                      }}
                      onPress={() =>
                        setEditor(value =>
                          value ? { ...value, category } : value,
                        )
                      }
                      style={[
                        styles.small,
                        editor?.category === category && {
                          backgroundColor: P.soft,
                        },
                      ]}
                    >
                      <Txt size={12}>{label}</Txt>
                    </Pressable>
                  ))}
                </Row>
                <Txt size={13} bold>온도</Txt>
                <Row style={{ flexWrap: 'wrap' }}>
                  {['ICE', 'HOT', ''].map(temperature => {
                    const selected = (editor?.temperature ?? '') === temperature;
                    const label = temperatureLabel(temperature) || '미표기';
                    return (
                      <Pressable
                        key={temperature}
                        accessibilityRole="radio"
                        accessibilityLabel={'온도 ' + label}
                        accessibilityState={{ checked: selected }}
                        disabled={busy}
                        onPress={() => setEditor(v => v && { ...v, temperature })}
                        style={[styles.small, selected && styles.selectedTemperature]}
                      >
                        <Txt size={13} bold={selected} color={selected ? tokens.white : P.text}>{label}</Txt>
                      </Pressable>
                    );
                  })}
                </Row>
                <Field
                  label="가격 (원)"
                  keyboardType="number-pad"
                  value={String(editor?.price ?? 0)}
                  onChangeText={price =>
                    setEditor(v =>
                      v
                        ? { ...v, price: Number(price.replace(/[^0-9]/g, '')) }
                        : v,
                    )
                  }
                />
                <Txt size={13} bold>카페인 포함 여부</Txt>
                <Row style={{ flexWrap: 'wrap' }}>
                  {([[true, '포함'], [false, '없음'], [null, '미확인']] as const).map(([presence, label]) => {
                    const selected = caffeineSelection === presence;
                    return (
                      <Pressable
                        key={label}
                        accessibilityRole="radio"
                        accessibilityLabel={'카페인 ' + label}
                        accessibilityState={{ checked: selected }}
                        disabled={busy}
                        onPress={() => setEditor(value => value && {
                          ...value,
                          caffeinePresent: presence,
                          caffeineText: presence === true && caffeineSelection !== false ? value.caffeineText : '',
                        })}
                        style={[styles.small, selected && styles.selectedTemperature]}
                      >
                        <Txt size={13} bold={selected} color={selected ? tokens.white : P.text}>{label}</Txt>
                      </Pressable>
                    );
                  })}
                </Row>
                {editor?.caffeinePresent !== false && (
                  <Field
                    label="카페인 함량 (mg, 선택)"
                    keyboardType="decimal-pad"
                    value={editor?.caffeineText ?? ''}
                    onChangeText={value => setEditor(draft => draft && { ...draft, caffeineText: value })}
                  />
                )}
                {error && <Txt color={P.red}>{error}</Txt>}
                <Button
                  label="메뉴 저장"
                  loading={busy}
                  onPress={() => {
                    void saveMenu();
                  }}
                />
                {editor?.id && (
                  <Button
                    label="메뉴 삭제"
                    variant="outline"
                    disabled={busy}
                    onPress={() =>
                      Alert.alert('메뉴 삭제', '이 메뉴를 삭제할까요?', [
                        { text: '취소', style: 'cancel' },
                        {
                          text: '삭제',
                          style: 'destructive',
                          onPress: () => {
                            void removeMenu();
                          },
                        },
                      ])
                    }
                  />
                )}
                <Button
                  label="닫기"
                  variant="quiet"
                  onPress={() => setEditor(null)}
                />
              </View>
            </ScrollView>
            <SheetBottomInset />
          </View>
        </KeyboardAvoidingView>
      </Modal>
      <Modal
        transparent
        visible={!!dealEditor}
        onRequestClose={closeDeal}
      >
        <KeyboardAvoidingView
          style={styles.dim}
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        >
          <View style={styles.sheet}>
            {dealEditor && choice === 'menu' ? (
              <DealMenuPicker
                menus={(menus.data ?? []).filter(m => m.available !== false)}
                selected={dealEditor.menuId}
                onCancel={closeDeal}
                onSelect={menu => {
                  if (menu.id !== dealEditor.menuId)
                    setDealEditor({ ...dealEditor, menuId: menu.id, price: String(menu.price), originalPrice: menu.price });
                  setChoice(null);
                }}
              />
            ) : dealEditor && choice && choice !== 'menu' ? (
              <DealTimePicker label={timeLabels[choice]} value={dealEditor[choice]}
                onCancel={closeDeal}
                onConfirm={time => {
                  setDealEditor(choice === 'startsAt'
                    ? moveDealStart(dealEditor, time)
                    : { ...dealEditor, endsAt: time });
                  setChoice(null);
                }}
              />
            ) : (
            <ScrollView keyboardShouldPersistTaps="handled">
              <View style={{ gap: 14 }}>
                <Txt size={19} bold>타임딜 · 재고 관리</Txt>
                {waitingForMenu && (menus.error || dashboard.error ? (
                  <Empty message={menus.error ?? dashboard.error!} onRetry={refresh} />
                ) : !menusLoading && !firstMenu ? (
                  <Txt color={P.red}>판매 중인 메뉴를 먼저 등록해 주세요.</Txt>
                ) : null)}
                <DealField label="대상 메뉴" loading={waitingForMenu && menusLoading}
                  value={selectedMenu && dealEditor
                    ? dealMenuName(selectedMenu) + ' · ' + formatMoney(dealEditor.originalPrice)
                    : '대상 메뉴 선택'}
                  onPress={dealEditor?.id || dealLocked ? undefined : () => choose('menu')} />
                <Field
                  label="판매 가격 (원)"
                  editable={!dealLocked}
                  keyboardType="number-pad"
                  value={dealEditor?.price ?? ''}
                  onChangeText={price =>
                    setDealEditor(v => (v ? { ...v, price } : v))
                  }
                />
                <Field
                  label="남은 재고"
                  editable={!dealLocked}
                  keyboardType="number-pad"
                  value={dealEditor?.stock ?? ''}
                  onChangeText={stock =>
                    setDealEditor(v => (v ? { ...v, stock } : v))
                  }
                />
                {(['startsAt', 'endsAt'] as const).map(field => (
                  <DealField key={field} label={timeLabels[field]} value={dealEditor?.[field] ?? ''}
                    onPress={dealLocked ? undefined : () => choose(field)} />
                ))}
                <Pressable
                  accessibilityRole="switch"
                  disabled={dealLocked}
                  accessibilityLabel="이벤트 공개"
                  accessibilityState={{ checked: dealEditor?.active }}
                  onPress={() =>
                    setDealEditor(v => (v ? { ...v, active: !v.active } : v))
                  }
                >
                  <Row>
                    <Txt>이벤트 공개</Txt>
                    <Asset
                      name={dealEditor?.active ? 'toggleOn' : 'toggleOff'}
                    />
                  </Row>
                </Pressable>
                {error && <Txt color={P.red}>{error}</Txt>}
                {dealEditor?.id && (
                  <Button
                    label="이벤트 종료"
                    variant="outline"
                    disabled={busy}
                    onPress={endDeal}
                  />
                )}
                {dealEditor?.id && error && (
                  <Button
                    label="최신 이벤트 다시 불러오기"
                    variant="outline"
                    disabled={busy}
                    onPress={async () => {
                      setBusy(true);
                      try {
                        const latest = await api.get<Deal[]>(
                          '/api/owner/deals',
                          { cafeId },
                        );
                        const current = latest.find(
                          d => d.id === dealEditor.id,
                        );
                        if (!current)
                          throw new Error('이벤트를 찾을 수 없습니다.');
                        openDeal(current);
                      } catch (e) {
                        setError(
                          e instanceof Error
                            ? e.message
                            : '이벤트를 불러오지 못했습니다.',
                        );
                      } finally {
                        setBusy(false);
                      }
                    }}
                  />
                )}
                <Button
                  label="이벤트 저장"
                  disabled={dealLocked}
                  loading={busy}
                  onPress={() => {
                    void saveDeal();
                  }}
                />
                <Button
                  label="닫기"
                  variant="quiet"
                  disabled={busy}
                  onPress={closeDeal}
                />
              </View>
            </ScrollView>
            )}
            <SheetBottomInset />
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </Screen>
  );
}
const KST_OFFSET = 9 * 60 * 60 * 1000;

// 이벤트 카드 한 줄 요약: '단호박 라떼 20% 할인 · 10/31까지' (오늘 끝나면 시각으로)
function dealSummary(deal: Deal) {
  const percent =
    deal.originalPrice > deal.price
      ? Math.round((1 - deal.price / deal.originalPrice) * 100)
      : 0;
  const until = dealUntil(deal.endsAt);
  return [
    deal.menuName + (percent > 0 ? ` ${percent}% 할인` : ''),
    until && until + '까지',
  ]
    .filter(Boolean)
    .join(' · ');
}

function dealUntil(endsAt: string) {
  const time = Date.parse(endsAt);
  if (!Number.isFinite(time)) return '';
  const end = new Date(time + KST_OFFSET).toISOString();
  const today = new Date(Date.now() + KST_OFFSET).toISOString().slice(0, 10);
  return end.slice(0, 10) === today
    ? end.slice(11, 16)
    : Number(end.slice(5, 7)) + '/' + Number(end.slice(8, 10));
}

const styles = StyleSheet.create({
  content: { paddingTop: 14, gap: tokens.space.md, flexGrow: 1 },
  headerAction: { width: 24, alignItems: 'center', justifyContent: 'center' },
  notice: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: tokens.space.compact,
    paddingHorizontal: tokens.space.card,
    paddingVertical: 14,
    borderRadius: 16,
    backgroundColor: tokens.greenLight,
  },
  noticeIcon: { marginTop: 1.5 },
  noticeText: { flex: 1, lineHeight: 21 },
  boardCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.space.md,
    padding: tokens.space.card,
    borderRadius: 18,
  },
  boardIcon: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 14,
    backgroundColor: tokens.onDarkLine,
  },
  boardTitle: { lineHeight: 21.75 },
  boardText: { lineHeight: 18.85 },
  boardAction: {
    height: 32,
    justifyContent: 'center',
    paddingHorizontal: 11,
    borderRadius: 10,
    backgroundColor: tokens.deal,
  },
  smallLabel: { lineHeight: 18.85, letterSpacing: -0.26 },
  search: {
    minHeight: 44,
    paddingHorizontal: tokens.space.md,
    gap: tokens.space.sm,
    borderRadius: 12,
    borderWidth: 1.5,
    borderColor: tokens.line,
    backgroundColor: tokens.white,
  },
  searchInput: {
    flex: 1,
    padding: 0,
    fontFamily: tokens.font,
    fontSize: 15,
    color: tokens.ink,
  },
  listGroup: { gap: tokens.space.sm },
  chips: { marginHorizontal: -tokens.space.page },
  filters: { gap: tokens.space.sm, paddingHorizontal: tokens.space.page },
  filter: {
    height: 32,
    justifyContent: 'center',
    paddingHorizontal: tokens.space.md,
    borderRadius: 16,
    borderWidth: 1.5,
    borderColor: tokens.line,
    backgroundColor: tokens.white,
  },
  filterActive: { backgroundColor: tokens.ink, borderColor: tokens.ink },
  filterLabel: { lineHeight: 19.58 },
  menuRow: { gap: tokens.space.md, paddingVertical: 14 },
  menuDivider: { borderTopWidth: 1, borderTopColor: tokens.line },
  menuNameRow: { gap: 6, flexWrap: 'wrap' },
  menuName: { flexShrink: 1, lineHeight: 23.2 },
  menuMeta: { marginTop: 1, lineHeight: 18.85 },
  soldOut: { opacity: 0.4 },
  price: {
    width: 92,
    height: 44,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    paddingHorizontal: tokens.space.compact,
    borderRadius: 12,
    borderWidth: 1.5,
    borderColor: tokens.line,
    backgroundColor: tokens.white,
  },
  priceChanged: {
    borderWidth: 2,
    borderColor: tokens.deal,
    backgroundColor: tokens.dealSoft,
  },
  priceInput: {
    flex: 1,
    padding: 0,
    textAlign: 'right',
    fontFamily: tokens.fontNumbers,
    fontSize: 20,
    color: tokens.ink,
  },
  empty: { paddingVertical: tokens.space.card },
  eventCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.space.md,
    minHeight: 68.59,
    paddingHorizontal: tokens.space.card,
    paddingVertical: 14,
    borderRadius: tokens.radius.card,
    backgroundColor: tokens.white,
  },
  eventTitle: { lineHeight: 21.75 },
  eventText: { lineHeight: 18.85 },
  eventButton: {
    height: 32,
    justifyContent: 'center',
    paddingHorizontal: 11,
    borderRadius: 10,
    backgroundColor: tokens.surfaceTint,
  },
  footer: {
    backgroundColor: tokens.sand,
    paddingHorizontal: tokens.space.page,
    paddingTop: tokens.space.md,
    paddingBottom: tokens.space.sm,
    gap: 9,
  },
  save: {
    minHeight: 56,
    borderRadius: tokens.radius.control,
    backgroundColor: tokens.ink,
  },
  saveLabel: { letterSpacing: -0.34 },
  footerNote: { textAlign: 'center', lineHeight: 18.85 },
  small: {
    borderWidth: 1,
    borderColor: P.border,
    borderRadius: 10,
    paddingHorizontal: 14,
    paddingVertical: 8,
  },
  selectedTemperature: { backgroundColor: tokens.green, borderColor: tokens.green },
  dim: {
    flex: 1,
    backgroundColor: tokens.scrim,
    justifyContent: 'flex-end',
  },
  sheet: {
    maxHeight: '90%',
    backgroundColor: P.bg,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    padding: 20,
  },
});
