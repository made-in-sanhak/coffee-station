export const coachDay = { consumed: 225, reference: 400 };
export const coachReport = {
  month: '11월',
  updated: '11.29',
  // 시연 리포트의 오늘(11월 29일). 그래프에서 이 날 막대만 노랗게 칠한다.
  today: 29,
  average: 226,
  recordedDays: 22,
  amounts: [0, 420, 180, 210, 150, 260, 0, 0, 450, 200, 160, 230, 190, 0, 0, 380, 150, 210, 140, 240, 0, 90, 410, 175, 150, 200, 160, 0, 225, 0],
};
export const coachAlerts = [
  { title: '남은 여유량 알림', description: '오늘 합계가 기준의 80%를 넘으면' },
  { title: '늦은 시간 알림', description: '오후 5시 이후 카페인 음료를 기록하면' },
  { title: '기록 도우미', description: '자주 마시는 시간에 기록이 없으면 물어봐요' },
  { title: '주간 리포트', description: '매주 월요일 오전 9시' },
];
export const coachAnswer = (message: string) => {
  if (/디카페인/.test(message)) return 'AI 추천에서 디카페인을 선택하면 주변 카페를 찾아볼 수 있어요.';
  if (/리포트/.test(message)) return '리포트에서 이번 달 섭취 기록과 기준을 넘긴 날을 확인할 수 있어요.';
  if (/아침|내일/.test(message)) return '아침에 마신 음료는 오늘 카페인에서 기록할 수 있어요.';
  return '시연용으로 준비한 답변이에요. 오늘 합계 225mg과 기준까지 남은 175mg을 위에서 확인해 보세요.';
};
