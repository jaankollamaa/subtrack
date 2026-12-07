import { validateSubscription } from "./validation.js";

export const STORAGE_KEY = "subtrack:subscriptions";
export const BACKUP_KEY = "subtrack:subscriptions:backup";
const STORAGE_VERSION = 1;

// LocalStorage only stores text, so data is converted with JSON.stringify
// when saving and JSON.parse when loading.

// Set once damaged data has been found during this visit, so the page can tell
// the person (this file never touches the page itself).
let damagedDataFound = false;
// Whether the copy of that damaged data was actually written.
let damagedDataBackedUp = false;

export function wasDamagedDataFound() {
  return damagedDataFound;
}

// Only meaningful when wasDamagedDataFound() is true.
export function wasDamagedDataBackedUp() {
  return damagedDataBackedUp;
}

// Tries to keep a copy of data we could not fully use, so it is not destroyed
// silently. Only the most recent backup is kept. The write can fail (e.g.
// storage full), so success is recorded only after it has happened.
function backUpRawData(raw) {
  damagedDataFound = true;
  try {
    localStorage.setItem(BACKUP_KEY, raw);
    damagedDataBackedUp = true;
    console.warn("SubTrack: stored data was damaged. A backup was kept.");
  } catch {
    damagedDataBackedUp = false;
    console.warn("SubTrack: stored data was damaged, and no backup could be saved.");
  }
}

const TEST_KEY = "subtrack:storage-test";

// Checks whether LocalStorage can be written to. Returns one of:
//   "ok"      - saving works
//   "full"    - storage exists but has no room left
//   "blocked" - the browser does not allow this site to store data
// A real write is the only reliable test: some browsers allow reading but
// refuse writing, so checking a read would not be enough.
export function getStorageStatus() {
  try {
    localStorage.setItem(TEST_KEY, "1");
    localStorage.removeItem(TEST_KEY);
    return "ok";
  } catch (error) {
    // Browsers name the "out of space" error differently (Firefox used its own name).
    const isQuotaError =
      error?.name === "QuotaExceededError" || error?.name === "NS_ERROR_DOM_QUOTA_REACHED";
    return isQuotaError ? "full" : "blocked";
  }
}

// True if anything has ever been saved. Used to detect the very first launch:
// an empty saved list still counts, a missing key does not.
export function hasSavedData() {
  try {
    return localStorage.getItem(STORAGE_KEY) !== null;
  } catch {
    return false;
  }
}

// Returns an array of valid subscriptions. Never throws.
export function loadSubscriptions() {
  let raw;
  try {
    raw = localStorage.getItem(STORAGE_KEY);
  } catch {
    // Some browser settings block storage entirely.
    console.warn("SubTrack: LocalStorage is not available.");
    return [];
  }

  // Nothing saved yet: normal on first launch.
  if (raw === null) {
    return [];
  }

  let data;
  try {
    data = JSON.parse(raw);
  } catch {
    backUpRawData(raw);
    return [];
  }

  if (
    typeof data !== "object" ||
    data === null ||
    data.version !== STORAGE_VERSION ||
    !Array.isArray(data.subscriptions)
  ) {
    backUpRawData(raw);
    return [];
  }

  // Keeps entries that are valid and whose id has not been seen yet. Saving
  // rejects duplicate ids, so letting a duplicate through here would make
  // every later save fail. The first entry with a given id wins.
  const seenIds = new Set();
  const valid = data.subscriptions.filter((subscription) => {
    if (validateSubscription(subscription).length > 0 || seenIds.has(subscription.id)) {
      return false;
    }
    seenIds.add(subscription.id);
    return true;
  });

  if (valid.length !== data.subscriptions.length) {
    backUpRawData(raw);
  }

  return valid;
}

// Saves the full list. Throws an Error if the data is invalid or cannot be stored.
export function saveSubscriptions(subscriptions) {
  if (!Array.isArray(subscriptions)) {
    throw new Error("Subscriptions must be an array.");
  }

  const problems = [];
  const seenIds = new Set();

  subscriptions.forEach((subscription, index) => {
    for (const error of validateSubscription(subscription)) {
      problems.push(`Item ${index}: ${error}`);
    }
    if (seenIds.has(subscription?.id)) {
      problems.push(`Item ${index}: duplicate id "${subscription.id}".`);
    }
    seenIds.add(subscription?.id);
  });

  if (problems.length > 0) {
    throw new Error(`Cannot save invalid data:\n${problems.join("\n")}`);
  }

  const payload = { version: STORAGE_VERSION, subscriptions };

  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
  } catch {
    throw new Error("Could not save to LocalStorage (it may be full or disabled).");
  }
}