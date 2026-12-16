import React, { useEffect, useState } from 'react';
import { Image, StyleSheet, View } from 'react-native';
import { Star } from 'lucide-react-native';
import { Pressable } from '../../components/common/Pressable';
import { useQueryClient } from '@tanstack/react-query';
import { api, useResource } from '../../app/api';
import type { Review } from '../../app/domain';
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
import VisitConfirmation, { type UnlinkedVisit } from './VisitConfirmation';
import { koreanDateKey } from '../purchase/purchaseMath';

// GET /api/reviews/eligible-cafes: 본인이 영수증으로 인증했고 아직 리뷰에 쓰지 않은 영수증이 있는 매장.
interface EligibleCafe {
  cafeId: string;
  cafeName: string;
  address: string;
  reviewedToday: boolean;
  receipts: { receiptId: string; purchasedAt: string; total: number }[];
}

const DAILY_REVIEW_MESSAGE = '리뷰는 하루에 한 매장당 한 번만 작성할 수 있어요.';

// 서버 결제 시각을 한국 날짜로 보여 줍니다. 예: '12월 16일 방문 · 영수증 인증'
function visitLabel(purchasedAt: string) {
  const date = new Date(purchasedAt);
  if (Number.isNaN(date.getTime())) return '영수증 인증';
  const [, month, day] = koreanDateKey(date).split('-').map(Number);
  return `${month}월 ${day}일 방문 · 영수증 인증`;
}

export default function ReviewWriteScreen({
  navigation,
  route,
}: RootStackScreenProps<'ReviewWrite'>) {
  const queryClient = useQueryClient();
  const edit = route.params?.edit;
  const token = useSessionStore(state => state.accessToken);
  const preview = env.useMockApi && !token;
  const requestedCafeId = route.params?.cafeId ?? null;
  const [chosenCafeId, setChosenCafeId] = useState<string | null>(null);
  const [confirmedVisit, setConfirmedVisit] = useState<{ cafeId: string; receiptId: string }>();
  const [rating, setRating] = useState(edit?.rating ?? 5);
  const [text, setText] = useState(edit?.text ?? '');
  const [category, setCategory] = useState(edit?.category || '리뷰');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [images, setImages] = useState<PickedImage[]>([]);
  const [picking, setPicking] = useState(false);
  // 로그인하지 않았으면 매장을 조회하지 않습니다. 리뷰 수정은 영수증이 필요 없습니다.
  // 기존 서버는 배열만 반환한다. 새 서버에서만 매장 확인이 필요한 영수증을 별도로 표시한다.
  const eligible = useResource<EligibleCafe[] | { cafes: EligibleCafe[]; unlinked: UnlinkedVisit[] }>(
    '/api/reviews/eligible-cafes', { includeUnlinked: true }, !edit && !!token,
  );
  const reloadEligible = eligible.reload;
  useEffect(() => {
    if (!edit && token) return navigation.addListener?.('focus', reloadEligible);
  }, [edit, token, navigation, reloadEligible]);
  const data = !edit && token && !eligible.error ? eligible.data : undefined;
  const cafes = Array.isArray(data) ? data : data?.cafes ?? [];
  const unlinked = Array.isArray(data) ? [] : data?.unlinked ?? [];
  const pendingId = unlinked.find(v => v.receiptId === route.params?.receiptId)?.receiptId;
  const requestedCafe = requestedCafeId ? cafes.find(cafe => cafe.cafeId === requestedCafeId) : undefined;
  // 직접 고른 매장 > 넘겨받은 매장 > 인증 매장이 하나뿐이면 그 매장 순으로 선택합니다.
  const candidateId = chosenCafeId ?? requestedCafeId ?? (!pendingId && cafes.length === 1 ? cafes[0].cafeId : null);
  const selected = cafes.find(cafe => cafe.cafeId === candidateId && !cafe.reviewedToday) ?? null;
  // 넘겨받은 영수증이 이미 쓰였거나 목록에 없으면 같은 매장의 가장 최근 미사용 영수증을 씁니다.
  const preferredReceiptId = selected && selected.cafeId === confirmedVisit?.cafeId
    ? confirmedVisit.receiptId
    : selected && selected.cafeId === requestedCafeId ? route.params?.receiptId : undefined;
  const receipt = selected
    ? selected.receipts.find(item => item.receiptId === preferredReceiptId) ?? selected.receipts[0]
    : undefined;
  const listReady = !edit && !!token && !eligible.loading && !eligible.error && !!eligible.data;
  const noCafes = listReady && cafes.length === 0;
  const visits = unlinked.length > 0 && <VisitConfirmation
    visits={unlinked} preferredId={pendingId} collapsed={!noCafes && !pendingId} disabled={saving}
    onConfirmed={(cafeId, receiptId) => {
      setConfirmedVisit({ cafeId, receiptId });
      setChosenCafeId(cafeId);
      setError(null);
      reloadEligible();
      void queryClient.invalidateQueries({ predicate: ({ queryKey }) => queryKey[0] === 'coffee-api' &&
        ['/api/purchases', '/api/owner/dashboard', '/api/reviews/eligibility'].includes(String(queryKey[3])) });
    }}
  />;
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
  const login = () => requestCommunityLogin(navigation, { name: 'ReviewWrite', params: route.params }, setError);
  const submit = async () => {
    if (saving) return;
    if (!token) {
      login();
      return;
    }
    setError(null);
    try {
      const body = makeReviewInput(edit?.cafeId ?? selected?.cafeId ?? '', rating, text, category);
      setSaving(true);
      if (edit) {
        await api.patch<Review>(`/api/reviews/${encodeURIComponent(edit.id)}`, { rating: body.rating, text: body.text, category: body.category });
        await queryClient.invalidateQueries({ queryKey: ['coffee-api'] });
        if (navigation.isFocused?.() !== false) navigation.goBack();
        return;
      }
      if (!selected || !receipt) throw new Error('영수증으로 인증한 매장을 선택해 주세요.');
      // 다른 기기에서 같은 영수증을 썼거나 오늘 이미 리뷰를 썼는지 제출 직전에 다시 확인합니다.
      const latest = await api.get<EligibleCafe[]>('/api/reviews/eligible-cafes');
      const current = latest.find(cafe => cafe.cafeId === selected.cafeId);
      if (!current || current.reviewedToday || !current.receipts.some(item => item.receiptId === receipt.receiptId)) {
        reloadEligible();
        throw new Error(current?.reviewedToday ? DAILY_REVIEW_MESSAGE : '이미 리뷰에 사용한 영수증이에요. 목록을 새로 불러왔어요.');
      }
      const review = await api.post<Review>('/api/reviews', { ...body, receiptId: receipt.receiptId, images: images.map(reviewPhotoInput) });
      await queryClient.invalidateQueries({ queryKey: ['coffee-api'] });
      if (navigation.isFocused?.() !== false)
        navigation.replace('ReviewDetail', { reviewId: review.id });
    } catch (reason) {
      setError(readableError(reason));
    } finally {
      setSaving(false);
    }
  };

  if (!edit && !token) {
    return (
      <Screen title="커피 리뷰 쓰기" navigation={navigation}>
        {preview
          ? <Notice>게시하려면 서비스에 연결해야 해요.</Notice>
          : <Notice>로그인하면 영수증으로 인증한 매장의 리뷰를 쓸 수 있어요.</Notice>}
        {error && <Notice>{error}</Notice>}
        {!preview && <Button label="로그인하고 리뷰 쓰기" onPress={login} />}
      </Screen>
    );
  }
  if (noCafes) {
    return (
      <Screen title="커피 리뷰 쓰기" navigation={navigation}>
        {visits || <Empty message={route.params?.receiptId && !requestedCafeId && Array.isArray(data)
          ? '도장은 적립됐지만 이 서버에서는 아직 방문 매장을 다시 확인할 수 없어요.'
          : '리뷰에 쓸 수 있는 영수증이 없어요. 방문 매장이 확인된 영수증 한 장으로 리뷰 한 건을 쓸 수 있어요.'} />}
        <Button label="내 정보로 가기" onPress={() => navigation.navigate('Calendar')} />
      </Screen>
    );
  }

  return (
    <Screen title={edit ? '리뷰 수정' : '커피 리뷰 쓰기'} navigation={navigation}>
      {edit ? <Card><Text style={s.title}>{edit.cafeName}</Text></Card> : <>
      <Text style={s.title}>영수증으로 인증한 매장을 선택해 주세요</Text>
      <Text style={s.muted}>영수증 한 장으로 리뷰 하나를 쓸 수 있고, 같은 매장은 하루에 한 번만 쓸 수 있어요.</Text>
      {eligible.loading && <Notice>인증한 매장을 불러오고 있어요.</Notice>}
      {eligible.error && <Empty message={eligible.error} onRetry={reloadEligible} />}
      {listReady && requestedCafeId && !chosenCafeId && !requestedCafe && !pendingId && (
        <Notice>이 매장에 사용할 수 있는 영수증이 없어요.</Notice>
      )}
      {cafes.map(cafe => {
        const active = selected?.cafeId === cafe.cafeId;
        return (
          <Pressable
            key={cafe.cafeId}
            accessibilityRole="radio"
            accessibilityLabel={`${cafe.cafeName} 선택`}
            accessibilityState={{ selected: active, checked: active, disabled: cafe.reviewedToday || saving }}
            disabled={cafe.reviewedToday || saving}
            onPress={() => setChosenCafeId(cafe.cafeId)}
            style={[styles.cafeOption, active && styles.selectedCafe]}
          >
            <View style={s.row}>
              <SocialIcon name="groupPin" />
              <Text style={[s.title, s.grow]}>{cafe.cafeName}</Text>
            </View>
            <Text style={s.muted}>{cafe.address}</Text>
            {cafe.reviewedToday
              ? <Text style={s.tiny}>오늘 이미 리뷰를 썼어요</Text>
              : active && receipt && <Text style={styles.receipt}>{visitLabel(receipt.purchasedAt)}</Text>}
          </Pressable>
        );
      })}
      {visits}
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
      {error && <Notice>{error}</Notice>}
      <Button
        label={edit ? '변경사항 저장' : '리뷰 등록'}
        onPress={submit}
        loading={saving}
        disabled={picking || (!edit && (!selected || !receipt))}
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
  selectedCafe: { borderColor: tokens.green, borderBottomWidth: 2 },
  receipt: { color: tokens.green, fontFamily: tokens.fontSemibold, fontSize: 14 },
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
