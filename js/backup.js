import { DEFAULT_CURRENCY, MAX_PRICE_CENTS } from "./constants.js";
import { centsToInputValue } from "./money.js";
import { validateSubscription } from "./validation.js";

// Building and reading backup files. No DOM code here: the page handles files
// and messages, this file only decides what a valid backup is.

const BACKUP_APP = "subtrack";
const BACKUP_VERSION = 1;
const MAX_SUBSCRIPTIONS = 5000;
const MAX_PROBLEMS_SHOWN = 5;

// Exported so the page can reject a huge file before reading it into memory.
// Set well above anything an export can realistically produce (LocalStorage
// holds only a few megabytes), so the app never rejects its own backups.
export const MAX_BACKUP_BYTES = 20 * 1024 * 1024;

// Fields copied from an imported file. Anything else in the file is dropped.
const KNOWN_FIELDS = [
  "id",
  "name",
  "priceCents",
  "currency",
  "billingCycle",
  "startDate",
  "category",
  "status",
  "notes",
  "isSample",
];

export function createBackup(subscriptions, now = new Date()) {
  return {
    app: BACKUP_APP,
    version: BACKUP_VERSION,
    // A machine timestamp, so UTC (toISOString) is the right choice here.
    exportedAt: now.toISOString(),
    subscriptions,
  };
}

// Text fields that get surrounding spaces removed, the same cleanup the form
// does. Without it, "Streaming " in a file would become a separate category.
const TRIMMED_FIELDS = ["name", "category", "notes"];

// Copies the known fields of an already validated subscription.
function pickKnownFields(subscription) {
  const picked = {};
  for (const field of KNOWN_FIELDS) {
    if (subscription[field] !== undefined) {
      picked[field] = subscription[field];
    }
  }
  for (const field of TRIMMED_FIELDS) {
    // Validation has already checked these are strings.
    picked[field] = picked[field].trim();
  }
  return picked;
}

// Turns the text of a backup file into a list of subscriptions.
// Throws an Error with a readable message if anything is wrong. Nothing is
// saved here, and either every subscription is valid or an error is thrown.
export function parseBackup(text) {
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    throw new Error("This file is not valid JSON, so it cannot be a SubTrack backup.");
  }

  if (
    typeof data !== "object" ||
    data === null ||
    data.app !== BACKUP_APP ||
    !Array.isArray(data.subscriptions)
  ) {
    throw new Error("This file is not a SubTrack backup.");
  }

  if (data.version !== BACKUP_VERSION) {
    throw new Error("This backup uses a file format this version of SubTrack does not support.");
  }

  if (data.subscriptions.length > MAX_SUBSCRIPTIONS) {
    throw new Error(`This backup has more than ${MAX_SUBSCRIPTIONS} subscriptions.`);
  }

  const problems = [];
  const seenIds = new Set();

  data.subscriptions.forEach((subscription, index) => {
    const errors = validateSubscription(subscription);
    for (const error of errors) {
      problems.push(`Item ${index + 1}: ${error}`);
    }

    // These checks only make sense for items that are otherwise valid.
    // The currency and price limits are checked here and not in validation.js,
    // which also runs on saved data and would leave such entries out as damaged.
    if (errors.length === 0) {
      // The form cannot enter more, and huge values would make totals inexact.
      if (subscription.priceCents > MAX_PRICE_CENTS) {
        problems.push(
          `Item ${index + 1}: price is above the maximum of ` +
            `${centsToInputValue(MAX_PRICE_CENTS)}.`
        );
      }

      // Totals add amounts without converting, so other currencies would give
      // wrong sums.
      if (subscription.currency !== DEFAULT_CURRENCY) {
        problems.push(
          `Item ${index + 1}: currency is ${subscription.currency}, ` +
            `but only ${DEFAULT_CURRENCY} is supported.`
        );
      }

      if (seenIds.has(subscription.id)) {
        problems.push(`Item ${index + 1}: duplicate ID.`);
      }
      seenIds.add(subscription.id);
    }
  });

  if (problems.length > 0) {
    const shown = problems.slice(0, MAX_PROBLEMS_SHOWN).join(" ");
    const hidden = problems.length - MAX_PROBLEMS_SHOWN;
    const more = hidden > 0 ? ` (and ${hidden} more)` : "";
    throw new Error(`The backup contains invalid data, so nothing was imported. ${shown}${more}`);
  }

  return data.subscriptions.map(pickKnownFields);
}