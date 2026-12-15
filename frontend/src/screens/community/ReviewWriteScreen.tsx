import React, { useEffect, useState } from 'react';
import { Image, StyleSheet, View } from 'react-native';
import { Star } from 'lucide-react-native';
import { Pressable } from '../../components/common/Pressable';
import { useQueryClient } from '@tanstack/react-query';
import { api, useResource } from '../../app/api';
import type { Cafe, Review } from '../../app/domain';
import {
  Button,
  Card,
  Chip,
  Empty,
  Field,
  Notice,
  Screen,
  tokens,
} from '../../app/ui';
import type { RootStackScreenProps } from '../../navigation/types';
import { useSessionStore } from '../../store/sessionStore';
import {
  SocialIcon,
  SocialText as Text,
  socialStyles as s,
} from './SocialParts';
import { makeReviewInput, readableError } from './socialModel';
import { native, type PickedImage } from '../../app/native';
import { env } from '../../utils/env';
import { MAX_REVIEW_IMAGES, reviewPhotoInput } from './reviewImages';
import { requestCommunityLogin } from './communityLogin';
import ReviewPhotos from './ReviewPhotos';

interface ReviewEligibility {
  canReview: boolean;
  reviewedToday: boolean;
  message?: string | null;
  receipts: { receiptId: string; purchasedAt: string; total: number }[];
}

export default function ReviewWriteScreen({
  navigation,
  route,
}: RootStackScreenProps<'ReviewWrite'>) {
  const queryClient = useQueryClient();
  const edit = route.params?.edit;
  const token = useSessionStore(state => state.accessToken);
  const preview = env.useMockApi && !token;
  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState<Cafe | null>(null);
  const [receiptId, setReceiptId] = useState<string | null>(route.params?.receiptId ?? null);
  const [rating, setRating] = useState(edit?.rating ?? 5);
  const [text, setText] = useState(edit?.text ?? '');
  const [category, setCategory] = useState(edit?.category || '리뷰');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [images, setImages] = useState<PickedImage[]>([]);
  const [picking, setPicking] = useState(false);
  const initial = useResource<Cafe>(
    `/api/cafes/${encodeURIComponent(route.params?.cafeId ?? '')}`,
    undefined,
    !edit && !!route.params?.cafeId,
  );
  const cafes = useResource<Cafe[]>(
    '/api/cafes',
    { query: query || undefined },
    !edit && !selected,
  );
  const eligibility = useResource<ReviewEligibility>('/api/reviews/eligibility', { cafeId: selected?.id }, !edit && !!token && !!selected && !preview);
  const reloadEligibility = eligibility.reload;
  useEffect(() => {
    if (!edit && token && selected) return navigation.addListener?.('focus', reloadEligibility);
  }, [edit, token, selected, navigation, reloadEligibility]);
  useEffect(() => { setReceiptId(route.params?.receiptId ?? null); }, [route.params?.receiptId, selected?.id]);
  const selectedReceipt = eligibility.data?.receipts.find(item => item.receiptId === receiptId);
  useEffect(() => {
    if (initial.data) setSelected(initial.data);
  }, [initial.data]);
  const pickPhoto = async (camera: boolean) => {
    if (picking || saving || images.length >= MAX_REVIEW_IMAGES) return;
    setPicking(true);
    setError(null);
    try {
      const image = await native.pickImage(camera);
      reviewPhotoInput(image);
      setImages(previous => previous.length < MAX_REVIEW_IMAGES ? [...previous, image] : previous);
    } catch (reason) {
      if ((reason as { code?: string })?.code !== 'E_CANCELLED') setError(readableError(reason));
    } finally { setPicking(false); }
  };
  const submit = async () => {
    if (saving) return;
    if (!token) {
      requestCommunityLogin(navigation, { name: 'ReviewWrite', params: route.params }, setError);
      return;
    }
    setError(null);
    try {
      const body = makeReviewInput(edit?.cafeId ?? selected?.id ?? '', rating, text, category);
      setSaving(true);
      if (edit) {
        await api.patch<Review>(`/api/reviews/${encodeURIComponent(edit.id)}`, { rating: body.rating, text: body.text, category: body.category });
        await queryClient.invalidateQueries({ queryKey: ['coffee-api'] });
        if (navigation.isFocused?.() !== false) navigation.goBack();
        return;
      }
      if (!selected || !selectedReceipt) throw new Error('이 매장의 영수증을 인증하고 선택해 주세요.');
      const current = await api.get<ReviewEligibility>('/api/reviews/eligibility', { cafeId: selected.id });
      if (!current.canReview || !current.receipts.some(item => item.receiptId === receiptId)) {
        reloadEligibility();
        throw new Error(current.message ?? '사용하지 않은 인증 영수증이 필요해요.');
      }
      const review = await api.post<Review>('/api/reviews', { ...body, receiptId, images: images.map(reviewPhotoInput) });
      await queryClient.invalidateQueries({ queryKey: ['coffee-api'] });
      if (navigation.isFocused?.() !== false)
        navigation.replace('ReviewDetail', { reviewId: review.id });
    } catch (reason) {
      setError(readableError(reason));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Screen title={edit ? '리뷰 수정' : '커피 리뷰 쓰기'} navigation={navigation}>
      {edit ? <Card><Text style={s.title}>{edit.cafeName}</Text></Card> : <>
      <Text style={s.title}>어느 카페에 다녀오셨나요?</Text>
      {selected ? (
        <Card>
          <View style={s.row}>
            <SocialIcon name="groupPin" />
            <Text style={[s.title, s.grow]}>{selected.name}</Text>
            <Button
              label="변경"
              variant="quiet"
              onPress={() => setSelected(null)}
            />
          </View>
          <Text style={s.muted}>{selected.address}</Text>
        </Card>
      ) : (
        <>
          <Field
            label="카페 찾기"
            value={query}
            onChangeText={setQuery}
            placeholder="카페 이름을 입력해 주세요"
            returnKeyType="search"
          />
          {(cafes.error || initial.error) && (
            <Empty
              message={cafes.error ?? initial.error!}
              onRetry={() => {
                cafes.reload();
                if (route.params?.cafeId) initial.reload();
              }}
            />
          )}
          {cafes.data?.slice(0, 8).map(cafe => (
            <Pressable
              key={cafe.id}
              accessibilityRole="button"
              accessibilityLabel={`${cafe.name} 선택`}
              onPress={() => setSelected(cafe)}
              style={styles.cafeOption}
            >
              <Text style={s.title}>{cafe.name}</Text>
              <Text style={s.muted}>{cafe.address}</Text>
            </Pressable>
          ))}
          {!cafes.loading && !cafes.error && cafes.data?.length === 0 && (
            <Notice>
              검색한 카페가 없습니다. 다른 이름으로 검색해 주세요.
            </Notice>
          )}
        </>
      )}
      {selected && token && <Card>
        <Text style={s.title}>방문 영수증 인증</Text>
        <Text style={s.muted}>리뷰마다 사용하지 않은 인증 영수증이 필요하며, 하루에 같은 매장에 한 번만 작성할 수 있어요.</Text>
        {eligibility.loading && <Notice>인증 영수증을 확인하고 있어요.</Notice>}
        {eligibility.error && <Empty message={eligibility.error} onRetry={reloadEligibility} />}
        {eligibility.data?.message && <Notice>{eligibility.data.message}</Notice>}
        {eligibility.data?.receipts.map(item => <Button key={item.receiptId}
          label={`${receiptId === item.receiptId ? '선택됨 · ' : ''}${new Date(item.purchasedAt).toLocaleDateString('ko-KR')} · ${item.total.toLocaleString('ko-KR')}원 영수증`}
          variant={receiptId === item.receiptId ? 'primary' : 'outline'} disabled={saving}
          onPress={() => setReceiptId(item.receiptId)} />)}
        <Button label="영수증 인증하기" variant="outline" disabled={saving || !!eligibility.data?.reviewedToday}
          onPress={() => navigation.navigate('Receipt', { reviewCafeId: selected.id })} />
      </Card>}
      </>}
      <View style={s.wrap}>
        {['리뷰', '신메뉴', '질문'].map(label => (
          <Chip
            key={label}
            label={label}
            selected={category === label}
            onPress={() => setCategory(label)}
          />
        ))}
      </View>
      <View style={styles.ratingHeading}>
        <Text style={s.title}>별점</Text>
        <Text style={styles.ratingValue} accessibilityLiveRegion="polite">{rating}점 / 5점</Text>
      </View>
      <View accessibilityRole="radiogroup" accessibilityLabel="리뷰 별점" style={styles.rating}>
        {[1, 2, 3, 4, 5].map(value => (
          <Pressable
            key={value}
            accessibilityRole="radio"
            accessibilityLabel={`별점 ${value}점`}
            accessibilityState={{ selected: rating === value, checked: rating === value, disabled: saving }}
            onPress={() => setRating(value)}
            disabled={saving}
            style={[styles.star, rating >= value && styles.filledStar]}
          >
            <Star size={29} strokeWidth={1.8}
              color={rating >= value ? tokens.amberInk : tokens.textSecondary}
              fill={rating >= value ? tokens.deal : tokens.white}
            />
          </Pressable>
        ))}
      </View>
      <Field
        label="커피 이야기"
        value={text}
        onChangeText={setText}
        multiline
        maxLength={2000}
        placeholder="커피 맛, 공간, 이용 경험을 들려주세요."
        style={styles.input}
      />
      <Text style={s.tiny}>{text.length}/2,000</Text>
      {edit ? <ReviewPhotos paths={edit.imageUrls} /> : <>
      <Text style={s.title}>사진 {images.length}/{MAX_REVIEW_IMAGES}</Text>
      <View style={s.row}>
        <Button label="사진 촬영" variant="outline" onPress={() => pickPhoto(true)} disabled={picking || saving || images.length >= MAX_REVIEW_IMAGES} />
        <Button label="사진 선택" variant="outline" onPress={() => pickPhoto(false)} disabled={picking || saving || images.length >= MAX_REVIEW_IMAGES} />
      </View>
      {!!images.length && <View style={s.wrap}>
        {images.map((image, index) => <View key={`${image.uri}-${index}`} style={styles.photo}>
          <Image source={{ uri: image.uri }} style={styles.preview} accessibilityLabel={`첨부 사진 ${index + 1}`} />
          <Pressable accessibilityRole="button" accessibilityLabel={`리뷰 사진 ${index + 1} 삭제`} disabled={saving} onPress={() => setImages(previous => previous.filter((_, i) => i !== index))} style={styles.remove}>
            <Text style={styles.removeText}>×</Text>
          </Pressable>
        </View>)}
      </View>}
      <Text style={s.tiny}>JPEG·PNG 사진을 최대 3장, 한 장당 2MB까지 첨부할 수 있습니다.</Text>
      <Notice>직접 경험한 커피 맛과 공간의 특징을 남겨 주세요.</Notice>
      </>}
      {preview && <Notice>게시하려면 서비스에 연결해야 해요.</Notice>}
      {error && <Notice>{error}</Notice>}
      <Button
        label={edit ? '변경사항 저장' : token || preview ? '리뷰 등록' : '로그인하고 리뷰 쓰기'}
        onPress={submit}
        loading={saving}
        disabled={picking || preview || (!edit && !!token && (!selectedReceipt || !eligibility.data?.canReview || !!eligibility.error || eligibility.loading))}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  cafeOption: {
    paddingVertical: 12,
    gap: 4,
    borderBottomWidth: 1,
    borderColor: tokens.border,
  },
  ratingHeading: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  ratingValue: { color: tokens.green, fontFamily: tokens.fontSemibold, fontSize: 15 },
  rating: { flexDirection: 'row', gap: tokens.space.sm },
  star: {
    flex: 1,
    minHeight: 50,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: tokens.line,
    backgroundColor: tokens.white,
    alignItems: 'center',
    justifyContent: 'center',
  },
  filledStar: { borderColor: tokens.deal, backgroundColor: tokens.white },
  input: { minHeight: 160, textAlignVertical: 'top' },
  photo: { position: 'relative' },
  preview: { width: 88, height: 88, borderRadius: 10, backgroundColor: tokens.card },
  remove: { position: 'absolute', right: 3, top: 3, width: 28, height: 28, borderRadius: 14, backgroundColor: tokens.white, alignItems: 'center', justifyContent: 'center' },
  removeText: { fontSize: 20, color: tokens.text },
});
