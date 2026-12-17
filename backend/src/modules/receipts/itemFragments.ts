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
function slots(item: Item): Array<{ slot: Slot; value: unknown }> {
  const price = object(item.price);
  return [{ slot: 'count' as const, value: item.count }, { slot: 'total' as const, value: price.price },
    { slot: 'unit' as const, value: price.unitPrice }].filter(field => text(field.value));
}

// OCR 상품 그룹 안에서 분리된 이름/수량/금액만 복원합니다. 결과 필드나 수치는 생성하지 않습니다.
export function mergeReceiptItemFragments(groups: unknown[][]): Item[] {
  const rows = groups.flatMap((items, group) => items.map(value => ({ item: object(value), group })));
  if (rows.length > 500) return rows.map(row => row.item);
  const anchors = rows.flatMap((row, index) => {
    const name = text(row.item.name);
    return name && name.length <= 100 && !isReceiptNonMenu(name) ? [index] : [];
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
    const candidates = anchors.filter(anchor => {
      const target = rows[anchor];
      if (slots(target.item).some(existing => fields.some(f => f.slot === existing.slot
        || (f.slot !== 'count' && existing.slot !== 'count')))) return false;
      const nameBox = box(target.item.name);
      const fieldBoxes = fields.map(f => box(f.value));
      // 모든 위치 정보가 있으면 그룹이 달라도 같은 줄의 유일한 품목만 합칩니다.
      if (nameBox && fieldBoxes.every((b): b is Box => b !== null))
        return fieldBoxes.every(b => aligned(nameBox, b));
      // 위치 정보가 일부라도 모순되면 단일 메뉴라도 합치지 않습니다.
      if (nameBox && fieldBoxes.some(b => b && !aligned(nameBox, b))) return false;
      // 위치가 없을 때는 같은 그룹에 이름이 있는 행이 딱 하나일 때만 허용합니다.
      return target.group === row.group && rows.filter(r => r.group === row.group && text(r.item.name)).length === 1;
    });
    if (candidates.length === 1) proposals.push({ donor: index, anchor: candidates[0], fields });
  }
  // 같은 칸에 두 후보가 있으면 첫 값을 택하지 않고 모두 원본대로 남깁니다.
  const accepted = proposals.filter(p => !p.fields.some(field => proposals.some(other =>
    other !== p && other.anchor === p.anchor && other.fields.some(f => f.slot === field.slot))));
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
