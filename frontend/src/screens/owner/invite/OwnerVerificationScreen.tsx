import React, { useEffect, useState } from 'react';
import {
  Alert, KeyboardAvoidingView, Pressable, StyleSheet, Text, TextInput, View,
  type StyleProp, type ViewStyle,
} from 'react-native';
import {
  Camera, Check, ChevronRight, CircleAlert, Hourglass, MessageCircle, Search, X,
} from 'lucide-react-native';
import {
  canPreviewOwnerVerification, formatBusinessDate, formatBusinessNumber,
  mockOwnerVerification as mock,
} from '../../../api/mocks/ownerVerification';
import { Button, Screen, tokens } from '../../../app/ui';
import type { RootStackScreenProps } from '../../../navigation/types';
import { useAuthStore } from '../../../store/authStore';
import type { OwnerInviteCafe } from '../../../types/owner';
import { env } from '../../../utils/env';
import { Txt } from '../ownerUi';
import { ownerOnboardingStyles as o } from './ownerOnboardingStyles';

type Props = RootStackScreenProps<'OwnerVerification'>;
type Stage = 'store' | 'business' | 'pending' | 'approved' | 'rejected';

// 신청·심사 시각은 한국 시간으로 'YYYY.MM.DD HH:mm'처럼 보여 줍니다.
const koreaStamp = (date: Date) =>
  new Date(date.getTime() + 9 * 3600_000).toISOString().slice(0, 16).replace(/-/g, '.').replace('T', ' ');

export default function OwnerVerificationScreen({ navigation }: Props) {
  const token = useAuthStore(state => state.accessToken);
  // TODO(백엔드 협의): 사업자 등록 조회와 입점 신청, 심사·문서 보관 API가 필요합니다.
  if (!canPreviewOwnerVerification(env.useMockApi, token)) {
    return (
      <Screen navigation={navigation} title="점주 인증" headerTone="dark" contentStyle={o.content}>
        <Txt size={22} bold>점주 인증 준비 중</Txt>
        <Txt color={tokens.muted}>사업자 정보로 매장을 연결하는 기능을 준비하고 있어요.</Txt>
      </Screen>
    );
  }
  return <VerificationFlow navigation={navigation} />;
}

function VerificationFlow({ navigation }: { navigation: Props['navigation'] }) {
  const [stage, setStage] = useState<Stage>('store');
  const [query, setQuery] = useState(mock.query);
  const [searchFocused, setSearchFocused] = useState(false);
  const [cafe, setCafe] = useState(mock.cafes[0]);
  const [draft, setDraft] = useState(mock.sample);
  const [attachment, setAttachment] = useState<string | null>(null);
  const [attempts, setAttempts] = useState(mock.maxAttempts);
  const [error, setError] = useState<'incomplete' | 'mismatch' | null>(null);
  const [submittedAt, setSubmittedAt] = useState<Date | null>(null);

  useEffect(() => {
    if (stage !== 'pending') return;
    const timer = setTimeout(() => setStage(mock.review(cafe.id)), mock.reviewDelay);
    return () => clearTimeout(timer);
  }, [cafe.id, stage]);

  useEffect(() => navigation.addListener('beforeRemove', event => {
    if (stage !== 'business') return;
    if (event.data.action.type !== 'GO_BACK' && event.data.action.type !== 'POP') return;
    event.preventDefault();
    setStage('store');
  }), [navigation, stage]);

  const reset = () => {
    setDraft(mock.sample);
    setAttachment(null);
    setError(null);
    setAttempts(mock.maxAttempts);
    setSubmittedAt(null);
    setStage('store');
  };
  const change = (field: 'businessNumber' | 'representative' | 'openedOn', value: string) => {
    setDraft(current => ({ ...current, [field]: value }));
    setError(null);
  };
  const submit = () => {
    if (attempts < 1) return;
    const result = mock.submit(draft);
    if (result === 'pending') {
      setSubmittedAt(new Date());
      setError(null);
      setStage('pending');
    } else {
      setError(result);
      if (result === 'mismatch') setAttempts(current => current - 1);
    }
  };
  const inquiry = () => Alert.alert('입점 문의 준비 중', '입점 문의 창구가 열리면 이 화면에서 신청할 수 있어요.');
  const openOwner = () => navigation.replace('Owner');
  const exit = () => navigation.goBack();

  if (stage === 'store') {
    const normalizedQuery = query.toLowerCase().replace(/\s/g, '');
    const cafes = mock.cafes.filter(item =>
      normalizedQuery === mock.query.replace(/\s/g, '').toLowerCase() ||
      (item.name + item.address).replace(/\s/g, '').toLowerCase().includes(normalizedQuery),
    );
    const locked = !cafes.some(item => item.id === cafe.id);
    return (
      // 검색 키보드가 열려도 아래 신청 버튼이 가려지지 않게 화면을 줄입니다.
      <KeyboardAvoidingView style={styles.keyboard} behavior="padding">
        <Screen navigation={navigation} title="지역 검색" headerTone="dark" contentStyle={styles.formContent}
          footer={<View style={styles.footer}>
            <Button disabled={locked} label="이 매장으로 신청하기" onPress={() => setStage('business')}
              style={[o.darkButton, locked && styles.lockedButton]} textStyle={locked && styles.lockedLabel} />
          </View>}
        >
          <Progress step={1} />
          <View style={[styles.search, (searchFocused || !!query) && styles.searchActive]}>
            <Search size={20} color={tokens.ink} />
            <TextInput accessibilityLabel="매장 검색" placeholder="매장 이름 또는 주소" placeholderTextColor={tokens.muted}
              value={query} onChangeText={setQuery} style={styles.searchInput} returnKeyType="search"
              onFocus={() => setSearchFocused(true)} onBlur={() => setSearchFocused(false)}
              cursorColor={tokens.ink}
            />
            {!!query && (
              <Pressable accessibilityRole="button" accessibilityLabel="검색어 지우기" hitSlop={8}
                onPress={() => setQuery('')} style={styles.clear}>
                <X size={16} color={tokens.textSecondary} />
              </Pressable>
            )}
          </View>
          <Text style={[styles.caption, styles.resultCount]}>검색 결과 {cafes.length}곳</Text>
          <View style={styles.storeList}>
            {cafes.map(item => {
              const selected = item.id === cafe.id;
              return (
                <Pressable key={item.id} accessibilityRole="radio" accessibilityState={{ selected }}
                  onPress={() => setCafe(item)} style={[styles.storeChoice, selected && styles.selectedStore]}>
                  <StoreMark cafe={item} size="list" />
                  <View style={styles.grow}>
                    <Text style={styles.choiceName}>{item.name}</Text>
                    <Text style={styles.caption}>{item.address} · {item.distance}</Text>
                  </View>
                  <View style={[styles.radio, selected && styles.selectedRadio]} />
                </Pressable>
              );
            })}
          </View>
          <Pressable accessibilityRole="button" onPress={inquiry} style={styles.centerLink}>
            <Text style={styles.inquiryLink}>찾는 매장이 없나요? 입점 문의하기</Text>
          </Pressable>
        </Screen>
      </KeyboardAvoidingView>
    );
  }

  if (stage === 'business') {
    const locked = !draft.consent || attempts < 1;
    return (
      // 사업자 정보 칸에 키보드가 올라와도 아래 신청 버튼이 가려지지 않게 화면을 줄입니다.
      <KeyboardAvoidingView style={styles.keyboard} behavior="padding">
        <Screen navigation={navigation} title="사업자 정보 등록" headerTone="dark" contentStyle={styles.formContent}
          footer={<View style={styles.footer}>
            <Button label={error === 'mismatch' ? '다시 확인하기' : '인증 신청하기'}
              disabled={locked} onPress={submit}
              style={[o.darkButton, locked && styles.lockedButton]} textStyle={locked && styles.lockedLabel}
            />
          </View>}
        >
          <Progress step={2} />
          <Pressable accessibilityRole="button" accessibilityLabel="신청 매장 변경"
            onPress={() => setStage('store')} style={styles.chosenStore}>
            <StoreMark cafe={cafe} size="small" />
            <Text numberOfLines={1} style={[styles.chosenName, styles.grow]}>{cafe.name}</Text>
            <Text style={styles.changeLabel}>변경</Text>
          </Pressable>
          {error === 'mismatch' && (
            <View style={styles.errorBanner} accessibilityRole="alert">
              <CircleAlert size={18} color={tokens.errorInk} style={styles.bannerIcon} />
              <Text style={styles.errorText}>
                <Text style={styles.errorStrong}>국세청 정보와 맞지 않아요.</Text> 사업자등록증에 적힌 그대로 다시 넣어 주세요. 휴업·폐업 상태면 신청할 수 없어요.
              </Text>
            </View>
          )}
          <VerificationField label="사업자등록번호" value={draft.businessNumber} numeric style={styles.firstField}
            onChange={value => change('businessNumber', formatBusinessNumber(value))} />
          <View style={styles.fieldRow}>
            <VerificationField label="대표자명" value={draft.representative} style={styles.rowField}
              onChange={value => change('representative', value)} />
            <VerificationField label="개업일자" value={draft.openedOn} numeric error={error === 'mismatch'} style={styles.rowField}
              onChange={value => change('openedOn', formatBusinessDate(value))} />
          </View>
          {error === 'mismatch' && (
            <Text style={styles.fieldError}>
              {attempts > 0 ? `개업일자를 다시 확인해 주세요 · 남은 시도 ${attempts}회` : '시도 횟수를 모두 사용했어요'}
            </Text>
          )}
          {error === 'incomplete' && <Text style={styles.incomplete}>사업자 정보를 올바른 형식으로 입력해 주세요.</Text>}
          <Pressable accessibilityRole="button" accessibilityLabel={attachment ? '시연용 첨부 지우기' : '시연용 사업자등록증 첨부'}
            onPress={() => setAttachment(attachment ? null : mock.attachment)} style={styles.upload}>
            <Camera size={20} color={tokens.ink} />
            <View style={styles.uploadText}>
              <Text style={styles.uploadTitle}>사업자등록증 사진 올리기</Text>
              <Text style={styles.caption}>{attachment ?? '매장 주소 확인용 · 심사가 끝나면 바로 지워요'}</Text>
            </View>
            <View style={styles.uploadButton}>
              <Text style={styles.uploadLabel}>{attachment ? '지우기' : '올리기'}</Text>
            </View>
          </Pressable>
          <View style={styles.consentRow}>
            <Pressable accessibilityRole="checkbox" accessibilityState={{ checked: draft.consent }}
              accessibilityLabel="필수 개인정보 수집·이용 동의"
              onPress={() => setDraft(current => ({ ...current, consent: !current.consent }))} style={styles.consent}>
              <View style={[styles.checkbox, draft.consent && styles.checkedBox]}>
                {draft.consent && <Check size={16} color={tokens.white} />}
              </View>
              <Text style={styles.consentLabel}>[필수] 개인정보 수집·이용 동의</Text>
            </Pressable>
            <Pressable accessibilityRole="button" accessibilityLabel="개인정보 수집 이용 내용"
              onPress={() => Alert.alert('개인정보 수집·이용 동의', '시연에서는 입력한 정보를 화면에서만 사용해요. 앱을 벗어나면 신청 내용이 저장되지 않아요.')} hitSlop={8}>
              <ChevronRight size={18} color={tokens.ink} />
            </Pressable>
          </View>
        </Screen>
      </KeyboardAvoidingView>
    );
  }

  const reviewDate = submittedAt ? koreaStamp(submittedAt).slice(0, 10) : '';
  const reviewTime = submittedAt ? koreaStamp(submittedAt) : '';
  const pending = stage === 'pending';
  const approved = stage === 'approved';
  const rejected = stage === 'rejected';
  const Icon = pending ? Hourglass : approved ? Check : X;
  const statusColor = pending ? tokens.amberInk : approved ? tokens.white : tokens.sale;
  const statusBackground = pending ? tokens.dealSoft : approved ? tokens.green : tokens.errorBg;
  return (
    // 14-0-8 · 14-0-9는 머리 없이 검은 상태 표시줄만, 14-0-10은 뒤로 가기만 있는 검은 머리를 둡니다.
    <Screen navigation={navigation} title="" header={rejected} headerTone="dark"
      contentStyle={[styles.statusContent, !rejected && styles.bareStatusContent]}
      footer={<View style={[styles.footer, !pending && styles.linkFooter]}>
        {pending && <Button label="손님으로 둘러보기" variant="outline" onPress={exit} style={styles.outlineButton} textStyle={styles.outlineLabel} />}
        {approved && <>
          <Pressable accessibilityRole="button" accessibilityLabel="메뉴판 등록하러 가기"
            onPress={() => navigation.replace('OwnerMenuOnboarding', { cafe })}
            style={({ pressed }) => [styles.primary, pressed && o.pressed]}>
            <Camera size={20} color={tokens.white} />
            <Text style={styles.primaryLabel}>메뉴판 등록하러 가기</Text>
          </Pressable>
          <Pressable accessibilityRole="button" accessibilityLabel="점주 센터로 가기" onPress={openOwner}
            style={({ pressed }) => [styles.textLink, pressed && o.pressed]}>
            <Text style={styles.textLinkLabel}>점주 센터로 가기</Text>
          </Pressable>
        </>}
        {rejected && <>
          <Button label="매장 다시 골라 신청하기" onPress={reset} style={o.darkButton} />
          <Pressable accessibilityRole="button" accessibilityLabel="입점 문의하기" onPress={inquiry}
            style={({ pressed }) => [styles.textLink, pressed && o.pressed]}>
            <MessageCircle size={18} color={tokens.textSecondary} />
            <Text style={styles.textLinkLabel}>입점 문의하기</Text>
          </Pressable>
        </>}
      </View>}
    >
      <View style={[styles.statusIcon, { backgroundColor: statusBackground }]}>
        <Icon size={28} color={statusColor} />
      </View>
      <Text style={styles.statusTitle}>{pending ? '신청이 접수됐어요' : approved ? '점주 인증이 끝났어요' : '인증이 반려됐어요'}</Text>
      {pending && <>
        <View style={[styles.statusCard, styles.summaryCard]}>
          <StoreMark cafe={cafe} size="large" />
          <View style={styles.grow}>
            <Text style={styles.cardName}>{cafe.name}</Text>
            <Text style={styles.caption}>사업자 {draft.businessNumber} · {draft.representative}</Text>
          </View>
          <Pill label="심사 중" tone="amber" />
        </View>
        <View style={styles.steps}>
          <ReviewStep label="신청 접수" detail={reviewTime} status="done" />
          <ReviewStep label="국세청 사업자 확인" detail="자동 확인 완료 · 계속사업자" status="done" />
          <ReviewStep label="커피 주유소 팀 확인" detail="보통 1~2 영업일 걸려요" status="active" />
          <ReviewStep label="점주 센터 연결" detail="승인되면 알림으로 알려 드려요" status="next" />
        </View>
      </>}
      {approved && (
        <View style={[styles.statusCard, styles.approvedCard]}>
          <View style={styles.cardHead}>
            <StoreMark cafe={cafe} size="medium" />
            <View style={styles.grow}>
              <Text style={styles.cardName}>{cafe.name}</Text>
              <Text style={styles.caption}>{cafe.address}</Text>
            </View>
          </View>
          <View style={styles.divider} />
          <View style={styles.details}>
            <StatusDetail label="연결된 계정" value="카카오 · 사장님" />
            <StatusDetail label="인증일" value={reviewDate} numeric />
          </View>
        </View>
      )}
      {rejected && <>
        <View style={[styles.statusCard, styles.rejectedCard]}>
          <Pill label="반려 사유" tone="red" style={styles.reasonPill} />
          <Text style={styles.reasonTitle}>사업자등록증의 사업장 주소가 고른 매장 주소와 달라요</Text>
          <Text style={styles.reasonBody}>다른 지점의 사장님이라면 매장을 다시 골라 주세요. 프랜차이즈 점장님은 대표자 명의 계정으로 신청해야 해요.</Text>
        </View>
        <View style={[styles.statusCard, styles.rejectedDetails]}>
          <StatusDetail label="신청 매장" value={cafe.name} />
          <StatusDetail label="반려일" value={reviewDate} numeric />
        </View>
      </>}
    </Screen>
  );
}

function Progress({ step }: { step: 1 | 2 }) {
  return (
    <View style={styles.progress} accessibilityLabel={`2단계 중 ${step}단계`}>
      <View style={[styles.progressBar, styles.progressOn]} />
      <View style={[styles.progressBar, step === 2 && styles.progressOn]} />
      <Text style={styles.progressLabel}>{step}/2</Text>
    </View>
  );
}

// 매장 로고: 사업자 정보 줄 32 · 검색 결과 40 · 승인 카드 44 · 심사 카드 48
const markSizes = {
  small: { box: 32, radius: 10, font: 13 },
  list: { box: 40, radius: 12, font: 16 },
  medium: { box: 44, radius: 13, font: 18 },
  large: { box: 48, radius: 14, font: 19 },
} as const;

function StoreMark({ cafe, size }: { cafe: OwnerInviteCafe; size: keyof typeof markSizes }) {
  const { box, radius, font } = markSizes[size];
  return (
    <View style={[styles.storeMark, { width: box, height: box, borderRadius: radius }]}>
      <Text style={[styles.storeInitial, { fontSize: font }]}>{cafe.name.charAt(0)}</Text>
    </View>
  );
}

function VerificationField({ label, value, onChange, numeric, error, style }: {
  label: string; value: string; onChange: (value: string) => void; numeric?: boolean; error?: boolean;
  style?: StyleProp<ViewStyle>;
}) {
  return (
    <View style={[styles.field, style]}>
      <Text style={styles.fieldLabel}>{label}</Text>
      <TextInput accessibilityLabel={label} value={value} onChangeText={onChange}
        keyboardType={numeric ? 'number-pad' : 'default'} autoCorrect={false} cursorColor={tokens.ink}
        style={[styles.fieldInput, numeric ? styles.numberInput : styles.textInput, error && styles.fieldInvalid]} />
    </View>
  );
}

function Pill({ label, tone = 'green', style }: {
  label: string; tone?: 'green' | 'amber' | 'red'; style?: StyleProp<ViewStyle>;
}) {
  const backgroundColor = tone === 'green' ? tokens.greenLight : tone === 'amber' ? tokens.dealSoft : tokens.errorBg;
  const color = tone === 'green' ? tokens.green : tone === 'amber' ? tokens.amberInk : tokens.sale;
  return (
    <View style={[styles.pill, { backgroundColor }, style]}>
      <Text style={[styles.pillLabel, { color }]}>{label}</Text>
    </View>
  );
}

function ReviewStep({ label, detail, status }: { label: string; detail: string; status: 'done' | 'active' | 'next' }) {
  return (
    <View style={styles.step}>
      {status !== 'next' && <View style={[styles.stepRail, status === 'done' && styles.doneRail]} />}
      <View style={[styles.stepCircle, status === 'done' && styles.doneCircle, status === 'active' && styles.activeCircle]}>
        {status === 'done' && <Check size={16} color={tokens.white} />}
      </View>
      <View style={styles.grow}>
        <View style={styles.stepHead}>
          <Text style={[
            styles.stepLabel,
            status === 'done' && styles.stepLabelDone,
            status === 'active' && styles.stepLabelActive,
            status === 'next' && styles.stepLabelNext,
          ]}>
            {label}
          </Text>
          {status === 'active' && <Pill label="진행 중" tone="amber" />}
        </View>
        <Text style={styles.caption}>{detail}</Text>
      </View>
    </View>
  );
}

function StatusDetail({ label, value, numeric }: { label: string; value: string; numeric?: boolean }) {
  return (
    <View style={styles.detail}>
      <Text style={styles.detailLabel}>{label}</Text>
      <Text numberOfLines={1} style={[styles.detailValue, numeric && styles.detailNumber]}>{value}</Text>
    </View>
  );
}

const text = { fontFamily: tokens.font, letterSpacing: -0.18 };
// 14-0-5 ~ 14-0-10 치수: 흰 카드 모서리 20(테두리 없음), 입력 칸 56 높이·모서리 16·테두리 1.5,
// 상태 아이콘은 지름 60 원, 큰 제목 P800 28.
const styles = StyleSheet.create({
  keyboard: { flex: 1, backgroundColor: tokens.ink },
  grow: { flex: 1 },
  caption: { ...text, fontSize: 13, lineHeight: 19, color: tokens.muted },
  formContent: { paddingTop: 0, gap: 0 },
  footer: { paddingHorizontal: 20, paddingTop: 12, paddingBottom: 16, gap: 8, backgroundColor: tokens.sand },
  linkFooter: { gap: 9, paddingBottom: 4 },
  lockedButton: { backgroundColor: tokens.line, opacity: 1 },
  lockedLabel: { color: tokens.textFaint },
  progress: { height: 24, flexDirection: 'row', alignItems: 'center', gap: 6 },
  progressBar: { height: 4, flex: 1, borderRadius: 2, backgroundColor: tokens.line },
  progressOn: { backgroundColor: tokens.ink },
  progressLabel: { fontFamily: tokens.fontNumbers, fontSize: 16, lineHeight: 16, color: tokens.muted, marginLeft: 4 },
  // 14-0-5 매장 선택
  search: {
    marginTop: 12, minHeight: 56, flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 14.5,
    borderRadius: 16, borderWidth: 1.5, borderColor: tokens.line, backgroundColor: tokens.white,
  },
  searchActive: { borderWidth: 2, borderColor: tokens.ink, paddingHorizontal: 14 },
  searchInput: { ...text, flex: 1, fontFamily: tokens.fontMedium, color: tokens.ink, fontSize: 16, paddingVertical: 0, minHeight: 44 },
  clear: { width: 24, height: 24, alignItems: 'center', justifyContent: 'center', backgroundColor: tokens.surfaceTint, borderRadius: 12 },
  resultCount: { marginTop: 15 },
  storeList: { marginTop: 9, gap: 8 },
  storeChoice: {
    minHeight: 69, flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 14,
    borderRadius: 20, borderWidth: 2, borderColor: 'transparent', backgroundColor: tokens.white,
  },
  selectedStore: { borderColor: tokens.ink },
  choiceName: { ...text, fontFamily: tokens.fontExtrabold, fontSize: 15, lineHeight: 22, color: tokens.ink },
  radio: { width: 24, height: 24, borderRadius: 12, borderWidth: 1.8, borderColor: tokens.textFaint },
  selectedRadio: { borderWidth: 7, borderColor: tokens.green, backgroundColor: tokens.white },
  centerLink: { alignSelf: 'center', marginTop: 12, paddingVertical: 4, paddingHorizontal: 8 },
  inquiryLink: { ...text, fontWeight: '700', fontSize: 14, lineHeight: 20, color: tokens.textSecondary, textDecorationLine: 'underline' },
  // 14-0-6 · 14-0-7 사업자 정보
  chosenStore: {
    marginTop: 12, minHeight: 56, flexDirection: 'row', alignItems: 'center', gap: 10,
    backgroundColor: tokens.white, borderRadius: 20, paddingHorizontal: 14,
  },
  chosenName: { ...text, fontFamily: tokens.fontExtrabold, fontSize: 15, lineHeight: 22, color: tokens.ink },
  changeLabel: { ...text, fontWeight: '700', fontSize: 14, lineHeight: 20, color: tokens.muted },
  errorBanner: {
    marginTop: 12, flexDirection: 'row', alignItems: 'flex-start', gap: 10,
    paddingLeft: 16, paddingRight: 14, paddingVertical: 14, borderRadius: 16, backgroundColor: tokens.errorBg,
  },
  bannerIcon: { marginTop: 1.5 },
  errorText: { ...text, flex: 1, color: tokens.errorInk, lineHeight: 21, fontSize: 14 },
  errorStrong: { fontWeight: '700' },
  field: { gap: 8 },
  firstField: { marginTop: 16 },
  fieldRow: { marginTop: 14, flexDirection: 'row', alignItems: 'flex-start', gap: 10 },
  rowField: { flex: 1 },
  fieldLabel: { ...text, fontWeight: '700', fontSize: 14, lineHeight: 20, color: tokens.textSecondary },
  fieldInput: {
    height: 56, borderRadius: 16, borderWidth: 1.5, borderColor: tokens.line, backgroundColor: tokens.white,
    paddingHorizontal: 14.5, paddingVertical: 0, color: tokens.ink,
  },
  numberInput: { fontFamily: tokens.fontNumbers, fontSize: 20 },
  textInput: { ...text, fontFamily: tokens.fontMedium, fontSize: 16 },
  fieldInvalid: { borderColor: tokens.sale, borderWidth: 2, paddingHorizontal: 14, backgroundColor: tokens.errorTint },
  fieldError: { ...text, marginTop: 5, fontFamily: tokens.fontSemibold, fontSize: 13, lineHeight: 19, color: tokens.sale, textAlign: 'right' },
  incomplete: { ...text, marginTop: 8, fontSize: 13, lineHeight: 19, color: tokens.sale },
  upload: {
    marginTop: 16, minHeight: 87, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, paddingVertical: 13,
    borderWidth: 1.5, borderColor: tokens.line, borderRadius: 20,
  },
  uploadText: { flex: 1, marginLeft: 12 },
  uploadTitle: { ...text, fontWeight: '700', fontSize: 15, lineHeight: 22, color: tokens.ink },
  uploadButton: { marginLeft: 10, minHeight: 32, paddingHorizontal: 11, borderRadius: 10, justifyContent: 'center', backgroundColor: tokens.greenLight },
  uploadLabel: { fontFamily: tokens.font, fontWeight: '700', fontSize: 13, lineHeight: 19, letterSpacing: -0.26, color: tokens.green },
  consentRow: { marginTop: 16, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  consent: { flexDirection: 'row', flex: 1, alignItems: 'center', gap: 10 },
  consentLabel: { ...text, fontFamily: tokens.fontSemibold, fontSize: 15, lineHeight: 22, color: tokens.ink, flexShrink: 1 },
  checkbox: {
    width: 24, height: 24, borderRadius: 8, borderWidth: 1.8, borderColor: tokens.textFaint,
    backgroundColor: tokens.white, alignItems: 'center', justifyContent: 'center',
  },
  checkedBox: { backgroundColor: tokens.green, borderColor: tokens.green, borderWidth: 0 },
  // 14-0-8 · 14-0-9 · 14-0-10 결과
  statusContent: { paddingTop: 24, gap: 0 },
  bareStatusContent: { paddingTop: 32 },
  statusIcon: { width: 60, height: 60, borderRadius: 30, alignItems: 'center', justifyContent: 'center' },
  statusTitle: { fontFamily: tokens.fontExtrabold, fontSize: 28, lineHeight: 36, letterSpacing: -0.84, color: tokens.ink, marginTop: 15 },
  statusCard: { marginTop: 21, borderRadius: 20, backgroundColor: tokens.white },
  summaryCard: { minHeight: 80, flexDirection: 'row', alignItems: 'center', gap: 12, padding: 16 },
  cardName: { ...text, fontFamily: tokens.fontExtrabold, fontSize: 16, lineHeight: 23, color: tokens.ink },
  storeMark: { alignItems: 'center', justifyContent: 'center', backgroundColor: tokens.inkSoft },
  storeInitial: { fontFamily: tokens.fontExtrabold, letterSpacing: -0.18, color: tokens.white },
  pill: { paddingHorizontal: 7, paddingVertical: 2.5, borderRadius: 6 },
  pillLabel: { fontFamily: tokens.font, fontWeight: '700', fontSize: 12, lineHeight: 17, letterSpacing: -0.12 },
  steps: { marginTop: 24 },
  step: { flexDirection: 'row', alignItems: 'flex-start', gap: 10, paddingBottom: 20 },
  stepRail: { position: 'absolute', width: 2, height: 39, top: 24, left: 11, backgroundColor: tokens.line },
  doneRail: { backgroundColor: tokens.green },
  stepCircle: {
    width: 24, height: 24, borderRadius: 12, borderWidth: 2, borderColor: tokens.line,
    backgroundColor: tokens.white, alignItems: 'center', justifyContent: 'center',
  },
  doneCircle: { backgroundColor: tokens.green, borderColor: tokens.green, borderWidth: 0 },
  // 지금 단계는 두꺼운 노란 테두리 안에 흰 점이 보이게 둡니다.
  activeCircle: { borderWidth: 7, borderColor: tokens.deal },
  stepHead: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  stepLabel: { ...text, fontSize: 15, lineHeight: 22, color: tokens.ink },
  stepLabelDone: { fontWeight: '700' },
  stepLabelActive: { fontFamily: tokens.fontExtrabold },
  stepLabelNext: { fontFamily: tokens.fontSemibold, color: tokens.muted },
  approvedCard: { paddingTop: 16, paddingHorizontal: 18, paddingBottom: 24 },
  cardHead: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  divider: { marginTop: 14, height: 1, backgroundColor: tokens.surfaceTint },
  details: { marginTop: 12, gap: 14 },
  detail: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
  detailLabel: { ...text, fontSize: 15, lineHeight: 22, color: tokens.muted },
  detailValue: { ...text, flex: 1, fontFamily: tokens.fontSemibold, fontSize: 15, lineHeight: 22, color: tokens.ink, textAlign: 'right' },
  detailNumber: { fontFamily: tokens.fontNumbersSemibold, fontSize: 17, letterSpacing: 0 },
  rejectedCard: { borderWidth: 2, borderColor: tokens.errorBg, paddingLeft: 16, paddingRight: 14, paddingTop: 15, paddingBottom: 15 },
  reasonPill: { alignSelf: 'flex-start' },
  reasonTitle: { ...text, marginTop: 10, fontFamily: tokens.fontExtrabold, fontSize: 17, lineHeight: 25, color: tokens.ink },
  reasonBody: { ...text, marginTop: 7.5, fontSize: 14, lineHeight: 22, color: tokens.textSecondary },
  rejectedDetails: { marginTop: 10, paddingHorizontal: 18, paddingTop: 18, paddingBottom: 20, gap: 14 },
  outlineButton: { minHeight: 56, borderRadius: 16, borderWidth: 1.5, borderColor: tokens.line, backgroundColor: tokens.white },
  outlineLabel: { color: tokens.ink },
  primary: {
    minHeight: 56, borderRadius: 16, backgroundColor: tokens.ink,
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8,
  },
  primaryLabel: { fontFamily: tokens.font, fontWeight: '700', fontSize: 17, letterSpacing: -0.34, color: tokens.white },
  textLink: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, paddingVertical: 8 },
  textLinkLabel: { fontFamily: tokens.font, fontWeight: '700', fontSize: 16, lineHeight: 23, letterSpacing: -0.32, color: tokens.textSecondary },
});
