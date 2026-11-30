import React, { useRef, useState } from 'react';
import { useIsFocused } from '@react-navigation/native';
import { StyleSheet, Text, View } from 'react-native';
import { caffeineDailyPath, previewIntakes, saveIntakes, type CaffeineDay, type IntakeInput } from '../../api/caffeine';
import { ApiError } from '../../api/client';
import { useResource } from '../../app/api';
import type { Cafe, Menu } from '../../app/domain';
import { native } from '../../app/native';
import { Button, Card, Empty, Field, Notice, Screen, tokens } from '../../app/ui';
import type { RootStackScreenProps } from '../../navigation/types';
import { useSessionStore } from '../../store/sessionStore';
import { readableError } from '../community/socialModel';
import { makeCaffeineDraft, toCaffeineInput, type CaffeineDraft } from './caffeineDraft';
import { useKoreanDate } from './useKoreanDate';

function IntakeEditor({ draft, locked, change, remove }: {
  draft: CaffeineDraft;
  locked: boolean;
  change: (draft: CaffeineDraft) => void;
  remove: () => void;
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
    change({ ...draft, menuId: item.id, menuName: item.name, labelCaffeineMg: '' });
  };
  return (
    <Card style={styles.section}>
      {menu ? (
        <Text style={styles.heading}>
          {selection.cafeName} · {menu.name} · {menu.size} {menu.temperature}
          {'\n'}{menu.caffeineMg === null ? '함량 미확인' : `1잔당 ${menu.caffeineMg}mg`}
        </Text>
      ) : (
        <Field label="음료명" value={draft.menuName} onChangeText={menuName => change({ ...draft, menuName })}
          maxLength={100} editable={!locked} />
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

export default function CaffeineScreen({ navigation }: RootStackScreenProps<'Caffeine'>) {
  const loggedIn = useSessionStore(state => !!state.accessToken);
  const focused = useIsFocused();
  const date = useKoreanDate(focused && loggedIn);
  const daily = useResource<CaffeineDay>(caffeineDailyPath, { date }, loggedIn);
  const [message, setMessage] = useState('');
  const [drafts, setDrafts] = useState<Array<{ id: number; draft: CaffeineDraft }>>([]);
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
      const result = await previewIntakes(message.trim());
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
      await saveIntakes(batch.key, batch.items);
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
    setFeedback(`${batch.items.length}건을 저장했어요.`);
    daily.reload();
  });

  return (
    <Screen title="카페인 관리" navigation={navigation} tab="record" contentStyle={styles.section}>
      {!loggedIn ? <Card style={styles.section}>
        <Text>로그인하면 카페인 섭취를 기록할 수 있어요.</Text>
        <Button label="로그인" onPress={() => navigation.navigate('Login', { returnTo: { name: 'Caffeine', params: undefined } })} />
      </Card> : (
        <>
          <Card style={styles.section}>
            <Text style={styles.heading}>오늘 섭취량</Text>
            {daily.loading && <Text>섭취 기록을 불러오는 중입니다.</Text>}
            {daily.error && <Empty message={daily.error} onRetry={daily.reload} />}
            {daily.data && <>
              <Text style={styles.amount}>{daily.data.knownCaffeineMg}mg</Text>
              <Text>확인된 합계 · 기준 {daily.data.adultReferenceMg}mg</Text>
              <Text>{daily.data.overReferenceMg > 0
                ? `기준 초과 ${daily.data.overReferenceMg}mg`
                : `기준까지 ${daily.data.remainingCaffeineMg}mg`}
                {daily.data.unknownCount > 0 ? ` · 함량 미확인 ${daily.data.unknownCount}건` : ''}
              </Text>
              {daily.data.items.map(item => (
                <Text key={item.id}>{item.menuName} {item.quantity}잔 · {item.totalCaffeineMg === null
                  ? '함량 미확인' : `${item.totalCaffeineMg}mg`}</Text>
              ))}
            </>}
          </Card>
          <Card style={styles.section}>
            <Field label="마신 음료를 알려 주세요" value={message} onChangeText={value => {
              if (canEdit()) setMessage(value);
            }} placeholder="오늘 오전 9시에 아이스 아메리카노 두 잔" maxLength={200} editable={!editingLocked} />
            <Button label="기록 미리보기" loading={busy === 'preview'}
              disabled={!message.trim() || editingLocked || drafts.length > 0} onPress={preview} />
            <Button label="직접 입력" variant="outline" disabled={editingLocked || drafts.length >= 20} onPress={() => {
              if (!canEdit()) return;
              const entry = { id: ++sequence.current, draft: makeCaffeineDraft() };
              setDrafts(previous => [...previous, entry]);
            }} />
            {unresolved.map((note, index) => <Notice key={index}>{note}</Notice>)}
          </Card>
          <View pointerEvents={editingLocked ? 'none' : 'auto'} style={styles.section}>
            {drafts.map(({ id, draft }) => (
              <IntakeEditor key={id} draft={draft} locked={editingLocked}
                change={next => {
                  if (canEdit()) setDrafts(previous => previous.map(entry => entry.id === id ? { id, draft: next } : entry));
                }}
                remove={() => {
                  if (!canEdit()) return;
                  setUnresolved([]);
                  setDrafts(previous => previous.filter(entry => entry.id !== id));
                }} />
            ))}
          </View>
          {pendingSave && !busy && <Notice>저장 결과를 확인하지 못했어요. 같은 기록의 저장 결과를 다시 확인해 주세요.</Notice>}
          {drafts.length > 0 && <Button label={pendingSave ? '저장 결과 다시 확인' : '확인 후 저장'} loading={busy === 'save'}
            disabled={busy === 'preview'} onPress={save} />}
          {feedback && <Notice>{feedback}</Notice>}
        </>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  section: { gap: 12 },
  heading: { fontSize: 17, fontWeight: '700', color: tokens.text },
  amount: { fontSize: 30, fontWeight: '700', color: tokens.green },
  fields: { flexDirection: 'row', gap: 8 },
  shortField: { flex: 1 },
  dateField: { flex: 1.55 },
});
