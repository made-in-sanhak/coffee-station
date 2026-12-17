import { AppError } from '../../common/AppError';
import { isReceiptNonMenu } from './lineItems';
import { mergeReceiptItemFragments } from './itemFragments';

const object = (value: unknown): Record<string, unknown> =>
  value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};

const list = (value: unknown): unknown[] => Array.isArray(value) ? value : [];

function field(value: unknown): string {
  const entry = object(value);
  const formatted = object(entry.formatted).value;
  const raw = formatted ?? entry.text;
  return typeof raw === 'string' || typeof raw === 'number'
    ? String(raw).trim()
    : '';
}

function amount(value: unknown): number | null {
  const digits = field(value).replace(/[,\s원₩]/g, '');
  return /^\d{1,9}$/.test(digits) ? Number(digits) : null;
}

function purchaseTime(payment: Record<string, unknown>): string {
  const date = object(object(payment.date).formatted);
  const time = object(object(payment.time).formatted);
  const clockPart = (value: unknown, max: number) =>
    (typeof value === 'string' || typeof value === 'number') &&
    /^\d{1,2}$/.test(String(value)) &&
    Number(value) <= max;
  const { hour, minute, second = 0 } = time;
  if (!clockPart(hour, 23) || !clockPart(minute, 59) || !clockPart(second, 59)) {
    return '';
  }
  const pad = (value: unknown) => String(value ?? '').padStart(2, '0');
  const local = `${date.year}-${pad(date.month)}-${pad(date.day)}T${pad(hour)}:${pad(minute)}:${pad(second)}`;
  const stamp = new Date(`${local}+09:00`);
  if (
    !Number.isFinite(stamp.getTime()) ||
    new Date(stamp.getTime() + 9 * 3600000).toISOString().slice(0, 19) !== local
  ) return '';
  return stamp.toISOString();
}

export function parseReceipt(value: unknown) {
  const images = list(object(value).images);
  const image = images.length === 1 ? object(images[0]) : {};
  const result = object(object(image.receipt).result);
  if (image.inferResult !== 'SUCCESS' || !Object.keys(result).length) {
    throw new AppError(422, '영수증을 읽지 못했어요. 다시 촬영해 주세요.');
  }

  const store = object(result.storeInfo);
  const storeAddresses = [...new Set(list(store.addresses).flatMap(value => {
    const address = object(value);
    return [field(address), field({ text: address.text })].filter(Boolean);
  }))];
  const name = field(store.name);
  const branch = field(store.subName);
  const normalize = (text: string) =>
    text.normalize('NFKC').toLowerCase().replace(/[\s\p{P}\p{S}]/gu, '');
  const branchKey = normalize(branch);
  const storeName = branchKey && !normalize(name).includes(branchKey)
    ? `${name} ${branch}`.trim()
    : name;
  const purchasedAt = purchaseTime(object(result.paymentInfo));
  const total = amount(object(result.totalPrice).price);
  const items = mergeReceiptItemFragments(list(result.subResults).map(group => list(object(group).items)), total).flatMap(entry => {
      const item = object(entry);
      const name = field(item.name);
      const menuName = name.length <= 100 ? name : '';
      if (isReceiptNonMenu(menuName)) return [];

      const count = amount(item.count);
      const quantity = count !== null && count >= 1 && count <= 100 ? count : null;
      const price = object(item.price);
      const lineTotal = amount(price.price);
      const pricePerItem = lineTotal === null
        ? amount(price.unitPrice)
        : quantity === null ? null : lineTotal / quantity;
      const unitPrice = pricePerItem !== null && Number.isInteger(pricePerItem) && pricePerItem <= 1000000
        ? pricePerItem
        : null;
      if (!menuName && quantity === null && unitPrice === null && lineTotal === null) return [];
      return [{
        menuName,
        quantity,
        unitPrice,
        ...(unitPrice === null && lineTotal !== null ? { lineTotal } : {}),
        caffeineMg: null,
      }];
    });
  if (!storeName && !storeAddresses.length && !purchasedAt && total === null && !items.length) {
    throw new AppError(422, '영수증에서 구매 정보를 찾지 못했어요. 다시 촬영해 주세요.');
  }
  // 카드 승인번호는 같은 시각·금액의 다른 결제를 구분하는 데만 쓰고 앱에는 내려보내지 않습니다.
  const confirmNum = field(object(result.paymentInfo).confirmNum).replace(/\s/g, '');
  const transactionRef = /^[A-Za-z0-9-]{4,50}$/.test(confirmNum) ? confirmNum : '';
  return {
    storeName, purchasedAt, total, items, scanned: true, verified: false,
    ...(storeAddresses.length ? { storeAddresses } : {}),
    ...(transactionRef ? { transactionRef } : {}),
  };
}
