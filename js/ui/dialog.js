import { el, createButton } from "./dom.js";

// A styled replacement for the browser's confirm(). It uses the built-in
// <dialog> element: showModal() makes the rest of the page unreachable until
// the dialog closes, keeps Tab inside it, and closes it when Escape is pressed.
//
// Returns a Promise that resolves to true (confirmed) or false (cancelled), so
// callers wait for the answer with: if (!(await confirmDialog({ ... }))) return;
//
// danger: true is for actions that destroy data. The confirm button is then
// red, and focus starts on Cancel so an accidental Enter does not delete anything.
export function confirmDialog({
  title,
  message,
  confirmLabel = "OK",
  cancelLabel = "Cancel",
  danger = false,
}) {
  return new Promise((resolve) => {
    // Remembered so focus can go back to it when the dialog closes.
    const opener = document.activeElement;

    const dialog = el("dialog", "dialog");
    // Only one dialog is open at a time, so fixed ids are enough.
    const heading = el("h2", "dialog-title", title);
    heading.id = "dialog-title";
    const text = el("p", "dialog-message", message);
    text.id = "dialog-message";
    // Screen readers read the title as the dialog's name, then the message.
    dialog.setAttribute("aria-labelledby", heading.id);
    dialog.setAttribute("aria-describedby", text.id);

    // close("confirm") stores "confirm" in dialog.returnValue. Escape closes
    // the dialog without a value, so returnValue stays "" and counts as a no.
    const cancelButton = createButton(cancelLabel, "btn", () => dialog.close("cancel"));
    const confirmButton = createButton(
      confirmLabel,
      danger ? "btn btn-danger-solid" : "btn btn-primary",
      () => dialog.close("confirm")
    );

    const actions = el("div", "dialog-actions");
    actions.append(cancelButton, confirmButton);
    dialog.append(heading, text, actions);

    // The back button can still change the page while the dialog is open.
    // Answering a question about a page that is gone would be confusing, so
    // navigating away counts as cancelling.
    const cancelOnNavigation = () => dialog.close("cancel");
    window.addEventListener("hashchange", cancelOnNavigation);

    // "close" fires however the dialog was closed: a button, Escape or navigation.
    dialog.addEventListener("close", () => {
      window.removeEventListener("hashchange", cancelOnNavigation);
      dialog.remove();
      // Browsers usually restore focus themselves; doing it here makes it
      // reliable. The opener may be gone if the page was redrawn meanwhile.
      if (opener instanceof HTMLElement && opener.isConnected) {
        opener.focus();
      }
      resolve(dialog.returnValue === "confirm");
    });

    document.body.append(dialog);
    dialog.showModal();
    (danger ? cancelButton : confirmButton).focus();
  });
}
