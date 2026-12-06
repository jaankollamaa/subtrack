import { el } from "./dom.js";

// Text for each storage problem reported by getStorageStatus() in storage.js.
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
};

// Shows a banner in `element` (a placeholder in index.html, outside the part
// the router redraws, so it stays visible on every page). Does nothing when
// storage works.
export function showStorageWarning(element, status) {
  const message = MESSAGES[status];
  if (!message) {
    return;
  }

  element.replaceChildren(el("strong", undefined, message.title), ` ${message.text}`);
  element.hidden = false;
}
