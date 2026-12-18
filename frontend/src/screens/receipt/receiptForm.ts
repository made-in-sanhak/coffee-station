import type { PurchaseInput, ReceiptDraft } from '../../app/domain';
export interface ReceiptFormItem {
  name: string;
  size: string;
  quantity: string;
  amount: string;
  caffeineMg: string;
  matched: boolean;
  standardMenuName?: string;
  matchedCaffeineMg?: number;
}

export interface ReceiptForm {
  storeName: string;
  purchasedAt: string;
  items: ReceiptFormItem[];
}

export function createManualDraft(now = new Date()): ReceiptForm {
  return {
    storeName: '',
    purchasedAt: new Date(now.getTime() + 9 * 3600_000).toISOString().slice(0, 16).replace('T', ' '),
    items: [
      {
        name: '',
        size: '',
        quantity: '1',
        amount: '',
        caffeineMg: '',
        matched: false,
      },
    ],
  };
}

export function receiptDraftToForm(draft: ReceiptDraft): ReceiptForm {
  const base = createManualDraft(draft.purchasedAt ? new Date(draft.purchasedAt) : undefined);
  return {
    ...base,
    purchasedAt: draft.purchasedAt ? base.purchasedAt : '',
    storeName: draft.storeName,
    items: draft.items.length
      ? draft.items.map(item => ({
          // 두 확인 화면과 저장값에는 포장 접두어만 빼고 온도 등 메뉴 정보는 유지한다.
          name: item.menuName.replace(/^(?:\s*\[\s*포장\s*\]\s*)+/u, ''),
          size: '',
          quantity: item.quantity === null ? '' : String(item.quantity),
          amount: item.lineTotal !== undefined
            ? String(item.lineTotal)
            : item.quantity !== null && item.unitPrice !== null
            ? String(item.unitPrice * item.quantity)
            : '',
          caffeineMg: item.caffeineMg === null ? '' : String(item.caffeineMg),
          matched: !!item.matchedMenuId,
          ...(item.matchedMenuId && item.standardMenuName
            ? { standardMenuName: item.standardMenuName }
            : {}),
          matchedCaffeineMg: item.matchedCaffeineMg,
        }))
      : base.items,
  };
}

// 인식 원본, 할인·총액과 매장 메뉴로 매칭된 상품은 그대로 둔다. 컵케이크처럼 일부만 일치하는 이름도 보존한다.
export function receiptReviewForm(draft: ReceiptDraft, localEdit = false) {
  const form = receiptDraftToForm(draft);
  const excluded: ReceiptFormItem[] = [];
  if (!localEdit && !draft.sample && (draft.scanned || draft.id)) {
    form.items = form.items.filter(item => {
      const name = item.name.normalize('NFKC').replace(/[\s()[\]·_-]/g, '');
      const packaging = /^(?:(?:1|일)회용(?:종이|플라스틱)?컵(?:보증금|값|비용|사용료)?|(?:다회용|리유저블)?컵보증금|컵홀더|(?:1|일)회용빨대)$/.test(name);
      if (item.matched || !packaging) return true;
      excluded.push(item);
      return false;
    });
  }
  return { ...form, excluded };
}

export function receiptPurchaseInputs(
  form: ReceiptForm,
  draft: ReceiptDraft,
  local = false,
  // 영수증 인증 때 사용자가 확인한 방문 매장(null은 등록되지 않은 매장). 생략하면 서버가 찾은 매장을 따른다.
  receiptCafeId?: string | null,
): PurchaseInput[] {
  const parsed = parseReceiptForm(form);
  const purchasedAt =
    !local &&
    draft.id &&
    form.purchasedAt === receiptDraftToForm(draft).purchasedAt
      ? draft.purchasedAt
      : parsed.purchasedAt;
  // 매장과 영수증 인증은 서로 다르다. 상호를 직접 고친 기록이나 인증 없는 기록에 원래 매장을 붙이지 않는다.
  const verified = !local && draft.scanned && !draft.sample && !!draft.id;
  const cafeId = verified && receiptCafeId !== undefined
    ? receiptCafeId ?? undefined
    : verified && parsed.storeName === draft.storeName.trim()
    ? draft.matchedCafeId : undefined;
  return parsed.items.map(item => ({
    ...(cafeId ? { cafeId } : {}),
    cafeName: parsed.storeName,
    menuName: item.name,
    quantity: item.quantity,
    unitPrice: item.amount / item.quantity,
    purchasedAt,
    caffeineMg: item.caffeineMg ?? null,
    source: !local && draft.id ? 'ocr' : 'manual',
    ...(!local && draft.id ? { receiptId: draft.id } : {}),
  }));
}

function parsePaymentDate(value: string) {
  const match = /^(\d{4})[-.](\d{2})[-.](\d{2})[ T](\d{2}):(\d{2})$/.exec(
    value.trim(),
  );
  if (!match) return null;
  const [, y, m, d, h, min] = match.map(Number);
  const local = new Date(Date.UTC(y, m - 1, d, h, min));
  if (
    local.getUTCFullYear() !== y ||
    local.getUTCMonth() !== m - 1 ||
    local.getUTCDate() !== d ||
    local.getUTCHours() !== h ||
    local.getUTCMinutes() !== min
  )
    return null;
  return new Date(local.getTime() - 9 * 3600_000);
}

const numeric = (value: string) => Number(value.replace(/,/g, '').trim());
const isMoney = (value: string) =>
  /^\d[\d,]*$/.test(value.trim()) &&
  Number.isSafeInteger(numeric(value)) &&
  numeric(value) >= 0;

export function validateReceiptForm(form: ReceiptForm): string | null {
  if (!form.storeName.trim()) return '매장명을 입력해 주세요.';
  if (!parsePaymentDate(form.purchasedAt))
    return '결제 일시를 YYYY-MM-DD HH:mm 형식으로 확인해 주세요.';
  if (form.items.length === 0) return '구매 메뉴를 한 개 이상 입력해 주세요.';
  if (form.items.length > 50) return '구매 메뉴는 50개까지 입력할 수 있어요.';
  for (const [index, item] of form.items.entries()) {
    const prefix = `${index + 1}번째 메뉴`;
    if (!item.name.trim()) return `${prefix} 이름을 입력해 주세요.`;
    if (
      !/^\d+$/.test(item.quantity.trim()) ||
      numeric(item.quantity) < 1 ||
      numeric(item.quantity) > 100
    )
      return `${prefix} 수량을 1~100잔으로 입력해 주세요.`;
    if (!isMoney(item.amount))
      return `${prefix} 결제 금액을 0 이상의 원 단위로 입력해 주세요.`;
    if (!Number.isInteger(numeric(item.amount) / numeric(item.quantity)))
      return `${prefix} 금액과 수량을 확인해 주세요. 한 잔의 가격은 원 단위여야 해요.`;
    if (numeric(item.amount) / numeric(item.quantity) > 1000000)
      return `${prefix} 한 잔의 가격은 1,000,000원까지 입력할 수 있어요.`;
  }
  return null;
}

export function parseReceiptForm(form: ReceiptForm) {
  const error = validateReceiptForm(form);
  if (error) throw new Error(error);
  const items = form.items.map(item => ({
    name: item.name.trim(),
    size: item.size.trim() || undefined,
    quantity: numeric(item.quantity),
    amount: numeric(item.amount),
    // 매칭된 메뉴의 caffeineMg 는 메뉴 데이터로만 전달합니다. 형식이 맞지 않으면 미등록으로 둡니다.
    caffeineMg:
      /^\d+(\.\d+)?$/.test(item.caffeineMg.trim()) &&
      numeric(item.caffeineMg) <= 3000
        ? numeric(item.caffeineMg)
        : undefined,
    matched: item.matched,
  }));
  return {
    storeName: form.storeName.trim(),
    purchasedAt: parsePaymentDate(form.purchasedAt)!.toISOString(),
    items,
    totalAmount: items.reduce((sum, item) => sum + item.amount, 0),
    totalCups: items.reduce((sum, item) => sum + item.quantity, 0),
  };
}
