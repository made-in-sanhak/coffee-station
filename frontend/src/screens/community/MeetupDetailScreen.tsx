import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Pressable,
  StyleSheet,
  View,
} from 'react-native';
import { useQueryClient } from '@tanstack/react-query';
import { api, useResource } from '../../app/api';
import { ApiError, getApiBaseUrl } from '../../api/client';
import { useConfigStore } from '../../store/configStore';
import type { Meetup, MeetupMessage } from '../../app/domain';
import {
  Button,
  Card,
  Empty,
  Field,
  Notice,
  Screen,
  tokens,
} from '../../app/ui';
import type { RootStackScreenProps } from '../../navigation/types';
import { useSessionStore } from '../../store/sessionStore';
import {
  Avatar,
  Badge,
  SocialIcon,
  SocialText as Text,
  socialStyles as s,
} from './SocialParts';
import { readableError, relativeTime } from './socialModel';
import { useSavedMeetup } from './useSavedMeetup';
import { requestCommunityLogin } from './communityLogin';

type HostedMeetup = Meetup & { hostId?: string };

function compareMessageIds(left: string, right: string): number {
  return left.length - right.length || left.localeCompare(right);
}

function mergeMessages(...pages: MeetupMessage[][]): MeetupMessage[] {
  return [
    ...new Map(pages.flat().map(message => [message.id, message])).values(),
  ].sort((left, right) => compareMessageIds(left.id, right.id));
}

export default function MeetupDetailScreen({
  navigation,
  route,
}: RootStackScreenProps<'MeetupDetail'>) {
  const queryClient = useQueryClient();
  const id = encodeURIComponent(route.params.meetupId);
  const resource = useResource<HostedMeetup>(`/api/meetups/${id}`);
  const [updated, setUpdated] = useState<HostedMeetup | null>(null);
  const meetup =
    resource.errorStatus === 404 ? undefined : updated ?? resource.data;
  const mutation = useRef(false);
  const [now, setNow] = useState(Date.now());
  const token = useSessionStore(state => state.accessToken);
  const userId = useSessionStore(state => state.user?.id);
  const isHost = !!userId && meetup?.hostId === userId;
  const baseUrl = useConfigStore(getApiBaseUrl);
  const accessScope = JSON.stringify([id, baseUrl, userId, !!token]);
  const [blockedScope, setBlockedScope] = useState<string | null>(null);
  const accessAllowed =
    !!meetup?.joined && !!token && blockedScope !== accessScope;
  const messages = useResource<MeetupMessage[]>(
    `/api/meetups/${id}/messages`,
    undefined,
    accessAllowed,
  );
  const saved = useSavedMeetup(route.params.meetupId);
  const accessError =
    messages.errorStatus === 403 || messages.errorStatus === 404;
  const chatAvailable = accessAllowed && !accessError;
  const messageScope = JSON.stringify([
    id,
    baseUrl,
    userId,
    !!token,
    chatAvailable,
  ]);
  const [messageHistory, setMessageHistory] = useState<{
    scope: string;
    items: MeetupMessage[];
  }>({ scope: messageScope, items: [] });
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [gapError, setGapError] = useState<string | null>(null);
  const [catchingUp, setCatchingUp] = useState(false);
  const [gapRetry, setGapRetry] = useState(0);
  const messageGeneration = useRef(0);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState<'join' | 'message' | null>(null);
  const [error, setError] = useState<string | null>(null);

  const allMessages =
    chatAvailable && messageHistory.scope === messageScope
      ? messageHistory.items
      : [];
  const lastMessageId = allMessages[allMessages.length - 1]?.id;
  useEffect(() => {
    messageGeneration.current += 1;
    setMessageHistory(current =>
      current.scope === messageScope
        ? current
        : { scope: messageScope, items: [] },
    );
    setLoadingOlder(false);
    setGapError(null);
    setCatchingUp(false);
    return () => {
      messageGeneration.current += 1;
    };
  }, [messageScope]);
  const revokeChat = useCallback(() => {
    messageGeneration.current += 1;
    setBlockedScope(accessScope);
    setMessageHistory({ scope: messageScope, items: [] });
    setLoadingOlder(false);
    setCatchingUp(false);
    setGapError(null);
    setText('');
    setError('모임 대화 접근이 종료되었습니다. 모임 상태를 확인해 주세요.');
    const queryKey = [
      'coffee-api',
      baseUrl,
      userId ?? 'anonymous',
      `/api/meetups/${id}/messages`,
    ];
    void queryClient.cancelQueries({ queryKey });
    queryClient.removeQueries({ queryKey });
    setUpdated(null);
    resource.reload();
  }, [
    accessScope,
    messageScope,
    baseUrl,
    userId,
    id,
    queryClient,
    resource.reload,
  ]);
  useEffect(() => {
    if (accessError && blockedScope !== accessScope) revokeChat();
  }, [accessError, blockedScope, accessScope, revokeChat]);
  useEffect(() => {
    if (!chatAvailable || !messages.data?.length) return;
    const latest = messages.data;
    const newestId = latest[latest.length - 1].id;
    if (lastMessageId && compareMessageIds(newestId, lastMessageId) <= 0)
      return;

    const generation = messageGeneration.current;
    let cancelled = false;
    const active = () => !cancelled && generation === messageGeneration.current;
    const merge = (pages: MeetupMessage[][]) => {
      setMessageHistory(current => ({
        scope: messageScope,
        items: mergeMessages(
          current.scope === messageScope ? current.items : [],
          ...pages,
        ),
      }));
    };
    const oldestLatestId = latest[0].id;
    if (
      !lastMessageId ||
      compareMessageIds(oldestLatestId, lastMessageId) <= 0
    ) {
      setGapError(null);
      setCatchingUp(false);
      merge([latest]);
      return;
    }

    // Walk back to the last loaded ID before exposing the new page.
    const fillGap = async () => {
      setCatchingUp(true);
      setGapError(null);
      const pages = [latest];
      let before = oldestLatestId;
      try {
        while (compareMessageIds(before, lastMessageId) > 0) {
          const previous = await api.get<MeetupMessage[]>(
            `/api/meetups/${id}/messages`,
            { before },
          );
          if (!active()) return;
          if (!previous.length) break;
          const nextBefore = previous[0].id;
          if (compareMessageIds(nextBefore, before) >= 0) {
            throw new Error('이전 대화 위치를 확인할 수 없습니다.');
          }
          pages.push(
            previous.filter(
              message => compareMessageIds(message.id, lastMessageId) > 0,
            ),
          );
          before = nextBefore;
        }
        merge(pages);
      } catch (reason) {
        if (!active()) return;
        if (
          reason instanceof ApiError &&
          (reason.status === 403 || reason.status === 404)
        )
          revokeChat();
        else setGapError(readableError(reason));
      } finally {
        if (active()) setCatchingUp(false);
      }
    };
    void fillGap();
    return () => {
      cancelled = true;
    };
  }, [
    chatAvailable,
    gapRetry,
    id,
    lastMessageId,
    messageScope,
    messages.data,
    revokeChat,
  ]);

  const handleChatError = (reason: unknown) => {
    if (
      reason instanceof ApiError &&
      (reason.status === 403 || reason.status === 404)
    )
      revokeChat();
    else setError(readableError(reason));
  };
  const loadOlder = async () => {
    if (loadingOlder || !allMessages.length || !chatAvailable) return;
    const generation = messageGeneration.current;
    setLoadingOlder(true);
    try {
      const previous = await api.get<MeetupMessage[]>(
        `/api/meetups/${id}/messages`,
        { before: allMessages[0].id },
      );
      if (generation !== messageGeneration.current) return;
      setMessageHistory(current => ({
        scope: messageScope,
        items: mergeMessages(
          current.scope === messageScope ? current.items : [],
          previous,
        ),
      }));
      if (!previous.length) setError('이전 대화가 없습니다.');
    } catch (reason) {
      if (generation === messageGeneration.current) handleChatError(reason);
    } finally {
      if (generation === messageGeneration.current) setLoadingOlder(false);
    }
  };
  const [focused, setFocused] = useState(navigation.isFocused?.() !== false);
  const reloadMessages = useRef(messages.reload);
  useEffect(() => {
    reloadMessages.current = messages.reload;
  }, [messages.reload]);
  useEffect(() => {
    const focus = navigation.addListener?.('focus', () => {
      setFocused(true);
      resource.reload();
      if (chatAvailable && !catchingUp) reloadMessages.current();
    });
    const blur = navigation.addListener?.('blur', () => setFocused(false));
    return () => {
      focus?.();
      blur?.();
    };
  }, [navigation, chatAvailable, catchingUp, resource.reload]);
  useEffect(() => {
    if (!chatAvailable || !focused || catchingUp) return;
    const timer = setInterval(() => reloadMessages.current(), 5000);
    return () => clearInterval(timer);
  }, [chatAvailable, focused, catchingUp]);
  useEffect(() => {
    setUpdated(null);
  }, [resource.data]);

  useEffect(() => {
    if (!focused) return;
    setNow(Date.now());
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [focused, resource.reload]);
  const join = async () => {
    if (!token) {
      requestCommunityLogin(
        navigation,
        { name: 'MeetupDetail', params: route.params },
        setError,
      );
      return;
    }
    if (
      !meetup ||
      mutation.current ||
      (!meetup.joined && !(Date.parse(meetup.startsAt) > Date.now()))
    )
      return;
    mutation.current = true;
    setBusy('join');
    setError(null);
    try {
      const value = meetup.joined
        ? await api.delete<HostedMeetup>(`/api/meetups/${id}/join`)
        : await api.post<HostedMeetup>(`/api/meetups/${id}/join`);
      setUpdated(value);
      if (value.joined) setBlockedScope(null);
      await queryClient.invalidateQueries({ queryKey: ['coffee-api'] });
    } catch (reason) {
      setUpdated(null);
      resource.reload();
      setError(readableError(reason));
    } finally {
      mutation.current = false;
      setBusy(null);
    }
  };
  const remove = async () => {
    if (!isHost || mutation.current) return;
    mutation.current = true;
    setBusy('join');
    setError(null);
    try {
      await api.delete<null>(`/api/meetups/${id}`);
      await queryClient.invalidateQueries({ queryKey: ['coffee-api'] });
      if (navigation.isFocused?.() !== false)
        navigation.popTo('Community', { tab: 'meetups' });
    } catch (reason) {
      setError(readableError(reason));
    } finally {
      mutation.current = false;
      setBusy(null);
    }
  };
  const confirmRemove = () =>
    Alert.alert(
      '모임을 취소할까요?',
      '참여자들에게 더 이상 모임이 표시되지 않습니다.',
      [
        { text: '돌아가기', style: 'cancel' },
        { text: '모임 취소', style: 'destructive', onPress: remove },
      ],
    );
  const send = async () => {
    if (!text.trim()) {
      setError('대화 내용을 입력해 주세요.');
      return;
    }
    if (!chatAvailable || mutation.current) return;
    mutation.current = true;
    const generation = messageGeneration.current;
    setBusy('message');
    setError(null);
    try {
      await api.post<MeetupMessage>(`/api/meetups/${id}/messages`, {
        text: text.trim(),
      });
      if (generation !== messageGeneration.current) return;
      setText('');
      messages.reload();
    } catch (reason) {
      if (generation === messageGeneration.current) handleChatError(reason);
    } finally {
      mutation.current = false;
      setBusy(null);
    }
  };
  const date = meetup ? new Date(meetup.startsAt) : null;
  const dateLabel =
    date && !Number.isNaN(date.getTime())
      ? date.toLocaleString('ko-KR', {
          month: 'long',
          day: 'numeric',
          weekday: 'short',
          hour: '2-digit',
          minute: '2-digit',
        })
      : meetup?.startsAt;
  const remaining = meetup
    ? Math.max(0, meetup.capacity - meetup.memberCount)
    : 0;

  return (
    <Screen title="같이 가요" navigation={navigation}>
      {resource.loading && <ActivityIndicator color={tokens.green} />}
      {resource.error && (
        <Empty message={resource.error} onRetry={resource.reload} />
      )}
      {meetup && (
        <>
          <View style={s.row}>
            <Badge label={meetup.category} />
            <Text style={styles.status}>
              {!(Date.parse(meetup.startsAt) > now)
                ? '시작된 모임'
                : remaining > 0
                ? '모집 중'
                : '모집 완료'}
            </Text>
          </View>
          <Text style={styles.title}>{meetup.title}</Text>
          <View style={s.row}>
            <Avatar name={meetup.hostNickname} size={30} green />
            <View>
              <Text style={s.title}>{meetup.hostNickname}</Text>
              <Text style={s.tiny}>모임장</Text>
            </View>
          </View>
          <Card style={styles.info}>
            <InfoRow
              icon="detailClock"
              title={dateLabel || '시간 미등록'}
              subtitle="모임 시간에 맞춰 도착해 주세요."
            />
            <InfoRow
              icon="groupPin"
              title={meetup.placeName}
              subtitle={
                meetup.address ||
                '상세한 만날 위치는 모임 대화에서 확인해 주세요.'
              }
              onPress={
                meetup.cafeId
                  ? () =>
                      navigation.navigate('CafeDetail', {
                        cafeId: meetup.cafeId!,
                      })
                  : undefined
              }
            />
            <InfoRow
              icon="groupsActive"
              title={`${meetup.memberCount} / ${meetup.capacity}명`}
              subtitle={
                remaining > 0
                  ? `${remaining}자리 남았어요`
                  : '모집이 완료됐어요'
              }
            />
            <InfoRow
              icon="detailCoffee"
              title="음료는 각자 주문"
              subtitle="함께 방문할 카페의 메뉴를 확인해 주세요."
            />
          </Card>
          <Text style={s.body}>{meetup.description}</Text>
          <Text style={s.title}>참여자</Text>
          <View style={styles.people}>
            {(meetup.members ?? []).map((member, index) => (
              <View style={styles.person} key={member.id}>
                <Avatar name={member.nickname} size={40} green={index === 0} />
                <Text style={s.tiny}>{member.nickname}</Text>
              </View>
            ))}
            {Array.from({ length: Math.min(4, remaining) }, (_, index) => (
              <View style={styles.person} key={`empty-${index}`}>
                <View style={styles.emptySeat}>
                  <SocialIcon name="detailPlus" />
                </View>
                <Text style={s.tiny}>빈 자리</Text>
              </View>
            ))}
            {!meetup.members?.length && meetup.memberCount > 0 && (
              <Text style={s.muted}>{meetup.memberCount}명 참여 중</Text>
            )}
          </View>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="모임 대화 새로고침"
            disabled={!chatAvailable}
            onPress={messages.reload}
            style={[s.row, styles.chatHeader]}
          >
            <Text style={[s.title, s.grow]}>모임 대화</Text>
            {chatAvailable && (
              <Text style={s.muted}>{allMessages.length}개</Text>
            )}
            <SocialIcon name="detailChevron" />
          </Pressable>
          {chatAvailable ? (
            <>
              {(messages.loading || catchingUp) && (
                <ActivityIndicator color={tokens.green} />
              )}
              {gapError && (
                <Empty
                  message={gapError}
                  onRetry={() => setGapRetry(value => value + 1)}
                />
              )}
              {messages.error && (
                <Empty message={messages.error} onRetry={messages.reload} />
              )}
              {!messages.loading &&
                !messages.error &&
                messages.data?.length === 0 && (
                  <Text style={s.muted}>
                    아직 대화가 없습니다. 인사를 남겨 보세요.
                  </Text>
                )}
              {allMessages.map(message => (
                <View style={[s.row, styles.chat]} key={message.id}>
                  <Avatar name={message.authorNickname} size={26} />
                  <View style={s.grow}>
                    <View style={s.row}>
                      <Text style={[s.tiny, s.grow]}>
                        {message.authorNickname}
                      </Text>
                      <Text style={s.tiny}>
                        {relativeTime(message.createdAt)}
                      </Text>
                    </View>
                    <View style={styles.bubble}>
                      <Text style={s.body}>{message.text}</Text>
                    </View>
                  </View>
                </View>
              ))}
              {!!allMessages.length && (
                <Button
                  label="이전 대화 보기"
                  variant="quiet"
                  onPress={loadOlder}
                  loading={loadingOlder}
                />
              )}
              <Field
                label="모임 대화"
                value={text}
                onChangeText={setText}
                placeholder="참여자에게 메시지 남기기"
                multiline
                maxLength={1000}
              />
              <Button
                label="대화 보내기"
                variant="outline"
                onPress={send}
                loading={busy === 'message'}
                disabled={busy === 'join'}
              />
            </>
          ) : (
            <Text style={s.muted}>모임에 참여하면 대화를 나눌 수 있어요.</Text>
          )}
          <View style={[s.row, styles.safety]}>
            <SocialIcon name="shield" />
            <Text style={[s.tiny, s.grow]}>
              처음 만나는 사람과는 카페 같은 공개된 장소에서 만나요. 불편한 일이
              있으면 신고해 주세요.
            </Text>
          </View>
          {error && <Notice>{error}</Notice>}
          {saved.error && (
            <Empty message={saved.error} onRetry={saved.reload} />
          )}
          <View style={styles.bottom}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={
                saved.saved ? '모임 저장 취소' : '이 기기에 모임 저장'
              }
              accessibilityState={{
                selected: saved.saved,
                disabled: saved.disabled,
              }}
              disabled={saved.disabled}
              onPress={saved.toggle}
              style={[styles.save, saved.saved && styles.saved]}
            >
              <SocialIcon name="detailHeart" />
            </Pressable>
            <Button
              style={s.grow}
              label={
                isHost
                  ? '모임 취소'
                  : meetup.joined
                  ? '참여 취소'
                  : !(Date.parse(meetup.startsAt) > now)
                  ? '참여 마감'
                  : remaining > 0
                  ? `참여하기 (${meetup.memberCount}/${meetup.capacity})`
                  : '모집 완료'
              }
              onPress={isHost ? confirmRemove : join}
              loading={busy === 'join'}
              disabled={
                !!busy ||
                (!meetup.joined &&
                  (remaining === 0 || !(Date.parse(meetup.startsAt) > now)))
              }
            />
          </View>
        </>
      )}
    </Screen>
  );
}

function InfoRow({
  icon,
  title,
  subtitle,
  onPress,
}: {
  icon: React.ComponentProps<typeof SocialIcon>['name'];
  title: string;
  subtitle: string;
  onPress?: () => void;
}) {
  const content = (
    <>
      <View style={styles.infoIcon}>
        <SocialIcon name={icon} />
      </View>
      <View style={s.grow}>
        <Text style={s.title}>{title}</Text>
        <Text style={s.tiny}>{subtitle}</Text>
      </View>
    </>
  );
  return onPress ? (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      style={styles.infoRow}
    >
      {content}
    </Pressable>
  ) : (
    <View style={styles.infoRow}>{content}</View>
  );
}

const styles = StyleSheet.create({
  title: {
    color: tokens.text,
    fontSize: 20,
    lineHeight: 28,
    fontWeight: '700',
  },
  status: { color: tokens.green, fontSize: 12, fontWeight: '700' },
  info: { gap: 12, padding: 16, borderRadius: 16 },
  infoRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 10 },
  infoIcon: {
    width: 32,
    height: 32,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: tokens.greenLight,
  },
  people: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 12,
    alignItems: 'center',
  },
  person: { alignItems: 'center', gap: 4 },
  emptySeat: {
    width: 40,
    height: 40,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: tokens.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  chatHeader: { marginTop: 2 },
  chat: { alignItems: 'flex-start' },
  bubble: {
    alignSelf: 'flex-start',
    marginTop: 2,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 12,
    backgroundColor: tokens.card,
  },
  safety: { gap: 6, alignItems: 'flex-start' },
  bottom: { flexDirection: 'row', gap: 10, marginTop: 10 },
  save: {
    width: 52,
    height: 52,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: tokens.border,
    backgroundColor: tokens.white,
    alignItems: 'center',
    justifyContent: 'center',
  },
  saved: { borderColor: tokens.green, backgroundColor: tokens.greenLight },
});
