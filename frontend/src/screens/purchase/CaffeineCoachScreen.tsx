import React, { useState } from 'react';
import { Pressable, StyleSheet, Switch, Text, TextInput, View } from 'react-native';
import { Bell, CalendarDays, ChevronRight, CircleHelp, Clock3, Coffee, Mic, Send, Sparkles } from 'lucide-react-native';
import { Board, Button, Card, Chip, Notice, Screen, tokens } from '../../app/ui';
import { native } from '../../app/native';
import { coachAlerts, coachAnswer, coachDay, coachReport } from '../../api/mocks/caffeineCoach';
import type { RootStackScreenProps } from '../../navigation/types';
import { env } from '../../utils/env';

const { radius, space } = tokens;
const modes = {
  report: '11월 카페인 리포트',
  chat: '카페인 코치',
  notifications: '카페인 코치 알림 미리보기',
  settings: '카페인 코치 설정',
} as const;
type CoachRoute = RootStackScreenProps<'CaffeineCoach'>;
type CoachView = keyof typeof modes;

export default function CaffeineCoachScreen({ navigation, route }: CoachRoute) {
  const view = route.params?.view ?? 'report';
  const go = (mode: CoachView) => navigation.push('CaffeineCoach', { view: mode });
  // TODO(백엔드 협의) 코치 분석, 대화, 푸시, 설정 API
  if (!env.useMockApi) {
    return <Screen title={modes[view]} navigation={navigation}><Notice>카페인 코치는 준비 중이에요.</Notice></Screen>;
  }

  return (
    <Screen title={modes[view]} navigation={navigation} headerTone={view === 'notifications' ? 'dark' : undefined}>
      {view === 'report' && <Report open={go} />}
      {view === 'chat' && <Chat open={go} onRecommend={() => navigation.navigate('Recommend')} />}
      {view === 'notifications' && <Notifications />}
      {view === 'settings' && <CoachSettings />}
    </Screen>
  );
}

function Report({ open }: { open: (mode: CoachView) => void }) {
  const analyses = [
    { Icon: CalendarDays, title: '기준을 넘은 3일이 모두 월요일이에요', note: '2일 420mg · 9일 450mg · 23일 410mg' },
    { Icon: Clock3, title: '오후 2~4시에 가장 많이 마셔요', note: '오후 기록이 이 시간대에 몰려 있어요' },
    { Icon: CircleHelp, title: '함량 미확인 4건은 계산에서 빠졌어요', note: '제품 표기를 넣으면 리포트가 더 정확해져요' },
    { Icon: Sparkles, title: '다음 주 월요일엔 두 번째 잔부터 디카페인을 추천할게요', note: '' },
  ];
  return (
    <>
      <Board>
        <View style={s.row}>
          <View><Text style={s.light}>하루 평균 · 기록한 {coachReport.recordedDays}일</Text><Text style={s.amount}>{coachReport.average}<Text style={s.unit}> mg</Text></Text></View>
          <View><Text style={s.light}>기준을 넘은 날</Text><Text style={[s.amount, s.over]}>{coachReport.amounts.filter(value => value > coachDay.reference).length}<Text style={s.unit}> 일</Text></Text></View>
        </View>
        <View style={s.chart} accessible accessibilityLabel="11월 일별 카페인 섭취량. 400mg 기준선.">
          <View style={s.reference}><Text style={s.refLabel}>400mg</Text></View>
          {coachReport.amounts.map((value, index) => <View key={index} style={[s.bar, {
            height: Math.max(3, value / 4),
            backgroundColor: value > coachDay.reference ? tokens.chartRed : value ? tokens.onDarkFaint : tokens.onDarkFill,
          }]} />)}
        </View>
        <View style={s.row}><Text style={s.light}>1일</Text><Text style={s.light}>15일</Text><Text style={s.light}>30일</Text></View>
      </Board>
      <View style={s.row}><Text style={s.heading}>카페인 코치 분석</Text><Text style={s.meta}>{coachReport.updated} 업데이트</Text></View>
      {analyses.map(({ Icon, title, note }) => (
        <Card key={title} style={s.analysis}>
          <View style={s.icon}><Icon size={20} color={tokens.green} /></View>
          <View style={s.grow}><Text style={s.label}>{title}</Text>{!!note && <Text style={s.meta}>{note}</Text>}</View>
        </Card>
      ))}
      <Text style={s.meta}>시연용 섭취 기록과 코치 분석이에요.</Text>
      <View style={s.chips}>
        <Chip label="코치에게 물어보기" onPress={() => open('chat')} />
        <Chip label="알림 미리보기" onPress={() => open('notifications')} />
        <Chip label="코치 설정" onPress={() => open('settings')} />
      </View>
    </>
  );
}

function Chat({ open, onRecommend }: { open: (mode: CoachView) => void; onRecommend: () => void }) {
  const [message, setMessage] = useState('');
  const [turns, setTurns] = useState<Array<{ question: string; answer: string }>>([]);
  const [feedback, setFeedback] = useState('');
  const [listening, setListening] = useState(false);
  const remains = coachDay.reference - coachDay.consumed;
  function send(question: string) {
    if (!question.trim()) return;
    setTurns(previous => [...previous, { question: question.trim(), answer: coachAnswer(question) }]);
    setMessage('');
  }
  async function voice() {
    setListening(true);
    setFeedback('');
    try { setMessage(await native.recognizeSpeech()); }
    catch { setFeedback('음성을 읽지 못했어요. 직접 적어 주세요.'); }
    finally { setListening(false); }
  }
  return (
    <>
      <View style={s.row}><Text style={s.label}>오늘 {coachDay.consumed}mg</Text><Text style={s.green}>여유 {remains}mg</Text></View>
      <View style={s.meter}><View style={[s.meterFill, { width: `${coachDay.consumed / coachDay.reference * 100}%` }]} /></View>
      <Text style={[s.meta, s.center]}>시연 대화 · 오늘 14:52</Text>
      <Text style={s.question}>지금 커피 한 잔 더 마셔도 돼?</Text>
      <View style={s.chatRow}>
        <View style={s.icon}><Sparkles size={20} color={tokens.green} /></View>
        <Card style={s.answer}>
          <Text style={s.copy}>오늘 225mg 마셨어요. 기준 400mg까지 175mg 남았어요.</Text>
          {[{ size: 'R', value: 150 }, { size: 'L', value: 200 }].map(({ size, value }) => (
            <View key={size} style={[s.row, s.option, value > remains && s.optionHigh]}>
              <Coffee size={18} color={tokens.green} />
              <Text style={[s.label, s.grow]}>아메리카노 {size}</Text>
              <Text style={[s.number, value > remains && s.over]}>{value} → {coachDay.consumed + value}mg</Text>
            </View>
          ))}
          <Text style={s.copy}>오후 2시 이후엔 평소 섭취가 몰리니, 두 번째 잔은 디카페인도 생각해 보세요.</Text>
        </Card>
      </View>
      {turns.map(({ question, answer }, index) => <React.Fragment key={index}>
        <Text style={s.question}>{question}</Text><Card style={s.answer}><Text style={s.copy}>{answer}</Text></Card>
      </React.Fragment>)}
      <View style={s.chips}>
        <Chip label="근처 디카페인 카페" onPress={onRecommend} />
        <Chip label="내일 아침엔?" onPress={() => send('내일 아침엔?')} />
        <Chip label="이번 주 리포트" onPress={() => open('report')} />
      </View>
      <View style={s.chatRow}>
        <View style={[s.composer, s.grow]}>
          <TextInput accessibilityLabel="코치에게 물어보세요" placeholder="코치에게 물어보세요" maxLength={200}
            placeholderTextColor={tokens.textFaint} style={s.input} value={message} onChangeText={setMessage} onSubmitEditing={() => send(message)} />
          <Pressable accessibilityRole="button" accessibilityLabel="음성 입력" disabled={listening} onPress={voice} hitSlop={8}>
            <Mic size={20} color={tokens.ink} />
          </Pressable>
        </View>
        <Pressable accessibilityRole="button" accessibilityLabel="보내기" style={s.send} disabled={!message.trim()} onPress={() => send(message)}>
          <Send size={20} color={tokens.white} />
        </Pressable>
      </View>
      {!!feedback && <Notice>{feedback}</Notice>}
    </>
  );
}

function Notifications() {
  const [recorded, setRecorded] = useState<'yes' | 'no' | null>(null);
  const notices = [
    { time: '지금', title: '오늘 225mg 마셨어요', body: '기준까지 175mg 남았어요. 아메리카노 R 한 잔은 150mg이에요.' },
    { time: '오전 10:10', title: '아침 커피, 기록할까요?', body: '주말 이 시간에 자주 마셨어요.' },
    { time: '어제 17:20', title: '설정한 시각 이후 커피예요', body: '오후 5시 이후 기록이에요. 다음엔 디카페인 어때요?' },
    { time: '월 09:00', title: '지난주 리포트가 도착했어요', body: '하루 평균 198mg · 기준을 넘은 날 1일 (월요일)' },
  ];
  return (
    <View style={s.lock}>
      <Text style={[s.light, s.center]}>11월 29일 일요일</Text>
      <Text style={s.clock}>14:52</Text>
      {notices.map(({ time, title, body }, index) => (
        <View key={title} style={s.notification}>
          <View style={s.row}><Coffee size={16} color={tokens.deal} /><Text style={[s.light, s.grow]}>커피 주유소 · 카페인 코치</Text><Text style={s.light}>{time}</Text></View>
          <Text style={s.notificationTitle}>{title}</Text><Text style={s.light}>{body}</Text>
          {index === 1 && (recorded ? <Text style={s.light}>{recorded === 'yes' ? '시연 기록을 남겼어요' : '이번 알림을 닫았어요'}</Text> :
            <View style={s.chips}>
              <Button variant="soft" label="마셨어요" onPress={() => setRecorded('yes')} style={s.grow} />
              <Button variant="soft" label="안 마셨어요" onPress={() => setRecorded('no')} style={s.grow} />
            </View>)}
        </View>
      ))}
    </View>
  );
}

function CoachSettings() {
  const [limit, setLimit] = useState(400);
  const [alerts, setAlerts] = useState(coachAlerts.map(() => true));
  const [quiet, setQuiet] = useState(true);
  function adjust(value: number) { setLimit(Math.max(200, Math.min(400, value))); }
  return (
    <>
      <Card>
        <View style={s.row}><Text style={s.heading}>내 하루 기준</Text><Text style={s.number}>{limit} mg</Text></View>
        <View style={s.meter} accessible accessibilityRole="adjustable" accessibilityLabel="내 하루 기준"
          accessibilityValue={{ min: 200, max: 400, now: limit, text: `${limit}mg` }}
          accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
          onAccessibilityAction={({ nativeEvent }) => adjust(limit + (nativeEvent.actionName === 'increment' ? 25 : -25))}>
          <View style={[s.meterFill, { width: `${(limit - 200) / 2}%` }]} />
          <View style={[s.thumb, { left: `${(limit - 200) / 2}%` }]} />
        </View>
        <View style={s.row}>
          {[200, 300, 400].map(value => <Pressable key={value} accessibilityRole="button" onPress={() => adjust(value)} hitSlop={8}>
            <Text style={value === limit ? s.green : s.meta}>{value}{value === 400 ? ' · 식약처 권고' : ''}</Text>
          </Pressable>)}
        </View>
        <Text style={s.meta}>식약처 성인 하루 최대 권고량은 400mg이에요. 더 낮게 정하면 그 기준으로 알려 드려요.</Text>
      </Card>
      <Text style={s.heading}>알림</Text>
      <Card style={s.settingCard}>
        {coachAlerts.map(({ title, description }, index) => (
          <View style={[s.row, s.setting]} key={title}>
            <View style={s.grow}><Text style={s.label}>{title}</Text><Text style={s.meta}>{description}</Text></View>
            <Switch accessibilityLabel={title} value={alerts[index]} trackColor={{ true: tokens.green, false: tokens.line }}
              onValueChange={enabled => setAlerts(previous => previous.map((value, i) => index === i ? enabled : value))} />
          </View>
        ))}
      </Card>
      <Pressable accessibilityRole="switch" accessibilityState={{ checked: quiet }} onPress={() => setQuiet(!quiet)} style={[s.row, s.composer]}>
        <View style={s.grow}><Text style={s.label}>방해 금지 시간</Text><Text style={s.meta}>이 시간엔 알림을 보내지 않아요</Text></View>
        <Text style={s.meta}>{quiet ? '밤 10시 ~ 아침 8시' : '꺼짐'}</Text><ChevronRight size={16} color={tokens.textSecondary} />
      </Pressable>
      <View style={[s.chips, s.notice]}><Bell size={18} color={tokens.green} /><Text style={s.green}>알림은 하루 최대 3번까지만 보내요</Text></View>
      <Text style={s.meta}>시연용 설정이며 실제 알림을 보내지 않아요.</Text>
    </>
  );
}

const s = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: space.sm },
  grow: { flex: 1 },
  light: { fontFamily: tokens.font, color: tokens.onDarkStrong, fontSize: 13, lineHeight: 19 },
  amount: { fontFamily: tokens.fontNumbersStrong, fontSize: 48, color: tokens.deal },
  unit: { fontFamily: tokens.font, fontWeight: '700', fontSize: 15 },
  over: { color: tokens.chartRed },
  chart: { height: 115, position: 'relative', flexDirection: 'row', alignItems: 'flex-end', gap: 3 },
  reference: { position: 'absolute', left: 0, right: 0, bottom: 100, borderTopWidth: 1, borderStyle: 'dashed', borderColor: tokens.onDarkStrong },
  refLabel: { position: 'absolute', bottom: 3, right: 0, color: tokens.white, fontFamily: tokens.font, fontSize: 11 },
  bar: { flex: 1, borderTopLeftRadius: 3, borderTopRightRadius: 3 },
  heading: { color: tokens.ink, fontFamily: tokens.fontExtrabold, fontSize: 18 },
  label: { color: tokens.ink, fontFamily: tokens.font, fontWeight: '700', fontSize: 15 },
  meta: { color: tokens.muted, fontFamily: tokens.font, fontSize: 13, lineHeight: 19 },
  copy: { color: tokens.ink, fontFamily: tokens.font, fontSize: 15, lineHeight: 23 },
  center: { textAlign: 'center' },
  analysis: { flexDirection: 'row', alignItems: 'center' },
  icon: { width: 36, height: 36, borderRadius: 12, backgroundColor: tokens.greenLight, alignItems: 'center', justifyContent: 'center' },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm, alignItems: 'center' },
  green: { color: tokens.green, fontFamily: tokens.font, fontWeight: '700', fontSize: 13 },
  meter: { height: 8, borderRadius: 4, backgroundColor: tokens.line, marginVertical: space.sm },
  meterFill: { height: '100%', borderRadius: 4, backgroundColor: tokens.green },
  thumb: { position: 'absolute', top: -10, marginLeft: -14, width: 28, height: 28, borderRadius: 14, borderWidth: 7, borderColor: tokens.green, backgroundColor: tokens.white },
  question: { alignSelf: 'flex-end', backgroundColor: tokens.ink, color: tokens.white, padding: space.card, borderRadius: radius.control, fontFamily: tokens.font, fontSize: 15 },
  chatRow: { flexDirection: 'row', gap: space.sm, alignItems: 'flex-start' },
  answer: { flex: 1, borderWidth: 0 },
  option: { backgroundColor: tokens.greenLight, borderRadius: radius.control, padding: space.sm },
  optionHigh: { backgroundColor: tokens.errorBg },
  number: { fontFamily: tokens.fontNumbers, fontSize: 18, color: tokens.ink },
  composer: { minHeight: 50, flexDirection: 'row', gap: space.sm, alignItems: 'center', paddingHorizontal: space.card, paddingVertical: space.sm, borderRadius: radius.control, backgroundColor: tokens.white },
  input: { flex: 1, color: tokens.ink, fontFamily: tokens.font, fontSize: 16, padding: 0 },
  send: { width: 50, height: 50, borderRadius: 25, alignItems: 'center', justifyContent: 'center', backgroundColor: tokens.ink },
  lock: { minHeight: 620, backgroundColor: tokens.coachDark, marginHorizontal: -space.page, marginVertical: -space.sm, paddingHorizontal: space.md, paddingVertical: space.wide, gap: space.sm },
  clock: { color: tokens.white, textAlign: 'center', fontFamily: tokens.font, fontWeight: '700', fontSize: 80, letterSpacing: -3.4 },
  notification: { backgroundColor: tokens.onDarkCard, padding: space.md, gap: space.xs, borderRadius: radius.board },
  notificationTitle: { fontFamily: tokens.fontExtrabold, color: tokens.white, fontSize: 15 },
  settingCard: { paddingVertical: 0, gap: 0 },
  setting: { minHeight: 70, borderBottomWidth: StyleSheet.hairlineWidth, borderColor: tokens.line },
  notice: { backgroundColor: tokens.greenLight, padding: space.card, borderRadius: radius.control },
});
