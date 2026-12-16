import type { ReceiptDraft, ReceiptItem, ReceiptStoreCandidate } from '../../app/domain';

type Word = {
  text: string;
  lineBreak: boolean;
  x: number;
  right: number;
  y: number;
  height: number;
};
const object = (value: unknown): Record<string, unknown> | undefined =>
  value !== null && typeof value === 'object'
    ? (value as Record<string, unknown>)
    : undefined;

function readWords(value: unknown): Word[] {
  const images = object(value)?.images;
  const image =
    Array.isArray(images) && images.length === 1
      ? object(images[0])
      : undefined;
  if (
    !image ||
    (image.inferResult && image.inferResult !== 'SUCCESS') ||
    !Array.isArray(image.fields)
  ) {
    throw new Error(
      '영수증 한 장의 CLOVA General OCR 결과 JSON을 입력해 주세요.',
    );
  }
  return image.fields.flatMap((value: unknown) => {
    const field = object(value);
    if (typeof field?.inferText !== 'string' || !field.inferText.trim())
      return [];
    const vertices = object(field.boundingPoly ?? field.bounding)?.vertices;
    const points = Array.isArray(vertices) ? vertices.map(object) : [];
    const valid =
      points.length === 4 &&
      points.every(p => Number.isFinite(p?.x) && Number.isFinite(p?.y));
    const xs = valid ? points.map(p => Number(p?.x)) : [];
    const ys = valid ? points.map(p => Number(p?.y)) : [];
    return [
      {
        text: field.inferText.trim(),
        lineBreak: field.lineBreak === true,
        x: valid ? Math.min(...xs) : NaN,
        right: valid ? Math.max(...xs) : NaN,
        y: valid ? (Math.min(...ys) + Math.max(...ys)) / 2 : NaN,
        height: valid ? Math.max(...ys) - Math.min(...ys) : 0,
      },
    ];
  });
}

function groupRows(words: Word[]): Word[][] {
  if (!words.every(word => word.height > 0)) {
    if (!words.some(word => word.lineBreak)) return words.map(word => [word]);
    const rows: Word[][] = [[]];
    for (const word of words) {
      rows[rows.length - 1].push(word);
      if (word.lineBreak) rows.push([]);
    }
    return rows.filter(row => row.length);
  }
  const rows: Word[][] = [];
  for (const word of [...words].sort((a, b) => a.y - b.y)) {
    const row = rows[rows.length - 1];
    if (row && word.y - row[0].y <= Math.min(word.height, row[0].height) * 0.65)
      row.push(word);
    else rows.push([word]);
  }
  return rows.map(row => row.sort((a, b) => a.x - b.x));
}

const datePattern =
  /\b(20\d{2})\s*[-./]\s*(\d{1,2})\s*[-./]\s*(\d{1,2})\s+(\d{1,2})\s*:\s*(\d{2})(?:\s*:\s*(\d{2}))?/;
const totalPattern =
  /^(?:합\s*계(?:\s*금\s*액)?|총\s*(?:결\s*제\s*)?금\s*액|결\s*제\s*금\s*액|받\s*을\s*금\s*액)\s*[:：]?\s*/;
const paymentTotalPattern = /^(?:총\s*)?결\s*제\s*금\s*액|^받\s*을\s*금\s*액/;
const itemHeadingPattern = /상품명|품목명|메뉴명/;
const won = (value: string): number | undefined => {
  if (!/^(?:\d{1,9}|\d{1,3}(?:,\d{3}){1,2})\s*원?$/.test(value))
    return undefined;
  return Number(value.replace(/[,\s원]/g, ''));
};

function readItems(rows: Word[][], lines: string[], header: number): ReceiptItem[] {
  if (header < 0) return [];
  const headings = rows[header];
  const quantityColumn = headings.findIndex(word => word.text === '수량');
  const amountColumn = headings
    .map(word => /금액/.test(word.text))
    .lastIndexOf(true);
  if (
    quantityColumn < 1 ||
    amountColumn < 1 ||
    !headings.every(word => Number.isFinite(word.x))
  )
    return [];
  // Split the space between adjacent labels. The last column extends to the receipt edge.
  const boundaries = headings
    .slice(1)
    .map((word, i) => (headings[i].right + word.x) / 2);
  const inColumn = (word: Word, index: number) => {
    const center = (word.x + word.right) / 2;
    return (
      center >= boundaries[index - 1] &&
      center < (boundaries[index] ?? Infinity)
    );
  };
  const items: (ReceiptItem & { unitPrice: number })[] = [];
  for (let i = header + 1; i < rows.length; i++) {
    if (
      /부\s*가\s*세|과세|공급가|결제수단/.test(lines[i]) ||
      totalPattern.test(lines[i])
    )
      break;
    const row = rows[i];
    const numbers = row.filter(word => won(word.text) !== undefined);
    const quantities = numbers.filter(word => inColumn(word, quantityColumn));
    const amounts = numbers.filter(word => inColumn(word, amountColumn));
    if (quantities.length !== 1 || amounts.length !== 1) continue;
    const quantity = won(quantities[0].text) ?? 0;
    const amount = won(amounts[0].text) ?? 0;
    const menuName = row
      .slice(0, row.indexOf(numbers[0]))
      .map(word => word.text)
      .join(' ')
      .replace(/^\[(?:포장|매장)\]\s*/, '')
      .replace(/^\(ICE\)\s*/i, '아이스 ');
    if (
      !menuName ||
      !Number.isInteger(quantity) ||
      quantity < 1 ||
      quantity > 99 ||
      amount % quantity !== 0
    )
      continue;
    const previous = items[items.length - 1];
    if (
      /^샷\s*추가$/.test(menuName) &&
      previous?.quantity === quantity &&
      /아메리카노/.test(previous.menuName)
    ) {
      previous.menuName += ` + ${menuName}`;
      previous.unitPrice += amount / quantity;
    } else {
      items.push({
        menuName,
        quantity,
        unitPrice: amount / quantity,
        caffeineMg: null,
      });
    }
  }
  return items;
}

// 서버 응답의 매장 후보 중 형식이 맞는 것만 씁니다.
function storeCandidatesOf(value: unknown): { storeCandidates?: ReceiptStoreCandidate[] } {
  if (!Array.isArray(value)) return {};
  const candidates = value.flatMap(item => {
    const candidate = object(item);
    return candidate && typeof candidate.cafeId === 'string' && /^[1-9]\d{0,17}$/.test(candidate.cafeId) &&
      typeof candidate.name === 'string' && candidate.name.trim()
      ? [{ cafeId: candidate.cafeId, name: candidate.name, address: typeof candidate.address === 'string' ? candidate.address : '' }]
      : [];
  });
  return candidates.length ? { storeCandidates: candidates.slice(0, 5) } : {};
}

export function clovaReceiptDraft(value: unknown): ReceiptDraft {
  const draft = object(value);
  if (
    draft?.scanned === true &&
    typeof draft.storeName === 'string' &&
    typeof draft.purchasedAt === 'string' &&
    (draft.total === null || typeof draft.total === 'number') &&
    Array.isArray(draft.items)
  ) {
    return {
      storeName: draft.storeName,
      ...(typeof draft.matchedCafeId === 'string' && /^[1-9]\d{0,17}$/.test(draft.matchedCafeId) &&
          (draft.storeMatch === undefined || draft.storeMatch === 'address')
        ? { matchedCafeId: draft.matchedCafeId }
        : {}),
      ...(draft.storeMatch === 'address' || draft.storeMatch === 'conflict' || draft.storeMatch === 'ambiguous'
        ? { storeMatch: draft.storeMatch }
        : {}),
      ...storeCandidatesOf(draft.storeCandidates),
      ...(typeof draft.storeCandidatesProof === 'string' && /^[0-9,]{1,200}\.[A-Za-z0-9_-]{20,100}$/.test(draft.storeCandidatesProof)
        ? { storeCandidatesProof: draft.storeCandidatesProof } : {}),
      purchasedAt: draft.purchasedAt,
      total: draft.total,
      items: draft.items as ReceiptItem[],
      scanned: true,
      verified: false,
      // 서버가 인증할 수 있는 영수증이면 id를, 아니면 그 이유를 줘요.
      ...(typeof draft.id === 'string' && /^[0-9a-f-]{36}$/.test(draft.id) ? { id: draft.id } : {}),
      ...(typeof draft.verificationNote === 'string' ? { verificationNote: draft.verificationNote } : {}),
    };
  }
  const words = readWords(value);
  if (!words.length) throw new Error('OCR 결과에 인식된 글자가 없어요.');
  const rows = groupRows(words);
  const lines = rows.map(row => row.map(word => word.text).join(' '));
  const date = lines.map(line => line.match(datePattern)).find(Boolean);
  let purchasedAt = '';
  if (date) {
    const [, year, month, day, hour, minute, second = '00'] = date;
    const pad = (part: string) => part.padStart(2, '0');
    const local = `${year}-${pad(month)}-${pad(day)}T${pad(
      hour,
    )}:${minute}:${second}`;
    const time = new Date(`${local}+09:00`);
    if (
      Number.isFinite(time.getTime()) &&
      new Date(time.getTime() + 9 * 3600000).toISOString().startsWith(local)
    ) {
      purchasedAt = time.toISOString();
    }
  }
  const firstItemHeading = lines.findIndex(line => itemHeadingPattern.test(line));
  const itemHeader = lines.findIndex(
    line => itemHeadingPattern.test(line) && /수량/.test(line) && /금액/.test(line),
  );
  const storeName =
    lines
      .slice(0, firstItemHeading === -1 ? 12 : Math.min(12, firstItemHeading))
      .find(
        line =>
          line.length <= 100 &&
          /커피|카페|coffee|caf[eé]|(?:\p{L}{2,}점)(?:\s|$)/iu.test(line) &&
          !/사업자|주소|상품명|https?:|^\[/.test(line),
      ) ?? '';
  const items = readItems(rows, lines, itemHeader);
  const totals = lines.flatMap((line, index) => {
    const label = line.match(totalPattern);
    if (!label) return [];
    const amount = won(
      line.slice(label[0].length).trim() || lines[index + 1] || '',
    );
    return amount === undefined
      ? []
      : [{ amount, isPayment: paymentTotalPattern.test(line) }];
  });
  const total = totals.find(entry => entry.isPayment)?.amount ?? totals[0]?.amount;
  if (!storeName && !purchasedAt && !items.length && total === undefined) {
    throw new Error(
      '영수증에서 매장명, 결제 일시, 상품 또는 금액을 찾지 못했어요.',
    );
  }
  return {
    storeName,
    purchasedAt,
    items,
    total: total ?? null,
    scanned: true,
    verified: false,
  };
}
