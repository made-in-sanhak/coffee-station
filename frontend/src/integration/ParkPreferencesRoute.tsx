import React, { useRef, useState } from 'react';
import PreferenceScreen from '../screens/auth/PreferenceScreen';
import { usePersonalStore } from '../store/personalStore';
import { usePreferenceStore, type UserPreferences } from '../store/preferenceStore';
import type { RootStackScreenProps } from '../navigation/types';
import { mapParkPreferences } from './parkPreferences';

export default function ParkPreferencesRoute({ navigation, onboarding = false }: {
  navigation: Pick<RootStackScreenProps<'Preferences'>['navigation'], 'goBack' | 'replace' | 'isFocused'>;
  onboarding?: boolean;
}) {
  const preferences = usePreferenceStore(state => state.preferences);
  const savingRef = useRef(false);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  const save = async (next: UserPreferences | null) => {
    if (savingRef.current) return;
    savingRef.current = true;
    setSaving(true);
    setSaveError(null);
    try {
      if (onboarding && next === null) {
        await usePreferenceStore.getState().savePreferences(null);
        if (navigation.isFocused()) navigation.replace('Home');
        return;
      }
      if (!usePersonalStore.getState().hydrated) await usePersonalStore.getState().hydrate();
      const { preferences: previous, setPreferences } = usePersonalStore.getState();
      await setPreferences(mapParkPreferences(next, previous));
      try {
        await usePreferenceStore.getState().savePreferences(next);
      } catch (error) {
        await setPreferences(previous).catch(() => {});
        throw error;
      }
      if (navigation.isFocused()) {
        if (onboarding) navigation.replace('Home');
        else navigation.goBack();
      }
    } catch {
      setSaveError('취향을 저장하지 못했어요. 다시 시도해 주세요.');
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  };

  return (
    <PreferenceScreen
      initialPreferences={preferences}
      editing={!onboarding}
      saving={saving}
      saveError={saveError}
      onSkip={() => onboarding ? save(null) : navigation.goBack()}
      onStart={save}
    />
  );
}
