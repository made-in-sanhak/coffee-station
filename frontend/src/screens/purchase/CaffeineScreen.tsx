import React, { useEffect, useRef, useState } from 'react';
import { useIsFocused } from '@react-navigation/native';
import { Alert, BackHandler, Keyboard, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { Pressable } from '../../components/common/Pressable';
import { ChevronLeft, ChevronRight, CircleAlert, Ellipsis, Keyboard as KeyboardIcon, Mic, Plus, Settings } from 'lucide-react-native';
import { caffeineDailyPath, deleteIntake, previewIntakes, saveIntakes, type CaffeineDay, type IntakeInput } from '../../api/caffeine';
import { ApiError } from '../../api/client';
import { useResource } from '../../app/api';
import { native } from '../../app/native';
import { Board, Button, Card, Chip, Empty, Notice, Screen, tokens } from '../../app/ui';
import type { RootStackScreenProps } from '../../navigation/types';
import { useAuthStore } from '../../store/authStore';
import { useSessionStore } from '../../store/sessionStore';
import { env } from '../../utils/env';
import { isParkMockToken } from '../../integration/parkSession';
import { latteSizes, previewCaffeineSample, sampleCaffeineItems, sampleCaffeineOrder, summarizeCaffeineSample, useMockCaffeine } from '../../api/mocks/caffeine';
import { readableError } from '../community/socialModel';
import { koreanLocalDateTime, makeCaffeineDraft, toCaffeineInput, type CaffeineDraft } from './caffeineDraft';
import { ConfirmCard, ManualEditor, type DraftEntry, type FrequentDrink } from './caffeineEditors';
import { ActionButton, CaffeineGauge, EntryHeader, PillSegment, dayLabel, meridiemTime, monthDay, servingUnit, shiftDate } from './caffeineParts';
import { useKoreanDate } from './useKoreanDate';
import { IntakePanel } from './IntakePanel';
import { OrderIntakeRecord } from '../order/OrderIntakeRecord';

type Intake = CaffeineDay['items'][number];
type Navigation = RootStackScreenProps<'Caffeine'>['navigation'];

const entryModes = [
  { value: 'voice' as const, label: '말로 입력', Icon: Mic },
  { value: 'manual' as const, label: '직접 입력', Icon: KeyboardIcon },
];
const sourceLabels: Record<string, string> = { manual: '직접 입력', naturalLanguage: '말로 입력', order: '앱 주문' };
const waveBars = [8, 14, 20, 12, 18, 10];

// 서버는 UTC ISO 시각을 돌려주므로 한국 시간으로 바꿔 보여 준다.
function koreanClock(consumedAt: string) {
  const time = Date.parse(consumedAt);
  return Number.isFinite(time) ? koreanLocalDateTime(time).slice(11, 16) : consumedAt.slice(11, 16);
}

function EntryShell({ navigation, title, icon, onLeft, leftDisabled, footer, children }: {
  navigation: Navigation;
  title: string;
  icon: 'close' | 'back';
  onLeft: () => void;
  leftDisabled: boolean;
  footer: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <Screen navigation={navigation} header={false} scroll={false} contentStyle={styles.entryShell} footer={footer} avoidKeyboard>
      <EntryHeader title={title} icon={icon} onPress={onLeft} disabled={leftDisabled} />
      <ScrollView style={styles.grow} contentContainerStyle={styles.entryBody} keyboardShouldPersistTaps="handled">
        {children}
      </ScrollView>
    </Screen>
  );
}

function IntakeRow({ item, first, disabled, onFill, onMore }: {
  item: Intake;
  first: boolean;
  disabled: boolean;
  onFill: () => void;
  onMore: () => void;
}) {
  return (
    <View style={[styles.dayItem, !first && styles.dayItemLine]}>
      <Text style={styles.time}>{koreanClock(item.consumedAt)}</Text>
      <View style={styles.grow}>
        <Text numberOfLines={1} style={styles.itemName}>{item.menuName}</Text>
        <Text numberOfLines={1} style={styles.meta}>
          {sourceLabels[item.source] ?? '기록'} · {item.quantity}{servingUnit(item.menuName)}
        </Text>
      </View>
      {item.totalCaffeineMg === null ? (
        <Pressable accessibilityRole="button" accessibilityLabel={`${item.menuName} 함량 입력`}
          accessibilityState={{ disabled }} disabled={disabled} onPress={onFill} style={styles.fill}>
          <Text style={styles.fillLabel}>함량 입력</Text>
        </Pressable>
      ) : (
        <Text style={styles.itemAmount}>{item.totalCaffeineMg}<Text style={styles.itemUnit}>mg</Text></Text>
      )}
      <Pressable accessibilityRole="button" accessibilityLabel={`${item.menuName} 기록 지우기`}
        accessibilityState={{ disabled }} disabled={disabled} hitSlop={10} onPress={onMore}>
        <Ellipsis size={20} color={tokens.textFaint} />
      </Pressable>
    </View>
  );
}

export default function CaffeineScreen({ navigation, route }: RootStackScreenProps<'Caffeine'>) {
  const loggedIn = useSessionStore(state => !!state.accessToken);
  const previewMode = useAuthStore(state => env.useMockApi && isParkMockToken(state.accessToken));
  const focused = useIsFocused();
  const date = useKoreanDate(focused && (loggedIn || previewMode));
  const [selectedDate, setSelectedDate] = useState<string | null>(null);
  const viewDate = selectedDate && selectedDate < date ? selectedDate : date;
  const isToday = viewDate === date;
  const daily = useResource<CaffeineDay>(caffeineDailyPath, { date: viewDate }, loggedIn);
  const mockItems = useMockCaffeine(state => state.items);
  const removedSamples = useMockCaffeine(state => state.removed);
  const orderId = route?.params?.orderId;
  const day = previewMode ? summarizeCaffeineSample(viewDate, [
    ...sampleCaffeineItems(viewDate, removedSamples, date),
    ...mockItems.filter(item => koreanLocalDateTime(Date.parse(item.consumedAt)).startsWith(viewDate)),
  ]) : daily.error || daily.loading ? undefined : daily.data;
  const [entryMode, setEntryMode] = useState<'voice' | 'manual' | null>(null);
  const [recording, setRecording] = useState(false);
  const [message, setMessage] = useState('');
  const [voiceFocused, setVoiceFocused] = useState(false);
  const [drafts, setDrafts] = useState<DraftEntry[]>([]);
  const [unresolved, setUnresolved] = useState<string[]>([]);
  const [busy, setBusy] = useState<'preview' | 'save' | 'delete' | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [pendingSave, setPendingSave] = useState<{ key: string; items: IntakeInput[] } | null>(null);
  // 시연에서 ‘함량 입력’으로 다시 적는 원래 기록
  const [replacing, setReplacing] = useState<string | null>(null);
  const running = useRef(false);
  const sequence = useRef(0);
  const editingLocked = !!busy || !!pendingSave;
  const canEdit = () => !running.current && !pendingSave;
  const confirming = entryMode === 'voice' && drafts.length > 0;

  useEffect(() => {
    if (!focused || !entryMode || busy || pendingSave) return;
    // 안드로이드가 화면을 먼저 닫고 다시 그리지 않도록 입력 중에는 앱에서 한 단계만 돌아간다.
    const back = () => {
      if (running.current) return true;
      Keyboard.dismiss();
      setDrafts([]);
      setUnresolved([]);
      setVoiceFocused(false);
      if (!confirming) {
        setEntryMode(null);
        setReplacing(null);
      }
      return true;
    };
    const hardware = BackHandler.addEventListener('hardwareBackPress', back);
    const remove = navigation.addListener('beforeRemove', event => {
      const { type } = event.data.action;
      if (type !== 'GO_BACK' && type !== 'POP') return;
      event.preventDefault();
      back();
    });
    return () => {
      hardware.remove();
      remove?.();
    };
  }, [navigation, focused, entryMode, confirming, busy, pendingSave]);

  const perform = async (action: 'preview' | 'save' | 'delete', task: () => Promise<void>) => {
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
    Keyboard.dismiss();
    setVoiceFocused(false);
    return perform('preview', async () => {
      const result = previewMode ? previewCaffeineSample(message.trim(), viewDate) : await previewIntakes(message.trim());
      setUnresolved(result.unresolved);
      // 서버가 날짜를 돌려주지 않은 초안은 보고 있는 날짜로 둡니다. 직접 입력·모의 모드와 같습니다.
      setDrafts(result.items.map(item => ({ id: ++sequence.current, draft: makeCaffeineDraft(item, undefined, viewDate) })));
    });
  };
  const included = drafts.filter(entry => !entry.excluded);
  const save = () => perform('save', async () => {
    Keyboard.dismiss();
    const batch = pendingSave ?? {
      items: included.map(entry => toCaffeineInput(entry.draft)),
      key: await native.randomHex(20),
    };
    setPendingSave(batch);
    try {
      if (previewMode) {
        useMockCaffeine.getState().record(batch.key, batch.items);
        if (replacing) useMockCaffeine.getState().remove(replacing);
      } else await saveIntakes(batch.key, batch.items);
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
    setVoiceFocused(false);
    setEntryMode(null);
    setReplacing(null);
    setFeedback(`${batch.items.length}건을 저장했어요.`);
  });
  const removeIntake = (item: Intake) => perform('delete', async () => {
    if (previewMode) useMockCaffeine.getState().remove(item.id);
    else {
      try {
        await deleteIntake(item.id);
      } catch (error) {
        // 성공 시에는 deleteIntake에서 이미 갱신한다. 결과가 불확실한 경우에만 직접 확인한다.
        daily.reload();
        throw error;
      }
    }
    setFeedback('기록을 지웠어요.');
  });
  const confirmRemove = (item: Intake) => {
    if (!canEdit()) return;
    Alert.alert('이 기록을 지울까요?', `${meridiemTime(koreanClock(item.consumedAt))} · ${item.menuName}\n지운 기록은 되돌릴 수 없어요.`, [
      { text: '취소', style: 'cancel' },
      { text: '지우기', style: 'destructive', onPress: () => { removeIntake(item); } },
    ]);
  };

  const sizeNeeded = (draft: CaffeineDraft) =>
    previewMode && draft.source === 'naturalLanguage' && draft.menuName === '카페라떼' && !draft.menuId;
  const missingSize = included.some(({ draft }) => sizeNeeded(draft) && !draft.labelCaffeineMg);
  const today = day?.knownCaffeineMg ?? 0;
  const perCup = ({ draft, amount }: DraftEntry) => {
    if (amount !== undefined) return amount;
    const label = draft.labelCaffeineMg.trim();
    return label && Number.isFinite(Number(label)) ? Number(label) : null;
  };
  const unknownDrafts = included.filter(entry => perCup(entry) === null).length;
  const projected = included.reduce((total, entry) => {
    const value = perCup(entry);
    return entry.draft.date === viewDate && value !== null ? total + Number(entry.draft.quantity || 0) * value : total;
  }, today);
  const frequent: FrequentDrink[] = [...new Map((day?.items ?? []).map(item => [item.menuName, item])).values()]
    .slice(0, 4).map(item => ({
      key: item.id,
      menuName: item.menuName,
      perCup: item.totalCaffeineMg === null || !item.quantity ? null : Number((item.totalCaffeineMg / item.quantity).toFixed(2)),
    }));
  const update = (id: number, fields: Partial<DraftEntry>) => {
    if (canEdit()) setDrafts(previous => previous.map(entry => entry.id === id ? { ...entry, ...fields } : entry));
  };
  const openCoach = (view: 'report' | 'settings') => navigation.navigate('CaffeineCoach', { view });
  const startManual = (fields?: Partial<CaffeineDraft>) => {
    if (!canEdit()) return;
    const draft = makeCaffeineDraft();
    setEntryMode('manual');
    setDrafts([{ id: ++sequence.current, draft: { ...draft, date: viewDate, time: draft.defaultTime, ...fields } }]);
    setUnresolved([]);
  };
  const switchMode = (mode: 'voice' | 'manual') => {
    if (!canEdit() || mode === entryMode) return;
    setReplacing(null);
    Keyboard.dismiss();
    setVoiceFocused(false);
    if (mode === 'manual') return startManual();
    setEntryMode('voice');
    setDrafts([]);
    setUnresolved([]);
  };
  const closeEntry = () => {
    if (!canEdit()) return;
    Keyboard.dismiss();
    setVoiceFocused(false);
    setEntryMode(null);
    setDrafts([]);
    setUnresolved([]);
    setReplacing(null);
  };
  const backToInput = () => {
    if (!canEdit()) return;
    setDrafts([]);
    setUnresolved([]);
  };
  const startEntry = () => {
    if (!canEdit()) return;
    setFeedback(null);
    setReplacing(null);
    setEntryMode('voice');
  };
  const fillContent = (item: Intake) => {
    if (!canEdit()) return;
    if (!previewMode) {
      // TODO(백엔드 협의) 저장한 섭취 기록의 함량을 고치는 API
      setFeedback('함량 입력은 준비 중이에요. ⋯ 를 눌러 지운 뒤 함량을 넣어 다시 기록해 주세요.');
      return;
    }
    const consumed = Date.parse(item.consumedAt);
    if (!Number.isFinite(consumed)) return;
    const local = koreanLocalDateTime(consumed);
    setFeedback(null);
    setReplacing(item.id);
    startManual({ menuName: item.menuName, quantity: String(item.quantity), date: local.slice(0, 10), time: local.slice(11, 16) });
  };
  const recordVoice = async () => {
    if (recording || !canEdit()) return;
    setRecording(true);
    setFeedback(null);
    try { setMessage(await native.recognizeSpeech()); }
    catch { setFeedback('음성을 읽지 못했어요. 직접 적어 주세요.'); }
    finally { setRecording(false); }
  };

  if (orderId)
    return (
      <OrderIntakeRecord
        navigation={navigation}
        orderId={orderId}
        dealId={route.params?.dealId}
        menuName={route.params?.menuName}
        quantity={route.params?.quantity}
        cafeName={route.params?.cafeName}
        previewMode={previewMode}
        todayMg={today}
        referenceMg={day?.adultReferenceMg}
      />
    );

  const notices = (
    <>
      {unresolved.map((note, index) => <Notice key={index}>{note}</Notice>)}
      {pendingSave && !busy && <Notice>저장 결과를 확인하지 못했어요. 같은 기록의 저장 결과를 다시 확인해 주세요.</Notice>}
      {feedback && <Notice>{feedback}</Notice>}
    </>
  );

  let entryScreen: React.ReactElement | null = null;
  // 21-3 · 21-4 기록 확인
  if (confirming) {
    const blocked = missingSize || (!pendingSave && !included.length);
    entryScreen = (
      <EntryShell navigation={navigation} title="기록 확인" icon="back" onLeft={backToInput} leftDisabled={editingLocked}
        footer={(
          <View style={styles.confirmFooter}>
            {!missingSize && day && (
              <Board style={styles.projection}>
                <View style={styles.grow}>
                  <Text style={styles.projectionLabel}>저장 후 {isToday ? '오늘' : monthDay(viewDate)} 합계</Text>
                  {unknownDrafts > 0 && <Text style={styles.projectionNote}>함량 미확인 {unknownDrafts}건 제외</Text>}
                </View>
                <View style={styles.projectionValues}>
                  <Text style={styles.projectionFrom}>{today}</Text>
                  <Text style={styles.projectionArrow}>→</Text>
                  <Text style={styles.projectionTo}>{Number.isFinite(projected) ? projected : today}</Text>
                  <Text style={styles.projectionUnit}>mg</Text>
                </View>
              </Board>
            )}
            <Button
              label={pendingSave ? '저장 결과 다시 확인' : missingSize ? '사이즈를 골라 주세요'
                : included.length ? `${included.length}건 기록하기` : '기록할 음료를 골라 주세요'}
              loading={busy === 'save'} disabled={blocked} onPress={save}
              style={blocked ? styles.blockedButton : styles.inkButton} textStyle={blocked ? styles.blockedLabel : undefined} />
            {missingSize && <Text style={styles.footerNote}>함량을 비워 두면 ‘함량 미확인’으로 저장돼요</Text>}
          </View>
        )}>
        <Text style={styles.title}>{missingSize ? '확인이 필요한 항목이 있어요' : '이대로 기록할까요?'}</Text>
        <Text style={[styles.copy, styles.subtitle]}>체크한 음료만 저장되고 {isToday ? '오늘 ' : ''}합계에 더해져요</Text>
        <View pointerEvents={editingLocked ? 'none' : 'auto'} style={styles.cards}>
          {drafts.map(entry => (
            <ConfirmCard key={entry.id} entry={entry} locked={editingLocked} today={date}
              sizeOptions={sizeNeeded(entry.draft) ? latteSizes : undefined}
              onToggle={() => update(entry.id, { excluded: !entry.excluded })}
              change={draft => update(entry.id, { draft })}
              onAmount={amount => update(entry.id, { amount })} />
          ))}
        </View>
        <View style={styles.notes}>{notices}</View>
      </EntryShell>
    );
  } else if (entryMode === 'voice') {
    // 21-2 말로 입력
    entryScreen = (
      <EntryShell navigation={navigation} title="마신 음료 기록" icon="close" onLeft={closeEntry} leftDisabled={editingLocked}
        footer={(
          <View style={styles.footer}>
            <Button label="음료 확인하기" loading={busy === 'preview'} disabled={!message.trim() || editingLocked || recording}
              onPress={preview} style={styles.inkButton} />
          </View>
        )}>
        <PillSegment items={entryModes} value="voice" disabled={editingLocked} onChange={switchMode} />
        <Text style={[styles.title, styles.voiceTitle]}>무엇을 마셨나요?</Text>
        <Text style={[styles.copy, styles.subtitle]}>언제, 얼마나 마셨는지 같이 말하면 더 정확해요</Text>
        <View style={[styles.voiceCard, (voiceFocused || recording) && styles.voiceCardActive]}>
          <TextInput accessibilityLabel="마신 음료를 알려 주세요" value={message}
            onChangeText={value => { if (canEdit()) setMessage(value); }}
            onFocus={() => setVoiceFocused(true)} onBlur={() => setVoiceFocused(false)}
            placeholder={previewMode ? '오전에 카페라떼 한 잔, 점심 먹고 에너지드링크 한 캔 마셨어' : '오늘 오전 9시에 아이스 아메리카노 두 잔'}
            placeholderTextColor={tokens.textFaint} maxLength={200} multiline editable={!editingLocked}
            textAlignVertical="top" style={styles.voiceInput} />
          <View style={styles.voiceActions}>
            {recording && (
              <>
                <View style={styles.wave}>
                  {waveBars.map((height, index) => <View key={index} style={[styles.waveBar, { height }]} />)}
                </View>
                <Text style={styles.listening}>듣는 중</Text>
              </>
            )}
            <Pressable accessibilityRole="button" accessibilityLabel="말로 입력 녹음" disabled={recording || editingLocked}
              onPress={recordVoice} style={[styles.mic, recording && styles.micOn]}>
              <Mic size={24} color={tokens.ink} strokeWidth={2.5} />
            </Pressable>
          </View>
        </View>
        <Text style={[styles.note, styles.voiceNote]}>AI는 메뉴·양·시각만 정리하고, 카페인은 메뉴 정보로 계산해요</Text>
        <View style={styles.notes}>{notices}</View>
      </EntryShell>
    );
  } else if (entryMode === 'manual') {
    // 21-5 직접 입력
    const entry = drafts[0];
    entryScreen = (
      <EntryShell navigation={navigation} title="마신 음료 기록" icon="close" onLeft={closeEntry} leftDisabled={editingLocked}
        footer={entry ? (
          <View style={styles.footer}>
            <Button label={pendingSave ? '저장 결과 다시 확인' : '기록하기'} loading={busy === 'save'}
              disabled={busy === 'preview'} onPress={save} style={styles.inkButton} />
          </View>
        ) : null}>
        <PillSegment items={entryModes} value="manual" disabled={editingLocked} onChange={switchMode} />
        {replacing && <View style={styles.notes}><Notice>함량을 넣어 저장하면 원래 ‘함량 미확인’ 기록을 바꿔요. (시연)</Notice></View>}
        {entry && (
          <View pointerEvents={editingLocked ? 'none' : 'auto'} style={styles.manual}>
            <ManualEditor key={entry.id} entry={entry} locked={editingLocked} today={date} frequent={frequent}
              change={draft => update(entry.id, { draft })}
              onAmount={amount => update(entry.id, { amount })} />
          </View>
        )}
        <View style={styles.notes}>{notices}</View>
      </EntryShell>
    );
  }

  // 21-1 오늘 카페인
  const signedIn = loggedIn || previewMode;
  const dayError = previewMode ? null : daily.error;
  const changeDate = (direction: -1 | 1) => {
    setFeedback(null);
    setSelectedDate(previous => {
      const next = shiftDate(previous && previous < date ? previous : date, direction);
      return next < date ? next : null;
    });
  };
  const dailyScreen = (
    <Screen title={signedIn ? dayLabel(viewDate) + (isToday ? ' 오늘' : '') : '카페인 기록'} navigation={navigation}
      headerRight={(
        <Pressable accessibilityRole="button" accessibilityLabel="카페인 코치 설정" hitSlop={10} style={styles.headerIcon} onPress={() => openCoach('settings')}>
          <Settings size={20} color={tokens.ink} />
        </Pressable>
      )}
      footer={signedIn ? (
        <View style={styles.footer}>
          <ActionButton label="마신 음료 기록" Icon={Plus} disabled={editingLocked} onPress={startEntry} />
        </View>
      ) : null}>
      {!signedIn ? (
        <Card>
          <Text style={styles.copy}>로그인하면 카페인 섭취를 기록할 수 있어요.</Text>
          <Button label="로그인" onPress={() => navigation.navigate('Login', { returnTo: { name: 'Caffeine', params: undefined } })} />
        </Card>
      ) : (
        <>
          <View style={styles.dateRow}>
            <Pressable accessibilityRole="button" accessibilityLabel="이전 날짜" hitSlop={10}
              onPress={() => changeDate(-1)}>
              <ChevronLeft size={20} color={tokens.muted} />
            </Pressable>
            <Text style={styles.date}>카페인 섭취량{previewMode ? ' · 시연' : ''}</Text>
            <Pressable accessibilityRole="button" accessibilityLabel="다음 날짜" accessibilityState={{ disabled: isToday }}
              disabled={isToday} hitSlop={10} onPress={() => changeDate(1)}>
              <ChevronRight size={20} color={isToday ? tokens.textFaint : tokens.muted} />
            </Pressable>
          </View>
          <View style={styles.boardGroup}>
            <Board style={styles.gaugeBoard}>
              <CaffeineGauge value={day ? today : null} max={day?.adultReferenceMg ?? null} failed={!!dayError} />
              <View style={styles.amountRow}>
                <Text style={styles.amount}>{day ? today : '—'}</Text>
                <Text style={styles.amountUnit}>mg</Text>
              </View>
              <Text testID="caffeine-remaining" style={styles.remaining}>
                {!day ? ' ' : day.overReferenceMg > 0 ? (
                  <>기준 {day.adultReferenceMg}mg보다 <Text style={styles.overText}>{day.overReferenceMg}mg</Text> 더 마셨어요</>
                ) : (
                  <>기준 {day.adultReferenceMg}mg까지 <Text style={styles.dealText}>{day.remainingCaffeineMg}mg</Text> 남았어요</>
                )}
              </Text>
              {day && day.unknownCount > 0 && (
                <View style={styles.unknown}>
                  <CircleAlert size={16} color={tokens.deal} />
                  <Text style={styles.unknownText}>함량 미확인 {day.unknownCount}건은 합계에서 빠졌어요</Text>
                </View>
              )}
            </Board>
            <Text style={styles.reference}>{day
              ? '기준: 식약처 성인 하루 최대 섭취 권고량 ' + day.adultReferenceMg + 'mg (일반 성인)'
              : ' '}</Text>
          </View>
          {dayError ? (
            <Empty message={dayError} onRetry={daily.reload} />
          ) : (
            <View style={styles.listGroup}>
              <Text style={styles.listTitle}>{isToday ? '오늘' : monthDay(viewDate)} 마신 음료 {day ? day.items.length + '건' : '—'}</Text>
              {day?.items.map((item, index) => (
                <IntakeRow key={item.id} item={item} first={index === 0} disabled={editingLocked}
                  onFill={() => fillContent(item)} onMore={() => confirmRemove(item)} />
              ))}
              {day && day.items.length > 0 && <Text style={styles.footnote}>잘못 기록했다면 ⋯ 를 눌러 지우고 다시 기록해 주세요</Text>}
            </View>
          )}
          {feedback && <Notice>{feedback}</Notice>}
          <View style={styles.chips}>
            <Chip label="카페인 코치 리포트" onPress={() => openCoach('report')} />
            {previewMode && <Chip label="시연 주문에서 기록" onPress={() => navigation.push('Caffeine', sampleCaffeineOrder)} />}
          </View>
        </>
      )}
    </Screen>
  );
  return <IntakePanel entry={entryScreen}>{dailyScreen}</IntakePanel>;
}

const styles = StyleSheet.create({
  grow: { flex: 1 },
  footer: { backgroundColor: tokens.bg, paddingHorizontal: tokens.space.page, paddingVertical: tokens.space.md },
  inkButton: { backgroundColor: tokens.ink },
  // 21-1
  dateRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 16 },
  date: { fontFamily: tokens.fontExtrabold, fontSize: 16, lineHeight: 23.2, letterSpacing: -0.18, color: tokens.ink },
  boardGroup: { gap: 8 },
  gaugeBoard: { alignItems: 'center', gap: 0, paddingTop: 20, paddingBottom: 18, paddingHorizontal: 12 },
  headerIcon: { width: 24, height: 24, alignItems: 'flex-start', justifyContent: 'center' },
  amountRow: { flexDirection: 'row', alignItems: 'baseline', gap: 16, marginTop: -4 },
  amount: {
    fontFamily: tokens.fontNumbersStrong, fontSize: 56, lineHeight: 56, letterSpacing: 0.56, color: tokens.deal, includeFontPadding: false,
    textShadowColor: tokens.caffeine.dealGlow, textShadowOffset: { width: 0, height: 0 }, textShadowRadius: 22,
  },
  amountUnit: { fontFamily: tokens.font, fontWeight: '700', fontSize: 16, letterSpacing: -0.18, color: tokens.deal },
  remaining: { marginTop: 8, textAlign: 'center', fontFamily: tokens.font, fontWeight: '700', fontSize: 16, lineHeight: 23.2, letterSpacing: -0.18, color: tokens.white },
  dealText: { color: tokens.deal },
  overText: { color: tokens.chartRed },
  unknown: { marginTop: 12, minHeight: 31, flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 12, borderRadius: tokens.radius.chip, backgroundColor: tokens.caffeine.dealTint },
  unknownText: { flexShrink: 1, fontFamily: tokens.font, fontWeight: '700', fontSize: 13, lineHeight: 18.85, letterSpacing: -0.18, color: tokens.deal },
  reference: { textAlign: 'center', fontFamily: tokens.font, fontSize: 12, lineHeight: 16.8, letterSpacing: -0.18, color: tokens.muted },
  listGroup: { marginTop: 10 },
  listTitle: { fontFamily: tokens.fontExtrabold, fontSize: 18, lineHeight: 24.3, letterSpacing: -0.36, color: tokens.ink },
  dayItem: { minHeight: 70, flexDirection: 'row', alignItems: 'center', gap: 12 },
  dayItemLine: { borderTopWidth: 1, borderTopColor: tokens.surfaceTint },
  time: { width: 44, fontFamily: tokens.fontNumbers, fontSize: 18, lineHeight: 22, color: tokens.muted },
  itemName: { fontFamily: tokens.font, fontWeight: '700', fontSize: 16, lineHeight: 23.2, letterSpacing: -0.18, color: tokens.ink },
  meta: { fontFamily: tokens.font, fontSize: 13, lineHeight: 18.85, letterSpacing: -0.18, color: tokens.muted },
  itemAmount: { fontFamily: tokens.fontNumbers, fontSize: 22, color: tokens.ink },
  itemUnit: { fontFamily: tokens.fontNumbers, fontSize: 13 },
  fill: { height: 32, justifyContent: 'center', paddingHorizontal: 11, borderRadius: 10, backgroundColor: tokens.dealSoft },
  fillLabel: { fontFamily: tokens.font, fontWeight: '700', fontSize: 13, lineHeight: 18.85, letterSpacing: -0.26, color: tokens.amberInk },
  footnote: { marginTop: 8, fontFamily: tokens.font, fontSize: 12, lineHeight: 16.8, letterSpacing: -0.18, color: tokens.muted },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: tokens.space.sm },
  // 21-2 ~ 21-5
  entryShell: { paddingHorizontal: 0, paddingTop: 0, paddingBottom: 0, gap: 0 },
  entryBody: { flexGrow: 1, paddingHorizontal: tokens.space.page, paddingTop: tokens.space.sm, paddingBottom: tokens.space.wide },
  title: { fontFamily: tokens.fontExtrabold, fontSize: 22, lineHeight: 28.6, letterSpacing: -0.55, color: tokens.ink },
  subtitle: { marginTop: 6 },
  copy: { fontFamily: tokens.font, fontSize: 15, lineHeight: 22.5, letterSpacing: -0.18, color: tokens.textSecondary },
  note: { fontFamily: tokens.font, fontSize: 12, lineHeight: 16.8, letterSpacing: -0.18, color: tokens.muted },
  notes: { marginTop: tokens.space.md, gap: tokens.space.sm },
  voiceTitle: { marginTop: 24 },
  voiceCard: { marginTop: 20, height: 230, padding: 18, borderRadius: tokens.radius.card, borderWidth: 1.5, borderColor: tokens.line, backgroundColor: tokens.white },
  voiceCardActive: { padding: 17.5, borderWidth: 2, borderColor: tokens.ink },
  voiceInput: { flex: 1, marginBottom: 54, padding: 0, fontFamily: tokens.fontSemibold, fontSize: 20, lineHeight: 32, letterSpacing: -0.4, color: tokens.ink },
  voiceActions: { position: 'absolute', right: 12, bottom: 12, flexDirection: 'row', alignItems: 'center', gap: 4 },
  wave: { marginRight: 4, flexDirection: 'row', alignItems: 'center', gap: 2 },
  waveBar: { width: 3, borderRadius: 1.5, backgroundColor: tokens.caffeine.wave },
  listening: { fontFamily: tokens.font, fontWeight: '700', fontSize: 13, lineHeight: 18.85, letterSpacing: -0.18, color: tokens.amberInk },
  mic: { width: 52, height: 52, borderRadius: 26, alignItems: 'center', justifyContent: 'center', backgroundColor: tokens.deal },
  micOn: { boxShadow: [{ offsetX: 0, offsetY: 0, blurRadius: 0, spreadDistance: 6, color: tokens.caffeine.micHalo }] },
  voiceNote: { marginTop: 10 },
  manual: { marginTop: 20 },
  cards: { marginTop: 12, gap: 12 },
  confirmFooter: { backgroundColor: tokens.bg, paddingHorizontal: tokens.space.page, paddingVertical: tokens.space.md, gap: 10 },
  projection: { minHeight: 62, flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 16, paddingVertical: 11, borderRadius: tokens.radius.control },
  projectionLabel: { fontFamily: tokens.font, fontSize: 13, lineHeight: 18.85, letterSpacing: -0.18, color: tokens.onDarkStrong },
  projectionNote: { fontFamily: tokens.font, fontSize: 12, lineHeight: 18.85, letterSpacing: -0.18, color: tokens.onDarkHint },
  projectionValues: { flexDirection: 'row', alignItems: 'baseline' },
  projectionFrom: { fontFamily: tokens.fontNumbersStrong, fontSize: 24, letterSpacing: 0.24, color: tokens.white, opacity: 0.6, textShadowColor: tokens.caffeine.whiteGlow, textShadowOffset: { width: 0, height: 0 }, textShadowRadius: 18 },
  projectionArrow: { marginLeft: 6, marginRight: 5, fontFamily: tokens.font, fontSize: 15, color: tokens.onDarkHint },
  projectionTo: { fontFamily: tokens.fontNumbersStrong, fontSize: 36, letterSpacing: 0.36, color: tokens.deal, textShadowColor: tokens.caffeine.dealGlow, textShadowOffset: { width: 0, height: 0 }, textShadowRadius: 22 },
  projectionUnit: { marginLeft: 10, fontFamily: tokens.font, fontWeight: '700', fontSize: 13, letterSpacing: -0.18, color: tokens.deal },
  blockedButton: { backgroundColor: tokens.line, opacity: 1 },
  blockedLabel: { color: tokens.textFaint },
  footerNote: { textAlign: 'center', fontFamily: tokens.font, fontSize: 13, lineHeight: 18.85, letterSpacing: -0.18, color: tokens.muted },
  // 주문에서 마신 양 기록
});
