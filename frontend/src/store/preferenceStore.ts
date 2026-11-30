import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import AsyncStorage from '@react-native-async-storage/async-storage';

export interface UserPreferences {
  brands: string[];
  size: string;
  orderMethod: string;
  cafeType: string;
  tastes: string[];
}

interface PreferenceState {
  isCompleted: boolean;
  preferences: UserPreferences | null;
  hasHydrated: boolean;

  completeSetup: (preferences: UserPreferences | null) => void;
  savePreferences: (preferences: UserPreferences | null) => Promise<void>;
  resetPreferences: () => void;
  setHasHydrated: (value: boolean) => void;
}

type PersistedPreferenceState = Pick<
  PreferenceState,
  'isCompleted' | 'preferences'
>;

const storage = createJSONStorage<PersistedPreferenceState>(
  () => AsyncStorage,
)!;
const storageName = 'coffee-station-preferences';
let publishSavedPreferences: (value: PersistedPreferenceState) => void;

const preferenceCreator = persist<
  PreferenceState,
  [],
  [],
  PersistedPreferenceState
>(
  set => ({
    isCompleted: false,
    preferences: null,
    hasHydrated: false,

    completeSetup: preferences =>
      set({
        isCompleted: true,
        preferences,
      }),

    savePreferences: async preferences => {
      const state = { isCompleted: true, preferences };
      await storage.setItem(storageName, { state, version: 0 });
      // Publish only after durable storage succeeds, without a second persist write.
      publishSavedPreferences(state);
    },

    resetPreferences: () =>
      set({
        isCompleted: false,
        preferences: null,
      }),

    setHasHydrated: value => set({ hasHydrated: value }),
  }),
  {
    name: storageName,
    storage,

    partialize: (state): PersistedPreferenceState => ({
      isCompleted: state.isCompleted,
      preferences: state.preferences,
    }),

    onRehydrateStorage: () => state => {
      state?.setHasHydrated(true);
    },
  },
);

const createPreferences: typeof preferenceCreator = (set, get, api) => {
  publishSavedPreferences = set;
  return preferenceCreator(set, get, api);
};
export const usePreferenceStore = create<PreferenceState>()(createPreferences);
