import { clovaReceiptDraft } from './clovaReceipt';
import { receiptDraftToForm, receiptPurchaseInputs } from './receiptForm';

const word = (inferText: string, x: number, y: number) => ({
  inferText,
  boundingPoly: {
    vertices: [
      { x, y },
      { x: x + 10, y },
      { x: x + 10, y: y + 10 },
      { x, y: y + 10 },
    ],
  },
});

test('reads the Korean receipt by position even when OCR fields arrive out of order', () => {
  const fields = [
    word('메가MGC커피', 0, 0),
    word('한국항공대역점', 100, 0),
    word('2026-11-06', 0, 40),
    word('13:58(금)', 100, 40),
    word('상품명', 0, 60),
    word('수량', 200, 60),
    word('할인', 280, 60),
    word('금액', 360, 60),
    word('[포장] (ICE)아메리카노', 0, 80),
    word('1', 200, 80),
    word('0', 280, 80),
    word('2,000', 360, 80),
    word('샷 추가', 0, 100),
    word('1', 200, 100),
    word('0', 280, 100),
    word('600', 390, 100),
    word('부가세', 0, 120),
    word('237', 360, 120),
    word('합 계:', 0, 140),
    word('2,600', 360, 140),
  ].reverse();
  expect(
    clovaReceiptDraft({ images: [{ inferResult: 'SUCCESS', fields }] }),
  ).toEqual({
    storeName: '메가MGC커피 한국항공대역점',
    purchasedAt: '2026-11-06T04:58:00.000Z',
    total: 2600,
    items: [
      {
        menuName: '아이스 아메리카노 + 샷 추가',
        quantity: 1,
        unitPrice: 2600,
        caffeineMg: null,
      },
    ],
    scanned: true,
    verified: false,
  });
});

test('does not read a discount as the sale amount when the amount cell is missing', () => {
  const fields = [
    word('테스트 카페', 0, 0),
    word('상품명', 0, 20),
    word('수량', 200, 20),
    word('할인', 280, 20),
    word('금액', 360, 20),
    word('아메리카노', 0, 40),
    word('1', 200, 40),
    word('500', 280, 40),
  ];
  expect(clovaReceiptDraft({ images: [{ fields }] }).items).toEqual([]);
});

test('keeps unreadable purchase fields blank while preserving the OCR total', () => {
  const result = clovaReceiptDraft({
    images: [
      {
        fields: [
          { inferText: '2026-02-30 13:58', lineBreak: true },
          { inferText: '합 계:', lineBreak: true },
          { inferText: '2,600', lineBreak: true },
        ],
      },
    ],
  });
  expect(result).toMatchObject({ total: 2600, items: [], purchasedAt: '' });
  expect(receiptDraftToForm(result).purchasedAt).toBe('');
});

test('keeps free items and does not use a product row as the store name', () => {
  const fields = [
    word('STARBUCKS', 0, 0),
    word('상품명', 0, 20),
    word('수량', 200, 20),
    word('금액', 360, 20),
    word('카페라떼', 0, 40),
    word('1', 200, 40),
    word('2,000', 360, 40),
    word('무료 아메리카노', 0, 60),
    word('1', 200, 60),
    word('0', 360, 60),
  ];
  const result = clovaReceiptDraft({ images: [{ fields }] });
  expect(result.storeName).toBe('');
  expect(result.total).toBeNull();
  expect(result.items).toMatchObject([
    { menuName: '카페라떼', quantity: 1, unitPrice: 2000 },
    { menuName: '무료 아메리카노', quantity: 1, unitPrice: 0 },
  ]);
  expect(receiptDraftToForm(result).items[1].amount).toBe('0');
});

test('prefers an explicit zero payment over the item subtotal', () => {
  const fields = [
    word('테스트 카페', 0, 0),
    word('합계 2,000', 0, 20),
    word('결제금액 0원', 0, 40),
  ];
  expect(clovaReceiptDraft({ images: [{ fields }] }).total).toBe(0);
});

test('rejects a failed OCR result', () => {
  expect(() =>
    clovaReceiptDraft({ images: [{ inferResult: 'FAILURE', fields: [] }] }),
  ).toThrow();
});

test('loads a specialized receipt scan into the existing purchase form', () => {
  const result = clovaReceiptDraft({
    storeName: '테스트 카페',
    purchasedAt: '2026-11-29T03:30:00.000Z',
    total: 0,
    items: [{ menuName: '무료 샷', quantity: 1, unitPrice: 0, caffeineMg: null }],
    scanned: true,
    verified: false,
  });
  const form = receiptDraftToForm(result);
  expect(form.items[0].amount).toBe('0');
  expect(result).toMatchObject({ scanned: true, verified: false, total: 0 });
});

test('server drafts keep the receipt id for verification and the reason when it cannot be verified', () => {
  const server = {
    scanned: true,
    storeName: '메가MGC커피 행신역점',
    purchasedAt: '2026-12-12T08:42:00.000Z',
    total: 2000,
    items: [],
    verified: false,
  };
  const id = '0b5b1c3e-1d2f-4a5b-8c9d-0e1f2a3b4c5d';
  expect(clovaReceiptDraft({ ...server, id }).id).toBe(id);
  expect(clovaReceiptDraft({ ...server, id: '1; DROP' }).id).toBeUndefined();
  const note = '이미 인증된 영수증이에요.';
  const unverifiable = clovaReceiptDraft({ ...server, verificationNote: note });
  expect(unverifiable.id).toBeUndefined();
  expect(unverifiable.verificationNote).toBe(note);
});

test('서버가 확인한 매장만 인증 구매의 캘린더와 리뷰에 연결한다', () => {
  const server = {
    scanned: true, storeName: 'Made_In_Sanhak', matchedCafeId: '990101',
    id: '0b5b1c3e-1d2f-4a5b-8c9d-0e1f2a3b4c5d',
    purchasedAt: '2026-12-13T01:15:23.000Z', total: 1000,
    items: [{ menuName: '아메리카노', quantity: 1, unitPrice: 1000, caffeineMg: null }],
  };
  const draft = clovaReceiptDraft(server);
  const form = receiptDraftToForm(draft);
  expect(receiptPurchaseInputs(form, draft)[0]).toMatchObject({
    cafeId: '990101', receiptId: server.id, source: 'ocr', purchasedAt: server.purchasedAt,
  });
  expect(receiptPurchaseInputs(form, draft, true)[0].cafeId).toBeUndefined();
  expect(receiptPurchaseInputs({ ...form, storeName: '다른 매장' }, draft)[0].cafeId).toBeUndefined();
  expect(receiptPurchaseInputs(form, { ...draft, id: undefined })[0].cafeId).toBeUndefined();
  expect(clovaReceiptDraft({ ...server, storeMatch: 'conflict' }).matchedCafeId).toBeUndefined();
  expect(clovaReceiptDraft({ ...server, matchedCafeId: '카페' }).matchedCafeId).toBeUndefined();
});

test('서버가 보낸 매장 후보는 올바른 것만 다섯 개까지 받는다', () => {
  const server = {
    scanned: true, storeName: '빽다방', storeMatch: 'none',
    id: '0b5b1c3e-1d2f-4a5b-8c9d-0e1f2a3b4c5d',
    purchasedAt: '2026-12-13T01:15:23.000Z', total: 1000,
    items: [{ menuName: '아메리카노', quantity: 1, unitPrice: 1000, caffeineMg: null }],
    storeCandidates: [
      { cafeId: '9007', name: '빽다방 행신역점', address: '경기 고양시' },
      { cafeId: '카페', name: '숫자가 아닌 id' },
      { cafeId: '0', name: '0번 매장' },
      { cafeId: '9008', name: '' },
      { cafeId: '9009', name: '빽다방 2' },
      { cafeId: '9010', name: '빽다방 3' },
      { cafeId: '9011', name: '빽다방 4' },
      { cafeId: '9012', name: '빽다방 5' },
      { cafeId: '9013', name: '빽다방 6' },
    ],
  };
  const draft = clovaReceiptDraft(server);
  expect(draft.storeCandidates?.map(c => c.cafeId)).toEqual(['9007', '9009', '9010', '9011', '9012']);
  expect(draft.storeCandidates?.[0]).toMatchObject({ name: '빽다방 행신역점', address: '경기 고양시' });
  expect(clovaReceiptDraft({ ...server, storeCandidates: 'x' }).storeCandidates ?? []).toEqual([]);
  const proof = '9007,9009.abcdefghijklmnopqrstuvwxyz012345678901234';
  expect(clovaReceiptDraft({ ...server, storeCandidatesProof: proof }).storeCandidatesProof).toBe(proof);
  expect(clovaReceiptDraft({ ...server, storeCandidatesProof: 'bad proof' }).storeCandidatesProof).toBeUndefined();
});
