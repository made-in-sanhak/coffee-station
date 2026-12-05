import React, { useRef, useState } from 'react';
import { useIsFocused } from '@react-navigation/native';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import Svg, { Circle, Line, Path } from 'react-native-svg';
import { CircleAlert, Coffee, Mic, Settings } from 'lucide-react-native';
import { caffeineDailyPath, previewIntakes, saveIntakes, type CaffeineDay, type IntakeInput } from '../../api/caffeine';
import { ApiError } from '../../api/client';
import { useResource } from '../../app/api';
import type { Cafe, Menu } from '../../app/domain';
import { native } from '../../app/native';
import { Board, Button, Card, Chip, Empty, Field, Notice, Screen, tokens } from '../../app/ui';
import type { RootStackScreenProps } from '../../navigation/types';
import { useAuthStore } from '../../store/authStore';
import { useSessionStore } from '../../store/sessionStore';
import { env } from '../../utils/env';
import { isParkMockToken } from '../../integration/parkSession';
import { latteSizes, previewCaffeineSample, sampleCaffeineItems, sampleCaffeineOrder, summarizeCaffeineSample, useMockCaffeine } from '../../api/mocks/caffeine';
import { readableError } from '../community/socialModel';
import { makeCaffeineDraft, toCaffeineInput, type CaffeineDraft } from './caffeineDraft';
import { useKoreanDate } from './useKoreanDate';

function IntakeEditor({ draft, locked, change, remove, showLatteSizes, requireSize, onAmount }: {
  draft: CaffeineDraft;
  locked: boolean;
  change: (draft: CaffeineDraft) => void;
  remove: () => void;
  showLatteSizes?: boolean;
  requireSize?: boolean;
  onAmount?: (amount: number | null) => void;
}) {
  const [searching, setSearching] = useState(false);
  const [cafeQuery, setCafeQuery] = useState('');
  const [menuQuery, setMenuQuery] = useState('');
  const [cafe, setCafe] = useState<Cafe | null>(null);
  const [selection, setSelection] = useState<{ menu: Menu; cafeName: string } | null>(null);
  const menu = selection?.menu;
  const cafes = useResource<Cafe[]>('/api/cafes', { query: cafeQuery.trim() },
    searching && !cafe && !!cafeQuery.trim());
  const menus = useResource<Menu[]>(`/api/cafes/${encodeURIComponent(cafe?.id ?? '')}/menus`, undefined,
    searching && !!cafe);
  const matchingMenus = (menus.data ?? []).filter(item => item.name.replace(/\s/g, '').toLowerCase()
    .includes(menuQuery.replace(/\s/g, '').toLowerCase()));
  const choose = (item: Menu) => {
    if (locked || !cafe) return;
    setSelection({ menu: item, cafeName: cafe.name });
    setSearching(false);
    onAmount?.(item.caffeineMg);
    change({ ...draft, menuId: item.id, menuName: item.name, labelCaffeineMg: '' });
  };
  return (
    <Card style={[styles.section, requireSize && styles.attention]}>
      {menu ? (
        <Text style={styles.heading}>
          {selection.cafeName} · {menu.name} · {menu.size} {menu.temperature}
          {'\n'}{menu.caffeineMg === null ? '함량 미확인' : `1잔당 ${menu.caffeineMg}mg`}
        </Text>
      ) : (
        <Field label="음료명" value={draft.menuName} onChangeText={menuName => change({ ...draft, menuName })}
          maxLength={100} editable={!locked} />
      )}
      {showLatteSizes && (
        <>
          {requireSize && <Text style={styles.amber}>사이즈를 골라야 카페인을 계산할 수 있어요</Text>}
          <View style={styles.fields}>
            {latteSizes.map(({ label, caffeineMg }) => (
              <Chip key={label} label={label} selected={Number(draft.labelCaffeineMg) === caffeineMg}
                disabled={locked} onPress={() => change({ ...draft, labelCaffeineMg: String(caffeineMg) })} />
            ))}
          </View>
        </>
      )}
      <Button label={searching ? '메뉴 검색 닫기' : menu ? '메뉴 옵션 변경' : '매장 메뉴 찾기'}
        variant="outline" disabled={locked} onPress={() => setSearching(!searching)} />
      {searching && (cafe ? (
        <>
          <Button label={`${cafe.name} · 매장 변경`} variant="quiet" disabled={locked} onPress={() => setCafe(null)} />
          <Field label="메뉴 검색" value={menuQuery} onChangeText={setMenuQuery} maxLength={100} editable={!locked} />
          {menus.loading && <Text>메뉴를 불러오는 중입니다.</Text>}
          {menus.error && <Empty message={menus.error} onRetry={menus.reload} />}
          {menus.data && !matchingMenus.length && <Text>검색한 메뉴가 없습니다.</Text>}
          {matchingMenus.slice(0, 12).map(item => (
            <Button key={item.id} label={`${item.name} · ${item.size} ${item.temperature}`}
              variant="outline" disabled={locked} onPress={() => choose(item)} />
          ))}
          {matchingMenus.length > 12 && <Text>메뉴명으로 검색하면 더 좁혀 볼 수 있어요.</Text>}
        </>
      ) : (
        <>
          <Field label="매장 검색" value={cafeQuery} onChangeText={setCafeQuery} maxLength={100} editable={!locked} />
          {cafes.loading && <Text>매장을 불러오는 중입니다.</Text>}
          {!!cafeQuery.trim() && cafes.error && <Empty message={cafes.error} onRetry={cafes.reload} />}
          {cafes.data?.length === 0 && <Text>검색한 매장이 없습니다.</Text>}
          {cafes.data?.slice(0, 8).map(item => (
            <Button key={item.id} label={item.name} variant="outline" disabled={locked}
              onPress={() => { setCafe(item); setMenuQuery(''); }} />
          ))}
        </>
      ))}
      {menu ? <Button label="직접 입력으로 변경" variant="quiet" disabled={locked} onPress={() => {
        setSelection(null);
        setSearching(false);
        onAmount?.(null);
        change({ ...draft, menuId: undefined });
      }} /> : (
        <Field label="제품 표기 카페인(mg/잔, 선택)" value={draft.labelCaffeineMg}
          keyboardType="decimal-pad" maxLength={12} editable={!locked}
          onChangeText={labelCaffeineMg => change({ ...draft, labelCaffeineMg })} />
      )}
      <View style={styles.fields}>
        <View style={styles.shortField}>
          <Field label="수량(잔)" value={draft.quantity} keyboardType="number-pad" maxLength={3} editable={!locked}
            onChangeText={quantity => change({ ...draft, quantity })} />
        </View>
        <View style={styles.dateField}>
          <Field label="날짜" value={draft.date} placeholder="YYYY-MM-DD" maxLength={10} editable={!locked}
            onChangeText={date => change({ ...draft, date })} />
        </View>
        <View style={styles.shortField}>
          <Field label="시각(선택)" value={draft.time} placeholder={draft.defaultTime} maxLength={5} editable={!locked}
            onChangeText={time => change({ ...draft, time })} />
        </View>
      </View>
      {!draft.time.trim() && <Text>비워 두면 {draft.defaultTime}에 마신 것으로 저장해요.</Text>}
      <Button label="이 음료 빼기" variant="quiet" disabled={locked} onPress={remove} />
    </Card>
  );
}

export default function CaffeineScreen({ navigation, route }: RootStackScreenProps<'Caffeine'>) {
  const loggedIn = useSessionStore(state => !!state.accessToken);
  const previewMode = useAuthStore(state => env.useMockApi && isParkMockToken(state.accessToken));
  const focused = useIsFocused();
  const date = useKoreanDate(focused && (loggedIn || previewMode));
  const daily = useResource<CaffeineDay>(caffeineDailyPath, { date }, loggedIn);
  const mockItems = useMockCaffeine(state => state.items);
  const orderId = route?.params?.orderId;
  const recordedOrder = useMockCaffeine(state => orderId ? state.orders[orderId] : undefined);
  const day = previewMode ? summarizeCaffeineSample(date, [
    ...sampleCaffeineItems(date), ...mockItems.filter(item => item.consumedAt.startsWith(date)),
  ]) : daily.data;
  const [entryMode, setEntryMode] = useState<'voice' | 'manual' | null>(null);
  const [orderCups, setOrderCups] = useState(1);
  const [recording, setRecording] = useState(false);
  const [message, setMessage] = useState('');
  const [drafts, setDrafts] = useState<Array<{ id: number; draft: CaffeineDraft; amount?: number | null }>>([]);
  const [unresolved, setUnresolved] = useState<string[]>([]);
  const [busy, setBusy] = useState<'preview' | 'save' | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [pendingSave, setPendingSave] = useState<{ key: string; items: IntakeInput[] } | null>(null);
  const running = useRef(false);
  const sequence = useRef(0);
  const editingLocked = !!busy || !!pendingSave;
  const canEdit = () => !running.current && !pendingSave;

  const perform = async (action: 'preview' | 'save', task: () => Promise<void>) => {
    if (running.current) return;
    running.current = true;
    setBusy(action);
    setFeedback(null);
    try {
      await task();
    } catch (error) {
      setFeedback(readableError(error));
    } finally {
      running.current = false;
      setBusy(null);
    }
  };
  const preview = () => {
    if (pendingSave) return;
    return perform('preview', async () => {
      const result = previewMode ? previewCaffeineSample(message.trim(), date) : await previewIntakes(message.trim());
      setUnresolved(result.unresolved);
      setDrafts(result.items.map(item => ({ id: ++sequence.current, draft: makeCaffeineDraft(item) })));
    });
  };
  const save = () => perform('save', async () => {
    const batch = pendingSave ?? {
      items: drafts.map(entry => toCaffeineInput(entry.draft)),
      key: await native.randomHex(20),
    };
    setPendingSave(batch);
    try {
      if (previewMode) useMockCaffeine.getState().record(batch.key, batch.items);
      else await saveIntakes(batch.key, batch.items);
    } catch (error) {
      // These responses confirm rejection. Transport and server errors can
      // occur after the transaction commits, so keep the exact batch for retry.
      if (error instanceof ApiError && [400, 404, 409].includes(error.status)) {
        setPendingSave(null);
        daily.reload();
      }
      throw error;
    }
    setPendingSave(null);
    setDrafts([]);
    setUnresolved([]);
    setMessage('');
    setEntryMode(null);
    setFeedback(`${batch.items.length}건을 저장했어요.`);
    if (!previewMode) daily.reload();
  });

  const sizeNeeded = (draft: CaffeineDraft) =>
    previewMode && draft.source === 'naturalLanguage' && draft.menuName === '카페라떼' && !draft.menuId;
  const hasEntries = drafts.length > 0;
  const missingSize = drafts.some(({ draft }) => sizeNeeded(draft) && !draft.labelCaffeineMg);
  const today = day?.knownCaffeineMg ?? 0;
  const projected = drafts.reduce((total, { draft, amount }) =>
    draft.date === date ? total + Number(draft.quantity || 0) * (amount ?? Number(draft.labelCaffeineMg || 0)) : total, today);
  const openCoach = (view: 'report' | 'settings') => navigation.navigate('CaffeineCoach', { view });
  const manual = (candidate?: Partial<IntakeInput>) => {
    if (!canEdit()) return;
    setEntryMode('manual');
    setDrafts([{ id: ++sequence.current, draft: makeCaffeineDraft(candidate) }]);
    setUnresolved([]);
  };
  const recordVoice = async () => {
    if (recording || !canEdit()) return;
    setRecording(true);
    setFeedback(null);
    try { setMessage(await native.recognizeSpeech()); }
    catch { setFeedback('음성을 읽지 못했어요. 직접 적어 주세요.'); }
    finally { setRecording(false); }
  };

  if (orderId) {
    const ordered = route.params?.quantity ?? 0;
    const product = route.params?.menuName ?? '음료';
    const sampleOrder = orderId === sampleCaffeineOrder.orderId;
    const perCup = sampleOrder ? sampleCaffeineOrder.perCupMg : null;
    return (
      <Screen navigation={navigation} title={recordedOrder ? '주문 기록 확인' : '마신 양 기록'}>
        {!previewMode ? (
          // TODO(백엔드 협의) 주문과 섭취 기록 연결 및 중복 확인
          <Notice>주문에서 마신 양 기록은 준비 중이에요.</Notice>
        ) : recordedOrder ? (
          <>
            <Text style={styles.title}>이미 기록한 주문이에요</Text>
            <Card><Text style={styles.heading}>{recordedOrder.menuName} · {recordedOrder.quantity}잔</Text>
              <Text style={styles.meta}>{recordedOrder.totalCaffeineMg == null ? '함량 미확인' : `${recordedOrder.totalCaffeineMg}mg`} · 앱 주문(타임딜)</Text>
            </Card>
            <Button label="확인" onPress={() => navigation.goBack()} />
            <Button label="지우고 다시 기록하기" variant="outline" onPress={() => useMockCaffeine.getState().removeOrder(orderId)} />
          </>
        ) : (
          <>
            <Card><Text style={styles.meta}>{sampleOrder ? '시연용 주문 · 타임딜' : '앱 주문(타임딜)'}</Text>
              <Text style={styles.heading}>{product} · {ordered}잔</Text>
            </Card>
            <Text style={styles.title}>몇 잔 마셨나요?</Text>
            <View style={styles.chips}>
              {Array.from({ length: Math.min(20, ordered) }, (_, index) => index + 1).map(cups => (
                <Pressable accessibilityRole="button" accessibilityState={{ selected: orderCups === cups }} key={cups}
                  style={[styles.cup, orderCups === cups && styles.inkButton]} onPress={() => setOrderCups(cups)}>
                  <Coffee size={24} color={orderCups === cups ? tokens.deal : tokens.ink} />
                  <Text style={[styles.heading, orderCups === cups && styles.light]}>{cups}잔</Text>
                </Pressable>
              ))}
            </View>
            <Board><Text style={styles.light}>기록 후 오늘 합계</Text>
              <Text style={styles.amount}>{perCup == null ? '함량 미확인' : `${today + perCup * orderCups}mg`}</Text>
            </Board>
            {perCup != null && day && today + perCup * orderCups > day.adultReferenceMg &&
              <Notice>기록하면 오늘 기준 {day.adultReferenceMg}mg을 넘어요.</Notice>}
            <Button disabled={!ordered || orderCups > ordered} label={`${orderCups}잔 기록하기`} onPress={() => {
              const draft = makeCaffeineDraft({ menuName: product, quantity: orderCups });
              useMockCaffeine.getState().record(`order-${orderId}`, [toCaffeineInput({
                ...draft, labelCaffeineMg: perCup == null ? '' : String(perCup),
              })], orderId);
            }} />
          </>
        )}
      </Screen>
    );
  }

  return (
    <Screen title={entryMode ? hasEntries && entryMode === 'voice' ? '기록 확인' : '마신 음료 기록' : '오늘 카페인'}
      navigation={navigation} contentStyle={styles.section}
      headerRight={entryMode ? (
        <Pressable accessibilityRole="button" accessibilityLabel="기록 닫기" disabled={editingLocked}
          onPress={() => { if (canEdit()) { setEntryMode(null); setDrafts([]); setUnresolved([]); } }}>
          <Text style={styles.meta}>닫기</Text>
        </Pressable>
      ) : (
        <Pressable accessibilityRole="button" accessibilityLabel="카페인 코치 설정" hitSlop={8} onPress={() => openCoach('settings')}>
          <Settings size={20} color={tokens.ink} />
        </Pressable>
      )}
      footer={(loggedIn || previewMode) && (!entryMode || hasEntries) ? <View style={styles.footer}>
        {!entryMode ? <Button label="마신 음료 기록" onPress={() => setEntryMode('voice')} style={styles.inkButton} /> :
          <Button label={pendingSave ? '저장 결과 다시 확인' : missingSize ? '사이즈를 골라 주세요' : entryMode === 'manual' ? '기록하기' : `${drafts.length}건 기록하기`}
            loading={busy === 'save'} disabled={busy === 'preview' || missingSize} onPress={save} style={styles.inkButton} />}
      </View> : null}>
      {!loggedIn && !previewMode ? (
        <Card>
          <Text style={styles.copy}>로그인하면 카페인 섭취를 기록할 수 있어요.</Text>
          <Button label="로그인" onPress={() => navigation.navigate('Login', { returnTo: { name: 'Caffeine', params: undefined } })} />
        </Card>
      ) : !entryMode ? (
        <>
          <Text style={styles.date}>{date} · 오늘{previewMode ? ' · 시연' : ''}</Text>
          {daily.loading && !previewMode && <Text style={styles.copy}>섭취 기록을 불러오는 중입니다.</Text>}
          {daily.error && !previewMode && <Empty message={daily.error} onRetry={daily.reload} />}
          {day && <>
            <Board style={styles.gaugeBoard}>
              <CaffeineGauge value={today} max={day.adultReferenceMg} />
              <Text style={styles.amount}>{today}<Text style={styles.unit}> mg</Text></Text>
              <Text style={styles.light}>{day.overReferenceMg > 0
                ? `기준 초과 ${day.overReferenceMg}mg`
                : `기준까지 ${day.remainingCaffeineMg}mg 남았어요`}</Text>
              {day.unknownCount > 0 && <View style={styles.unknown}>
                <CircleAlert size={16} color={tokens.deal} />
                <Text style={styles.amberOnDark}>함량 미확인 {day.unknownCount}건은 합계에서 빠졌어요</Text>
              </View>}
            </Board>
            <Text style={styles.meta}>기준: 식약처 성인 하루 최대 섭취 권고량 {day.adultReferenceMg}mg (일반 성인)</Text>
            <Text style={styles.heading}>오늘 마신 음료 {day.items.length}건</Text>
            {day.items.map(item => (
              <View key={item.id} style={styles.dayItem}>
                <Text style={styles.time}>{item.consumedAt.slice(11, 16)}</Text>
                <View style={styles.grow}>
                  <Text style={styles.heading}>{item.menuName}</Text>
                  <Text style={styles.meta}>{item.source === 'manual' ? '직접 입력' : '말로 입력'} · {item.quantity}잔</Text>
                </View>
                <Text style={item.totalCaffeineMg === null ? styles.amber : styles.itemAmount}>
                  {item.totalCaffeineMg === null ? '함량 미확인' : `${item.totalCaffeineMg}mg`}
                </Text>
              </View>
            ))}
          </>}
          <View style={styles.chips}>
            <Chip label="카페인 코치 리포트" onPress={() => openCoach('report')} />
            {previewMode && <Chip label="시연 주문에서 기록" onPress={() => navigation.push('Caffeine', sampleCaffeineOrder)} />}
          </View>
        </>
      ) : (
        <>
          <View style={styles.fields}>
            <Button label="말로 입력" variant={entryMode === 'voice' ? 'soft' : 'quiet'} disabled={editingLocked}
              onPress={() => { if (canEdit()) { setEntryMode('voice'); setDrafts([]); setUnresolved([]); } }} style={styles.grow} />
            <Button label="직접 입력" variant={entryMode === 'manual' ? 'soft' : 'quiet'} disabled={editingLocked}
              onPress={() => manual()} style={styles.grow} />
          </View>
          {!hasEntries && entryMode === 'voice' && <>
            <Text style={styles.title}>무엇을 마셨나요?</Text>
            <Text style={styles.copy}>언제, 얼마나 마셨는지 같이 말하면 더 정확해요</Text>
            <Card>
              <TextInput accessibilityLabel="마신 음료를 알려 주세요" value={message}
                onChangeText={value => { if (canEdit()) setMessage(value); }}
                placeholder={previewMode ? '오전에 카페라떼 한 잔, 점심 먹고 에너지드링크 한 캔 마셨어' : '오늘 오전 9시에 아이스 아메리카노 두 잔'}
                placeholderTextColor={tokens.textFaint} maxLength={200} multiline editable={!editingLocked}
                textAlignVertical="top" style={styles.voiceInput} />
              <Pressable accessibilityRole="button" accessibilityLabel="말로 입력 녹음" disabled={recording || editingLocked}
                onPress={recordVoice} style={styles.mic}>
                <Mic size={20} color={tokens.amberInk} />
                {recording && <Text style={styles.amber}>듣는 중</Text>}
              </Pressable>
            </Card>
            <Text style={styles.meta}>AI는 메뉴·양·시각만 정리하고, 카페인은 메뉴 정보로 계산해요</Text>
            <Button label="음료 확인하기" loading={busy === 'preview'} disabled={!message.trim() || editingLocked || recording}
              onPress={preview} style={styles.inkButton} />
          </>}
          {entryMode === 'manual' && day && day.items.length > 0 && <>
            <Text style={styles.heading}>자주 마신 음료</Text>
            <View style={styles.chips}>
              {[...new Map(day.items.map(item => [item.menuName, item])).values()].slice(0, 4).map(item =>
                <Chip key={item.id} label={item.menuName} disabled={editingLocked} onPress={() => manual({ menuName: item.menuName, quantity: 1 })} />)}
            </View>
            <Text style={styles.title}>직접 적기</Text>
          </>}
          {hasEntries && entryMode === 'voice' && <>
            <Text style={styles.title}>{missingSize ? '확인이 필요한 항목이 있어요' : '이대로 기록할까요?'}</Text>
            <Text style={styles.copy}>고른 음료가 오늘 합계에 더해져요</Text>
          </>}
          {unresolved.map((note, index) => <Notice key={index}>{note}</Notice>)}
          <View pointerEvents={editingLocked ? 'none' : 'auto'} style={styles.section}>
            {drafts.map(({ id, draft }) => (
              <IntakeEditor key={id} draft={draft} locked={editingLocked}
                showLatteSizes={sizeNeeded(draft)} requireSize={sizeNeeded(draft) && !draft.labelCaffeineMg}
                onAmount={amount => { if (canEdit()) setDrafts(previous => previous.map(entry => entry.id === id ? { ...entry, amount } : entry)); }}
                change={next => {
                  if (canEdit()) setDrafts(previous => previous.map(entry => entry.id === id ? { ...entry, draft: next } : entry));
                }}
                remove={() => {
                  if (!canEdit()) return;
                  setUnresolved([]);
                  if (entryMode === 'manual') setEntryMode('voice');
                  setDrafts(previous => previous.filter(entry => entry.id !== id));
                }} />
            ))}
          </View>
          {hasEntries && !missingSize && <Board style={styles.projection}>
            <Text style={styles.light}>저장 후 오늘 합계</Text>
            <Text style={styles.projected}>{today} → {Number.isFinite(projected) ? projected : today} mg</Text>
          </Board>}
          {hasEntries && <Text style={styles.meta}>함량을 비워 두면 ‘함량 미확인’으로 저장돼요</Text>}
          {pendingSave && !busy && <Notice>저장 결과를 확인하지 못했어요. 같은 기록의 저장 결과를 다시 확인해 주세요.</Notice>}
        </>
      )}
      {feedback && <Notice>{feedback}</Notice>}
    </Screen>
  );
}

function CaffeineGauge({ value, max }: { value: number; max: number }) {
  const angle = Math.PI * (1 - Math.min(1, Math.max(0, value / max)));
  return (
    <Svg width="100%" height={166} viewBox="0 0 300 170" accessibilityLabel={`기준 ${max}mg 중 ${value}mg`}>
      <Path d="M32 142 A118 118 0 0 1 150 24" fill="none" stroke={tokens.chartMint} strokeWidth={13} strokeLinecap="round" />
      <Path d="M150 24 A118 118 0 0 1 233 59" fill="none" stroke={tokens.deal} strokeWidth={13} />
      <Path d="M233 59 A118 118 0 0 1 268 142" fill="none" stroke={tokens.chartRed} strokeWidth={13} strokeLinecap="round" />
      {[0, 1, 2, 3, 4, 5, 6, 7, 8].map(tick => {
        const a = Math.PI * tick / 8;
        return <Line key={tick} x1={150 + Math.cos(a) * 100} y1={142 - Math.sin(a) * 100}
          x2={150 + Math.cos(a) * 92} y2={142 - Math.sin(a) * 92} stroke={tokens.onDarkFaint} strokeWidth={2} />;
      })}
      <Line x1={150} y1={142} x2={150 + Math.cos(angle) * 98} y2={142 - Math.sin(angle) * 98} stroke={tokens.white} strokeWidth={4} strokeLinecap="round" />
      <Circle cx={150} cy={142} r={8} fill={tokens.deal} />
    </Svg>
  );
}

const styles = StyleSheet.create({
  section: { gap: tokens.space.md },
  footer: { backgroundColor: tokens.bg, paddingHorizontal: tokens.space.page, paddingVertical: tokens.space.md },
  title: { fontFamily: tokens.fontExtrabold, fontSize: 22, lineHeight: 29, color: tokens.ink },
  heading: { fontFamily: tokens.fontExtrabold, fontSize: 18, color: tokens.ink },
  copy: { fontFamily: tokens.font, fontSize: 15, lineHeight: 23, color: tokens.textSecondary },
  meta: { fontFamily: tokens.font, fontSize: 13, lineHeight: 19, color: tokens.muted },
  date: { fontFamily: tokens.fontExtrabold, fontSize: 16, textAlign: 'center', color: tokens.ink },
  gaugeBoard: { alignItems: 'center', gap: tokens.space.sm, paddingBottom: tokens.space.wide },
  amount: { fontFamily: tokens.fontNumbersStrong, fontSize: 56, color: tokens.deal, includeFontPadding: false },
  unit: { fontFamily: tokens.font, fontWeight: '700', fontSize: 16 },
  light: { fontFamily: tokens.font, fontWeight: '700', color: tokens.white, fontSize: 16 },
  unknown: { flexDirection: 'row', alignItems: 'center', gap: tokens.space.xs, backgroundColor: tokens.onDarkFill, borderRadius: tokens.radius.chip, paddingHorizontal: tokens.space.compact, paddingVertical: tokens.space.sm },
  amberOnDark: { fontFamily: tokens.font, fontWeight: '700', color: tokens.deal, fontSize: 13, flexShrink: 1 },
  dayItem: { minHeight: 58, flexDirection: 'row', alignItems: 'center', gap: tokens.space.md, borderBottomWidth: StyleSheet.hairlineWidth, borderColor: tokens.line },
  time: { fontFamily: tokens.fontNumbers, fontSize: 18, color: tokens.muted },
  itemAmount: { fontFamily: tokens.fontNumbers, fontSize: 22, color: tokens.ink },
  fields: { flexDirection: 'row', gap: tokens.space.sm },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: tokens.space.sm },
  grow: { flex: 1 },
  shortField: { flex: 1 },
  dateField: { flex: 1.6 },
  attention: { borderColor: tokens.deal, borderWidth: 2, backgroundColor: tokens.dealSoft },
  amber: { color: tokens.amberInk, fontFamily: tokens.font, fontWeight: '700', fontSize: 13 },
  inkButton: { backgroundColor: tokens.ink },
  voiceInput: { fontFamily: tokens.fontSemibold, fontSize: 20, lineHeight: 32, color: tokens.ink, minHeight: 164 },
  mic: { alignSelf: 'flex-end', flexDirection: 'row', alignItems: 'center', gap: tokens.space.sm, borderRadius: tokens.radius.chip, backgroundColor: tokens.dealSoft, padding: tokens.space.md },
  projection: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  projected: { fontFamily: tokens.fontNumbersStrong, fontSize: 24, color: tokens.deal },
  cup: { minWidth: 126, minHeight: 84, padding: tokens.space.card, gap: tokens.space.xs, alignItems: 'center', justifyContent: 'center', borderRadius: tokens.radius.card, backgroundColor: tokens.white },
});
