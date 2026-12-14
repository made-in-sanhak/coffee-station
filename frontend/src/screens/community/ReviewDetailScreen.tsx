import React, { useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { CoffeeLoading } from '../../components/common/CoffeeLoading';
import { Pressable } from '../../components/common/Pressable';
import { useMessageDraft } from './useMessageDraft';
import { useMessageScroll } from '../../components/common/useMessageScroll';
import { getApiBaseUrl } from '../../api/client';
import { useConfigStore } from '../../store/configStore';
import { useQueryClient } from '@tanstack/react-query';
import { api, useResource } from '../../app/api';
import type { Review, ReviewComment } from '../../app/domain';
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
import ReviewPhotos from './ReviewPhotos';
import { requestCommunityLogin } from './communityLogin';

export default function ReviewDetailScreen({
  navigation,
  route,
}: RootStackScreenProps<'ReviewDetail'>) {
  const queryClient = useQueryClient();
  const conversation = useMessageScroll(navigation);
  const mutation = useRef(false);
  const baseUrl = useConfigStore(getApiBaseUrl);
  const account = useSessionStore(state => state.user?.id ?? 'anonymous');
  const id = encodeURIComponent(route.params.reviewId);
  const resource = useResource<Review>(`/api/reviews/${id}`);
  const comments = useResource<ReviewComment[]>(`/api/reviews/${id}/comments`);
  const token = useSessionStore(state => state.accessToken);
  const draft = useMessageDraft();
  const [busy, setBusy] = useState<'like' | 'comment' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const review = resource.data;
  const refresh = () => {
    resource.reload();
    comments.reload();
  };
  // 좋아요·댓글 수가 표시된 목록, 이 이야기, 바뀐 댓글만 한 번씩 다시 읽는다.
  const refreshReview = (commentsChanged: boolean) =>
    queryClient.invalidateQueries({
      predicate: ({ queryKey: [key, server, user, path] }) =>
        key === 'coffee-api' && server === baseUrl && user === account && (
          path === '/api/reviews' || path === '/api/reviews/' + id ||
          (commentsChanged && path === '/api/reviews/' + id + '/comments')
        ),
    });
  const like = async () => {
    if (!token) {
      requestCommunityLogin(navigation, { name: 'ReviewDetail', params: route.params }, setError);
      return;
    }
    if (mutation.current) return;
    mutation.current = true;
    setBusy('like');
    setError(null);
    try {
      const liked = await api.post<Review>(`/api/reviews/${id}/like`);
      resource.updateData(() => liked);
      await refreshReview(false);
    } catch (reason) {
      setError(readableError(reason));
    } finally {
      mutation.current = false;
      setBusy(null);
    }
  };
  const comment = async () => {
    if (!token) {
      requestCommunityLogin(navigation, { name: 'ReviewDetail', params: route.params }, setError);
      return;
    }
    if (mutation.current) return;
    if (!draft.text.trim()) {
      setError('댓글 내용을 입력해 주세요.');
      return;
    }
    mutation.current = true;
    conversation.followLatest();
    draft.begin();
    setBusy('comment');
    setError(null);
    try {
      const saved = await api.post<ReviewComment>(`/api/reviews/${id}/comments`, {
        text: draft.text.trim(),
      });
      // 등록 응답은 이미 저장된 댓글이다. 후속 조회가 늦어도 목록과 개수를 함께 반영한다.
      comments.updateData(items => items.some(item => item.id === saved.id) ? items : [...items, saved]);
      await refreshReview(true);
    } catch (reason) {
      draft.restore();
      setError(readableError(reason));
    } finally {
      mutation.current = false;
      setBusy(null);
    }
  };

  const sendAction = (
    <>
      {error && <Notice>{error}</Notice>}
      {draft.swap && <Button label="보관한 글과 바꾸기" variant="quiet" onPress={draft.swap} />}
      <Button
        label={token ? '댓글 등록' : '로그인하고 댓글 쓰기'}
        onPress={comment}
        loading={busy === 'comment'}
        disabled={busy === 'like'}
      />
    </>
  );
  return (
    <Screen title="커피 이야기" navigation={navigation} avoidKeyboard scrollProps={conversation.listProps}
      footer={review && conversation.keyboardOpen && <View style={styles.sendBar}>{sendAction}</View>}>
      {resource.loading && <CoffeeLoading label="이야기를 불러오고 있어요." />}
      {resource.error && <Empty message={resource.error} onRetry={refresh} />}
      {review && (
        <>
          <View style={s.row}>
            <Avatar name={review.authorNickname} />
            <View style={s.grow}>
              <View style={s.row}>
                <Text style={s.title}>{review.authorNickname}</Text>
                {review.verified && <Badge label="영수증 인증" />}
              </View>
              <Text style={s.tiny}>{relativeTime(review.createdAt)}</Text>
            </View>
            <Badge label={review.category || '리뷰'} neutral />
          </View>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`${review.cafeName} 카페 보기`}
            onPress={() =>
              navigation.navigate('CafeDetail', { cafeId: review.cafeId })
            }
            style={styles.cafe}
          >
            <SocialIcon name="pin" />
            <Text style={[s.body, s.grow]}>{review.cafeName}</Text>
            <Text style={styles.rating}>★ {review.rating.toFixed(1)}</Text>
          </Pressable>
          <Text style={styles.text}>{review.text}</Text>
          <ReviewPhotos paths={review.imageUrls} large />
          <View style={s.row}>
            <Button
              label={`좋아요 ${review.likes}`}
              variant={review.liked ? 'primary' : 'outline'}
              onPress={like}
              disabled={!!busy}
              loading={busy === 'like'}
            />
            <Text style={s.muted}>댓글 {comments.data?.length ?? review.commentCount}개</Text>
          </View>
          <Text style={s.title}>댓글</Text>
          {comments.loading && <CoffeeLoading label="댓글을 불러오고 있어요." />}
          {comments.error && (
            <Empty message={comments.error} onRetry={comments.reload} />
          )}
          {!comments.loading &&
            !comments.error &&
            comments.data?.length === 0 && (
              <Text style={s.muted}>첫 댓글을 남겨 보세요.</Text>
            )}
          {(comments.data ?? []).map(item => (
            <Card key={item.id} style={styles.comment}>
              <View style={s.row}>
                <Avatar name={item.authorNickname} size={28} />
                <Text style={[s.title, s.grow]}>{item.authorNickname}</Text>
                <Text style={s.tiny}>{relativeTime(item.createdAt)}</Text>
              </View>
              <Text style={s.body}>{item.text}</Text>
            </Card>
          ))}
          <Field
            label="댓글"
            value={draft.text}
            onChangeText={draft.edit}
            onPressIn={conversation.followLatest}
            onFocus={conversation.followLatest}
            style={styles.message}
            placeholder="커피 이야기를 나눠 보세요"
            multiline
            maxLength={1000}
          />
          {!conversation.keyboardOpen && sendAction}
        </>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  message: { maxHeight: 96 },
  sendBar: { paddingHorizontal: tokens.space.page, paddingVertical: tokens.space.sm, gap: tokens.space.sm },
  cafe: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    padding: 12,
    backgroundColor: tokens.card,
    borderRadius: 10,
  },
  rating: { color: '#efa133', fontSize: 13, fontWeight: '700' },
  text: { color: tokens.text, fontSize: 14, lineHeight: 24, minHeight: 100 },
  comment: { padding: 14, gap: 10 },
});
