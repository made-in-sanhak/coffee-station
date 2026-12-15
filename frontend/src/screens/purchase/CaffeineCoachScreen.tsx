import React, { useRef, useState } from 'react';
import { ScrollView, Share, StyleSheet, Text, TextInput, View } from 'react-native';
import { Pressable } from '../../components/common/Pressable';
import { useMessageScroll } from '../../components/common/useMessageScroll';
import { useDelayedBusy } from '../../components/common/useDelayedBusy';
import { sizeLabel } from '../map/exploreLogic';
import { koreanLocalDateTime } from './caffeineDraft';
import { CoffeeLoading } from '../../components/common/CoffeeLoading';
import Svg, { Defs, Line, RadialGradient, Rect, Stop } from 'react-native-svg';
import {
  Bell, Bot, Calendar, Camera, ChevronLeft, ChevronRight, CircleAlert, CircleCheck, CircleHelp, Clock, Coffee,
  Flashlight, Info, Mic, Moon, Send, Settings, Share2, type LucideIcon,
} from 'lucide-react-native';
import { Board, Button, Notice, Screen, tokens } from '../../app/ui';
import { native } from '../../app/native';
import { coachAlerts, coachAnswer, coachDay, coachReport } from '../../api/mocks/caffeineCoach';
import {
  coachAdvicePath, coachMessagesPath, coachSettingsPath, sendCoachChat, updateCoachSettings,
  type CoachAction, type CoachAdvice, type CoachMessage, type CoachReply, type CoachSettings as CoachSettingsValue,
} from '../../api/caffeineCoach';
import { useResource } from '../../app/api';
import { useExploreSession } from '../map/exploreSession';
import { caffeineMonthlyPath, saveIntakes, type CaffeineMonth } from '../../api/caffeine';
import type { RootStackScreenProps } from '../../navigation/types';
import { env } from '../../utils/env';

const modes = {
  report: '11월 카페인 리포트',
  chat: '카페인 코치',
  notifications: '카페인 코치 알림 미리보기',
  settings: '카페인 코치 설정',
} as const;
type CoachRoute = RootStackScreenProps<'CaffeineCoach'>;
type CoachNavigation = CoachRoute['navigation'];
type CoachView = keyof typeof modes;
type CoachProps = { navigation: CoachNavigation; open: (mode: CoachView) => void };

// 리포트 그래프: 1mg = 0.24dp, 기준선은 400mg 높이
const barScale = 0.24;
const chartHeight = 116;
const referenceBottom = coachDay.reference * barScale;
const remains = coachDay.reference - coachDay.consumed;
// 내 하루 기준 슬라이더 (200~400mg, 25mg 단위)
const limitMin = 200;
const limitMax = 400;
const limitStep = 25;

export default function CaffeineCoachScreen({ navigation, route }: CoachRoute) {
  const view = route.params?.view ?? 'report';
  const go = (mode: CoachView) => navigation.push('CaffeineCoach', { view: mode });
  if (!env.useMockApi) {
    if (view === 'chat') return <LiveChat navigation={navigation} open={go} />;
    if (view === 'settings') return <LiveSettings navigation={navigation} />;
    if (view === 'report') return <LiveReport navigation={navigation} open={go} month={route.params?.month} />;
    // 잠금화면 미리보기는 시연용이라, 실제 서버 모드에서는 앱 안 알림 목록으로 안내합니다.
    return (
      <Screen title={modes[view]} navigation={navigation} contentStyle={s.settingsContent}>
        <Notice>코치 알림은 앱 안 알림 목록에서 볼 수 있어요.</Notice>
        <View style={s.chips}>
          <CoachChip label="알림 목록 보기" onPress={() => navigation.navigate('Notification')} />
          <CoachChip label="코치 설정" onPress={() => go('settings')} />
        </View>
      </Screen>
    );
  }
  if (view === 'chat') return <Chat navigation={navigation} open={go} />;
  if (view === 'notifications') return <Notifications navigation={navigation} />;
  if (view === 'settings') return <CoachSettings navigation={navigation} />;
  return <Report navigation={navigation} open={go} />;
}

function HeaderIcon({ label, Icon, onPress }: { label: string; Icon: LucideIcon; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} hitSlop={10} onPress={onPress} style={s.headerIcon}>
      <Icon size={20} color={tokens.ink} />
    </Pressable>
  );
}

function CoachChip({ label, onPress }: { label: string; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="button" onPress={onPress} style={s.chip}>
      <Text style={s.chipLabel}>{label}</Text>
    </Pressable>
  );
}

// 22-3 월간 리포트
function Report({ navigation, open }: CoachProps) {
  const { amounts, average, month, recordedDays, today, updated } = coachReport;
  const overDays = amounts.filter(value => value > coachDay.reference).length;
  const analyses = [
    { Icon: Calendar, tone: s.iconRed, color: tokens.sale, title: '기준을 넘은 3일이 모두 월요일이에요', note: '2일 420mg · 9일 450mg · 23일 410mg' },
    { Icon: Clock, tone: s.iconAmber, color: tokens.amberInk, title: '오후 2~4시에 가장 많이 마셔요', note: '오후 기록이 이 시간대에 몰려 있어요' },
    { Icon: CircleHelp, tone: s.iconPale, color: tokens.textSecondary, title: '함량 미확인 4건은 계산에서 빠졌어요', note: '제품 표기를 넣으면 리포트가 더 정확해져요' },
    { Icon: Moon, tone: s.iconGreen, color: tokens.green, title: '다음 주 월요일엔 두 번째 잔부터 디카페인을 추천할게요', note: '' },
  ];
  const share = () => {
    Share.share({
      message: `${month} 카페인 리포트 (시연용)\n하루 평균 ${average}mg · 기록한 ${recordedDays}일\n기준 ${coachDay.reference}mg을 넘은 날 ${overDays}일`,
    }).catch(() => undefined);
  };
  return (
    <Screen title={modes.report} navigation={navigation} contentStyle={s.reportContent}
      headerRight={<HeaderIcon label="리포트 공유" Icon={Share2} onPress={share} />}>
      <Board style={s.reportBoard}>
        <View style={s.stats}>
          <View>
            <Text style={s.statLabel}>하루 평균 · 기록한 {recordedDays}일</Text>
            <View style={s.statValue}>
              <Text style={s.average}>{average}</Text>
              <Text style={s.averageUnit}>mg</Text>
            </View>
          </View>
          <View style={s.statRight}>
            <Text style={s.statLabel}>기준을 넘은 날</Text>
            <View style={[s.statValue, s.overValue]}>
              <Text style={s.overDays}>{overDays}</Text>
              <Text style={s.overUnit}>일</Text>
            </View>
          </View>
        </View>
        <View style={s.chart} accessible accessibilityLabel={`${month} 일별 카페인 섭취량. ${coachDay.reference}mg 기준선.`}>
          {amounts.map((value, index) => (
            <View key={index} style={[
              s.bar,
              value ? { height: Math.min(chartHeight, value * barScale) } : s.emptyBar,
              value > coachDay.reference ? s.barOver : index + 1 === today ? s.barToday : value ? s.barNormal : null,
            ]} />
          ))}
          <View pointerEvents="none" style={s.referenceLine}>
            <Svg width="100%" height={2}>
              <Line x1="0" y1="1" x2="100%" y2="1" stroke={tokens.onDarkStrong} strokeWidth={2} strokeDasharray="6 4" />
            </Svg>
          </View>
          <Text style={s.referenceLabel}>{coachDay.reference}mg</Text>
        </View>
        <View style={s.axis}>
          <Text style={s.axisLabel}>1일</Text>
          <Text style={[s.axisLabel, s.axisMiddle]}>15일</Text>
          <Text style={s.axisLabel}>{amounts.length}일</Text>
        </View>
      </Board>
      <View style={s.analysisHead}>
        <Text style={s.heading}>카페인 코치 분석</Text>
        <Text style={s.updated}>{updated} 업데이트</Text>
      </View>
      <View style={s.reportInfo}>
        <Info size={16} color={tokens.muted} />
        <Text style={s.infoText}>분석 숫자는 서버가 기록으로 계산하고, AI는 문장만 다듬어요</Text>
      </View>
      {analyses.map(({ Icon, tone, color, title, note }) => (
        <View key={title} style={s.analysis}>
          <View style={[s.analysisIcon, tone]}><Icon size={18} color={color} /></View>
          <View style={s.grow}>
            <Text style={s.analysisTitle}>{title}</Text>
            {!!note && <Text style={s.analysisNote}>{note}</Text>}
          </View>
        </View>
      ))}
      <Text style={s.demo}>시연용 섭취 기록과 코치 분석이에요.</Text>
      <View style={s.chips}>
        <CoachChip label="코치에게 물어보기" onPress={() => open('chat')} />
        <CoachChip label="알림 미리보기" onPress={() => open('notifications')} />
        <CoachChip label="코치 설정" onPress={() => open('settings')} />
      </View>
    </Screen>
  );
}

// 서버 이력은 서버의 ISO 시각, 아직 이력에 없는 새 대화는 전송·수신 시각을 사용한다.
export function coachMessageTime(value: string | number) {
  const instant = typeof value === 'number' ? value : Date.parse(value);
  if (!Number.isFinite(instant)) return '';
  const stamp = koreanLocalDateTime(instant);
  return stamp.slice(0, 10).replace(/-/g, '.') + ' · ' + stamp.slice(11, 16);
}

function MessageTime({ at, mine }: { at: string | number; mine?: boolean }) {
  const stamp = coachMessageTime(at);
  return stamp ? <Text style={[s.messageTime, mine && s.myTime]}>{stamp}</Text> : null;
}

// 22-4 코치 대화
function Chat({ navigation, open }: CoachProps) {
  const conversation = useMessageScroll(navigation);
  const [message, setMessage] = useState('');
  const [turns, setTurns] = useState<Array<{ question: string; answer: string; at: number }>>([]);
  const [feedback, setFeedback] = useState('');
  const [listening, setListening] = useState(false);
  function send(question: string) {
    if (!question.trim()) return;
    conversation.followLatest();
    setTurns(previous => [...previous, { question: question.trim(), answer: coachAnswer(question), at: Date.now() }]);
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
    <Screen title={modes.chat} navigation={navigation} contentStyle={s.chatContent}
      avoidKeyboard scrollProps={conversation.listProps}
      headerRight={<HeaderIcon label="카페인 코치 설정" Icon={Settings} onPress={() => open('settings')} />}
      footer={(
        <View style={s.composerBar}>
          <View style={s.composer}>
            <TextInput accessibilityLabel="코치에게 물어보세요" placeholder="코치에게 물어보세요" maxLength={200}
              returnKeyType="send" submitBehavior="submit" onFocus={conversation.followLatest}
              placeholderTextColor={tokens.textFaint} style={s.input} value={message} onChangeText={setMessage} onSubmitEditing={() => send(message)} />
            <Pressable accessibilityRole="button" accessibilityLabel="음성 입력" disabled={listening} onPress={voice} hitSlop={8}>
              <Mic size={20} color={tokens.ink} />
            </Pressable>
          </View>
          <Pressable accessibilityRole="button" accessibilityLabel="보내기" style={s.send} disabled={!message.trim()} onPress={() => send(message)}>
            <Send size={20} color={tokens.white} />
          </Pressable>
        </View>
      )}>
      <View style={s.meterRow}>
        <Text style={s.meterText}>오늘 <Text style={s.meterNumber}>{coachDay.consumed}</Text>mg</Text>
        <View style={s.meterTrack}><View style={s.meterFill} /></View>
        <Text style={[s.meterText, s.meterGreen]}>여유 <Text style={s.meterNumber}>{remains}</Text>mg</Text>
      </View>
      <Text style={s.chatStamp}>시연 대화 · 오늘 14:52</Text>
      <View style={[s.question, s.questionFirst]}><Text style={s.questionText}>지금 커피 한 잔 더 마셔도 돼?</Text></View>
      <View style={s.botRow}>
        <View style={s.avatar}><Bot size={18} color={tokens.deal} /></View>
        <View style={s.thread}>
          <View style={s.answer}>
            <Text style={s.answerText}>
              오늘 {coachDay.consumed}mg 마셨어요. 기준 {coachDay.reference}mg까지 {remains}mg 남아서 <Text style={s.answerStrong}>아메리카노 R 한 잔(150mg)</Text>까지는 괜찮아요.
            </Text>
            <View style={s.compare}>
              {[{ size: 'R', value: 150 }, { size: 'L', value: 200 }].map(({ size, value }) => {
                const over = value > remains;
                const Mark = over ? CircleAlert : CircleCheck;
                return (
                  <View key={size} style={[s.compareRow, over ? s.compareOver : s.compareOk]}>
                    <Mark size={18} color={over ? tokens.sale : tokens.green} />
                    <Text style={s.compareName}>아메리카노 {size}</Text>
                    <Text style={[s.compareValue, over && s.compareValueOver]}>{value} <Text style={s.compareArrow}>→</Text> {coachDay.consumed + value}mg</Text>
                  </View>
                );
              })}
            </View>
          </View>
          <View style={s.answer}>
            <Text style={s.answerText}>오후 2시 이후엔 평소 섭취가 몰리니, 두 번째 잔은 디카페인도 생각해 보세요.</Text>
          </View>
          {turns.map(({ question, answer, at }, index) => (
            <React.Fragment key={index}>
              <View style={s.question}><Text style={s.questionText}>{question}</Text></View>
              <View style={s.answer}><Text style={s.answerText}>{answer}</Text></View>
                <MessageTime at={at} />
            </React.Fragment>
          ))}
          <View style={s.chatChips}>
            <CoachChip label="근처 디카페인 카페" onPress={() => navigation.navigate('Recommend')} />
            <CoachChip label="내일 아침엔?" onPress={() => send('내일 아침엔?')} />
            <CoachChip label="이번 주 리포트" onPress={() => open('report')} />
          </View>
        </View>
      </View>
      {!!feedback && <View style={s.feedback}><Notice>{feedback}</Notice></View>}
    </Screen>
  );
}

// 22-5 잠금화면 알림 미리보기
function Notifications({ navigation }: { navigation: CoachNavigation }) {
  const [recorded, setRecorded] = useState<'yes' | 'no' | null>(null);
  const notices = [
    { time: '지금', title: `오늘 ${coachDay.consumed}mg 마셨어요`, body: `기준까지 ${remains}mg 남았어요. 아메리카노 R 한 잔(150mg)까지는 괜찮아요.` },
    { time: '오전 10:10', title: '아침 커피, 기록할까요?', body: '주말 이 시간에 자주 마셨어요.' },
    { time: '어제 17:20', title: '설정한 시각 이후 커피예요', body: '오후 5시 이후 기록이에요. 다음엔 디카페인 어때요?' },
  ];
  return (
    <Screen navigation={navigation} header={false} headerTone="dark" surface="dark" scroll={false} contentStyle={s.lockContent}>
      <View style={s.lock}>
        <View pointerEvents="none" style={StyleSheet.absoluteFill}>
          <Svg width="100%" height="100%">
            <Defs>
              <RadialGradient id="coach-lock" cx="30.4%" cy="20.5%" rx="89.3%" ry="60.2%" fx="30.4%" fy="20.5%">
                <Stop offset="0" stopColor={tokens.caffeine.lockGlow} />
                <Stop offset="0.55" stopColor={tokens.board} />
                <Stop offset="1" stopColor={tokens.coachDark} />
              </RadialGradient>
            </Defs>
            <Rect width="100%" height="100%" fill="url(#coach-lock)" />
          </Svg>
        </View>
        <ScrollView contentContainerStyle={s.lockBody}>
          <Text style={s.lockDate}>11월 29일 일요일</Text>
          <Text style={s.lockClock}>14:52</Text>
          <View style={s.lockList}>
            {notices.map(({ time, title, body }, index) => (
              <View key={title} style={s.noti}>
                <View style={s.notiHead}>
                  <View style={s.notiLogo}><Coffee size={16} strokeWidth={2.5} color={tokens.ink} /></View>
                  <Text style={s.notiApp}>커피 주유소 · 카페인 코치</Text>
                  <Text style={s.notiTime}>{time}</Text>
                </View>
                <Text style={s.notiTitle}>{title}</Text>
                <Text style={s.notiBody}>{body}</Text>
                {index === 1 && (recorded ? (
                  <Text style={s.notiResult}>{recorded === 'yes' ? '시연 기록을 남겼어요' : '이번 알림을 닫았어요'}</Text>
                ) : (
                  <View style={s.notiActions}>
                    <Pressable accessibilityRole="button" accessibilityLabel="마셨어요" onPress={() => setRecorded('yes')} style={s.notiButton}>
                      <Text style={s.notiButtonLabel}>마셨어요</Text>
                    </Pressable>
                    <Pressable accessibilityRole="button" accessibilityLabel="안 마셨어요" onPress={() => setRecorded('no')} style={[s.notiButton, s.notiButtonQuiet]}>
                      <Text style={[s.notiButtonLabel, s.notiButtonLabelLight]}>안 마셨어요</Text>
                    </Pressable>
                  </View>
                ))}
              </View>
            ))}
            <View style={[s.noti, s.folded]}>
              <Text style={s.foldedTitle}>월 09:00 · 지난주 리포트가 도착했어요</Text>
              <Text style={s.foldedBody}>하루 평균 198mg · 기준을 넘은 날 1일 (월요일)</Text>
            </View>
          </View>
          <View style={s.lockFoot}>
            <View style={s.lockRing} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
              <Flashlight size={20} color={tokens.white} />
            </View>
            <Text style={s.lockHint}>알림 미리보기 · 시연</Text>
            <View style={s.lockRing} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
              <Camera size={20} color={tokens.white} />
            </View>
          </View>
        </ScrollView>
        <Pressable accessibilityRole="button" accessibilityLabel="이전 화면" hitSlop={12} style={s.lockBack}
          onPress={() => (navigation.canGoBack() ? navigation.goBack() : navigation.navigate('Home'))}>
          <ChevronLeft size={24} color={tokens.white} />
        </Pressable>
      </View>
    </Screen>
  );
}

function Toggle({ label, value, onChange, disabled = false }: {
  label: string; value: boolean; onChange: (value: boolean) => void; disabled?: boolean;
}) {
  return (
    <Pressable accessibilityRole="switch" accessibilityLabel={label} accessibilityState={{ checked: value, disabled }} disabled={disabled} hitSlop={8}
      onPress={() => onChange(!value)} style={[s.toggle, value && s.toggleOn]}>
      <View style={[s.knob, value && s.knobOn]} />
    </Pressable>
  );
}

// 22-6 코치 설정
function CoachSettings({ navigation }: { navigation: CoachNavigation }) {
  const [limit, setLimit] = useState(limitMax);
  const [alerts, setAlerts] = useState(coachAlerts.map(() => true));
  const [quiet, setQuiet] = useState(true);
  const [trackWidth, setTrackWidth] = useState(0);
  const ratio = (limit - limitMin) / (limitMax - limitMin);
  function adjust(value: number) {
    setLimit(Math.max(limitMin, Math.min(limitMax, Math.round(value / limitStep) * limitStep)));
  }
  function drag(x: number) {
    if (trackWidth > 0) adjust(limitMin + x / trackWidth * (limitMax - limitMin));
  }
  return (
    <Screen title={modes.settings} navigation={navigation} contentStyle={s.settingsContent}>
      <View style={s.limitCard}>
        <View style={s.limitHead}>
          <Text style={s.limitTitle}>내 하루 기준</Text>
          <View style={s.limitValue}>
            <Text style={s.limitNumber}>{limit}</Text>
            <Text style={s.limitUnit}>mg</Text>
          </View>
        </View>
        <View style={s.slider} onLayout={event => setTrackWidth(event.nativeEvent.layout.width)}
          accessible accessibilityRole="adjustable" accessibilityLabel="내 하루 기준"
          accessibilityValue={{ min: limitMin, max: limitMax, now: limit, text: `${limit}mg` }}
          accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
          onAccessibilityAction={({ nativeEvent }) => adjust(limit + (nativeEvent.actionName === 'increment' ? limitStep : -limitStep))}
          onStartShouldSetResponder={() => true}
          onMoveShouldSetResponder={() => true}
          onResponderTerminationRequest={() => false}
          onResponderGrant={event => drag(event.nativeEvent.locationX)}
          onResponderMove={event => drag(event.nativeEvent.locationX)}>
          <View pointerEvents="none" style={s.sliderTrack}>
            <View style={[s.sliderFill, { width: `${ratio * 100}%` }]} />
          </View>
          <View pointerEvents="none" style={[s.sliderThumb, { left: `${ratio * 100}%` }]} />
        </View>
        <View style={s.scale}>
          {[200, 300, 400].map(value => (
            <Pressable key={value} accessibilityRole="button" onPress={() => adjust(value)} hitSlop={8}>
              <Text style={[s.scaleLabel, value === limit && s.scaleOn]}>{value}{value === 400 ? ' · 식약처 권고' : ''}</Text>
            </Pressable>
          ))}
        </View>
        <Text style={s.limitNote}>식약처 성인 하루 최대 권고량은 400mg이에요. 더 낮게 정하면 그 기준으로 알려 드려요.</Text>
      </View>
      <Text style={[s.heading, s.alertHeading]}>알림</Text>
      <View style={s.alertCard}>
        {coachAlerts.map(({ title, description }, index) => (
          <View key={title} style={[s.alertRow, index > 0 && s.alertDivider]}>
            <View style={s.grow}>
              <Text style={s.rowTitle}>{title}</Text>
              <Text style={s.rowNote}>{description}</Text>
            </View>
            <Toggle label={title} value={alerts[index]}
              onChange={enabled => setAlerts(previous => previous.map((value, i) => (index === i ? enabled : value)))} />
          </View>
        ))}
      </View>
      <Pressable accessibilityRole="switch" accessibilityState={{ checked: quiet }} onPress={() => setQuiet(!quiet)} style={s.quietCard}>
        <View style={s.grow}>
          <Text style={s.rowTitle}>방해 금지 시간</Text>
          <Text style={s.rowNote}>이 시간엔 알림을 보내지 않아요</Text>
        </View>
        <Text style={s.quietValue}>{quiet ? '밤 10시 ~ 아침 8시' : '꺼짐'}</Text>
        <ChevronRight size={16} color={tokens.textSecondary} />
      </Pressable>
      <View style={s.bellNotice}>
        <Bell size={18} color={tokens.caffeine.noticeInk} />
        <Text style={s.bellText}>알림은 하루 최대 3번까지만 보내요</Text>
      </View>
      <Text style={s.demo}>시연용 설정이며 실제 알림을 보내지 않아요.</Text>
    </Screen>
  );
}

// ---- 실제 서버 모드 (숫자는 모두 서버 계산값) ----

const koreaToday = () => new Date(Date.now() + 9 * 3_600_000).toISOString().slice(0, 10);
const analysisStyle: Record<CaffeineMonth['analysis'][number]['kind'], { Icon: LucideIcon; tone: 'iconRed' | 'iconGreen' | 'iconAmber' | 'iconPale'; color: string }> = {
  OVER: { Icon: Calendar, tone: 'iconRed', color: tokens.sale },
  UNDER: { Icon: CircleCheck, tone: 'iconGreen', color: tokens.green },
  PEAK: { Icon: Clock, tone: 'iconAmber', color: tokens.amberInk },
  UNKNOWN: { Icon: CircleHelp, tone: 'iconPale', color: tokens.textSecondary },
  TIP: { Icon: Moon, tone: 'iconGreen', color: tokens.green },
  EMPTY: { Icon: Info, tone: 'iconPale', color: tokens.textSecondary },
};

// 22-3 월간 리포트(실제 기록)
function LiveReport({ navigation, open, month: requested }: CoachProps & { month?: string }) {
  const today = koreaToday();
  const month = requested ?? today.slice(0, 7);
  const { data, error, errorStatus, reload } = useResource<CaffeineMonth>(caffeineMonthlyPath, { month });
  const title = `${Number(month.slice(5, 7))}월 카페인 리포트`;
  // 같은 서버·계정·월의 마지막 집계는 통신 장애 때만 유지한다. 권한 오류 등은 숨긴다.
  const report = error && errorStatus && errorStatus < 500 ? undefined : data;
  const stats = report?.stats;
  const limitMg = report?.limitMg;
  const days = stats?.dailyMg ?? [];
  const peak = Math.max(0, ...days.map(day => day.mg));
  // 기준선이 막대 영역의 위쪽 5/6 높이에 오도록, 더 많이 마신 날이 있으면 그 날에 맞춰 줄입니다.
  const scale = limitMg ? chartHeight / Math.max(limitMg * 1.2, peak, 1) : 0;
  const lineBottom = (limitMg ?? 0) * scale;
  const share = () => {
    if (!stats || !limitMg) return;
    Share.share({
      message: `${title}\n하루 평균 ${stats.averageMg}mg · 기록한 ${stats.recordedDays}일\n기준 ${limitMg}mg을 넘은 날 ${stats.overLimitDays}일`,
    }).catch(() => undefined);
  };
  const board = (
    <Board style={s.reportBoard} accessibilityLabel={report ? undefined : error || '리포트를 불러오는 중이에요.'}>
      <View style={s.stats}>
        <View>
          <Text style={s.statLabel}>하루 평균 · 기록한 {stats?.recordedDays ?? '—'}일</Text>
          <View style={s.statValue}>
            <Text style={s.average}>{stats?.averageMg ?? '—'}</Text>
            <Text style={s.averageUnit}>mg</Text>
          </View>
        </View>
        <View style={s.statRight}>
          <Text style={s.statLabel}>기준을 넘은 날</Text>
          <View style={[s.statValue, s.overValue]}>
            <Text style={s.overDays}>{stats?.overLimitDays ?? '—'}</Text>
            <Text style={s.overUnit}>일</Text>
          </View>
        </View>
      </View>
      <View style={s.chart} accessible={!!report} accessibilityLabel={report ? `${title} 일별 카페인 섭취량. ${limitMg}mg 기준선.` : undefined}>
        {days.map(({ date, mg }) => (
          <View key={date} style={[
            s.bar,
            mg ? { height: Math.min(chartHeight, mg * scale) } : s.emptyBar,
            limitMg && mg > limitMg ? s.barOver : date === today ? s.barToday : mg ? s.barNormal : null,
          ]} />
        ))}
        {limitMg !== undefined && (
          <>
            <View pointerEvents="none" style={[s.referenceLine, { bottom: lineBottom }]}>
              <Svg width="100%" height={2}>
                <Line x1="0" y1="1" x2="100%" y2="1" stroke={tokens.onDarkStrong} strokeWidth={2} strokeDasharray="6 4" />
              </Svg>
            </View>
            <Text style={[s.referenceLabel, { bottom: lineBottom + 3.5 }]}>{limitMg}mg</Text>
          </>
        )}
      </View>
      <View style={s.axis}>
        <Text style={s.axisLabel}>1일</Text>
        <Text style={[s.axisLabel, s.axisMiddle]}>15일</Text>
        <Text style={s.axisLabel}>{stats ? days.length : '—'}일</Text>
      </View>
    </Board>
  );
  if (!report) {
    return (
      <Screen title={title} navigation={navigation} contentStyle={s.reportContent}>
        {board}
        {error ? (
          <View style={s.liveNotice}>
            <Notice>{error}</Notice>
            <CoachChip label="다시 불러오기" onPress={reload} />
          </View>
        ) : <CoffeeLoading label="리포트를 불러오는 중이에요." />}
      </Screen>
    );
  }
  return (
    <Screen title={title} navigation={navigation} contentStyle={s.reportContent}
      headerRight={<HeaderIcon label="리포트 공유" Icon={Share2} onPress={share} />}>
      {board}
      {error && (
        <View style={s.liveNotice}>
          <Notice>리포트를 갱신하지 못해 마지막으로 확인한 기록을 보여 드려요.</Notice>
          <CoachChip label="다시 불러오기" onPress={reload} />
        </View>
      )}
      <View style={s.analysisHead}>
        <Text style={s.heading}>카페인 코치 분석</Text>
        {!error && <Text style={s.updated}>{`${today.slice(5, 7)}.${today.slice(8, 10)} 업데이트`}</Text>}
      </View>
      <View style={s.reportInfo}>
        <Info size={16} color={tokens.muted} />
        <Text style={s.infoText}>분석 숫자와 문장은 서버가 내 기록으로 계산해요. 기준은 내 하루 기준 {limitMg}mg이에요.</Text>
      </View>
      {report.analysis.map(({ kind, title: line, note }) => {
        const { Icon, tone, color } = analysisStyle[kind];
        return (
          <View key={kind + line} style={s.analysis}>
            <View style={[s.analysisIcon, s[tone]]}><Icon size={18} color={color} /></View>
            <View style={s.grow}>
              <Text style={s.analysisTitle}>{line}</Text>
              {!!note && <Text style={s.analysisNote}>{note}</Text>}
            </View>
          </View>
        );
      })}
      <View style={s.chips}>
        <CoachChip label="코치에게 물어보기" onPress={() => open('chat')} />
        <CoachChip label="코치 설정" onPress={() => open('settings')} />
      </View>
    </Screen>
  );
}

const errorText = (error: unknown, fallback: string) => (error instanceof Error && error.message ? error.message : fallback);
const quickQuestions = ['한 잔 더 마셔도 돼?', '이번 주 어땠어?', '오늘 기록 보기'];

function Meter({ today }: { today: CoachAdvice }) {
  const ratio = today.limitMg ? Math.min(100, (today.todayMg / today.limitMg) * 100) : 0;
  const over = today.overMg > 0;
  return (
    <View style={s.meterRow} accessible accessibilityLabel={`오늘 ${today.todayMg}mg, 기준 ${today.limitMg}mg`}>
      <Text style={s.meterText}>오늘 <Text style={s.meterNumber}>{today.todayMg}</Text>mg</Text>
      <View style={s.meterTrack}><View style={[s.meterFillLive, over && s.meterFillOver, { width: `${ratio}%` }]} /></View>
      <Text style={[s.meterText, over ? s.meterOver : s.meterGreen]}>
        {over ? '초과 ' : '여유 '}
        {/* 본문과 같은 표시를 쓰도록 서버 문구를 따릅니다(399.95mg이면 '0.1mg 미만'). */}
        {over || today.remainingText === `${today.remainingMg}mg`
          ? <><Text style={s.meterNumber}>{over ? today.overMg : today.remainingMg}</Text>mg</>
          : today.remainingText}
      </Text>
    </View>
  );
}

function ReplyMenus({ reply }: { reply: CoachReply }) {
  const { recommended, excluded, notice } = reply.menus;
  return (
    <>
      {(recommended.length > 0 || excluded.length > 0) && (
        <View style={s.compare}>
          {recommended.map(menu => (
            <View key={menu.priceId} style={[s.compareRow, s.compareOk]}>
              <CircleCheck size={18} color={tokens.green} />
              <View style={s.grow}>
                <Text style={s.compareName}>{menu.name} {sizeLabel(menu.size)}</Text>
                <Text style={s.compareCafe}>{menu.cafeName}</Text>
              </View>
              {menu.caffeineMg !== null && (
                <Text style={s.compareValue}>{menu.caffeineMg} <Text style={s.compareArrow}>→</Text> {Math.round((reply.today.todayMg + menu.caffeineMg) * 10) / 10}mg</Text>
              )}
            </View>
          ))}
          {excluded.map(menu => (
            <View key={menu.priceId} style={[s.compareRow, s.compareOver]} accessible accessibilityLabel={menu.reason}>
              <CircleAlert size={18} color={tokens.sale} />
              <View style={s.grow}>
                <Text style={s.compareName}>{menu.name} {sizeLabel(menu.size)}</Text>
                <Text style={s.compareCafe}>{menu.cafeName}</Text>
              </View>
              <Text style={[s.compareValue, s.compareValueOver]}>{menu.caffeineMg}mg</Text>
            </View>
          ))}
        </View>
      )}
      {excluded.map(menu => <Text key={menu.priceId} style={s.compareReason}>{menu.reason}</Text>)}
      {!!notice && <Text style={s.compareReason}>{notice}</Text>}
    </>
  );
}

const decafCafeChip = '근처 디카페인 카페';
const consumedLabel = (iso: string) => {
  const local = new Date(new Date(iso).getTime() + 9 * 3_600_000);
  const hour = local.getUTCHours(), minute = local.getUTCMinutes();
  return `${hour < 12 ? '오전' : '오후'} ${hour % 12 || 12}:${String(minute).padStart(2, '0')}`;
};

// 코치가 돌려준 확인 버튼. 기록 저장·설정 변경은 사용자가 눌렀을 때만 기존 저장 API로 합니다.
function ReplyAction({ action, onSend }: { action: CoachAction; onSend: (text: string) => void }) {
  const [state, setState] = useState<'idle' | 'busy' | 'done'>('idle');
  const [error, setError] = useState('');
  // 같은 기록을 다시 눌러도 한 번만 저장되도록 저장 키를 카드마다 한 번 만듭니다.
  const [saveKey, setSaveKey] = useState<string | null>(null);
  if (action.type === 'CLARIFY') {
    return (
      <View style={s.actionChips}>
        {action.options.map(option => <CoachChip key={option.message} label={option.label} onPress={() => onSend(option.message)} />)}
      </View>
    );
  }
  const intake = action.type === 'CONFIRM_INTAKE' ? action.preview : null;
  const change = action.type === 'CONFIRM_SETTING' ? action.change : null;
  async function confirm() {
    setState('busy');
    setError('');
    try {
      if (intake) {
        const key = saveKey ?? await native.randomHex(20);
        setSaveKey(key);
        await saveIntakes(key, [{
          source: intake.source, menuName: intake.menuName, quantity: intake.quantity, consumedAt: intake.consumedAt,
          ...(intake.menuId && { menuId: intake.menuId }),
        }]);
      } else if (change) {
        await updateCoachSettings({ dailyLimitMg: change.dailyLimitMg });
      }
      setState('done');
    } catch (failure) {
      setState('idle');
      setError(errorText(failure, '저장하지 못했어요. 다시 눌러 주세요.'));
    }
  }
  const title = intake
    ? `${intake.menuName}${intake.size ? ' ' + sizeLabel(intake.size) : ''} ${intake.quantity}잔`
    : `하루 기준 ${change?.dailyLimitMg}mg`;
  const note = intake
    ? `${consumedLabel(intake.consumedAt)} · ${intake.totalCaffeineMg === null ? '함량 미확인' : `카페인 ${intake.totalCaffeineMg}mg`}`
    : '내 하루 기준을 바꿔요';
  return (
    <View style={s.actionCard}>
      <View style={s.compareRow}>
        <View style={s.grow}>
          <Text style={s.compareName}>{title}</Text>
          <Text style={s.compareCafe}>{note}</Text>
        </View>
      </View>
      <Button label={state === 'done' ? (intake ? '기록했어요' : '바꿨어요') : intake ? '기록하기' : '기준 바꾸기'}
        variant={state === 'done' ? 'soft' : 'primary'} disabled={state !== 'idle'} loading={state === 'busy'}
        onPress={confirm} style={s.actionButton} />
      {!!error && <Text style={s.compareReason}>{error}</Text>}
    </View>
  );
}

function LiveChat({ navigation, open }: CoachProps) {
  const conversation = useMessageScroll(navigation);
  const advice = useResource<CoachAdvice>(coachAdvicePath);
  // 서버에도 새 질문과 답이 저장된다. 이 화면에서 보낸 대화와 이전 기록을 겹쳐 그리지 않는다.
  const [previousMessages, setPreviousMessages] = useState<CoachMessage[]>();
  const history = useResource<CoachMessage[]>(coachMessagesPath, undefined, !previousMessages);
  const [message, setMessage] = useState('');
  const [turns, setTurns] = useState<Array<{ question: string; sentAt: number; reply?: CoachReply; receivedAt?: number }>>([]);
  const [sending, setSending] = useState(false);
  const inFlight = useRef(false);
  const showWaiting = useDelayedBusy(sending);
  const waitingForAdvice = useDelayedBusy(advice.loading);
  const [unsent, setUnsent] = useState('');
  const draft = useRef('');
  const edit = (value: string) => {
    draft.current = value;
    setMessage(value);
  };
  const [feedback, setFeedback] = useState('');
  const [listening, setListening] = useState(false);
  const last = turns[turns.length - 1]?.reply;
  async function send(text: string) {
    const question = text.trim();
    if (!question || inFlight.current || listening) return;
    inFlight.current = true;
    if (!turns.length) setPreviousMessages(history.data ?? []);
    conversation.followLatest();
    // 추천 질문을 눌러도 사용자가 작성 중이던 초안은 남겨 둔다.
    if (text === draft.current) edit('');
    setUnsent('');
    setFeedback('');
    setSending(true);
    const sentAt = Date.now();
    setTurns(previous => [...previous, { question, sentAt }]);
    try {
      // "한 잔 더" 후보를 근처(도보 15분)에서 고르도록 지도에서 보고 있던 위치를 함께 보냅니다.
      const { latitude, longitude } = useExploreSession.getState().center;
      const reply = await sendCoachChat(question, { lat: latitude, lng: longitude });
      const receivedAt = Date.now();
      setTurns(previous => previous.map((turn, index) =>
        index === previous.length - 1 ? { ...turn, reply, receivedAt } : turn));
      advice.reload();
    } catch (error) {
      if (!turns.length) setPreviousMessages(undefined);
      setTurns(previous => previous.slice(0, -1));
      if (draft.current) setUnsent(question);
      else edit(question);
      setFeedback(errorText(error, '답을 받지 못했어요. 잠시 후 다시 보내 주세요.'));
    } finally {
      inFlight.current = false;
      setSending(false);
    }
  }
  async function voice() {
    setListening(true);
    setFeedback('');
    const before = draft.current;
    try {
      const words = await native.recognizeSpeech();
      if (draft.current === before) edit(words.slice(0, 200));
    }
    catch { setFeedback('음성을 읽지 못했어요. 직접 적어 주세요.'); }
    finally { setListening(false); }
  }
  return (
    <Screen title={modes.chat} navigation={navigation} contentStyle={s.chatContent}
      avoidKeyboard scrollProps={conversation.listProps}
      headerRight={<HeaderIcon label="카페인 코치 설정" Icon={Settings} onPress={() => open('settings')} />}
      footer={(
        <View style={s.composerBar}>
          <View style={s.composer}>
            <TextInput accessibilityLabel="코치에게 물어보세요" placeholder="코치에게 물어보세요" maxLength={200}
              returnKeyType="send" submitBehavior="submit" onFocus={conversation.followLatest}
              placeholderTextColor={tokens.textFaint} style={s.input} value={message} onChangeText={edit} onSubmitEditing={() => send(message)} />
            <Pressable accessibilityRole="button" accessibilityLabel="음성 입력" disabled={listening || sending} onPress={voice} hitSlop={8}>
              <Mic size={20} color={tokens.ink} />
            </Pressable>
          </View>
          <Pressable accessibilityRole="button" accessibilityLabel="보내기" style={s.send} accessibilityState={{ busy: sending }} disabled={!message.trim() || sending || listening} onPress={() => send(message)}>
            <Send size={20} color={tokens.white} />
          </Pressable>
        </View>
      )}>
      <View style={[s.reportInfo, s.liveInfo]}>
        <Info size={16} color={tokens.muted} />
        <Text style={s.infoText}>숫자는 서버가 기록으로 계산하고, AI는 문장만 다듬어요. 진단이나 의학적 조언은 하지 않아요.</Text>
      </View>
      {advice.data ? <Meter today={advice.data} /> : advice.error ? (
        <View style={s.liveNotice}>
          <Notice>{advice.error}</Notice>
          <CoachChip label="다시 불러오기" onPress={advice.reload} />
        </View>
      ) : (
        <View style={s.meterPending} accessibilityState={{ busy: true }}>
          {waitingForAdvice && <Text style={s.chatStamp}>오늘 합계를 불러오는 중이에요.</Text>}
        </View>
      )}
      <View style={s.botRow}>
        <View style={s.avatar}><Bot size={18} color={tokens.deal} /></View>
        <View style={s.thread}>
          {!!advice.data && <View style={s.answer}><Text style={s.answerText}>{advice.data.advice}</Text></View>}
          {!previousMessages && history.error && (
            <View style={s.liveNotice}>
              <Notice>이전 대화를 불러오지 못했어요.</Notice>
              <CoachChip label="이전 대화 다시 불러오기" onPress={history.reload} />
            </View>
          )}
          {(previousMessages ?? history.data ?? []).map(item => (
            <React.Fragment key={item.id}>
              <View style={item.role === 'USER' ? s.question : s.answer}>
                <Text style={item.role === 'USER' ? s.questionText : s.answerText}>{item.content}</Text>
              </View>
              <MessageTime at={item.createdAt} mine={item.role === 'USER'} />
            </React.Fragment>
          ))}
          {turns.map(({ question, reply, sentAt, receivedAt }, index) => (
            <React.Fragment key={index}>
              <View style={s.question}><Text style={s.questionText}>{question}</Text></View>
              <MessageTime at={sentAt} mine />
              {(reply || showWaiting) && <View style={s.answer}>
                <Text style={s.answerText}>{reply ? reply.reply : '코치가 확인하고 있어요…'}</Text>
                {reply && <ReplyMenus reply={reply} />}
                {reply?.actions?.map((action, actionIndex) => (
                  <ReplyAction key={actionIndex} action={action} onSend={send} />
                ))}
              </View>}
              {receivedAt != null && <MessageTime at={receivedAt} />}
            </React.Fragment>
          ))}
          <View style={s.chatChips}>
            {last?.recommendationConditions && (
              // 서버가 준 DECAF 조건을 추천 화면의 '디카페인' 선택으로 넘겨, 디카페인이 고른 상태로 열리게 합니다.
              <CoachChip label="근처 디카페인 카페" onPress={() => navigation.navigate('Recommend', {
                tastes: last.recommendationConditions?.tastes.includes('DECAF') ? ['디카페인'] : [],
              })} />
            )}
            {/* 서버가 상황에 맞게 고른 질문 칩. 아직 답이 없으면 기본 질문을 보여 줍니다. */}
            {(last?.suggestions?.length ? last.suggestions : quickQuestions)
              .filter(question => !(question === decafCafeChip && last?.recommendationConditions))
              .map(question => (
                <CoachChip key={question} label={question} onPress={() => (question === decafCafeChip
                  ? navigation.navigate('Recommend', { tastes: ['디카페인'] })
                  : send(question))} />
              ))}
          </View>
        </View>
      </View>
      {!!feedback && <View style={s.feedback}>
        <Notice>{feedback}</Notice>
        {!!unsent && <CoachChip label={'다시 보내기 · ' + unsent} onPress={() => send(unsent)} />}
      </View>}
    </Screen>
  );
}

const alertKeys = ['remainingAlert', 'lateAlert', 'logHelper', 'weeklyReport'] as const;
const limits = [200, 300, 400] as const;
const off = '00:00';

function clockLabel(value: string) {
  const hour = Number(value.slice(0, 2)), minute = Number(value.slice(3, 5));
  const part = hour < 6 ? '새벽' : hour < 12 ? '아침' : hour < 18 ? '오후' : '밤';
  const shown = hour % 12 === 0 ? 12 : hour % 12;
  return `${part} ${shown}시${minute ? ` ${minute}분` : ''}`;
}

function LiveSettings({ navigation }: { navigation: CoachNavigation }) {
  const { data, error, reload } = useResource<CoachSettingsValue>(coachSettingsPath);
  const [draft, setDraft] = useState<CoachSettingsValue | null>(null);
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState('');
  const settings = draft ?? data;
  const pending = useRef(false);
  async function save(patch: Partial<CoachSettingsValue>) {
    if (pending.current || !settings) return;
    pending.current = true;
    setDraft({ ...settings, ...patch });
    setSaving(true);
    setFeedback('');
    try {
      setDraft(await updateCoachSettings(patch));
    } catch (failure) {
      setDraft(settings);
      setFeedback(errorText(failure, '설정을 저장하지 못했어요.'));
    } finally {
      pending.current = false;
      setSaving(false);
    }
  }
  const limitCard = (
    <View style={s.limitCard}>
      <View style={s.limitHead}>
        <Text style={s.limitTitle}>내 하루 기준</Text>
        <View style={s.limitValue}>
          <Text style={s.limitNumber}>{settings?.dailyLimitMg ?? '—'}</Text>
          <Text style={s.limitUnit}>mg</Text>
        </View>
      </View>
      <View style={s.limitOptions} accessibilityRole="radiogroup" accessibilityLabel="내 하루 기준">
        {limits.map(value => {
          const selected = settings?.dailyLimitMg === value;
          return (
            <Pressable key={value} accessibilityRole="radio" accessibilityLabel={`${value}mg`} accessibilityState={{ checked: selected, disabled: !settings || saving }}
              disabled={!settings || saving} onPress={() => save({ dailyLimitMg: value })} style={[s.limitOption, selected && s.limitOptionOn]}>
              <Text style={[s.limitOptionLabel, selected && s.limitOptionLabelOn]}>{value}mg</Text>
              {value === 400 && <Text style={[s.limitOptionNote, selected && s.limitOptionLabelOn]}>식약처 권고</Text>}
            </Pressable>
          );
        })}
      </View>
      <Text style={s.limitNote}>식약처 성인 하루 최대 권고량은 400mg이에요. 더 낮게 정하면 그 기준으로 알려 드려요.</Text>
    </View>
  );
  if (!settings) {
    return (
      <Screen title={modes.settings} navigation={navigation} contentStyle={s.settingsContent}>
        {limitCard}
        {error ? (
          <View style={s.liveNotice}>
            <Notice>{error}</Notice>
            <CoachChip label="다시 불러오기" onPress={reload} />
          </View>
        ) : <CoffeeLoading label="설정을 불러오는 중이에요." />}
      </Screen>
    );
  }
  const quiet = settings.quietStart !== settings.quietEnd;
  return (
    <Screen title={modes.settings} navigation={navigation} contentStyle={s.settingsContent}>
      {limitCard}
      <Text style={[s.heading, s.alertHeading]}>알림</Text>
      <View style={s.alertCard}>
        {coachAlerts.map(({ title, description }, index) => (
          <View key={title} style={[s.alertRow, index > 0 && s.alertDivider]}>
            <View style={s.grow}>
              <Text style={s.rowTitle}>{title}</Text>
              <Text style={s.rowNote}>
                {index === 1 ? `${clockLabel(settings.lateAlertTime)} 이후 카페인 음료를 기록하면` : description}
                {/* 기록 도우미·주간 리포트는 정해진 시각에 서버가 실행해야 해서 아직 오지 않습니다. */}
                {index >= 2 ? ' · 아직 준비 중이에요' : ''}
              </Text>
            </View>
            <Toggle label={title} disabled={saving} value={settings[alertKeys[index]]} onChange={enabled => save({ [alertKeys[index]]: enabled })} />
          </View>
        ))}
      </View>
      <Pressable accessibilityRole="switch" accessibilityLabel="방해 금지 시간" accessibilityState={{ checked: quiet, disabled: saving }}
        disabled={saving} onPress={() => save(quiet ? { quietStart: off, quietEnd: off } : { quietStart: '22:00', quietEnd: '08:00' })} style={s.quietCard}>
        <View style={s.grow}>
          <Text style={s.rowTitle}>방해 금지 시간</Text>
          <Text style={s.rowNote}>이 시간엔 알림을 보내지 않아요</Text>
        </View>
        <Text style={s.quietValue}>{quiet ? `${clockLabel(settings.quietStart)} ~ ${clockLabel(settings.quietEnd)}` : '꺼짐'}</Text>
      </Pressable>
      <View style={s.bellNotice}>
        <Bell size={18} color={tokens.caffeine.noticeInk} />
        <Text style={s.bellText}>알림은 하루 최대 {settings.maxAlertsPerDay}번까지만 보내요</Text>
      </View>
      {!!feedback && <Notice>{feedback}</Notice>}
    </Screen>
  );
}

const s = StyleSheet.create({
  grow: { flex: 1 },
  headerIcon: { width: 24, height: 24, alignItems: 'flex-start', justifyContent: 'center' },
  heading: { fontFamily: tokens.fontExtrabold, fontSize: 18, lineHeight: 24.3, letterSpacing: -0.36, color: tokens.ink },
  demo: { fontFamily: tokens.font, fontSize: 12, lineHeight: 16.8, letterSpacing: -0.18, color: tokens.muted },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  chip: { height: 32, paddingHorizontal: 10.5, justifyContent: 'center', borderRadius: 16, borderWidth: 1.5, borderColor: tokens.line, backgroundColor: tokens.white },
  chipLabel: { fontFamily: tokens.fontSemibold, fontSize: 13.5, lineHeight: 19.58, letterSpacing: -0.18, color: tokens.textSecondary },

  // 22-3
  reportContent: { paddingTop: 0, gap: 10 },
  reportBoard: { paddingTop: 17, paddingBottom: 14.5, gap: 0 },
  stats: { flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between' },
  statRight: { alignItems: 'flex-end' },
  statLabel: { fontFamily: tokens.fontSemibold, fontSize: 13, lineHeight: 18.85, letterSpacing: -0.18, color: tokens.onDarkMuted },
  statValue: { marginTop: 6.8, flexDirection: 'row', alignItems: 'flex-end', gap: 13 },
  overValue: { marginTop: 6.5, gap: 3 },
  average: {
    fontFamily: tokens.fontNumbersStrong, fontSize: 48, lineHeight: 44.16, letterSpacing: 0.48, color: tokens.deal, includeFontPadding: false,
    textShadowColor: tokens.caffeine.dealGlow, textShadowOffset: { width: 0, height: 0 }, textShadowRadius: 22,
  },
  averageUnit: { marginBottom: -2.8, fontFamily: tokens.font, fontWeight: '700', fontSize: 15, lineHeight: 21.75, letterSpacing: -0.18, color: tokens.deal },
  overDays: { fontFamily: tokens.fontNumbersStrong, fontSize: 40, lineHeight: 36.8, letterSpacing: 0.4, color: tokens.chartRed, includeFontPadding: false },
  overUnit: { marginBottom: -3.5, fontFamily: tokens.font, fontWeight: '700', fontSize: 15, lineHeight: 21.75, letterSpacing: -0.18, color: tokens.chartRed },
  chart: { height: chartHeight, marginTop: 23.7, flexDirection: 'row', alignItems: 'flex-end', gap: 3 },
  bar: { flex: 1, borderTopLeftRadius: 3, borderTopRightRadius: 3, borderBottomLeftRadius: 1, borderBottomRightRadius: 1 },
  emptyBar: { height: 3.59, borderTopLeftRadius: 1.8, borderTopRightRadius: 1.8, backgroundColor: tokens.onDarkPanel },
  barNormal: { backgroundColor: tokens.caffeine.bar },
  barOver: { backgroundColor: tokens.chartRed },
  barToday: { backgroundColor: tokens.deal },
  referenceLine: { position: 'absolute', left: 0, right: 0, bottom: referenceBottom, height: 2 },
  referenceLabel: {
    position: 'absolute', right: 0, bottom: referenceBottom + 3.5,
    fontFamily: tokens.font, fontWeight: '700', fontSize: 11, lineHeight: 15.95, letterSpacing: -0.18, color: tokens.onDarkStrong,
  },
  axis: { marginTop: 5.5, flexDirection: 'row', justifyContent: 'space-between' },
  axisLabel: { fontFamily: tokens.font, fontSize: 11, lineHeight: 15.95, letterSpacing: -0.18, color: tokens.onDarkHint },
  axisMiddle: { position: 'absolute', left: '48.3%', width: 40, marginLeft: -20, textAlign: 'center' },
  analysisHead: { marginTop: 13.4, flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between' },
  updated: { fontFamily: tokens.font, fontSize: 13, lineHeight: 18.85, letterSpacing: -0.18, color: tokens.muted },
  analysis: {
    flexDirection: 'row', alignItems: 'flex-start', gap: 12, paddingHorizontal: 16, paddingTop: 13, paddingBottom: 15,
    borderRadius: tokens.radius.card, backgroundColor: tokens.white,
  },
  analysisIcon: { width: 36, height: 36, marginTop: 1, borderRadius: 11, alignItems: 'center', justifyContent: 'center' },
  iconRed: { backgroundColor: tokens.errorBg },
  iconAmber: { backgroundColor: tokens.dealSoft },
  iconPale: { backgroundColor: tokens.surfaceTint },
  iconGreen: { backgroundColor: tokens.greenLight },
  analysisTitle: { fontFamily: tokens.font, fontWeight: '700', fontSize: 15, lineHeight: 21.75, letterSpacing: -0.18, color: tokens.ink },
  analysisNote: { marginTop: 2, fontFamily: tokens.font, fontSize: 13, lineHeight: 18.85, letterSpacing: -0.18, color: tokens.muted },
  reportInfo: { marginTop: 1.6, flexDirection: 'row', alignItems: 'center', gap: 4 },
  infoText: { flex: 1, fontFamily: tokens.font, fontSize: 12, lineHeight: 16.8, letterSpacing: -0.18, color: tokens.muted },

  // 22-4
  chatContent: { paddingTop: 0, gap: 0 },
  meterRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  meterText: { fontFamily: tokens.font, fontWeight: '700', fontSize: 13, lineHeight: 18.85, letterSpacing: -0.18, color: tokens.ink },
  meterNumber: { fontFamily: tokens.fontNumbers, fontWeight: 'normal', fontSize: 18, letterSpacing: 0 },
  meterGreen: { color: tokens.green },
  meterTrack: { flex: 1, height: 8, borderRadius: 4, backgroundColor: tokens.surfaceTint, overflow: 'hidden' },
  meterFill: { width: `${Math.min(100, coachDay.consumed / coachDay.reference * 100)}%`, height: 8, borderRadius: 4, backgroundColor: tokens.ink },
  chatStamp: { marginTop: 18.5, textAlign: 'center', fontFamily: tokens.font, fontSize: 12, lineHeight: 16.8, letterSpacing: -0.18, color: tokens.muted },
  question: {
    alignSelf: 'flex-end', maxWidth: 290, paddingHorizontal: 15, paddingTop: 11.4, paddingBottom: 12.6, backgroundColor: tokens.ink,
    borderTopLeftRadius: 20, borderTopRightRadius: 20, borderBottomRightRadius: 6, borderBottomLeftRadius: 20,
  },
  questionFirst: { marginTop: 10.4 },
  questionText: { fontFamily: tokens.font, fontSize: 15, lineHeight: 23.25, letterSpacing: -0.18, color: tokens.white },
  botRow: { marginTop: 10, flexDirection: 'row', alignItems: 'flex-start', gap: 8 },
  avatar: { width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center', backgroundColor: tokens.board },
  thread: { flex: 1, gap: 10 },
  answer: {
    alignSelf: 'flex-start', maxWidth: 290, paddingHorizontal: 15, paddingTop: 11.4, paddingBottom: 12, backgroundColor: tokens.white,
    borderTopLeftRadius: 20, borderTopRightRadius: 20, borderBottomRightRadius: 20, borderBottomLeftRadius: 6,
  },
  answerText: { fontFamily: tokens.font, fontSize: 15, lineHeight: 23.25, letterSpacing: -0.18, color: tokens.ink },
  answerStrong: { fontWeight: '700' },
  compare: { marginTop: 10.6, borderRadius: 14, borderWidth: 1, borderColor: tokens.line, overflow: 'hidden' },
  compareRow: { minHeight: 43.7, flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 11 },
  compareOk: { backgroundColor: tokens.greenLight },
  compareOver: { backgroundColor: tokens.errorBg },
  compareName: { flex: 1, fontFamily: tokens.font, fontWeight: '700', fontSize: 14, lineHeight: 21.7, letterSpacing: -0.18, color: tokens.ink },
  compareValue: { fontFamily: tokens.fontNumbers, fontSize: 16, lineHeight: 20, color: tokens.ink },
  compareValueOver: { color: tokens.sale },
  compareArrow: { fontFamily: tokens.font, fontWeight: '700' },
  chatChips: { marginTop: 4, flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  actionChips: { marginTop: 10, flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  actionCard: { marginTop: 10.6, padding: 4, borderRadius: 14, borderWidth: 1, borderColor: tokens.line, backgroundColor: tokens.white },
  actionButton: { marginHorizontal: 7, marginBottom: 7 },
  feedback: { marginTop: 14 },
  composerBar: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 20, paddingVertical: 10, backgroundColor: tokens.bg },
  composer: { flex: 1, height: 50, flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 16, borderRadius: 16, backgroundColor: tokens.white },
  input: { flex: 1, padding: 0, fontFamily: tokens.fontMedium, fontSize: 16, letterSpacing: -0.18, color: tokens.ink },
  send: { width: 50, height: 50, borderRadius: 25, alignItems: 'center', justifyContent: 'center', backgroundColor: tokens.ink },
  meterFillLive: { height: 8, borderRadius: 4, backgroundColor: tokens.ink },
  meterFillOver: { backgroundColor: tokens.sale },
  meterOver: { color: tokens.sale },
  compareCafe: { fontFamily: tokens.font, fontSize: 12, lineHeight: 16.8, letterSpacing: -0.18, color: tokens.muted },
  compareReason: { marginTop: 6, fontFamily: tokens.font, fontSize: 13, lineHeight: 18.85, letterSpacing: -0.18, color: tokens.textSecondary },
  liveNotice: { gap: 8 },
  meterPending: { minHeight: 44 },
  messageTime: { fontFamily: tokens.font, fontSize: 11, lineHeight: 15, color: tokens.textSecondary, marginTop: -5 },
  myTime: { alignSelf: 'flex-end' },
  liveInfo: { marginTop: 6, marginBottom: 12, alignItems: 'flex-start' },

  // 22-5
  lockContent: { paddingHorizontal: 0, paddingTop: 0, paddingBottom: 0, gap: 0 },
  lock: { flex: 1, overflow: 'hidden', backgroundColor: tokens.coachDark },
  lockBody: { flexGrow: 1, paddingHorizontal: 12, paddingTop: 21.5, paddingBottom: 10 },
  lockBack: { position: 'absolute', top: 16, left: 16 },
  lockDate: { textAlign: 'center', fontFamily: tokens.fontSemibold, fontSize: 18, lineHeight: 26.1, letterSpacing: -0.18, color: tokens.white, opacity: 0.8 },
  lockClock: { textAlign: 'center', fontFamily: tokens.font, fontWeight: '700', fontSize: 86, lineHeight: 86, letterSpacing: -3.44, color: tokens.white, includeFontPadding: false },
  lockList: { marginTop: 28.5, gap: 8 },
  noti: { paddingHorizontal: 14, paddingVertical: 12, borderRadius: 22, backgroundColor: tokens.onDarkCard },
  notiHead: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  notiLogo: { width: 20, height: 20, borderRadius: 6, alignItems: 'center', justifyContent: 'center', backgroundColor: tokens.deal },
  notiApp: { flex: 1, fontFamily: tokens.fontSemibold, fontSize: 12, lineHeight: 17.4, letterSpacing: -0.18, color: tokens.onDarkStrong },
  notiTime: { fontFamily: tokens.font, fontSize: 12, lineHeight: 17.4, letterSpacing: -0.18, color: tokens.onDarkStrong },
  notiTitle: { marginTop: 5.1, fontFamily: tokens.fontExtrabold, fontSize: 15, lineHeight: 21.75, letterSpacing: -0.18, color: tokens.white },
  notiBody: { marginTop: 2.7, fontFamily: tokens.font, fontSize: 14, lineHeight: 20.3, letterSpacing: -0.18, color: tokens.white, opacity: 0.85 },
  notiResult: { marginTop: 10, fontFamily: tokens.fontSemibold, fontSize: 13, lineHeight: 18.85, letterSpacing: -0.18, color: tokens.white, opacity: 0.85 },
  notiActions: { marginTop: 10, flexDirection: 'row', gap: 8 },
  notiButton: { flex: 1, height: 40, borderRadius: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: tokens.caffeine.lockButton },
  notiButtonQuiet: { backgroundColor: tokens.caffeine.lockButtonQuiet },
  notiButtonLabel: { fontFamily: tokens.font, fontWeight: '700', fontSize: 14, lineHeight: 20.3, letterSpacing: -0.28, color: tokens.ink },
  notiButtonLabelLight: { color: tokens.white },
  folded: { paddingTop: 9.3, paddingBottom: 11, opacity: 0.7 },
  foldedTitle: { fontFamily: tokens.fontSemibold, fontSize: 12, lineHeight: 17.4, letterSpacing: -0.18, color: tokens.white },
  foldedBody: { marginTop: 1.8, fontFamily: tokens.font, fontSize: 13, lineHeight: 18.85, letterSpacing: -0.18, color: tokens.white },
  lockFoot: { marginTop: 'auto', paddingTop: 24, paddingHorizontal: 32, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  lockRing: { width: 50, height: 50, borderRadius: 25, alignItems: 'center', justifyContent: 'center', backgroundColor: tokens.onDarkCard },
  lockHint: { fontFamily: tokens.font, fontSize: 12, lineHeight: 16.8, letterSpacing: -0.18, color: tokens.onDarkHint },

  // 22-6
  settingsContent: { paddingTop: 0, gap: 10 },
  limitCard: { padding: 18, borderRadius: tokens.radius.card, backgroundColor: tokens.white },
  limitHead: { flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between' },
  limitTitle: { marginBottom: -2.1, fontFamily: tokens.fontExtrabold, fontSize: 16, lineHeight: 23.2, letterSpacing: -0.18, color: tokens.ink },
  limitValue: { flexDirection: 'row', alignItems: 'flex-end', gap: 7 },
  limitNumber: { fontFamily: tokens.fontNumbersStrong, fontSize: 40, lineHeight: 40, color: tokens.ink, includeFontPadding: false },
  limitUnit: { marginBottom: -1.9, fontFamily: tokens.font, fontWeight: '700', fontSize: 15, lineHeight: 21.75, letterSpacing: -0.18, color: tokens.ink },
  slider: { height: 28, marginTop: 8.75, justifyContent: 'center' },
  sliderTrack: { height: 8, borderRadius: 4, overflow: 'hidden', backgroundColor: tokens.line },
  sliderFill: { height: 8, borderRadius: 4, backgroundColor: tokens.green },
  sliderThumb: {
    position: 'absolute', top: 0, width: 28, height: 28, marginLeft: -14, borderRadius: 14, borderWidth: 7, borderColor: tokens.green,
    backgroundColor: tokens.white, boxShadow: [{ offsetX: 0, offsetY: 1, blurRadius: 4, color: tokens.caffeine.knobShadow }],
  },
  scale: { flexDirection: 'row', justifyContent: 'space-between' },
  scaleLabel: { fontFamily: tokens.fontSemibold, fontSize: 12, lineHeight: 16.8, letterSpacing: -0.18, color: tokens.muted },
  scaleOn: { fontFamily: tokens.fontExtrabold, color: tokens.green },
  limitOptions: { marginTop: 12, flexDirection: 'row', gap: 8 },
  limitOption: {
    flex: 1, minHeight: 52, alignItems: 'center', justifyContent: 'center', borderRadius: tokens.radius.control,
    borderWidth: 1.5, borderColor: tokens.line, backgroundColor: tokens.white,
  },
  limitOptionOn: { borderColor: tokens.green, backgroundColor: tokens.greenLight },
  limitOptionLabel: { fontFamily: tokens.fontSemibold, fontSize: 15, lineHeight: 21.75, letterSpacing: -0.18, color: tokens.textSecondary },
  limitOptionLabelOn: { fontFamily: tokens.fontExtrabold, color: tokens.green },
  limitOptionNote: { fontFamily: tokens.font, fontSize: 11, lineHeight: 15.95, letterSpacing: -0.18, color: tokens.muted },
  limitNote: { marginTop: 9.5, fontFamily: tokens.font, fontSize: 13, lineHeight: 18.85, letterSpacing: -0.18, color: tokens.muted },
  alertHeading: { marginTop: 13.4 },
  alertCard: { paddingHorizontal: 16, paddingVertical: 2, borderRadius: tokens.radius.card, backgroundColor: tokens.white },
  alertRow: { minHeight: 70, flexDirection: 'row', alignItems: 'center', gap: 12 },
  alertDivider: { borderTopWidth: 1, borderTopColor: tokens.surfaceTint },
  rowTitle: { fontFamily: tokens.font, fontWeight: '700', fontSize: 16, lineHeight: 23.2, letterSpacing: -0.18, color: tokens.ink },
  rowNote: { marginTop: -0.8, fontFamily: tokens.font, fontSize: 13, lineHeight: 18.85, letterSpacing: -0.18, color: tokens.muted },
  toggle: { width: 48, height: 30, padding: 3, borderRadius: 15, justifyContent: 'center', backgroundColor: tokens.line },
  toggleOn: { backgroundColor: tokens.green },
  knob: {
    width: 24, height: 24, borderRadius: 12, backgroundColor: tokens.white,
    boxShadow: [{ offsetX: 0, offsetY: 1, blurRadius: 3, color: tokens.caffeine.knobShadow }],
  },
  knobOn: { alignSelf: 'flex-end' },
  quietCard: { minHeight: 74, flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 16, borderRadius: tokens.radius.card, backgroundColor: tokens.white },
  quietValue: { marginLeft: 8, fontFamily: tokens.font, fontWeight: '700', fontSize: 15, lineHeight: 21.75, letterSpacing: -0.18, color: tokens.textSecondary },
  bellNotice: {
    marginTop: 2, minHeight: 49, flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 16, paddingVertical: 14,
    borderRadius: tokens.radius.control, backgroundColor: tokens.greenLight,
  },
  bellText: { flex: 1, fontFamily: tokens.font, fontSize: 14, lineHeight: 21, letterSpacing: -0.18, color: tokens.caffeine.noticeInk },
});
