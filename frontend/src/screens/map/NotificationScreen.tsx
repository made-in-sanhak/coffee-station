import React, { useRef, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { CoffeeLoading } from '../../components/common/CoffeeLoading';
import { Pressable } from '../../components/common/Pressable';
import { Bell, Calendar, Coffee, Moon, Settings, ShoppingBag, type LucideIcon } from 'lucide-react-native';
import { Notice, Screen, tokens } from '../../app/ui';
import { useResource } from '../../app/api';
import {
  applyNotificationChange, dismissNotification, notificationTarget, notificationsPath, readNotification,
  type AppNotification, type NotificationList,
} from '../../api/notifications';
import { mockNotifications } from '../../api/mocks/notifications';
import type { RootStackScreenProps } from '../../navigation/types';
import { env } from '../../utils/env';

type Props = RootStackScreenProps<'Notification'>;
const icons: Record<string, LucideIcon> = {
  CAFFEINE_LIMIT: Coffee, CAFFEINE_LATE: Moon, CAFFEINE_LOG: Coffee, CAFFEINE_REPORT: Calendar,
  ORDER_READY: ShoppingBag,
};

export function timeLabel(iso: string, now = Date.now()) {
  const minutes = Math.floor((now - Date.parse(iso)) / 60_000);
  if (minutes < 1) return '방금';
  if (minutes < 60) return `${minutes}분 전`;
  if (minutes < 24 * 60) return `${Math.floor(minutes / 60)}시간 전`;
  const korea = new Date(Date.parse(iso) + 9 * 3_600_000);
  return `${korea.getUTCMonth() + 1}월 ${korea.getUTCDate()}일`;
}

export default function NotificationScreen({ navigation }: Props) {
  const live = !env.useMockApi;
  const resource = useResource<NotificationList>(notificationsPath, undefined, live);
  // 누른 결과를 바로 보여 주고, 서버 저장이 끝나면 다시 불러옵니다.
  type Change = { readAt?: string; hidden?: boolean };
  const [local, setLocal] = useState<Record<string, Change>>({});
  const pending = useRef(new Set<string>());
  const [feedback, setFeedback] = useState('');
  const data = live ? resource.data : mockNotifications;
  const displayed = data && Object.entries(local).reduce(
    (list, [id, change]) => applyNotificationChange(list, id, change), data,
  );
  const items = displayed?.items ?? [];
  const unread = displayed?.unreadCount ?? 0;

  async function act(item: AppNotification, change: Change, request: () => Promise<unknown>) {
    if (pending.current.has(item.id)) return;
    const before = local[item.id];
    setLocal(previous => ({ ...previous, [item.id]: { ...previous[item.id], ...change } }));
    setFeedback('');
    if (!live) return;
    pending.current.add(item.id);
    try {
      await request();
      resource.updateData(list => applyNotificationChange(list, item.id, change));
      resource.reload();
    } catch (error) {
      setLocal(previous => ({ ...previous, [item.id]: before ?? {} }));
      setFeedback(error instanceof Error && error.message ? error.message : '알림을 저장하지 못했어요.');
    } finally {
      pending.current.delete(item.id);
    }
  }

  function open(item: AppNotification) {
    if (navigation.isFocused?.() === false) return;
    if (!item.readAt) act(item, { readAt: new Date().toISOString() }, () => readNotification(item.id));
    const target = notificationTarget(item.type, item.orderId);
    // 대상 화면 이름과 인자는 notificationTarget이 짝을 맞춰 돌려줍니다.
    if (target) (navigation.navigate as (name: string, params?: object) => void)(target.name, target.params);
  }

  return (
    <Screen title="알림" navigation={navigation} contentStyle={s.content}
      headerRight={(
        <Pressable accessibilityRole="button" accessibilityLabel="카페인 코치 알림 설정"
          style={s.settings} hitSlop={8} onPress={() => navigation.navigate('CaffeineCoach', { view: 'settings' })}>
          <Settings size={21} color={tokens.ink} />
        </Pressable>
      )}>
      {live && !data && (
        resource.error
          ? <View style={s.state}><Notice>{resource.errorStatus === 401 ? '로그인하면 알림을 볼 수 있어요.' : resource.error}</Notice>
              {resource.errorStatus !== 401 && <Pressable accessibilityRole="button" onPress={resource.reload} style={s.retry}><Text style={s.retryLabel}>다시 불러오기</Text></Pressable>}</View>
          : <CoffeeLoading label="알림을 불러오는 중이에요." />
      )}
      {!!data && !items.length && (
        <View style={s.empty}>
          <View style={s.emptyIcon}><Bell size={30} color={tokens.green} /></View>
          <Text style={s.emptyTitle}>알림이 없어요</Text>
          <Text style={s.emptyNote}>카페인 기록을 남기면 코치가 필요할 때 알려 드려요.</Text>
        </View>
      )}
      {(items.length > 0 || unread > 0) && <Text style={s.count}>읽지 않은 알림 {unread}개</Text>}
      {items.map(item => {
        const Icon = icons[item.type] ?? Bell;
        return (
          <View key={item.id} style={[s.card, !item.readAt && s.unread]}>
            <Pressable accessibilityRole="button" accessibilityLabel={`${item.title}. ${item.body ?? ''}`} onPress={() => open(item)} style={s.main}>
              <View style={s.icon}><Icon size={18} color={tokens.green} /></View>
              <View style={s.grow}>
                <View style={s.head}>
                  <Text style={s.title}>{item.title}</Text>
                  {!item.readAt && <View style={s.dot} accessibilityLabel="읽지 않음" />}
                </View>
                {!!item.body && <Text style={s.body}>{item.body}</Text>}
                <Text style={s.time}>{timeLabel(item.createdAt)}</Text>
              </View>
            </Pressable>
            <View style={s.actions}>
              <Pressable accessibilityRole="button" accessibilityLabel={`${item.title} 닫기`} hitSlop={8}
                onPress={() => act(item, { hidden: true }, () => dismissNotification(item.id))}>
                <Text style={s.action}>닫기</Text>
              </Pressable>
            </View>
          </View>
        );
      })}
      {!!feedback && <Notice>{feedback}</Notice>}
      {!live && <Text style={s.note}>시연용 알림이에요.</Text>}
    </Screen>
  );
}

const s = StyleSheet.create({
  content: { paddingTop: 4, gap: 10 },
  grow: { flex: 1 },
  state: { gap: 8 },
  retry: { alignSelf: 'flex-start', height: 36, paddingHorizontal: 14, justifyContent: 'center', borderRadius: 18, borderWidth: 1.5, borderColor: tokens.line, backgroundColor: tokens.white },
  retryLabel: { fontFamily: tokens.fontSemibold, fontSize: 14, color: tokens.textSecondary },
  empty: { alignItems: 'center', paddingTop: 80, gap: 8 },
  emptyIcon: { width: 68, height: 68, borderRadius: 34, alignItems: 'center', justifyContent: 'center', backgroundColor: tokens.greenLight, marginBottom: 8 },
  emptyTitle: { fontFamily: tokens.fontExtrabold, fontSize: 17, color: tokens.ink },
  emptyNote: { fontFamily: tokens.font, fontSize: 13, lineHeight: 18.85, color: tokens.muted, textAlign: 'center' },
  count: { fontFamily: tokens.fontSemibold, fontSize: 13, color: tokens.muted },
  card: { borderRadius: tokens.radius.card, backgroundColor: tokens.white, paddingHorizontal: 16, paddingTop: 14, paddingBottom: 10 },
  unread: { borderWidth: 1.5, borderColor: tokens.greenLight },
  main: { flexDirection: 'row', gap: 12 },
  icon: { width: 36, height: 36, borderRadius: 11, alignItems: 'center', justifyContent: 'center', backgroundColor: tokens.greenLight },
  head: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  title: { flexShrink: 1, fontFamily: tokens.font, fontWeight: '700', fontSize: 15, lineHeight: 21.75, letterSpacing: -0.18, color: tokens.ink },
  dot: { width: 7, height: 7, borderRadius: 4, backgroundColor: tokens.sale },
  body: { marginTop: 2, fontFamily: tokens.font, fontSize: 14, lineHeight: 20.3, letterSpacing: -0.18, color: tokens.textSecondary },
  time: { marginTop: 4, fontFamily: tokens.font, fontSize: 12, lineHeight: 16.8, color: tokens.muted },
  actions: { marginTop: 8, flexDirection: 'row', justifyContent: 'flex-end', alignItems: 'center', gap: 16 },
  action: { fontFamily: tokens.fontSemibold, fontSize: 13, color: tokens.textSecondary },
  settings: { height: 40, width: 40, alignItems: 'center', justifyContent: 'center' },
  note: { fontFamily: tokens.font, fontSize: 12, color: tokens.muted },
});
