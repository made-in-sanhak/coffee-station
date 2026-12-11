import type { CoachSettings } from './settings';
import { kst, type CaffeineSnapshot } from './snapshot';

// 판단 단계. DB나 현재 시각을 직접 읽지 않는 순수 함수입니다(now는 인자로 받음).
export type AlertType = 'CAFFEINE_LIMIT' | 'CAFFEINE_LATE' | 'CAFFEINE_LOG' | 'CAFFEINE_REPORT';

export interface Alert {
  type: AlertType;
  dedupeKey: string;
}

export type Trigger =
  // 섭취 기록을 저장한 직후. consumedAt은 방금 저장한 기록의 섭취 시각입니다.
  | { kind: 'INTAKE'; consumedAt: string }
  // 기록 도우미·주간 리포트 스케줄
  | { kind: 'SCHEDULE' };

export interface AlertHistory {
  // 오늘(KST) 이미 보낸 알림 수
  sentToday: number;
  // 이미 만든 알림의 dedupe_key
  sentKeys: string[];
  // "이 알림 그만 받기"를 누른 유형
  mutedTypes: AlertType[];
  // 최근 7일 동안 열지 않고 닫은 횟수
  recentDismissals: Partial<Record<AlertType, number>>;
}

// 우선순위가 높은 순서
const order: AlertType[] = ['CAFFEINE_LIMIT', 'CAFFEINE_LATE', 'CAFFEINE_REPORT', 'CAFFEINE_LOG'];
// 이만큼 무시한 유형은 잠시 보내지 않습니다(리포트 제외).
export const dismissalThreshold = 3;
// 기록 도우미: 최근 30일 중 이 시간대에 이만큼 기록한 날이 있으면 "자주 마시는 시간"으로 봅니다.
export const frequentHourDays = 4;

const minutes = (value: string) => Number(value.slice(0, 2)) * 60 + Number(value.slice(3, 5));

export function inQuietHours(settings: CoachSettings, now: Date) {
  const start = minutes(settings.quietStart), end = minutes(settings.quietEnd);
  if (start === end) return false;
  const { hour, minute } = kst(now);
  const current = hour * 60 + minute;
  return start < end ? current >= start && current < end : current >= start || current < end;
}

export function decide(snapshot: CaffeineSnapshot, settings: CoachSettings, history: AlertHistory, now: Date, trigger: Trigger): Alert[] {
  if (inQuietHours(settings, now)) return [];
  const room = settings.maxAlertsPerDay - history.sentToday;
  if (room <= 0) return [];
  const { date, hour, weekday } = kst(now);
  const candidates: Alert[] = [];
  // 기준 알림은 하루에 두 단계: 80% 이상(LIMIT:날짜)과 기준 초과(LIMIT:OVER:날짜).
  // 80% 알림을 받은 날에도 기준을 넘으면 한 번 더 알리고, 처음부터 넘었으면 초과 알림만 보냅니다.
  // 80% 조건도 표시값(올림)이 아니라 실제 합계로 판단합니다(319.95mg은 400mg의 80% 미만).
  if (settings.remainingAlert && snapshot.date === date && snapshot.exactTodayMg >= snapshot.limitMg * 0.8) {
    candidates.push({ type: 'CAFFEINE_LIMIT', dedupeKey: snapshot.exactTodayMg > snapshot.limitMg ? `LIMIT:OVER:${date}` : `LIMIT:${date}` });
  }
  if (settings.lateAlert && trigger.kind === 'INTAKE') {
    const intake = kst(new Date(trigger.consumedAt));
    if (intake.date === date && intake.hour * 60 + intake.minute >= minutes(settings.lateAlertTime)) {
      candidates.push({ type: 'CAFFEINE_LATE', dedupeKey: `LATE:${date}` });
    }
  }
  if (trigger.kind === 'SCHEDULE') {
    if (settings.weeklyReport && weekday === 1 && hour === 9) {
      candidates.push({ type: 'CAFFEINE_REPORT', dedupeKey: `REPORT:W:${date}` });
    }
    const loggedThisHour = snapshot.todayItems.some(item => kst(new Date(item.consumedAt)).hour === hour);
    if (settings.logHelper && snapshot.hourlyDays[hour] >= frequentHourDays && !loggedThisHour) {
      candidates.push({ type: 'CAFFEINE_LOG', dedupeKey: `LOG:${date}:${String(hour).padStart(2, '0')}` });
    }
  }
  const sent = new Set(history.sentKeys);
  const muted = new Set(history.mutedTypes);
  return candidates
    .filter(alert => !sent.has(alert.dedupeKey) && !muted.has(alert.type))
    .filter(alert => alert.type === 'CAFFEINE_REPORT' || (history.recentDismissals[alert.type] ?? 0) < dismissalThreshold)
    .sort((a, b) => order.indexOf(a.type) - order.indexOf(b.type))
    .slice(0, room);
}
