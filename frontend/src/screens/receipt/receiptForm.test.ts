import {
  receiptReviewForm,
  createManualDraft,
  validateReceiptForm,
  parseReceiptForm,
  receiptDraftToForm,
  receiptPurchaseInputs,
} from './receiptForm';

test.each([
  ['[포장](HOT)아메리카노', '(HOT)아메리카노'],
  ['[포장] (ICE)아메리카노', '(ICE)아메리카노'],
  [' [ 포장 ]  [포장] (HOT)카페라떼', '(HOT)카페라떼'],
  ['(HOT)아메리카노', '(HOT)아메리카노'],
  ['[디카페인](ICE)아메리카노', '[디카페인](ICE)아메리카노'],
  ['포장마차 라떼', '포장마차 라떼'],
  ['세트 [포장] 옵션', '세트 [포장] 옵션'],
])('영수증 폼은 포장 접두어만 제거하고 메뉴 정보를 보존한다: %s', (menuName, expected) => {
  const item = { menuName, quantity: 1, unitPrice: 1700, caffeineMg: null,
    matchedMenuId: '1', standardMenuName: '아메리카노', matchedCaffeineMg: 150 };
  const draft = { storeName: '메가MGC커피 행신역점', purchasedAt: '2026-12-18T05:14:00Z',
    scanned: true as const, total: 1700, verified: false, items: [item] };
  const form = receiptReviewForm(draft);
  expect(form.items[0]).toMatchObject({ name: expected, quantity: '1', amount: '1700',
    matched: true, standardMenuName: '아메리카노', matchedCaffeineMg: 150 });
  expect(receiptPurchaseInputs(form, draft)[0]).toMatchObject({ menuName: expected, quantity: 1, unitPrice: 1700 });
  expect(draft.items[0].menuName).toBe(menuName);
});

test('purchase edit display and edited input use Korea time across the month boundary', () => {
  const draft = { storeName: '매장', purchasedAt: '2026-02-28T15:15:00Z', total: 3000, verified: false,
    items: [{ menuName: '커피', quantity: 1, unitPrice: 3000, caffeineMg: null }] };
  const form = receiptDraftToForm(draft);
  expect(form.purchasedAt).toBe('2026-03-01 00:15');
  expect(parseReceiptForm(form).purchasedAt).toBe('2026-02-28T15:15:00.000Z');
  form.purchasedAt = '2026-03-01 00:30';
  expect(parseReceiptForm(form).purchasedAt).toBe('2026-02-28T15:30:00.000Z');
});

test('manual receipt starts without fabricated store, menu, amount or caffeine', () => {
  const draft = createManualDraft(new Date('2026-10-12T23:42:00Z'));
  expect(draft.storeName).toBe('');
  expect(draft.purchasedAt).toBe('2026-10-13 08:42');
  expect(draft.items[0]).toMatchObject({
    name: '',
    amount: '',
    caffeineMg: '',
  });
});

test('unchanged OCR timestamp retains seconds and milliseconds for server verification', () => {
  const draft = {
    id: 'receipt-id',
    storeName: '테스트 카페',
    purchasedAt: '2026-10-13T08:42:17.321Z',
    total: 2000,
    verified: true,
    items: [
      {
        menuName: '아메리카노',
        quantity: 1,
        unitPrice: 2000,
        caffeineMg: null,
      },
    ],
  };
  const form = receiptDraftToForm(draft);
  expect(receiptPurchaseInputs(form, draft)[0].purchasedAt).toBe(
    draft.purchasedAt,
  );
  form.purchasedAt = '2026-10-14 09:12';
  expect(receiptPurchaseInputs(form, draft)[0].purchasedAt).not.toBe(
    draft.purchasedAt,
  );
});

test('amount validation matches supported server limits and menu caffeine data is not validated', () => {
  const form = createManualDraft();
  form.storeName = '테스트 카페';
  form.items[0] = {
    name: '아메리카노',
    size: '',
    quantity: '3',
    amount: '2000',
    caffeineMg: '',
    matched: false,
  };
  expect(validateReceiptForm(form)).toContain('원 단위');
  form.items[0].quantity = '1';
  form.items[0].caffeineMg = '3001';
  expect(validateReceiptForm(form)).toBeNull();
  expect(parseReceiptForm(form).items[0].caffeineMg).toBeUndefined();
});

test('invalid calendar dates and negative money cannot be saved', () => {
  const draft = createManualDraft(new Date(2026, 9, 13));
  draft.storeName = '테스트 카페';
  draft.purchasedAt = '2026-02-30 08:42';
  draft.items[0] = {
    name: '아메리카노',
    size: 'Large',
    quantity: '1',
    amount: '-2000',
    caffeineMg: '',
    matched: false,
  };
  expect(validateReceiptForm(draft)).toContain('결제 일시');
  draft.purchasedAt = '2026-10-13 08:42';
  expect(validateReceiptForm(draft)).toContain('금액');
});

test('menu caffeine data passes through without a caffeine total', () => {
  const draft = createManualDraft(new Date(2026, 9, 13, 8, 42));
  draft.storeName = '테스트 카페';
  draft.items = [
    {
      name: '아메리카노',
      size: 'Large',
      quantity: '2',
      amount: '4,000',
      caffeineMg: '150',
      matched: true,
    },
    {
      name: '오늘의 음료',
      size: '',
      quantity: '1',
      amount: '3,000',
      caffeineMg: '',
      matched: false,
    },
  ];
  expect(validateReceiptForm(draft)).toBeNull();
  const parsed = parseReceiptForm(draft);
  expect(parsed).toMatchObject({ totalAmount: 7000, totalCups: 3 });
  expect(parsed).not.toHaveProperty('caffeineMg');
  expect(parsed.items.map(item => item.caffeineMg)).toEqual([150, undefined]);
});

test('포장 항목은 인식한 영수증에서만 분리하고 실제 매장 상품과 직접 기록은 건드리지 않는다', () => {
  const item = { quantity: 1, unitPrice: 1000, caffeineMg: null };
  const draft = {
    storeName: '카페', purchasedAt: '2026-12-12T01:00:00Z', verified: false, total: 4000,
    items: [
      { ...item, menuName: '일회용컵 (보증금)' },
      { ...item, menuName: '아이스 컵케이크' },
      { ...item, menuName: '컵홀더', matchedMenuId: '7' },
      { ...item, menuName: '아메리카노' },
    ],
  };
  const form = receiptReviewForm({ ...draft, scanned: true });
  expect(form.items.map(row => row.name)).toEqual(['아이스 컵케이크', '컵홀더', '아메리카노']);
  expect(receiptReviewForm(draft).items).toHaveLength(4);
  expect(draft.items).toHaveLength(4);
});
