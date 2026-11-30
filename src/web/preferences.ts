import { ref, watch } from "vue";
import { api } from "./api";
import { session } from "./session";
import { blankPreferences } from "./config";
import type { Preferences, PreferenceView } from "./contracts";
export const preferences = ref<PreferenceView | null>(null);
let inflight: Promise<PreferenceView> | undefined;
watch(session, () => { preferences.value = null; inflight = undefined; }, { flush: "sync" });
export const currentPreferences = () => preferences.value?.preferences ?? blankPreferences();
export async function loadPreferences(force = false) {
  if (preferences.value && !force) return preferences.value;
  if (inflight) return inflight;
  const owner = session.value;
  const request = api.prefs().then(next => {
    if (session.value === owner) preferences.value = next;
    return next;
  });
  inflight = request;
  try { return await request; }
  finally { if (inflight === request) inflight = undefined; }
}
export async function savePreferences(data: Preferences, version: string) {
  const owner = session.value;
  const result = await api.updatePrefs({ preferences: data, expectedRowVersion: version });
  if (session.value === owner) preferences.value = result;
  return result;
}

