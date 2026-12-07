/** Per-device board preferences, stored like the identity (localStorage + change event). */
export interface Preferences {
  dotBackground: boolean; // dot pattern behind the columns
  compactCards: boolean; // tighter card padding, smaller gaps
  cardTilt: boolean; // cards lean into sideways movement while dragged
}

export const DEFAULT_PREFERENCES: Preferences = {
  dotBackground: false,
  compactCards: false,
  cardTilt: true,
};

const KEY = "huddle:preferences";
const EVENT = "huddle:preferences-changed";

function store(): Storage | null {
  try {
    return typeof localStorage === "undefined" ? null : localStorage;
  } catch {
    return null;
  }
}

export function parsePreferences(raw: string | null): Preferences {
  if (!raw) {
    return DEFAULT_PREFERENCES;
  }

  try {
    const pref = JSON.parse(raw) as Partial<Record<keyof Preferences, unknown>>;
    return {
      dotBackground:
        typeof pref.dotBackground === "boolean"
          ? pref.dotBackground
          : DEFAULT_PREFERENCES.dotBackground,
      compactCards:
        typeof pref.compactCards === "boolean"
          ? pref.compactCards
          : DEFAULT_PREFERENCES.compactCards,
      cardTilt: typeof pref.cardTilt === "boolean" ? pref.cardTilt : DEFAULT_PREFERENCES.cardTilt,
    };
  } catch {
    return DEFAULT_PREFERENCES;
  }
}

// ---------- For hooks ----------

export function getPreferencesSnapshot(): string | null {
  return store()?.getItem(KEY) ?? null;
}

export function subscribePreferences(cb: () => void): () => void {
  window.addEventListener(EVENT, cb);
  window.addEventListener("storage", cb); // other tabs
  return () => {
    window.removeEventListener(EVENT, cb);
    window.removeEventListener("storage", cb);
  };
}

export function setPreference<Key extends keyof Preferences>(
  key: Key,
  value: Preferences[Key],
): void {
  const next = { ...parsePreferences(getPreferencesSnapshot()), [key]: value };
  try {
    store()?.setItem(KEY, JSON.stringify(next));
  } catch {
    // storage blocked: the change lasts for this page only
  }
  window.dispatchEvent(new Event(EVENT));
}
