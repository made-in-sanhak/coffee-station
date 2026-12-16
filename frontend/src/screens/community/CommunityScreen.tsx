import React, { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  FlatList,
  ScrollView,
  StyleSheet,
  View,
} from 'react-native';
import { useDelayedBusy } from '../../components/common/useDelayedBusy';
import { CoffeeLoading } from '../../components/common/CoffeeLoading';
import { Pressable } from '../../components/common/Pressable';
import { useQueryClient } from '@tanstack/react-query';
import { api, useResource } from '../../app/api';
import type { Coordinate, Meetup, Review } from '../../app/domain';
import { native } from '../../app/native';
import {
  Board,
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
import { env } from '../../utils/env';
import {
  mockAuthenticatedReviewId,
  mockCommunityNews,
  mockPhotoReviewId,
} from '../../api/mocks/community';
import {
  CommunityAvatar,
  CommunityBadge,
  CommunityCafeLogo,
  CommunityChip,
  CommunitySegment,
  SocialText as Text,
  socialStyles as s,
} from './SocialParts';
import CommunityIcon from './CommunityIcon';
import { meetupDate, readableError, relativeTime } from './socialModel';
import ReviewPhotos from './ReviewPhotos';
import { requestCommunityLogin } from './communityLogin';

export default function CommunityScreen({
  navigation,
  route,
}: RootStackScreenProps<'Community'>) {
  const cafeId = route.params?.cafeId;
  const queryClient = useQueryClient();
  const working = useRef(false);
  const [now, setNow] = useState(Date.now());
  const account = useSessionStore(state => state.user?.id);
  const [selectedTab, setTab] = useState<'reviews' | 'meetups'>(
    route.params?.tab ?? 'reviews',
  );
  const tab = cafeId ? 'reviews' : selectedTab;
  const [reviewCategory, setReviewCategory] = useState('전체');
  const [meetupCategory, setMeetupCategory] = useState('전체');
  const [placeQuery, setPlaceQuery] = useState('');
  const [editingPlace, setEditingPlace] = useState(false);
  const [newestFirst, setNewestFirst] = useState(true);
  const [nearby, setNearby] = useState<Coordinate | null>(null);
  const [locating, setLocating] = useState(false);
  const showLocating = useDelayedBusy(locating);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [bookmarks, setBookmarks] = useState<string[]>([]);
  const [reviewUpdates, setReviewUpdates] = useState<Record<string, Review>>(
    {},
  );
  const [meetupUpdates, setMeetupUpdates] = useState<Record<string, Meetup>>(
    {},
  );
  const token = useSessionStore(state => state.accessToken);
  // 두 탭을 열 때 같은 목록을 다시 요청하지 않는다. 매장별 리뷰에서는 모임을 조회하지 않는다.
  const reviews = useResource<Review[]>(
    '/api/reviews',
    {
      cafeId,
      category: reviewCategory === '전체' ? undefined : reviewCategory,
    },
    true,
  );
  const meetups = useResource<Meetup[]>(
    '/api/meetups',
    {
      category: meetupCategory === '전체' ? undefined : meetupCategory,
      query: placeQuery || undefined,
      sort: newestFirst ? 'latest' : 'startsAt',
      latitude: nearby?.latitude,
      longitude: nearby?.longitude,
      radius: nearby ? 1000 : undefined,
    },
    !cafeId,
  );
  const { reload: reloadReviews } = reviews;
  const { reload: reloadMeetups } = meetups;

  useEffect(() => {
    if (cafeId) setTab('reviews');
    else if (route.params?.tab) setTab(route.params.tab);
  }, [route.params?.tab, cafeId]);
  useEffect(() => {
    setReviewUpdates(current => Object.keys(current).length ? {} : current);
  }, [reviews.data]);
  useEffect(() => {
    setMeetupUpdates(current => Object.keys(current).length ? {} : current);
  }, [meetups.data]);

  useEffect(() => {
    // 최초 마운트의 자동 조회와 중복되지 않게 상세·작성 화면에서 돌아올 때만 갱신한다.
    let left = false;
    const blur = navigation.addListener?.('blur', () => { left = true; });
    const focus = navigation.addListener?.('focus', () => {
      if (!left) return;
      left = false;
      setNow(Date.now());
      if (tab === 'meetups') reloadMeetups();
      else reloadReviews();
    });
    return () => { blur?.(); focus?.(); };
  }, [navigation, tab, reloadMeetups, reloadReviews]);

  useEffect(() => {
    // 매초 모든 글을 다시 그리지 않는다. 분 표시 또는 가장 가까운 모임 시작 시각에만 갱신한다.
    let next = now + 60000 - now % 60000;
    if (tab === 'meetups') {
      for (const item of meetups.data ?? []) {
        const starts = Date.parse(item.startsAt);
        if (starts > now && starts < next) next = starts;
      }
    }
    const timer = setTimeout(() => {
      if (navigation.isFocused?.() !== false) setNow(Date.now());
    }, Math.max(1, next - Date.now()));
    return () => clearTimeout(timer);
  }, [navigation, now, tab, meetups.data]);

  useEffect(() => {
    setMeetupUpdates({});
    setReviewUpdates({});
    setError(null);
    setBookmarks([]);
  }, [account]);
  const deleteReview = async (review: Review) => {
    if (working.current) return;
    working.current = true;
    setBusy(`review-${review.id}`);
    setError(null);
    try {
      await api.delete(`/api/reviews/${encodeURIComponent(review.id)}`);
      reviews.updateData(items => items.filter(item => item.id !== review.id));
      setBookmarks(current => current.filter(id => id !== review.id));
      await queryClient.invalidateQueries({ queryKey: ['coffee-api'] });
    } catch (reason) {
      setError(readableError(reason));
    } finally {
      working.current = false;
      setBusy(null);
    }
  };
  const showReviewActions = (review: Review) => {
    Alert.alert('리뷰 관리', undefined, [
      { text: '닫기', style: 'cancel' },
      { text: '리뷰 수정', onPress: () => navigation.navigate('ReviewWrite', { edit: review }) },
      { text: '리뷰 삭제', style: 'destructive', onPress: () => {
        Alert.alert('리뷰를 삭제할까요?', '리뷰와 댓글이 함께 삭제돼요.', [
          { text: '취소', style: 'cancel' },
          { text: '삭제', style: 'destructive', onPress: () => { void deleteReview(review); } },
        ]);
      } },
    ]);
  };
  const like = async (review: Review) => {
    if (!token) {
      requestCommunityLogin(
        navigation,
        { name: 'ReviewDetail', params: { reviewId: review.id } },
        setError,
      );
      return;
    }
    if (working.current) return;
    working.current = true;
    setBusy(`review-${review.id}`);
    setError(null);
    try {
      const updated = await api.post<Review>(
        `/api/reviews/${encodeURIComponent(review.id)}/like`,
      );
      setReviewUpdates(previous => ({ ...previous, [review.id]: updated }));
    } catch (reason) {
      setError(readableError(reason));
    } finally {
      working.current = false;
      setBusy(null);
    }
  };
  const join = async (meetup: Meetup) => {
    if (meetup.joined) {
      navigation.navigate('MeetupDetail', { meetupId: meetup.id });
      return;
    }
    if (
      !meetup.joined &&
      (Date.parse(meetup.startsAt) <= Date.now() ||
        meetup.memberCount >= meetup.capacity)
    ) {
      meetups.reload();
      return;
    }
    if (!token) {
      requestCommunityLogin(
        navigation,
        { name: 'MeetupDetail', params: { meetupId: meetup.id } },
        setError,
      );
      return;
    }
    if (working.current) return;
    working.current = true;
    setBusy(`meetup-${meetup.id}`);
    setError(null);
    try {
      const updated = await api.post<Meetup>(
        `/api/meetups/${encodeURIComponent(meetup.id)}/join`,
      );
      setMeetupUpdates(previous => ({ ...previous, [meetup.id]: updated }));
      await queryClient.invalidateQueries({ queryKey: ['coffee-api'] });
    } catch (reason) {
      meetups.reload();
      setError(readableError(reason));
    } finally {
      working.current = false;
      setBusy(null);
    }
  };
  const write = () => {
    const destination =
      tab === 'reviews'
        ? {
            name: 'ReviewWrite' as const,
            params: cafeId ? { cafeId } : undefined,
          }
        : { name: 'MeetupCreate' as const, params: undefined };
    navigation.navigate(destination);
  };
  const toggleNearby = async () => {
    if (locating) return;
    if (nearby) {
      setNearby(null);
      return;
    }
    setLocating(true);
    setError(null);
    try {
      setNearby(await native.requestLocation());
    } catch (reason) {
      setError(readableError(reason));
    } finally {
      setLocating(false);
    }
  };
  const resource = tab === 'reviews' ? reviews : meetups;
  const meetupItems = meetups.data ?? [];
  const { loading: listLoading, error: listError, reload: reloadList } = resource;
  const renderEmpty = React.useCallback(() => listLoading ? (
    <CoffeeLoading label="불러오는 중입니다." />
  ) : listError ? (
    <Empty message={listError} onRetry={reloadList} />
  ) : (
    <Empty message={tab === 'reviews'
      ? '아직 등록된 글이 없습니다. 첫 커피 이야기를 남겨 보세요.'
      : '조건에 맞는 모임이 없습니다. 모임을 만들어 보세요.'} />
  ), [listLoading, listError, reloadList, tab]);
  const preview = env.useMockApi && !token;
  const heading = cafeId
    ? `${route.params?.cafeName ?? '매장'} 리뷰`
    : '휴게소';
  const renderNews = React.useCallback(() => (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel="신메뉴와 이벤트 소식 보기"
      onPress={() => navigation.navigate('Events')}
    >
      <Board style={styles.news}>
        <View style={styles.newsIcon}>
          <CommunityIcon name="sparkles" size={20} color={tokens.deal} />
        </View>
        <View style={s.grow}>
          <Text style={styles.newsTitle}>
            {preview ? mockCommunityNews.title : '신메뉴·이벤트 소식'}
          </Text>
          <Text style={styles.newsSubtitle} numberOfLines={2}>
            {preview
              ? mockCommunityNews.description
              : '새로운 커피 소식을 모아보세요'}
          </Text>
        </View>
        <CommunityIcon
          name="chevron-right"
          size={18}
          color={tokens.white}
        />
      </Board>
    </Pressable>
  ), [navigation, preview]);
  const writeLabel = tab === 'reviews' ? '리뷰 쓰기' : '모임 만들기';
  const toggleBookmark = (id: string) => {
    if (!preview) {
      // TODO(백엔드 협의): 이야기 저장 API.
      setError('이야기 저장 기능을 준비 중이에요.');
      return;
    }
    setBookmarks(current =>
      current.includes(id)
        ? current.filter(item => item !== id)
        : [...current, id],
    );
  };

  return (
    <Screen
      navigation={navigation}
      tab="community"
      header={false}
      scroll={false}
      contentStyle={styles.content}
      floating={
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={writeLabel}
          onPress={write}
          style={styles.fab}
        >
          <CommunityIcon
            name={tab === 'reviews' ? 'pencil' : 'plus'}
            color={tokens.white}
            size={20}
          />
          <Text style={styles.fabText}>{writeLabel}</Text>
        </Pressable>
      }
    >
      <View style={styles.header}>
        <Text
          accessibilityRole="header"
          numberOfLines={1}
          style={[s.grow, styles.heading]}
        >
          {heading}
        </Text>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={
            tab === 'meetups' ? '모임 지역 검색' : '지역 검색'
          }
          hitSlop={8}
          onPress={() =>
            tab === 'meetups'
              ? setEditingPlace(value => !value)
              : navigation.navigate('PlaceSearch')
          }
        >
          <CommunityIcon name="search" color={tokens.textSecondary} size={22} />
        </Pressable>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="알림"
          hitSlop={8}
          onPress={() => navigation.navigate('Notification')}
        >
          <CommunityIcon name="bell" color={tokens.textSecondary} size={22} />
          {preview && <View style={styles.alertDot} pointerEvents="none" />}
        </Pressable>
      </View>
      {!cafeId && (
        <CommunitySegment
          active={tab}
          onChange={value => {
            if (value === tab) return;
            if (value === 'meetups') setNow(Date.now());
            setTab(value);
            setError(null);
          }}
        />
      )}
      {tab === 'meetups' && (
        <View style={styles.location}>
          <View style={[s.row, styles.locationRow]}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="내 주변 1km"
              accessibilityState={{ selected: !!nearby, disabled: locating, busy: locating }}
              disabled={locating}
              onPress={toggleNearby}
              style={[styles.nearby, nearby && styles.nearbySelected]}
            >
              {showLocating ? (
                <ActivityIndicator color={tokens.green} size="small" />
              ) : (
                <CommunityIcon
                  name="map-pin"
                  color={tokens.textSecondary}
                  size={16}
                />
              )}
              <Text style={styles.locationLabel}>
                {showLocating
                  ? '위치 확인 중'
                  : nearby
                  ? '내 주변 1km'
                  : placeQuery || '지역 전체'}
              </Text>
              <CommunityIcon
                name="chevron-down"
                color={tokens.textSecondary}
                size={16}
              />
            </Pressable>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="모임 정렬 변경"
              onPress={() => setNewestFirst(value => !value)}
              style={styles.sort}
            >
              <Text style={styles.sortLabel}>
                {newestFirst ? '최신순' : '빠른 일정순'}
              </Text>
              <CommunityIcon
                name="chevron-down"
                color={tokens.textSecondary}
                size={16}
              />
            </Pressable>
          </View>
          {!!nearby && (
            <Text style={s.tiny}>
              선택한 카페의 위치가 확인되는 모임만 표시합니다.
            </Text>
          )}
          {editingPlace && (
            <Field
              label="지역 또는 카페"
              value={placeQuery}
              onChangeText={setPlaceQuery}
              placeholder="동네나 카페 이름으로 검색"
              returnKeyType="search"
            />
          )}
        </View>
      )}
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        style={[
          styles.filterScroller,
          tab === 'meetups' && styles.filterScrollerBelowPlace,
        ]}
        contentContainerStyle={styles.filters}
      >
        {(tab === 'reviews'
          ? ['전체', '리뷰', '신메뉴', '질문']
          : ['전체', '카공', '브런치', '커피 투어', '번개']
        ).map(label => (
          <CommunityChip
            key={label}
            label={label}
            selected={
              (tab === 'reviews' ? reviewCategory : meetupCategory) === label
            }
            onPress={() =>
              tab === 'reviews'
                ? setReviewCategory(label)
                : setMeetupCategory(label)
            }
          />
        ))}
      </ScrollView>
      {error && <Notice>{error}</Notice>}
      {resource.error && !!resource.data?.length && (
        <Empty message={resource.error} onRetry={resource.reload} />
      )}
      {/* 목록을 각각 유지해야 탭을 옮길 때마다 모든 카드와 사진을 풀었다 다시 만들지 않는다. */}
      <FlatList
        testID="community-reviews"
        style={tab === 'reviews' ? s.grow : styles.hidden}
        contentContainerStyle={styles.listContent}
        showsVerticalScrollIndicator={false}
        data={reviews.data ?? []}
        initialNumToRender={3}
        maxToRenderPerBatch={3}
        windowSize={5}
        ListHeaderComponent={renderNews}
        ListEmptyComponent={tab === 'reviews' ? renderEmpty : undefined}
        renderItem={({ item: original }) => {
          const review = { ...original, ...reviewUpdates[original.id] };
          const open = () =>
            navigation.navigate('ReviewDetail', { reviewId: review.id });
          const saved = bookmarks.includes(review.id);
          return (
            <Card key={review.id} style={styles.review}>
              <View style={[s.row, styles.reviewHead]}>
                <Pressable accessibilityRole="button" accessibilityLabel={`${review.authorNickname}님의 리뷰 상세 보기`}
                  onPress={open} style={[s.row, s.grow, styles.reviewHead]}>
                  <CommunityAvatar name={review.authorNickname} size={36} />
                  <View style={s.grow}>
                    <View style={[s.row, styles.author]}>
                      <Text style={styles.authorName}>
                        {review.authorNickname}
                      </Text>
                      {review.verified && (
                        <CommunityBadge label="구매 인증" icon="receipt" />
                      )}
                      {preview && review.id === mockAuthenticatedReviewId && (
                        <CommunityBadge
                          label="구매 인증 예시"
                          icon="receipt"
                        />
                      )}
                    </View>
                    <Text style={styles.reviewTime}>
                      {relativeTime(review.createdAt)}
                    </Text>
                  </View>
                </Pressable>
                {token && review.mine && (
                  <Pressable accessibilityRole="button" accessibilityLabel="내 리뷰 더보기"
                    hitSlop={8} disabled={!!busy} onPress={() => showReviewActions(review)}>
                    <CommunityIcon name="ellipsis" size={20} />
                  </Pressable>
                )}
              </View>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`${review.authorNickname}님의 글 보기`}
                onPress={open}
                style={styles.reviewContent}
              >
                <View style={styles.cafe}>
                  <CommunityCafeLogo name={review.cafeName} compact />
                  <Text numberOfLines={1} style={[styles.cafeName, s.grow]}>
                    {review.cafeName}
                  </Text>
                  <View style={styles.stars}>
                    {[1, 2, 3, 4, 5].map(value => (
                      <CommunityIcon
                        key={value}
                        name="star"
                        size={13}
                        color={
                          review.rating >= value ? tokens.deal : tokens.border
                        }
                      />
                    ))}
                  </View>
                </View>
                <Text style={styles.reviewText}>{review.text}</Text>
                <ReviewPhotos
                  paths={review.imageUrls}
                  feed
                  sample={preview && review.id === mockPhotoReviewId}
                />
              </Pressable>
              <View style={styles.socialActions}>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={`${review.authorNickname}님의 글 좋아요 ${review.likes}개`}
                  accessibilityState={{
                    selected: review.liked,
                    disabled: !!busy,
                  }}
                  onPress={() => like(review)}
                  disabled={!!busy}
                  style={styles.metric}
                >
                  <CommunityIcon
                    name="heart"
                    size={18}
                    color={review.liked ? tokens.green : tokens.textSecondary}
                  />
                  <Text
                    style={[styles.metricText, review.liked && styles.liked]}
                  >
                    {review.likes}
                  </Text>
                </Pressable>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={`댓글 ${review.commentCount}개 보기`}
                  onPress={open}
                  style={styles.metric}
                >
                  <CommunityIcon
                    name="message-square"
                    size={18}
                    color={tokens.textSecondary}
                  />
                  <Text style={styles.metricText}>{review.commentCount}</Text>
                </Pressable>
                <View style={s.grow} />
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={
                    saved ? '이야기 저장 취소' : '이야기 저장'
                  }
                  accessibilityState={{ selected: saved }}
                  onPress={() => toggleBookmark(review.id)}
                  hitSlop={8}
                >
                  <CommunityIcon
                    name="bookmark"
                    size={18}
                    color={saved ? tokens.green : tokens.textSecondary}
                  />
                </Pressable>
              </View>
            </Card>
          );
        }}
      />
      {!cafeId && (
        <FlatList
          testID="community-meetups"
          style={tab === 'meetups' ? s.grow : styles.hidden}
          contentContainerStyle={styles.listContent}
          showsVerticalScrollIndicator={false}
          data={meetupItems}
          initialNumToRender={3}
          maxToRenderPerBatch={3}
          windowSize={5}
          ListEmptyComponent={tab === 'meetups' ? renderEmpty : undefined}
          renderItem={({ item: original }) => {
            const meetup = meetupUpdates[original.id] ?? original;
            const started = !(Date.parse(meetup.startsAt) > now);
            const remaining = Math.max(0, meetup.capacity - meetup.memberCount);
            const schedule = meetupDate(meetup.startsAt, now);
            const members = meetup.members?.length
              ? meetup.members.slice(0, 3)
              : [{ id: 'host', nickname: meetup.hostNickname }];
            const openMeetup = () => navigation.navigate('MeetupDetail', { meetupId: meetup.id });
            return (
              <Card key={meetup.id} style={styles.meetup}>
                <Pressable
                  accessible={false}
                  onPress={openMeetup}
                  hitSlop={6}
                  style={[
                    styles.meetupDate,
                    schedule.today && styles.meetupToday,
                  ]}
                >
                  <Text
                    style={[
                      styles.meetupDay,
                      schedule.today && styles.meetupDayToday,
                    ]}
                  >
                    {schedule.shortDay}
                  </Text>
                  <Text
                    style={[
                      styles.meetupTime,
                      schedule.today && styles.meetupTimeToday,
                    ]}
                  >
                    {schedule.time}
                  </Text>
                </Pressable>
                <View style={s.grow}>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={`${meetup.title} 상세 보기`}
                    onPress={openMeetup}
                    style={styles.meetupText}
                  >
                    <View style={[s.row, styles.meetupBadges]}>
                      <CommunityBadge label={meetup.category} tone="neutral" />
                      <CommunityBadge
                        label={
                          started
                            ? '시작된 모임'
                            : remaining === 0
                            ? '모집 완료'
                            : remaining === 1
                            ? '1자리 남음'
                            : '모집 중'
                        }
                        tone={
                          started || remaining === 0
                            ? 'neutral'
                            : remaining === 1
                            ? 'urgent'
                            : 'positive'
                        }
                      />
                    </View>
                    <Text style={styles.meetupTitle}>{meetup.title}</Text>
                    <View style={styles.metric}>
                      <CommunityIcon
                        name="map-pin"
                        size={16}
                        color={tokens.muted}
                      />
                      <Text style={[s.grow, styles.meetupPlace]}>
                        {meetup.placeName}
                        {meetup.distanceMeters !== undefined
                          ? ` · ${meetup.distanceMeters}m`
                          : ''}
                      </Text>
                    </View>
                  </Pressable>
                  <View style={[s.row, styles.meetupActions]}>
                    <View style={styles.members}>
                      {members.map(member => (
                        <CommunityAvatar
                          key={member.id}
                          name={member.nickname}
                          size={26}
                        />
                      ))}
                    </View>
                    <Text style={[styles.memberCount, s.grow]}>
                      {meetup.memberCount}
                      <Text style={styles.memberUnit}>
                        /{meetup.capacity}명
                      </Text>
                    </Text>
                    <Button
                      label={
                        meetup.joined
                          ? '참여 중'
                          : started
                          ? '참여 마감'
                          : remaining === 0
                          ? '모집 완료'
                          : '참여하기'
                      }
                      onPress={() => join(meetup)}
                      disabled={
                        !!busy ||
                        ((started || remaining === 0) && !meetup.joined)
                      }
                      loading={busy === `meetup-${meetup.id}`}
                      variant="soft"
                      style={styles.smallButton}
                      textStyle={styles.smallButtonText}
                    />
                  </View>
                </View>
              </Card>
            );
          }}
        />
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: { paddingTop: 0, paddingBottom: 0, gap: 0 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    height: tokens.size.header,
    gap: 14,
    // 시안처럼 알림 아이콘이 오른쪽 끝에서 27px 안쪽에 온다.
    paddingRight: 7,
  },
  heading: {
    fontFamily: tokens.fontExtrabold,
    fontSize: 22,
    lineHeight: 28.6,
    color: tokens.text,
    letterSpacing: -0.55,
  },
  // 8px 빨간 점 둘레에 바탕색 2px 테두리를 둘러 종 아이콘과 떨어져 보이게 한다.
  alertDot: {
    position: 'absolute',
    top: 0,
    right: 0,
    width: 12,
    height: 12,
    borderRadius: 6,
    borderWidth: 2,
    borderColor: tokens.bg,
    backgroundColor: tokens.sale,
  },
  location: { gap: tokens.space.sm, marginTop: tokens.space.md },
  locationRow: { justifyContent: 'space-between' },
  nearby: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    minHeight: 32,
    paddingHorizontal: tokens.space.md,
    borderWidth: 1.5,
    borderColor: tokens.border,
    borderRadius: tokens.radius.control,
    backgroundColor: tokens.white,
  },
  nearbySelected: {
    backgroundColor: tokens.greenLight,
    borderColor: tokens.green,
  },
  locationLabel: {
    color: tokens.textSecondary,
    fontFamily: tokens.fontSemibold,
    fontSize: 13.5,
    lineHeight: 19.58,
    letterSpacing: -0.18,
  },
  sort: { flexDirection: 'row', alignItems: 'center' },
  sortLabel: {
    color: tokens.textSecondary,
    fontSize: 14,
    lineHeight: 20.3,
    fontWeight: '700',
    letterSpacing: -0.18,
  },
  // 칩 줄은 화면 끝까지 밀려 보이고, 첫 칩만 20px 들여 시작한다.
  filterScroller: {
    flexGrow: 0,
    height: 38,
    marginVertical: tokens.space.md,
    marginHorizontal: -tokens.space.page,
  },
  filterScrollerBelowPlace: { marginTop: tokens.space.compact },
  filters: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.space.sm,
    paddingHorizontal: tokens.space.page,
  },
  listContent: { gap: tokens.space.md, paddingBottom: 90 },
  hidden: { display: 'none' },
  news: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.space.md,
    paddingHorizontal: tokens.space.card,
    paddingVertical: 14,
    borderRadius: tokens.radius.tile,
  },
  newsIcon: {
    width: 36,
    height: 36,
    borderRadius: 11,
    backgroundColor: tokens.onDarkLine,
    alignItems: 'center',
    justifyContent: 'center',
  },
  newsTitle: {
    color: tokens.white,
    fontFamily: tokens.fontExtrabold,
    fontSize: 15,
    lineHeight: 21.75,
    letterSpacing: -0.18,
  },
  newsSubtitle: {
    color: tokens.v2.onBoardSubtle,
    fontSize: 13,
    lineHeight: 18.85,
    letterSpacing: -0.18,
    marginTop: 2,
  },
  review: {
    padding: tokens.space.card,
    borderRadius: tokens.radius.card,
    gap: tokens.space.md,
    borderWidth: 0,
  },
  reviewContent: { gap: tokens.space.md },
  reviewHead: { gap: tokens.space.compact },
  author: { flexWrap: 'wrap', gap: tokens.space.xs },
  authorName: {
    color: tokens.text,
    fontFamily: tokens.fontExtrabold,
    fontSize: 15,
    lineHeight: 21.75,
    letterSpacing: -0.18,
  },
  reviewTime: {
    color: tokens.muted,
    fontSize: 12,
    lineHeight: 16.8,
    letterSpacing: -0.18,
  },
  cafe: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.space.sm,
    backgroundColor: tokens.bg,
    borderRadius: tokens.space.md,
    minHeight: 44,
    paddingHorizontal: tokens.space.md,
  },
  cafeName: {
    fontSize: 14,
    lineHeight: 20.3,
    color: tokens.text,
    fontWeight: '700',
    letterSpacing: -0.18,
  },
  stars: { flexDirection: 'row', gap: 1 },
  reviewText: {
    fontSize: 15,
    lineHeight: 24,
    color: tokens.text,
    letterSpacing: -0.18,
  },
  socialActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.space.card,
  },
  metric: { flexDirection: 'row', alignItems: 'center', gap: tokens.space.xs },
  metricText: {
    color: tokens.textSecondary,
    fontFamily: tokens.fontSemibold,
    fontSize: 14,
    lineHeight: 20.3,
    letterSpacing: -0.18,
  },
  liked: { color: tokens.green },
  meetup: {
    flexDirection: 'row',
    padding: tokens.space.card,
    gap: 14,
    borderRadius: tokens.radius.card,
    borderWidth: 0,
  },
  meetupDate: {
    width: 58,
    minHeight: 63.4,
    borderRadius: 14,
    alignSelf: 'flex-start',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: tokens.bg,
  },
  meetupToday: { backgroundColor: tokens.board },
  meetupDay: {
    fontSize: 12,
    lineHeight: 17.4,
    fontWeight: '700',
    letterSpacing: -0.18,
    color: tokens.text,
    marginBottom: 1.5,
  },
  meetupDayToday: { color: tokens.white },
  meetupTime: {
    color: tokens.text,
    fontFamily: tokens.fontNumbersStrong,
    fontSize: 24,
    lineHeight: 24,
    includeFontPadding: false,
  },
  meetupTimeToday: { color: tokens.deal },
  // 시안 간격: 표시 줄 → 제목 5, 제목 → 장소 4, 장소 → 참여 줄 11.
  meetupText: { gap: tokens.space.xs, paddingBottom: 11 },
  meetupBadges: { gap: 6, marginBottom: 1 },
  meetupTitle: {
    fontFamily: tokens.fontExtrabold,
    fontSize: 16,
    lineHeight: 22.4,
    color: tokens.text,
    letterSpacing: -0.18,
  },
  meetupPlace: {
    fontSize: 13,
    lineHeight: 18.85,
    color: tokens.muted,
    letterSpacing: -0.18,
  },
  meetupActions: { flexWrap: 'wrap' },
  members: { flexDirection: 'row', alignItems: 'center', gap: tokens.space.xs },
  memberCount: {
    color: tokens.textSecondary,
    fontFamily: tokens.fontNumbers,
    fontSize: 16,
    lineHeight: 18.85,
  },
  memberUnit: {
    color: tokens.textSecondary,
    fontFamily: tokens.font,
    fontWeight: '700',
    fontSize: 13,
    letterSpacing: -0.18,
  },
  smallButton: {
    minHeight: 32,
    borderRadius: 10,
    paddingVertical: 0,
    paddingHorizontal: 11,
  },
  smallButtonText: { fontSize: 13, lineHeight: 18.85, letterSpacing: -0.26 },
  fab: {
    position: 'absolute',
    bottom: tokens.space.card,
    right: tokens.space.page,
    minHeight: tokens.size.action,
    borderRadius: tokens.size.action / 2,
    backgroundColor: tokens.text,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: tokens.space.card,
    gap: tokens.space.sm,
    elevation: 5,
    shadowColor: tokens.text,
    shadowOpacity: 0.12,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 4 },
  },
  fabText: {
    fontSize: 16,
    lineHeight: 23.2,
    fontWeight: '700',
    color: tokens.white,
    letterSpacing: -0.18,
  },
});
