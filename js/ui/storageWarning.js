import { el } from "./dom.js";
import { BACKUP_KEY } from "../storage.js";

// Text for each storage problem. "blocked" and "full" come from
// getStorageStatus() in storage.js; "damaged" means saved data could not be
// fully read and a copy of the original was kept.
const MESSAGES = {
  blocked: {
    title: "Your changes cannot be saved.",
    text:
      "Your browser is blocking storage for this site. Allow this site to save " +
      "data in your browser settings, then reload the page.",
  },
  full: {
    title: "Your changes cannot be saved.",
    text:
      "Browser storage for this site is full. Export a backup from the Data page " +
      "to keep your data safe, then free up space or clear old site data.",
  },
  damaged: {
    title: "Some saved data could not be read.",
    text:
      "The entries that could be read are shown, and the rest were left out. " +
      `A copy of the original data was kept in this browser under the storage key "${BACKUP_KEY}".`,
  },
};

// Shows a banner in `element` (a placeholder in index.html, outside the part
// the router redraws, so it stays visible on every page), with one paragraph
// per problem. `problems` is a list of keys from MESSAGES. Does nothing when
// the list is empty.
export function showStorageWarnings(element, problems) {
  const paragraphs = problems
    .filter((problem) => Object.hasOwn(MESSAGES, problem))
    .map((problem) => {
      const { title, text } = MESSAGES[problem];
      const paragraph = el("p", "app-warning-text");
      paragraph.append(el("strong", undefined, title), ` ${text}`);
      return paragraph;
    });

  if (paragraphs.length === 0) {
    return;
  }

  element.replaceChildren(...paragraphs);
  element.hidden = false;
}
