// 매장마다 이름이 다른 사이즈(레귤러·기본·Tall …)를 비슷한 크기끼리 묶습니다.
// 지도·가격 비교의 사이즈 칩은 이 묶음 단위로 보여 주고, 서버에는 묶음에 속한 실제 사이즈 이름을 그대로 보냅니다.
// 아래 목록에 없는 사이즈는 짐작해서 묶지 않고 원래 이름 그대로 한 칸을 차지합니다.

export interface SizeGroup {
  // 칩 값이자 묶음의 대표 이름. 서버가 받는 사이즈 이름이기도 합니다.
  value: string;
  label: string;
  // 비교용으로 공백을 빼고 소문자로 바꾼 이름들
  aliases: readonly string[];
  // 가격 비교 API에 물을 실제 표기들. 지도 캐시와 상관없이 늘 같은 목록을 묻도록 고정합니다.
  // 서버는 대소문자와 기본/Regular를 같게 보므로 한 표기씩만 둡니다. 새 표기가 생기면 aliases와 함께 더해 주세요.
  serverNames: readonly string[];
}

export const SIZE_GROUPS: readonly SizeGroup[] = [
  {
    value: 'Regular',
    label: '레귤러',
    // 숏·스몰은 레귤러보다 작은 컵이라 묶지 않습니다. 묶으면 작은 컵 가격이 레귤러 최저가·평균에 섞입니다.
    // 뜻이 매장마다 다른 한 글자 표기(S·M)도 묶지 않습니다.
    aliases: ['regular', '레귤러', '기본', 'tall', '톨', 'medium', '미디엄', '10oz', 'r'],
    serverNames: ['Regular', 'Tall', 'Medium', '10oz'],
  },
  {
    value: 'Large',
    label: '라지',
    aliases: ['large', '라지', 'grande', '그란데', 'l'],
    serverNames: ['Large', 'Grande'],
  },
  {
    value: 'Jumbo',
    label: '점보',
    aliases: [
      'jumbo', '점보', 'venti', '벤티', 'max', '맥스', 'xl', 'mega', '메가', '왕메가', '빅포즈', '빽사이즈',
      '1l', '1리터', '아메리터1l',
    ],
    serverNames: ['Jumbo', 'Venti', 'Max', '빽사이즈', '1리터', '빅포즈', '왕메가', '아메리터 1L'],
  },
];

const normalize = (size: string) => size.trim().replace(/\s+/g, '').toLowerCase();

export function sizeGroupOf(size: string | null | undefined): SizeGroup | undefined {
  if (!size) return undefined;
  const key = normalize(size);
  return SIZE_GROUPS.find(group => group.aliases.includes(key));
}

// 칩에서 쓰는 값: 묶음이면 대표 이름, 아니면 원래 이름
export function sizeChoiceValue(size: string): string {
  return sizeGroupOf(size)?.value ?? size.trim();
}

export function sizeChoiceLabel(size: string): string {
  return sizeGroupOf(size)?.label ?? size.trim();
}

// 받은 사이즈 이름들을 칩 목록으로 바꿉니다. 묶음은 레귤러·라지·점보 순서, 묶이지 않은 이름은 받은 순서대로 뒤에 둡니다.
export function sizeChoices(sizes: Iterable<string | null | undefined>): { value: string; label: string }[] {
  const present = new Set<string>();
  const loose: string[] = [];
  for (const size of sizes) {
    if (!size || !size.trim()) continue;
    const group = sizeGroupOf(size);
    if (group) present.add(group.value);
    else if (!loose.includes(size.trim())) loose.push(size.trim());
  }
  return [
    ...SIZE_GROUPS.filter(group => present.has(group.value)).map(({ value, label }) => ({ value, label })),
    ...loose.map(value => ({ value, label: value })),
  ];
}

// 고른 칩과 같은 묶음에 속한 실제 사이즈 이름들. 고른 값이 맨 앞이고, 이름은 바꾸지 않습니다.
export function sizeGroupMembers(selected: string, sizes: Iterable<string | null | undefined>): string[] {
  const choice = sizeChoiceValue(selected);
  const members = [selected.trim()];
  for (const size of sizes) {
    if (!size || !size.trim()) continue;
    const value = size.trim();
    if (sizeChoiceValue(value) === choice && !members.includes(value)) members.push(value);
  }
  return members;
}

// 가격 비교 API에 물을 사이즈 이름들. 고른 칩이 묶음이면 그 묶음의 고정 목록을, 아니면 고른 이름 하나만 돌려줍니다.
// 지도에서 받은 매장 메뉴에 기대지 않으므로 어느 화면에서 열어도 같은 요청을 보냅니다.
export function sizeGroupServerNames(selected: string): string[] {
  const group = sizeGroupOf(selected);
  const names = [selected.trim()];
  for (const name of group?.serverNames ?? []) if (!names.includes(name)) names.push(name);
  return names;
}
