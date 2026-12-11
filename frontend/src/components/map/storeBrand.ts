import { tokens } from '../../app/ui';

// V2StoreLogo(app/ui.tsx)와 같은 규칙입니다. 지도 핀과 목록 로고가 같은 글자·색을 쓰도록 맞춥니다.
// 디자인(02-C)에 따로 색이 있는 빽다방만 더했습니다. 나머지 브랜드는 첫 색을 씁니다.
const BRAND_INITIALS = ['컴', '더', '메', '이', '스'];

export function storeBrand(name: string) {
  const initial = name.trim().charAt(0);
  const index = BRAND_INITIALS.indexOf(initial);
  return {
    letter: initial === '더' ? '벤' : initial,
    color: initial === '빽' ? tokens.explore.logoPaik : tokens.v2.logos[index < 0 ? 0 : index],
  };
}

// tokens 의 #RRGGBB 색에 투명도를 붙입니다. 디자인의 그림자·빛 번짐처럼 같은 색을 옅게 쓸 때만 씁니다.
export function withAlpha(hex: string, alpha: number) {
  const value = hex.replace('#', '');
  const [red, green, blue] = [0, 2, 4].map(start => parseInt(value.slice(start, start + 2), 16));
  return `rgba(${red},${green},${blue},${alpha})`;
}
