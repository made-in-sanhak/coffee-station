import type { IntakeInput } from '../../api/caffeine';

export type CaffeineDraft = {
  source: IntakeInput['source'];
  menuName: string;
  menuId?: string;
  labelCaffeineMg: string;
  quantity: string;
  date: string;
  time: string;
  defaultTime: string;
};

export function koreanLocalDateTime(timestamp = Date.now()) {
  return new Date(timestamp + 9 * 3600_000).toISOString().slice(0, 19);
}

export function makeCaffeineDraft(candidate?: Partial<IntakeInput>, now = new Date()): CaffeineDraft {
  const koreaNow = koreanLocalDateTime(now.getTime());
  return {
    source: candidate?.source ?? 'manual',
    menuName: candidate?.menuName ?? '',
    labelCaffeineMg: '',
    quantity: candidate?.quantity?.toString() ?? (candidate ? '' : '1'),
    date: candidate?.consumedAt?.slice(0, 10) ?? koreaNow.slice(0, 10),
    time: candidate?.consumedAt?.slice(11, 16) ?? '',
    defaultTime: koreaNow.slice(11, 16),
  };
}

export function toCaffeineInput(draft: CaffeineDraft): IntakeInput {
  const { source, menuId, date } = draft;
  const time = draft.time.trim() || draft.defaultTime;
  const menuName = draft.menuName.trim();
  const quantity = Number(draft.quantity);
  const label = draft.labelCaffeineMg.trim();
  const labelCaffeineMg = Number(label);
  const day = new Date(date + 'T00:00:00Z');
  if (!menuName || !/^[1-9]\d?$|^100$/.test(draft.quantity.trim())
    || !/^\d{4}-\d{2}-\d{2}$/.test(date) || date < '1000-01-01'
    || !Number.isFinite(day.getTime()) || day.toISOString().slice(0, 10) !== date
    || !/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) {
    throw new Error('각 음료의 이름, 수량(1~100잔), 날짜와 시각을 확인해 주세요.');
  }
  if (!menuId && label && (!/^\d+(\.\d+)?$/.test(label) || labelCaffeineMg > 3000)) {
    throw new Error('카페인 함량은 0~3000mg으로 입력해 주세요.');
  }
  return {
    source, menuName, quantity, consumedAt: `${date}T${time}:00+09:00`,
    ...(menuId ? { menuId } : label ? { labelCaffeineMg } : {}),
  };
}
