import { seedSampleDataIfFirstLaunch } from "./subscriptions.js";
import { getStorageStatus, wasDamagedDataFound, wasDamagedDataBackedUp } from "./storage.js";
import { initThemeToggle } from "./theme.js";
import { showStorageWarnings } from "./ui/storageWarning.js";
import { renderDashboard } from "./ui/dashboard.js";
import { renderSubscriptionList } from "./ui/subscriptionList.js";
import { renderSubscriptionForm } from "./ui/subscriptionForm.js";
import { renderDataPage } from "./ui/dataPage.js";

// Each route pairs a pattern (matched against the URL hash) with the function
// that draws the page. Anything in parentheses in a pattern is captured and
// passed to that function as an extra argument (the edit page gets the id).
// `nav` is the menu link to highlight while that page is showing.
const ROUTES = [
  { pattern: /^#\/$/, nav: "#/", render: renderDashboard },
  { pattern: /^#\/subscriptions$/, nav: "#/subscriptions", render: renderSubscriptionList },
  { pattern: /^#\/subscriptions\/new$/, nav: "#/subscriptions", render: renderSubscriptionForm },
  {
    pattern: /^#\/subscriptions\/([^/]+)\/edit$/,
    nav: "#/subscriptions",
    render: renderSubscriptionForm,
  },
  { pattern: /^#\/data$/, nav: "#/data", render: renderDataPage },
];

const app = document.querySelector("#app");
const navLinks = document.querySelectorAll(".nav-link");

// Ids are encoded in the URL; this turns them back. A malformed value is left
// as it is (it will simply not match any subscription).
function decodeParam(value) {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

// Unknown or empty hashes fall back to the dashboard.
function findRoute(hash) {
  for (const route of ROUTES) {
    const match = route.pattern.exec(hash);
    if (match) {
      return { route, params: match.slice(1).map(decodeParam) };
    }
  }
  return { route: ROUTES[0], params: [] };
}

function renderRoute() {
  const { route, params } = findRoute(location.hash);

  // A new page starts at the top, instead of keeping the previous scroll position.
  // Done before drawing, so a page that focuses something further down can
  // still scroll to it.
  window.scrollTo(0, 0);
  route.render(app, ...params);

  for (const link of navLinks) {
    if (link.getAttribute("href") === route.nav) {
      link.setAttribute("aria-current", "page");
    } else {
      link.removeAttribute("aria-current");
    }
  }
}

// Changing page replaces the content, including whatever had keyboard focus.
// Moving focus to the new page's title keeps keyboard users at the start of the
// content and makes screen readers announce where they are.
function focusNewPage() {
  // The page may already have chosen something itself (the list after saving).
  if (app.contains(document.activeElement)) {
    return;
  }
  const target = app.querySelector(".page-title") ?? app;
  target.tabIndex = -1; // can be focused from code, but Tab does not stop on it
  target.focus({ preventScroll: true });
}

initThemeToggle(document.querySelector("#theme-toggle"));

// Problems to explain in the warning banner, collected during startup.
const storageProblems = [];

// Checked once at startup. If saving is impossible, the banner explains why,
// instead of the app silently showing an empty dashboard.
const storageStatus = getStorageStatus();
if (storageStatus !== "ok") {
  storageProblems.push(storageStatus);
}

if (storageStatus === "ok") {
  try {
    seedSampleDataIfFirstLaunch();
  } catch (error) {
    // Unlikely after a successful check (storage would have to fill up in
    // between); the app still works, just without sample data.
    console.warn("SubTrack: could not save sample data.", error);
  }
}

// Changing the hash (clicking a link, or the browser's back button) fires this.
// The first page is drawn without moving focus, like any freshly loaded page.
window.addEventListener("hashchange", () => {
  renderRoute();
  // Waits until every hashchange listener has run. An open dialog closes itself
  // in one of them, and until then nothing behind it can receive focus.
  setTimeout(focusNewPage, 0);
});
renderRoute();

// Drawing the first page reads the saved data, which is when damage is found.
if (wasDamagedDataFound()) {
  storageProblems.push(wasDamagedDataBackedUp() ? "damaged" : "damagedNoBackup");
}
showStorageWarnings(document.querySelector("#storage-warning"), storageProblems);