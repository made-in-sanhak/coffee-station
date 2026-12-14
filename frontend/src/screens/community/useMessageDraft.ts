import { useCallback, useState } from 'react';

const empty = { text: '', saved: '' };

// 전송한 글과 그동안 입력한 다음 글을 분리한다. 실패하면 빈 입력칸에 원문을
// 되돌리고, 새 글이 있으면 두 글을 섞거나 새 글을 덮어쓰지 않는다.
export function useMessageDraft() {
  const [{ text, saved }, setDraft] = useState(empty);
  const reset = useCallback(() => setDraft(empty), []);
  const edit = (value: string) => setDraft(current => ({ ...current, text: value }));
  const begin = () => setDraft({ text: saved, saved: '' });
  const restore = () => setDraft(current => current.text
    ? { text: current.text, saved: text }
    : { text, saved: '' });
  const swap = saved ? () => setDraft({ text: saved, saved: text }) : undefined;
  return { text, edit, begin, restore, swap, reset };
}
