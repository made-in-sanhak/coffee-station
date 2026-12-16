import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Alert,
  Linking,
  Share,
  StyleSheet,
  View,
} from 'react-native';
import { CoffeeLoading } from '../../components/common/CoffeeLoading';
import { useMessageDraft } from './useMessageDraft';
import { useMessageScroll } from '../../components/common/useMessageScroll';
import { KeyboardScrollView } from '../../components/common/KeyboardScrollView';
import { Pressable } from '../../components/common/Pressable';
import { useQueryClient } from '@tanstack/react-query';
import Svg, { Circle } from 'react-native-svg';
import { api, useResource } from '../../app/api';
import { ApiError, getApiBaseUrl } from '../../api/client';
import { useConfigStore } from '../../store/configStore';
import type { MeetupMessage } from '../../app/domain';
import {
  Board,
  Button,
  Empty,
  Field,
  Notice,
  Screen,
  tokens,
} from '../../app/ui';
import type { RootStackScreenProps } from '../../navigation/types';
import { useSessionStore } from '../../store/sessionStore';
import {
  CommunityAvatar,
  CommunityBadge,
  CommunityCafeLogo,
  SocialText as Text,
  socialStyles as s,
} from './SocialParts';
import CommunityIcon from './CommunityIcon';
import {
  meetupDate,
  meetupEnd,
  readableError,
  relativeTime,
  type MeetupView,
} from './socialModel';
import { useSavedMeetup } from './useSavedMeetup';
import { requestCommunityLogin } from './communityLogin';

type HostedMeetup = MeetupView;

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
  const { reload: reloadMeetup } = resource;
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
  const conversation = useMessageScroll(navigation);
  const typing = chatAvailable && conversation.keyboardOpen;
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
  const draft = useMessageDraft();
  const resetDraft = draft.reset;
  const [busy, setBusy] = useState<'join' | 'message' | null>(null);
  const [error, setError] = useState<string | null>(null);

  const allMessages =
    chatAvailable && messageHistory.scope === messageScope
      ? messageHistory.items
      : [];
  const lastMessageId = allMessages[allMessages.length - 1]?.id;
  useEffect(() => {
    messageGeneration.current += 1;
    resetDraft();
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
  }, [messageScope, resetDraft]);
  const revokeChat = useCallback(() => {
    messageGeneration.current += 1;
    setBlockedScope(accessScope);
    setMessageHistory({ scope: messageScope, items: [] });
    setLoadingOlder(false);
    setCatchingUp(false);
    setGapError(null);
    resetDraft();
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
    reloadMeetup();
  }, [
    accessScope,
    messageScope,
    resetDraft,
    baseUrl,
    userId,
    id,
    queryClient,
    reloadMeetup,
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
      reloadMeetup();
      if (chatAvailable && !catchingUp) reloadMessages.current();
    });
    const blur = navigation.addListener?.('blur', () => setFocused(false));
    return () => {
      focus?.();
      blur?.();
    };
  }, [navigation, chatAvailable, catchingUp, reloadMeetup]);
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
  }, [focused, reloadMeetup]);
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
    if (!chatAvailable || mutation.current) return;
    if (!draft.text.trim()) {
      setError('대화 내용을 입력해 주세요.');
      return;
    }
    mutation.current = true;
    const generation = messageGeneration.current;
    conversation.followLatest();
    draft.begin();
    setBusy('message');
    setError(null);
    try {
      await api.post<MeetupMessage>(`/api/meetups/${id}/messages`, {
        text: draft.text.trim(),
      });
      if (generation !== messageGeneration.current) return;
      messages.reload();
    } catch (reason) {
      if (generation !== messageGeneration.current) return;
      draft.restore();
      handleChatError(reason);
    } finally {
      mutation.current = false;
      setBusy(null);
    }
  };
  const remaining = meetup
    ? Math.max(0, meetup.capacity - meetup.memberCount)
    : 0;
  const alreadyStarted = meetup ? !(Date.parse(meetup.startsAt) > now) : false;
  const schedule = meetup ? meetupDate(meetup.startsAt, now) : null;
  const ending = meetup ? meetupEnd(meetup.startsAt, meetup.endsAt) : null;
  const scheduleNote =
    [ending?.duration, meetup?.note?.trim()].filter(Boolean).join(' · ') ||
    '모임 시간에 맞춰 도착해 주세요.';
  const rankLabel = alreadyStarted
    ? '시작된 모임'
    : remaining === 0
    ? '모집 완료'
    : '모집 중';
  const actionLabel = isHost
    ? '모임 취소'
    : meetup?.joined
    ? '참여 취소'
    : alreadyStarted
    ? '참여 마감'
    : remaining > 0
    ? `참여하기 · ${remaining}자리 남음`
    : '모집 완료';
  const openCafe = () => {
    if (meetup?.cafeId)
      navigation.navigate('CafeDetail', { cafeId: meetup.cafeId });
  };
  const directions = () => {
    if (!meetup) return;
    if (meetup.latitude === undefined || meetup.longitude === undefined) {
      openCafe();
      return;
    }
    const place = encodeURIComponent(meetup.placeName);
    Linking.openURL(
      `https://map.kakao.com/link/to/${place},${meetup.latitude},${meetup.longitude}`,
    ).catch(reason => setError(readableError(reason)));
  };
  const share = () => {
    if (!meetup || !schedule) return;
    Share.share({
      title: meetup.title,
      message: [
        meetup.title,
        schedule.day + ' ' + schedule.time,
        meetup.placeName,
        meetup.address,
      ]
        .filter(Boolean)
        .join('\n'),
    }).catch(reason => setError(readableError(reason)));
  };
  const sendAction = (
    <>
      {error && <Notice>{error}</Notice>}
      {draft.swap && <Button label="보관한 글과 바꾸기" variant="quiet" onPress={draft.swap} />}
      <Button
        label="대화 보내기"
        variant="outline"
        onPress={send}
        loading={busy === 'message'}
        disabled={busy === 'join'}
      />
    </>
  );
  const latest = allMessages[allMessages.length - 1];
  // 권한 확인 후 첫 페이지가 도착하기 전에는 대화가 없다고 단정하지 않는다.
  const emptyChat = chatAvailable && !latest && !messages.loading && !messages.error && messages.data?.length === 0;
  const hasChatPreview = !!latest || emptyChat;
  const canFind =
    meetup?.cafeId ||
    (meetup?.latitude !== undefined && meetup.longitude !== undefined);

  return (
    <Screen
      navigation={navigation}
      header={false}
      scroll={false}
      avoidKeyboard
      surface="white"
      contentStyle={styles.surface}
      footer={
        typing ? <View style={styles.sendBar}>{sendAction}</View> : meetup && (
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
              <CommunityIcon
                name="heart"
                size={22}
                color={saved.saved ? tokens.green : tokens.text}
              />
            </Pressable>
            <Button
              style={styles.action}
              textStyle={styles.actionLabel}
              label={actionLabel}
              onPress={isHost ? confirmRemove : join}
              loading={busy === 'join'}
              disabled={
                !!busy ||
                (!meetup.joined && (remaining === 0 || alreadyStarted))
              }
            />
          </View>
        )
      }
    >
      <View style={styles.header}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="이전 화면"
          hitSlop={10}
          onPress={() =>
            navigation.canGoBack?.()
              ? navigation.goBack()
              : navigation.navigate('Community', { tab: 'meetups' })
          }
        >
          <CommunityIcon name="chevron-left" size={24} />
        </Pressable>
        {/* 가운데 제목이 뒤로 가기 버튼을 덮어도 누름은 버튼으로 가게 한다. */}
        <Text
          accessibilityRole="header"
          pointerEvents="none"
          style={styles.headerTitle}
        >
          모임
        </Text>
        <View style={styles.headerActions}>
          {!!meetup && (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="모임 공유"
              hitSlop={8}
              onPress={share}
            >
              <CommunityIcon name="share-2" size={20} />
            </Pressable>
          )}
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="모임 메뉴"
            hitSlop={8}
            onPress={() => {
              if (isHost) confirmRemove();
              // TODO(백엔드 협의): 모임 신고 API.
              else Alert.alert('모임 메뉴', '신고 기능을 준비 중이에요.');
            }}
          >
            <CommunityIcon name="ellipsis" size={20} />
          </Pressable>
        </View>
      </View>
      <KeyboardScrollView
        navigation={navigation}
        {...conversation.listProps}
        style={s.grow}
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
      >
        {resource.loading && <CoffeeLoading label="모임 정보를 불러오고 있어요." />}
        {resource.error && (
          <Empty message={resource.error} onRetry={resource.reload} />
        )}
        {meetup && schedule && (
          <>
            <View style={s.row}>
              <CommunityBadge label={meetup.category} tone="outline" roomy />
              <CommunityBadge
                label={rankLabel}
                tone={
                  alreadyStarted || remaining === 0 ? 'neutral' : 'positive'
                }
                icon={
                  alreadyStarted || remaining === 0 ? undefined : 'circle-check'
                }
                roomy
              />
            </View>
            <Text style={styles.title}>{meetup.title}</Text>
            <View style={styles.host}>
              <CommunityAvatar name={meetup.hostNickname} size={28} />
              <Text numberOfLines={1} style={styles.hostName}>
                {meetup.hostNickname}
              </Text>
              <CommunityBadge label="모임장" tone="neutral" />
              {!!meetup.createdAt && (
                <>
                  <Text style={styles.hostDot}>·</Text>
                  <Text style={styles.hostTime}>
                    {relativeTime(meetup.createdAt)}
                  </Text>
                </>
              )}
            </View>
            <Board style={styles.info}>
              <Text style={styles.boardDate}>{schedule.day}</Text>
              <View style={styles.boardTimes}>
                <Text style={styles.boardTime}>{schedule.time}</Text>
                {!!ending && (
                  <Text style={styles.boardEnd}>{`– ${ending.time}`}</Text>
                )}
              </View>
              <Text style={styles.boardNote}>{scheduleNote}</Text>
              <View style={styles.boardDivider} />
              <View style={[styles.boardPlace, styles.boardPlaceRow]}>
                <Pressable
                  accessibilityRole={meetup.cafeId ? 'button' : undefined}
                  accessibilityLabel={
                    meetup.cafeId ? `${meetup.placeName} 정보 보기` : undefined
                  }
                  onPress={meetup.cafeId ? openCafe : undefined}
                  style={[s.grow, styles.boardPlace]}
                >
                  <CommunityCafeLogo name={meetup.placeName} />
                  <View style={s.grow}>
                    <Text numberOfLines={1} style={styles.placeName}>
                      {meetup.placeName}
                    </Text>
                    <Text numberOfLines={2} style={styles.boardSubtitle}>
                      {[
                        meetup.distanceMeters === undefined
                          ? null
                          : `${meetup.distanceMeters}m`,
                        meetup.address,
                      ]
                        .filter(Boolean)
                        .join(' · ') || '모임 대화에서 장소 확인'}
                    </Text>
                  </View>
                </Pressable>
                {!!canFind && (
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel="길찾기"
                    onPress={directions}
                    style={styles.directions}
                  >
                    <CommunityIcon
                      name="route"
                      size={16}
                      color={tokens.white}
                    />
                    <Text style={styles.directionsLabel}>길찾기</Text>
                  </Pressable>
                )}
              </View>
            </Board>
            <View style={styles.coffee}>
              <CommunityIcon
                name="coffee"
                size={18}
                color={tokens.textSecondary}
              />
              <Text style={styles.coffeeLabel}>음료는 각자 주문해요</Text>
            </View>
            <Text style={styles.description}>{meetup.description}</Text>
            <View style={styles.peopleHeader}>
              <Text style={styles.peopleTitle}>
                참여자{' '}
                <Text style={styles.peopleCount}>{meetup.memberCount}</Text>
                <Text style={styles.peopleCapacity}>/{meetup.capacity}</Text>
              </Text>
              <Text style={styles.peopleLeft}>
                {remaining > 0
                  ? `${remaining}자리 남았어요`
                  : '모집이 완료됐어요'}
              </Text>
            </View>
            <View style={styles.people}>
              {(meetup.members ?? []).map(member => (
                <View style={styles.person} key={member.id}>
                  <CommunityAvatar name={member.nickname} size={52} />
                  <Text numberOfLines={1} style={styles.personName}>
                    {member.nickname}
                  </Text>
                </View>
              ))}
              {Array.from({ length: Math.min(4, remaining) }, (_, index) => (
                <View style={styles.person} key={`empty-${index}`}>
                  <View style={styles.emptySeat}>
                    {/* 시안의 점선(2px, 4 그리고 3 간격)을 그대로 그린다. */}
                    <Svg
                      width={52}
                      height={52}
                      style={StyleSheet.absoluteFill}
                      pointerEvents="none"
                    >
                      <Circle
                        cx={26}
                        cy={26}
                        r={25}
                        fill="none"
                        stroke={tokens.textFaint}
                        strokeWidth={2}
                        strokeDasharray="4 3"
                      />
                    </Svg>
                    <CommunityIcon
                      name="plus"
                      size={20}
                      color={tokens.textFaint}
                    />
                  </View>
                  <Text style={styles.emptyName}>빈 자리</Text>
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
              style={styles.chatHeader}
            >
              <CommunityIcon name="message-square" size={20} />
              <View style={s.grow}>
                <Text style={styles.chatTitle}>
                  모임 대화{hasChatPreview ? ` ${allMessages.length}` : ''}
                </Text>
                <Text numberOfLines={1} style={styles.chatPreview}>
                  {chatAvailable
                    ? latest
                      ? `${latest.authorNickname} · ${latest.text}`
                      : emptyChat ? '참여자와 대화를 나눠 보세요.' : ''
                    : '모임에 참여하면 볼 수 있어요.'}
                </Text>
              </View>
              <CommunityIcon name="chevron-right" size={18} />
            </Pressable>
            <View style={[s.row, styles.safety]}>
              <CommunityIcon
                name="shield-check"
                size={16}
                color={tokens.muted}
              />
              <Text style={[styles.safetyText, s.grow]}>
                처음 만나는 사람과는 카페처럼 사람이 많은 곳에서 만나요. 불편한
                일이 있으면 신고해 주세요.
              </Text>
            </View>
            {error && !chatAvailable && <Notice>{error}</Notice>}
            {saved.error && (
              <Empty message={saved.error} onRetry={saved.reload} />
            )}
            {chatAvailable ? (
              <>
                {messages.loading && !latest && <CoffeeLoading label="대화를 불러오고 있어요." />}
                {gapError && (
                  <Empty
                    message={gapError}
                    onRetry={() => setGapRetry(value => value + 1)}
                  />
                )}
                {messages.error && (
                  <Empty message={messages.error} onRetry={messages.reload} />
                )}
                {emptyChat && (
                    <Text style={s.muted}>
                      아직 대화가 없습니다. 인사를 남겨 보세요.
                    </Text>
                  )}
                {allMessages.map(message => (
                  <View style={[s.row, styles.chat]} key={message.id}>
                    <CommunityAvatar name={message.authorNickname} size={26} />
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
                  value={draft.text}
                  onChangeText={draft.edit}
                  onPressIn={conversation.followLatest}
                  onFocus={conversation.followLatest}
                  style={styles.message}
                  placeholder="참여자에게 메시지 남기기"
                  multiline
                  maxLength={1000}
                />
                {!typing && sendAction}
              </>
            ) : null}
          </>
        )}
      </KeyboardScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  message: { maxHeight: 96 },
  sendBar: { paddingHorizontal: tokens.space.page, paddingVertical: tokens.space.sm, gap: tokens.space.sm },
  surface: { backgroundColor: tokens.white, padding: 0, gap: 0 },
  header: {
    height: tokens.size.header,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingLeft: tokens.space.card,
    // 시안: 더보기 아이콘이 오른쪽 끝에서 21px 안쪽.
    paddingRight: 21,
  },
  headerTitle: {
    position: 'absolute',
    left: 0,
    right: 0,
    textAlign: 'center',
    fontSize: 17,
    lineHeight: 24.65,
    fontWeight: '700',
    letterSpacing: -0.18,
    color: tokens.text,
  },
  headerActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.space.wide,
  },
  content: {
    paddingHorizontal: tokens.space.page,
    gap: tokens.space.md,
    paddingBottom: tokens.space.page,
  },
  title: {
    color: tokens.text,
    fontSize: 22,
    lineHeight: 28.6,
    fontFamily: tokens.fontExtrabold,
    letterSpacing: -0.55,
  },
  // 시안: 아바타 → 이름 8, 이름 → 모임장 6, 모임장 → · → 시간 8.
  host: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.space.sm,
    marginBottom: tokens.space.xs,
  },
  hostName: {
    color: tokens.text,
    fontFamily: tokens.fontExtrabold,
    fontSize: 15,
    lineHeight: 21.75,
    letterSpacing: -0.18,
    marginRight: -2,
    flexShrink: 1,
  },
  hostDot: {
    color: tokens.textFaint,
    fontSize: 15,
    lineHeight: 21.75,
    letterSpacing: -0.18,
  },
  hostTime: {
    color: tokens.muted,
    fontSize: 13,
    lineHeight: 18.85,
    letterSpacing: -0.18,
  },
  // 시안 가격판 높이 189.75: 위 15, 날짜, 6, 시각, 6, 안내, 15, 선, 11, 장소, 아래 17.
  info: {
    paddingTop: 15,
    paddingBottom: 17,
    paddingHorizontal: tokens.space.board,
    borderRadius: tokens.radius.board,
    gap: 0,
  },
  boardDate: {
    color: tokens.onDarkMuted,
    fontSize: 13,
    lineHeight: 18.85,
    letterSpacing: -0.18,
    fontFamily: tokens.fontSemibold,
  },
  boardTimes: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    marginTop: 6,
  },
  boardTime: {
    color: tokens.deal,
    fontSize: 44,
    lineHeight: 40.48,
    letterSpacing: 0.44,
    fontFamily: tokens.fontNumbersStrong,
    includeFontPadding: false,
  },
  // 끝나는 시각은 흰 글자 60%로 시작 시각과 글자 바닥선을 맞춘다.
  boardEnd: {
    color: tokens.onDarkMuted,
    fontSize: 26,
    lineHeight: 23.92,
    letterSpacing: 0.26,
    fontFamily: tokens.fontNumbersStrong,
    includeFontPadding: false,
    marginLeft: tokens.space.wide,
    marginBottom: 1,
  },
  boardNote: {
    color: tokens.onDarkStrong,
    fontSize: 13,
    lineHeight: 18.85,
    letterSpacing: -0.18,
    marginTop: 6,
  },
  boardSubtitle: {
    color: tokens.v2.onBoardSubtle,
    fontSize: 13,
    lineHeight: 18.85,
    letterSpacing: -0.18,
  },
  boardDivider: {
    height: 1,
    backgroundColor: tokens.v2.whiteAlpha,
    marginTop: 15,
  },
  boardPlace: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.space.compact,
  },
  boardPlaceRow: { marginTop: 11 },
  placeName: {
    color: tokens.white,
    fontSize: 15,
    fontWeight: '700',
    lineHeight: 21.75,
    letterSpacing: -0.18,
  },
  directions: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: tokens.space.xs,
    minHeight: 32,
    paddingHorizontal: 11,
    borderRadius: 10,
    backgroundColor: tokens.v2.whiteAlpha,
  },
  directionsLabel: {
    color: tokens.white,
    fontSize: 13,
    fontWeight: '700',
    lineHeight: 18.85,
    letterSpacing: -0.26,
  },
  // 흰 화면 위의 흰 안내 띠(시안에 테두리 없음). 가격판과 10, 소개 글과 16 띄운다.
  coffee: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.space.compact,
    minHeight: 49,
    paddingHorizontal: tokens.space.card,
    borderRadius: tokens.radius.control,
    backgroundColor: tokens.white,
    marginTop: -2,
    marginBottom: 4,
  },
  coffeeLabel: {
    color: tokens.textSecondary,
    fontSize: 14,
    lineHeight: 21,
    letterSpacing: -0.18,
  },
  description: {
    color: tokens.text,
    fontSize: 15,
    lineHeight: 24.75,
    letterSpacing: -0.18,
  },
  peopleHeader: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'space-between',
    marginTop: tokens.space.md,
  },
  peopleTitle: {
    color: tokens.text,
    fontSize: 18,
    fontFamily: tokens.fontExtrabold,
    lineHeight: 24.3,
    letterSpacing: -0.36,
  },
  peopleCount: {
    color: tokens.text,
    fontSize: 20,
    fontFamily: tokens.fontNumbers,
    letterSpacing: 0,
  },
  peopleCapacity: {
    color: tokens.muted,
    fontFamily: tokens.fontExtrabold,
    fontSize: 15,
  },
  peopleLeft: {
    color: tokens.muted,
    fontSize: 13,
    lineHeight: 18.85,
    letterSpacing: -0.18,
  },
  people: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: tokens.space.card,
    alignItems: 'center',
  },
  person: { width: 52, alignItems: 'center', gap: 5 },
  personName: {
    fontFamily: tokens.fontSemibold,
    color: tokens.text,
    fontSize: 12,
    lineHeight: 17.4,
    letterSpacing: -0.18,
  },
  emptyName: {
    fontFamily: tokens.fontSemibold,
    color: tokens.textFaint,
    fontSize: 12,
    lineHeight: 17.4,
    letterSpacing: -0.18,
  },
  emptySeat: {
    width: 52,
    height: 52,
    alignItems: 'center',
    justifyContent: 'center',
  },
  // 시안의 흰 카드(테두리 없음). 참여자 이름 줄과 21 띄운다.
  chatHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.space.compact,
    minHeight: 68.6,
    paddingHorizontal: tokens.space.card,
    paddingVertical: 14,
    borderRadius: tokens.radius.card,
    backgroundColor: tokens.white,
    marginTop: 9,
  },
  chatTitle: {
    color: tokens.text,
    fontSize: 15,
    fontWeight: '700',
    lineHeight: 21.75,
    letterSpacing: -0.18,
  },
  chatPreview: {
    color: tokens.muted,
    fontSize: 13,
    lineHeight: 18.85,
    letterSpacing: -0.18,
  },
  chat: { alignItems: 'flex-start' },
  bubble: {
    alignSelf: 'flex-start',
    marginTop: 2,
    paddingHorizontal: tokens.space.md,
    paddingVertical: tokens.space.sm,
    borderRadius: 12,
    backgroundColor: tokens.card,
  },
  safety: { gap: 6, alignItems: 'flex-start', marginTop: 2 },
  safetyText: {
    color: tokens.muted,
    fontSize: 12,
    lineHeight: 16.8,
    letterSpacing: -0.18,
  },
  // 시안: 위쪽 1px 연한 선(#EFEAE2) 아래 12px 띄우고 버튼을 둔다.
  bottom: {
    flexDirection: 'row',
    gap: tokens.space.compact,
    paddingHorizontal: tokens.space.page,
    paddingVertical: tokens.space.md,
    backgroundColor: tokens.white,
    borderTopColor: tokens.card,
    borderTopWidth: 1,
  },
  save: {
    width: tokens.size.action,
    height: tokens.size.action,
    borderRadius: tokens.radius.control,
    borderWidth: 1.5,
    borderColor: tokens.border,
    backgroundColor: tokens.white,
    alignItems: 'center',
    justifyContent: 'center',
  },
  saved: { borderColor: tokens.green, backgroundColor: tokens.greenLight },
  action: {
    flex: 1,
    minHeight: tokens.size.action,
    borderRadius: tokens.radius.control,
  },
  actionLabel: { lineHeight: 24.65, letterSpacing: -0.34 },
});
