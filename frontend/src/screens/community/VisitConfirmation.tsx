import React, { useRef, useState } from 'react';
import { api } from '../../app/api';
import type { ReceiptStoreCandidate } from '../../app/domain';
import { native } from '../../app/native';
import { Button, Card, Notice } from '../../app/ui';
import { koreanDateKey } from '../purchase/purchaseMath';
import { SocialText as Text, socialStyles as s } from './SocialParts';
import { readableError } from './socialModel';

interface VisitOptions {
  candidates: ReceiptStoreCandidate[];
  receiptCafeProof?: string;
}
export interface UnlinkedVisit extends VisitOptions {
  receiptId: string;
  storeName: string;
  purchasedAt: string;
  total: number;
}

interface Props {
  visits: UnlinkedVisit[];
  preferredId?: string;
  collapsed: boolean;
  disabled: boolean;
  onConfirmed: (cafeId: string, receiptId: string) => void;
}

export default function VisitConfirmation({ visits, preferredId, collapsed, disabled, onConfirmed }: Props) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const pending = useRef(false);
  const [error, setError] = useState<string | null>(null);
  const [scan, setScan] = useState<VisitOptions & { receiptId: string }>();
  const [pickedId, setPickedId] = useState(preferredId);
  const visit = visits.find(v => v.receiptId === pickedId) ?? visits[0];
  const { receiptId } = visit;
  const { candidates, receiptCafeProof } = scan?.receiptId === receiptId ? scan : visit;
  const run = async (action: () => Promise<void>) => {
    if (pending.current || disabled) return;
    pending.current = true;
    setBusy(true);
    setError(null);
    try {
      await action();
    } catch (reason) {
      if ((reason as { code?: string })?.code !== 'E_CANCELLED') setError(readableError(reason));
    } finally {
      pending.current = false;
      setBusy(false);
    }
  };
  const readPhoto = () => run(async () => {
    const { type, base64 } = await native.pickImage(false);
    const result = await api.post<VisitOptions>('/api/receipts/scan', { type, base64, reviewReceiptId: receiptId });
    if (!result.receiptCafeProof || !result.candidates?.length) {
      setError('사진에서 등록된 지점을 확인하지 못했어요. 구매 기록과 도장은 그대로 유지돼요.');
      return;
    }
    setScan({ ...result, receiptId });
  });
  const confirm = (cafeId: string) => run(async () => {
    await api.post('/api/reviews/confirm-visit', { receiptId, cafeId, receiptCafeProof });
    onConfirmed(cafeId, receiptId);
  });
  if (collapsed && !open) return <Button label="매장 확인이 필요한 영수증 보기" variant="outline" onPress={() => setOpen(true)} />;
  return (
    <Card>
      <Text style={s.title}>방문 매장을 확인해 주세요</Text>
      <Text style={s.muted}>영수증 도장은 적립됐어요. 다녀온 지점을 확인하면 리뷰를 쓸 수 있어요.</Text>
      <Text style={s.muted}>
        {koreanDateKey(new Date(visit.purchasedAt))} · {visit.storeName} · {visit.total.toLocaleString('ko-KR')}원
      </Text>
      {visits.length > 1 && <Button
        label={`다른 영수증 보기 (${visits.indexOf(visit) + 1}/${visits.length})`}
        variant="quiet" disabled={busy || disabled}
        onPress={() => {
          setPickedId(visits[(visits.indexOf(visit) + 1) % visits.length].receiptId);
          setError(null);
        }} />}
      {receiptCafeProof && candidates.length ? candidates.map(candidate => (
        <React.Fragment key={candidate.cafeId}>
          <Text style={s.muted}>{candidate.address}</Text>
          <Button label={`${candidate.name} 방문 확인`} variant="outline"
            loading={busy} disabled={busy || disabled} onPress={() => confirm(candidate.cafeId)} />
        </React.Fragment>
      )) : <>
        <Text style={s.muted}>매장명만으로는 지점을 찾지 못했어요. 처음 인증한 사진에서 주소를 다시 확인할게요.</Text>
        <Button label="기존 영수증 사진 선택" variant="outline" loading={busy} disabled={busy || disabled} onPress={readPhoto} />
      </>}
      {error && <Notice>{error}</Notice>}
    </Card>
  );
}
