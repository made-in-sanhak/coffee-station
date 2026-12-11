import { create } from 'zustand';

type ReceptionState = {
  acceptingByCafe: Record<string, boolean>;
  setAccepting: (cafeId: string, accepting: boolean) => void;
};

export const useMockOwnerReception = create<ReceptionState>(set => ({
  acceptingByCafe: {},
  setAccepting: (cafeId, accepting) =>
    set(state => ({ acceptingByCafe: { ...state.acceptingByCafe, [cafeId]: accepting } })),
}));
