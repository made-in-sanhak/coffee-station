import { isReceiptNonMenu } from './lineItems';

type Item = Record<string, unknown>;
type Slot = 'count' | 'total' | 'unit';
type Box = { y: number; height: number };
const object = (v: unknown): Item => v && typeof v === 'object' && !Array.isArray(v) ? v as Item : {};
const text = (v: unknown) => {
  const f = object(v), value = object(f.formatted).value ?? f.text;
  return typeof value === 'string' || typeof value === 'number' ? String(value).trim() : '';
};
function numeric(v: unknown) {
  const value = text(v).replace(/[,\s원₩]/g, '');
  return /^\d{1,9}$/.test(value) ? Number(value) : null;
}
function box(v: unknown): Box | null {
  const polys = object(v).boundingPolys;
  if (!Array.isArray(polys) || !polys.length) return null;
  const ys: number[] = [];
  for (const poly of polys) {
    const points = object(poly).vertices;
    if (!Array.isArray(points) || points.length !== 4) return null;
    for (const point of points) {
      const p = object(point);
      if (typeof p.x !== 'number' || typeof p.y !== 'number' || !Number.isFinite(p.x) || !Number.isFinite(p.y)) return null;
      ys.push(p.y);
    }
  }
  const height = Math.max(...ys) - Math.min(...ys);
  return height > 0 ? { y: (Math.max(...ys) + Math.min(...ys)) / 2, height } : null;
}
const aligned = (a: Box, b: Box) => Math.abs(a.y - b.y) <= Math.min(a.height, b.height) * 0.65;
const sameLine = (boxes: Array<Box | null>) => {
  const known = boxes.filter((b): b is Box => b !== null);
  return known.every((a, index) => known.slice(index + 1).every(b => aligned(a, b)));
};
// 단가와 합계는 파서가 같은 금액의 대안으로 읽으므로 다른 조각끼리 우선순위를 정하지 않습니다.
const overlapping = (a: Slot, b: Slot) => a === b || (a !== 'count' && b !== 'count');
function slots(item: Item): Array<{ slot: Slot; value: unknown }> {
  const price = object(item.price);
  return [{ slot: 'count' as const, value: item.count }, { slot: 'total' as const, value: price.price },
    { slot: 'unit' as const, value: price.unitPrice }].filter(field => text(field.value));
}

// OCR 상품 그룹 안에서 분리된 이름/수량/금액만 복원합니다. 결과 필드나 수치는 생성하지 않습니다.
export function mergeReceiptItemFragments(groups: unknown[][], receiptTotal: number | null = null): Item[] {
  const rows = groups.flatMap((items, group) => items.map(value => ({ item: object(value), group })));
  if (rows.length > 500) return rows.map(row => row.item);
  const single = mergeSingleProduct(rows.map(row => row.item), receiptTotal);
  if (single) return [single];
  const anchors = rows.flatMap((row, index) => {
    const name = text(row.item.name);
    // 제외 품목도 후보로 남겨 다른 음료가 그 수량·금액을 가져가지 않게 합니다.
    // 단일 제외 품목에 명확히 연결된 결과는 이후 model의 기존 제외 규칙으로 제거합니다.
    return name && name.length <= 100 ? [index] : [];
  });
  const proposals: Array<{ donor: number; anchor: number; fields: ReturnType<typeof slots> }> = [];
  for (let index = 0; index < rows.length; index++) {
    const row = rows[index];
    if (text(row.item.name) || text(row.item.code)) continue;
    const fields = slots(row.item);
    if (!fields.length || fields.some(f => {
      const n = numeric(f.value);
      return n === null || (f.slot === 'count' && (n < 1 || n > 100));
    })) continue;
    const fieldBoxes = fields.map(f => box(f.value));
    if (!sameLine(fieldBoxes)) continue;
    const candidates = anchors.filter(anchor => {
      const target = rows[anchor];
      const nameBox = box(target.item.name);
      // 모든 위치 정보가 있으면 그룹이 달라도 같은 줄의 유일한 품목만 합칩니다.
      if (nameBox && fieldBoxes.every((b): b is Box => b !== null))
        return fieldBoxes.every(b => aligned(nameBox, b));
      // 위치 정보가 일부라도 모순되면 단일 메뉴라도 합치지 않습니다.
      if (nameBox && fieldBoxes.some(b => b && !aligned(nameBox, b))) return false;
      // 위치가 없을 때는 같은 그룹에 이름이 있는 행이 딱 하나일 때만 허용합니다.
      return target.group === row.group && rows.filter(r => r.group === row.group && text(r.item.name)).length === 1;
    });
    // 값이 이미 있는 메뉴도 위치의 모호함을 판단할 때는 제외하지 않습니다.
    if (candidates.length !== 1) continue;
    const anchor = candidates[0];
    if (slots(rows[anchor].item).some(existing => fields.some(f => overlapping(f.slot, existing.slot)))) continue;
    proposals.push({ donor: index, anchor, fields });
  }
  const byAnchor = new Map<number, typeof proposals>();
  for (const p of proposals) {
    const group = byAnchor.get(p.anchor) ?? [];
    group.push(p);
    byAnchor.set(p.anchor, group);
  }
  const accepted = [...byAnchor.values()].flatMap(group => {
    const target = rows[group[0].anchor].item;
    // 이름의 위치가 없어도 서로 다른 숫자 조각의 좌표 모순은 무시하지 않습니다.
    if (!sameLine([box(target.name), ...slots(target).map(f => box(f.value)),
      ...group.flatMap(p => p.fields.map(f => box(f.value)))])) return [];
    // 중복 금액/수량은 첫 값을 택하거나 단가·합계 중 하나를 버리지 않습니다.
    return group.filter(p => !p.fields.some(field => group.some(other =>
      other !== p && other.fields.some(f => overlapping(f.slot, field.slot)))));
  });
  const removed = new Set<number>();
  const result: Item[] = rows.map(row => ({ ...row.item, price: { ...object(row.item.price) } }));
  for (const p of accepted) {
    const target = result[p.anchor];
    for (const field of p.fields) {
      if (field.slot === 'count') target.count = field.value;
      else object(target.price)[field.slot === 'total' ? 'price' : 'unitPrice'] = field.value;
    }
    removed.add(p.donor);
  }
  return result.filter((_, index) => !removed.has(index));
}

// 전체 영수증의 유일한 상품과 관측된 수량/금액이 총액과 일치할 때만 복원합니다.
function mergeSingleProduct(items: Item[], total: number | null): Item | null {
  if (total === null || !Number.isSafeInteger(total) || total < 0) return null;
  const named = items.filter(item => text(item.name));
  if (named.length !== 1 || text(named[0].name).length > 100 || isReceiptNonMenu(text(named[0].name))) return null;
  const target = named[0];
  const observed = new Map<Slot, unknown>();
  for (const item of items) {
    if (item !== target && text(item.code)) return null;
    const fields = slots(item);
    if (item !== target && !fields.length) return null;
    for (const field of fields) {
      const value = numeric(field.value);
      if (value === null || (field.slot === 'count' && (value < 1 || value > 100)) || observed.has(field.slot)) return null;
      observed.set(field.slot, field.value);
    }
  }
  const count = numeric(observed.get('count'));
  const line = numeric(observed.get('total'));
  const unit = numeric(observed.get('unit'));
  if (count === null || (line === null && unit === null)) return null;
  if (line !== null && line !== total) return null;
  if (unit !== null && unit * count !== total) return null;
  const merged: Item = { ...target, price: { ...object(target.price) } };
  merged.count = observed.get('count');
  if (observed.has('total')) object(merged.price).price = observed.get('total');
  if (observed.has('unit')) object(merged.price).unitPrice = observed.get('unit');
  return merged;
}