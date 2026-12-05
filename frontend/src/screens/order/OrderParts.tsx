import React, { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Timer } from 'lucide-react-native';
import { tokens } from '../../app/ui';
import { Row, Txt, s } from '../owner/ownerUi';
import { remainingTime } from './orderFlow';

export function OrderTimer({ endsAt, label, suffix = '남음', banner = false, note }: {
  endsAt?: string; label: string; suffix?: string; banner?: boolean; note?: string;
}) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const interval = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(interval);
  }, []);
  const color = banner ? tokens.ink : tokens.amberInk;
  return (
    <Row style={[styles.timer, banner && styles.banner]}>
      <Timer size={18} color={color} />
      <Txt size={13} bold color={color}>{label}</Txt>
      <Txt size={banner ? 20 : 16} color={color} style={styles.digits}>{remainingTime(endsAt, now)}</Txt>
      {!!suffix && <Txt size={13} bold color={color}>{suffix}</Txt>}
      {!!note && <Txt size={12} bold color={color} style={s.detailValue}>{note}</Txt>}
    </Row>
  );
}

export function OrderAmount({ label, amount, large = false }: {
  label: string; amount?: number; large?: boolean;
}) {
  return (
    <Row style={styles.amount}>
      <Txt size={large ? 16 : 14} color={large ? tokens.ink : tokens.muted} bold={large}>{label}</Txt>
      <View style={s.grow} />
      <Txt size={large ? 36 : 32} style={styles.digits} color={tokens.ink}>{amount?.toLocaleString('ko-KR') ?? '—'}</Txt>
      {typeof amount === 'number' && <Txt size={16} bold>원</Txt>}
    </Row>
  );
}

export const orderStyles = StyleSheet.create({
  footer: { paddingHorizontal: tokens.space.page, paddingTop: tokens.space.md, paddingBottom: tokens.space.card, gap: tokens.space.sm, backgroundColor: tokens.sand },
  kakaoButton: { minHeight: tokens.size.action, borderRadius: tokens.radius.control },
  kakaoLabel: { color: tokens.kakaoInk },
  outlineButton: { minHeight: tokens.size.action, borderRadius: tokens.radius.control, borderColor: tokens.line, backgroundColor: tokens.white },
  sectionLabel: { color: tokens.textSecondary },
  shadowlessLine: { borderTopWidth: 1, borderColor: tokens.line },
});

const styles = StyleSheet.create({
  digits: { fontFamily: tokens.fontNumbers, fontVariant: ['tabular-nums'] },
  timer: { minHeight: 39, borderRadius: 10, paddingHorizontal: tokens.space.compact, backgroundColor: tokens.dealSoft },
  banner: { borderRadius: 0, minHeight: 48, paddingHorizontal: tokens.space.page, marginHorizontal: -tokens.space.page, backgroundColor: tokens.deal },
  amount: { alignItems: 'baseline', gap: tokens.space.xs },
});
