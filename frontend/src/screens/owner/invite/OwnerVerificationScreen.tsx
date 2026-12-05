import React, { useEffect, useState } from 'react';
import {
  Alert, Pressable, StyleSheet, Text, TextInput, View,
} from 'react-native';
import {
  Camera, Check, ChevronRight, CircleAlert, Hourglass, Search, X,
} from 'lucide-react-native';
import {
  canPreviewOwnerVerification, formatBusinessDate, formatBusinessNumber,
  mockOwnerVerification as mock,
} from '../../../api/mocks/ownerVerification';
import { Button, Card, Screen, tokens } from '../../../app/ui';
import type { RootStackScreenProps } from '../../../navigation/types';
import { useAuthStore } from '../../../store/authStore';
import type { OwnerInviteCafe } from '../../../types/owner';
import { env } from '../../../utils/env';
import { Row, Txt, s } from '../ownerUi';
import { ownerOnboardingStyles as o } from './ownerOnboardingStyles';

type Props = RootStackScreenProps<'OwnerVerification'>;
type Stage = 'store' | 'business' | 'pending' | 'approved' | 'rejected';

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
    return (
      <Screen navigation={navigation} title="지역 검색" headerTone="dark" contentStyle={styles.startContent}
        footer={<View style={styles.footer}>
          <Button disabled={!cafes.some(item => item.id === cafe.id)} label="이 매장으로 신청하기" onPress={() => setStage('business')} style={o.darkButton} />
        </View>}
      >
        <Progress step={1} />
        <Row style={styles.search}>
          <Search size={20} color={tokens.ink} />
          <TextInput accessibilityLabel="매장 검색" placeholder="매장 이름 또는 주소" placeholderTextColor={tokens.muted}
            value={query} onChangeText={setQuery} style={[styles.input, s.grow]} returnKeyType="search"
          />
          {!!query && (
            <Pressable accessibilityRole="button" accessibilityLabel="검색어 지우기" onPress={() => setQuery('')} style={styles.clear}>
              <X size={16} color={tokens.textSecondary} />
            </Pressable>
          )}
        </Row>
        <Txt size={13} color={tokens.muted}>검색 결과 {cafes.length}곳</Txt>
        <View style={styles.storeList}>
          {cafes.map(item => {
            const selected = item.id === cafe.id;
            return (
              <Pressable key={item.id} accessibilityRole="radio" accessibilityState={{ selected }}
                onPress={() => setCafe(item)} style={[styles.storeChoice, selected && styles.selectedStore]}>
                <StoreMark cafe={item} />
                <View style={s.grow}>
                  <Txt size={15} bold>{item.name}</Txt>
                  <Txt size={13} color={tokens.muted}>{item.address} · {item.distance}</Txt>
                </View>
                <View style={[styles.radio, selected && styles.selectedRadio]}>
                  {selected && <Check size={16} color={tokens.white} />}
                </View>
              </Pressable>
            );
          })}
        </View>
        <Pressable accessibilityRole="button" onPress={inquiry} style={styles.centerLink}>
          <Txt size={14} bold color={tokens.textSecondary} style={styles.underline}>찾는 매장이 없나요? 입점 문의하기</Txt>
        </Pressable>
      </Screen>
    );
  }

  if (stage === 'business') {
    return (
      <Screen navigation={navigation} title="사업자 정보 등록" headerTone="dark" contentStyle={styles.startContent}
        footer={<View style={styles.footer}>
          <Button label={error === 'mismatch' ? '다시 확인하기' : '인증 신청하기'}
            disabled={!draft.consent || attempts < 1} onPress={submit} style={o.darkButton}
          />
        </View>}
      >
        <Progress step={2} />
        <Pressable accessibilityRole="button" accessibilityLabel="신청 매장 변경"
          onPress={() => setStage('store')} style={styles.chosenStore}>
          <StoreMark cafe={cafe} small />
          <Txt size={15} bold style={s.grow}>{cafe.name}</Txt>
          <Txt size={14} bold color={tokens.muted}>변경</Txt>
        </Pressable>
        {error === 'mismatch' && (
          <View style={styles.errorBanner} accessibilityRole="alert">
            <CircleAlert size={18} color={tokens.errorInk} />
            <Text style={styles.errorText}>
              <Text style={o.bold}>국세청 정보와 맞지 않아요.</Text> 사업자등록증에 적힌 그대로 다시 넣어 주세요. 휴업·폐업 상태면 신청할 수 없어요.
            </Text>
          </View>
        )}
        <VerificationField label="사업자등록번호" value={draft.businessNumber} numeric
          onChange={value => change('businessNumber', formatBusinessNumber(value))} />
        <Row style={styles.fields}>
          <VerificationField label="대표자명" value={draft.representative}
            onChange={value => change('representative', value)} />
          <VerificationField label="개업일자" value={draft.openedOn} numeric error={error === 'mismatch'}
            onChange={value => change('openedOn', formatBusinessDate(value))} />
        </Row>
        {error === 'mismatch' && (
          <Txt size={13} bold color={tokens.sale} style={styles.fieldError}>
            {attempts > 0 ? `개업일자를 다시 확인해 주세요 · 남은 시도 ${attempts}회` : '시도 횟수를 모두 사용했어요'}
          </Txt>
        )}
        {error === 'incomplete' && <Txt size={13} color={tokens.sale}>사업자 정보를 올바른 형식으로 입력해 주세요.</Txt>}
        <Pressable accessibilityRole="button" accessibilityLabel={attachment ? '시연용 첨부 지우기' : '시연용 사업자등록증 첨부'}
          onPress={() => setAttachment(attachment ? null : mock.attachment)} style={styles.upload}>
          <Camera size={20} color={tokens.ink} />
          <View style={s.grow}>
            <Txt size={15} bold>사업자등록증 사진 올리기</Txt>
            <Txt size={13} color={tokens.muted}>{attachment ?? '매장 주소 확인용 · 심사가 끝나면 바로 지워요'}</Txt>
          </View>
          <Pill label={attachment ? '지우기' : '올리기'} />
        </Pressable>
        <Row style={styles.consentRow}>
          <Pressable accessibilityRole="checkbox" accessibilityState={{ checked: draft.consent }}
            accessibilityLabel="필수 개인정보 수집·이용 동의"
            onPress={() => setDraft(current => ({ ...current, consent: !current.consent }))} style={styles.consent}>
            <View style={[styles.checkbox, draft.consent && styles.checkedBox]}>
              {draft.consent && <Check size={16} color={tokens.white} />}
            </View>
            <Txt size={15}>[필수] 개인정보 수집·이용 동의</Txt>
          </Pressable>
          <Pressable accessibilityRole="button" accessibilityLabel="개인정보 수집 이용 내용"
            onPress={() => Alert.alert('개인정보 수집·이용 동의', '시연에서는 입력한 정보를 화면에서만 사용해요. 앱을 벗어나면 신청 내용이 저장되지 않아요.')} hitSlop={8}>
            <ChevronRight size={18} color={tokens.ink} />
          </Pressable>
        </Row>
      </Screen>
    );
  }

  const reviewDate = submittedAt?.toLocaleDateString('ko-KR', { timeZone: 'Asia/Seoul' }) ?? '';
  const reviewTime = submittedAt?.toLocaleString('ko-KR', { timeZone: 'Asia/Seoul' }) ?? '';
  const pending = stage === 'pending';
  const approved = stage === 'approved';
  const Icon = pending ? Hourglass : approved ? Check : X;
  const statusColor = pending ? tokens.amberInk : approved ? tokens.white : tokens.sale;
  const statusBackground = pending ? tokens.dealSoft : approved ? tokens.green : tokens.errorBg;
  return (
    <Screen navigation={navigation} title="" headerTone="dark" contentStyle={styles.statusContent}
      footer={<View style={styles.footer}>
        {pending && <Button label="손님으로 둘러보기" variant="outline" onPress={exit} style={o.whiteButton} textStyle={o.darkLabel} />}
        {approved && <>
          <Button label="메뉴판 등록하러 가기" onPress={() => navigation.replace('OwnerMenuOnboarding', { cafe })} style={o.darkButton} />
          <Button label="점주 센터로 가기" variant="quiet" onPress={openOwner} textStyle={o.darkLabel} />
        </>}
        {stage === 'rejected' && <>
          <Button label="매장 다시 골라 신청하기" onPress={reset} style={o.darkButton} />
          <Button label="입점 문의하기" variant="quiet" onPress={inquiry} textStyle={o.darkLabel} />
        </>}
      </View>}
    >
      <View style={[styles.statusIcon, { backgroundColor: statusBackground }]}>
        <Icon size={28} color={statusColor} />
      </View>
      <Txt size={28} bold>{pending ? '신청이 접수됐어요' : approved ? '점주 인증이 끝났어요' : '인증이 반려됐어요'}</Txt>
      {pending && <>
        <Card style={styles.statusCard}>
          <Row>
            <StoreMark cafe={cafe} />
            <View style={s.grow}>
              <Txt size={16} bold>{cafe.name}</Txt>
              <Txt size={13} color={tokens.muted}>사업자 {draft.businessNumber} · {draft.representative}</Txt>
            </View>
            <Pill label="심사 중" tone="amber" />
          </Row>
        </Card>
        <View style={styles.steps}>
          <ReviewStep label="신청 접수" detail={reviewTime} status="done" />
          <ReviewStep label="국세청 사업자 확인" detail="자동 확인 완료 · 계속사업자" status="done" />
          <ReviewStep label="커피 주유소 팀 확인" detail="보통 1~2 영업일 걸려요" status="active" />
          <ReviewStep label="점주 센터 연결" detail="승인되면 알림으로 알려 드려요" status="next" />
        </View>
      </>}
      {approved && (
        <Card style={styles.statusCard}>
          <Row>
            <StoreMark cafe={cafe} />
            <View style={s.grow}>
              <Txt size={16} bold>{cafe.name}</Txt>
              <Txt size={13} color={tokens.muted}>{cafe.address}</Txt>
            </View>
          </Row>
          <View style={o.divider} />
          <StatusDetail label="연결된 계정" value="카카오 · 사장님" />
          <StatusDetail label="인증일" value={reviewDate} />
        </Card>
      )}
      {stage === 'rejected' && <>
        <Card style={[styles.statusCard, styles.rejectedCard]}>
          <Pill label="반려 사유" tone="red" />
          <Txt size={17} bold>사업자등록증의 사업장 주소가 고른 매장 주소와 달라요</Txt>
          <Txt color={tokens.textSecondary}>다른 지점의 사장님이라면 매장을 다시 골라 주세요. 프랜차이즈 점장님은 대표자 명의 계정으로 신청해야 해요.</Txt>
        </Card>
        <Card style={styles.statusCard}>
          <StatusDetail label="신청 매장" value={cafe.name} />
          <StatusDetail label="반려일" value={reviewDate} />
        </Card>
      </>}
    </Screen>
  );
}

function Progress({ step }: { step: 1 | 2 }) {
  return (
    <View style={[s.row, styles.progress]} accessibilityLabel={`2단계 중 ${step}단계`}>
      <View style={[styles.progressBar, styles.progressOn]} />
      <View style={[styles.progressBar, step === 2 && styles.progressOn]} />
      <Txt size={16} bold color={tokens.muted}>{step}/2</Txt>
    </View>
  );
}

function StoreMark({ cafe, small = false }: { cafe: OwnerInviteCafe; small?: boolean }) {
  return (
    <View style={[styles.storeMark, small && styles.smallMark]}>
      <Txt size={small ? 13 : 16} bold color={tokens.white}>{cafe.name.charAt(0)}</Txt>
    </View>
  );
}

function VerificationField({ label, value, onChange, numeric, error }: {
  label: string; value: string; onChange: (value: string) => void; numeric?: boolean; error?: boolean;
}) {
  return (
    <View style={styles.field}>
      <Txt size={14} bold color={tokens.textSecondary}>{label}</Txt>
      <TextInput accessibilityLabel={label} value={value} onChangeText={onChange}
        keyboardType={numeric ? 'number-pad' : 'default'} autoCorrect={false}
        style={[styles.input, styles.fieldInput, numeric && styles.numberInput, error && styles.fieldInvalid]} />
    </View>
  );
}

function Pill({ label, tone = 'green' }: { label: string; tone?: 'green' | 'amber' | 'red' }) {
  const backgroundColor = tone === 'green' ? tokens.greenLight : tone === 'amber' ? tokens.dealSoft : tokens.errorBg;
  const color = tone === 'green' ? tokens.green : tone === 'amber' ? tokens.amberInk : tokens.sale;
  return (
    <View style={[styles.pill, { backgroundColor }]}>
      <Txt size={12} bold color={color}>{label}</Txt>
    </View>
  );
}

function ReviewStep({ label, detail, status }: { label: string; detail: string; status: 'done' | 'active' | 'next' }) {
  return (
    <Row style={styles.step}>
      {status !== 'next' && <View style={[styles.stepRail, status === 'done' && styles.doneRail]} />}
      <View style={[styles.stepCircle, status === 'done' && styles.checkedBox, status === 'active' && styles.activeStep]}>
        {status === 'done' && <Check size={16} color={tokens.white} />}
        {status === 'active' && <View style={styles.activeDot} />}
      </View>
      <View style={s.grow}>
        <Row>
          <Txt size={15} bold color={status === 'next' ? tokens.muted : tokens.ink}>{label}</Txt>
          {status === 'active' && <Pill label="진행 중" tone="amber" />}
        </Row>
        <Txt size={13} color={tokens.muted}>{detail}</Txt>
      </View>
    </Row>
  );
}

function StatusDetail({ label, value }: { label: string; value: string }) {
  return (
    <Row style={styles.detail}>
      <Txt size={15} color={tokens.muted}>{label}</Txt>
      <Txt size={15} bold style={s.detailValue}>{value}</Txt>
    </Row>
  );
}

const styles = StyleSheet.create({
  startContent: { paddingTop: 0, gap: 12 },
  footer: { paddingHorizontal: 20, paddingTop: 12, paddingBottom: 16, gap: 8, backgroundColor: tokens.sand },
  progress: { height: 24, justifyContent: 'space-between', gap: 6 },
  progressBar: { height: 4, flex: 1, borderRadius: 2, backgroundColor: tokens.line },
  progressOn: { backgroundColor: tokens.ink },
  search: { minHeight: 56, paddingHorizontal: 16, borderRadius: 14, backgroundColor: tokens.white, borderWidth: 1, borderColor: tokens.line },
  input: { fontFamily: tokens.font, color: tokens.ink, fontSize: 16, paddingVertical: 0, minHeight: 44 },
  clear: { width: 24, height: 24, alignItems: 'center', justifyContent: 'center', backgroundColor: tokens.surfaceTint, borderRadius: 12 },
  storeList: { gap: 8 },
  storeChoice: { minHeight: 69, flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, borderRadius: 14, borderWidth: 1, borderColor: tokens.line, backgroundColor: tokens.white },
  selectedStore: { borderWidth: 2, borderColor: tokens.ink, paddingHorizontal: 15 },
  storeMark: { width: 40, height: 40, borderRadius: 10, alignItems: 'center', justifyContent: 'center', backgroundColor: tokens.inkSoft },
  smallMark: { width: 32, height: 32, borderRadius: 8 },
  radio: { width: 24, height: 24, borderRadius: 12, borderWidth: 1, borderColor: tokens.line, alignItems: 'center', justifyContent: 'center' },
  selectedRadio: { backgroundColor: tokens.ink, borderColor: tokens.ink },
  centerLink: { alignSelf: 'center', padding: 8 },
  underline: { textDecorationLine: 'underline' },
  chosenStore: { minHeight: 56, flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: tokens.white, borderWidth: 1, borderColor: tokens.line, borderRadius: 14, paddingHorizontal: 14 },
  fields: { alignItems: 'flex-start', gap: 10 },
  field: { flex: 1, gap: 8 },
  fieldInput: { minHeight: 56, borderRadius: 14, borderWidth: 1, borderColor: tokens.line, backgroundColor: tokens.white, paddingHorizontal: 16 },
  numberInput: { fontSize: 20, fontVariant: ['tabular-nums'], fontWeight: '700' },
  fieldInvalid: { borderColor: tokens.sale, borderWidth: 2, backgroundColor: tokens.errorTint },
  fieldError: { textAlign: 'right' },
  errorBanner: { flexDirection: 'row', alignItems: 'flex-start', gap: 10, padding: 14, borderRadius: 14, backgroundColor: tokens.errorBg },
  errorText: { flex: 1, color: tokens.errorInk, fontFamily: tokens.font, lineHeight: 21, fontSize: 14 },
  upload: { minHeight: 87, flexDirection: 'row', alignItems: 'center', gap: 12, borderWidth: 1, borderStyle: 'dashed', borderColor: tokens.muted, borderRadius: 14, paddingHorizontal: 16 },
  consentRow: { justifyContent: 'space-between' },
  consent: { flexDirection: 'row', flex: 1, alignItems: 'center', gap: 10 },
  checkbox: { width: 24, height: 24, borderRadius: 6, borderWidth: 1, borderColor: tokens.line, backgroundColor: tokens.white, alignItems: 'center', justifyContent: 'center' },
  checkedBox: { backgroundColor: tokens.green, borderColor: tokens.green },
  statusContent: { paddingTop: 24, gap: 16 },
  statusIcon: { width: 60, height: 60, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
  statusCard: { padding: 16, gap: 12 },
  rejectedCard: { borderColor: tokens.sale },
  pill: { alignSelf: 'flex-start', paddingHorizontal: 7, paddingVertical: 3, borderRadius: 6 },
  steps: { gap: 0 },
  step: { minHeight: 61, alignItems: 'flex-start', gap: 10, position: 'relative' },
  stepCircle: { width: 24, height: 24, borderRadius: 12, borderWidth: 1, borderColor: tokens.line, backgroundColor: tokens.white, alignItems: 'center', justifyContent: 'center' },
  stepRail: { position: 'absolute', width: 2, height: 38, top: 23, left: 11, backgroundColor: tokens.line },
  doneRail: { backgroundColor: tokens.green },
  activeStep: { borderColor: tokens.deal },
  activeDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: tokens.deal },
  detail: { justifyContent: 'space-between' },
});
