import { STATUSES, LIST_SORT_KEYS } from "./constants.js";

// Remembers how the subscription list was filtered and sorted. Kept apart from
// storage.js because losing a preference is harmless, unlike losing data: no
// backups or error messages, just fall back to the defaults.

export const PREFERENCES_KEY = "subtrack:list-preferences";

const DEFAULTS = Object.freeze({ status: "all", category: "all", sort: "name" });

// Always returns usable values. Each saved value is checked on its own, because
// an unknown sort name, for example, would break the sorting. Never throws.
export function loadListPreferences() {
  let saved;
  try {
    // JSON.parse(null), when nothing is saved, simply gives null.
    saved = JSON.parse(localStorage.getItem(PREFERENCES_KEY));
  } catch {
    return { ...DEFAULTS };
  }

  return {
    status: STATUSES.includes(saved?.status) ? saved.status : DEFAULTS.status,
    // Categories are free text. The list page resets one that no longer exists.
    category: typeof saved?.category === "string" ? saved.category : DEFAULTS.category,
    sort: LIST_SORT_KEYS.includes(saved?.sort) ? saved.sort : DEFAULTS.sort,
  };
}

// Saves only these three values, whatever else the object holds (the search
// text is deliberately not remembered).
export function saveListPreferences({ status, category, sort }) {
  try {
    localStorage.setItem(PREFERENCES_KEY, JSON.stringify({ status, category, sort }));
  } catch {
    // Storage blocked or full: the choice still applies during this visit.
  }
}
