import { STATUSES } from "../constants.js";
import {
  getAllSubscriptions,
  setSubscriptionStatus,
  deleteSubscription,
  clearSampleData,
} from "../subscriptions.js";
import { loadListPreferences, saveListPreferences } from "../preferences.js";
import { getAnnualCost, getMonthlyCost, getNextPaymentDate } from "../calculations.js";
import { daysBetween } from "../dates.js";
import { formatMoney, formatDate, formatCycle, formatDaysUntil } from "../format.js";
import { el, createButton, createLink } from "./dom.js";
import { confirmDialog } from "./dialog.js";

// Filter state lives at module level, so it survives navigating to another page
// and back. Status, category and sorting are also saved and survive a reload.
// The search text is not: a forgotten search would make subscriptions seem lost.
const filters = { search: "", ...loadListPreferences() };

const SORT_OPTIONS = [
  { value: "name", label: "Name (A–Z)" },
  { value: "cost", label: "Cost (high to low)" },
  { value: "next", label: "Next payment (soonest)" },
];

const STATUS_OPTIONS = [
  { value: "all", label: "All statuses" },
  ...STATUSES.map((status) => ({
    value: status,
    label: status.charAt(0).toUpperCase() + status.slice(1),
  })),
];

// ---------- Sorting ----------

const byName = (a, b) => a.subscription.name.localeCompare(b.subscription.name);

const comparers = {
  name: byName,
  // Compares annual cost so rounding cannot create false ties.
  cost: (a, b) => b.annualCost - a.annualCost || byName(a, b),
  // Active subscriptions by date; paused/cancelled ones (no next date) last.
  next: (a, b) => {
    if (a.nextDate && b.nextDate) return a.nextDate - b.nextDate || byName(a, b);
    if (a.nextDate) return -1;
    if (b.nextDate) return 1;
    return byName(a, b);
  },
};

// ---------- Data preparation ----------

// Attaches calculated values to each subscription so the UI does no math.
function buildRows(subscriptions, today) {
  return subscriptions.map((subscription) => ({
    subscription,
    annualCost: getAnnualCost(subscription),
    nextDate:
      subscription.status === "active" ? getNextPaymentDate(subscription, today) : null,
  }));
}

function matchesFilters({ subscription }) {
  const search = filters.search.trim().toLowerCase();
  if (
    search &&
    !subscription.name.toLowerCase().includes(search) &&
    !subscription.category.toLowerCase().includes(search)
  ) {
    return false;
  }
  if (filters.status !== "all" && subscription.status !== filters.status) {
    return false;
  }
  if (filters.category !== "all" && subscription.category !== filters.category) {
    return false;
  }
  return true;
}

// ---------- Small UI pieces ----------

function setSelectOptions(select, options, value) {
  select.replaceChildren(
    ...options.map((option) => {
      const element = el("option", undefined, option.label);
      element.value = option.value;
      return element;
    })
  );
  select.value = value;
}

function createSelect(ariaLabel, options, value, onChange) {
  const select = el("select", "control");
  select.setAttribute("aria-label", ariaLabel);
  setSelectOptions(select, options, value);
  select.addEventListener("change", () => onChange(select.value));
  return select;
}

// `runAction` (defined in the page below) performs a data change, shows an
// error message if it fails, and redraws the list.
function createRow({ subscription, nextDate }, today, runAction) {
  const { id, name, status, category, priceCents, currency, billingCycle } = subscription;

  const title = el("div", "sub-title");
  title.append(el("span", "sub-name", name), el("span", `badge badge-${status}`, status));

  const metaParts = [
    category,
    `${formatMoney(priceCents, currency)} / ${formatCycle(billingCycle)}`,
  ];
  if (billingCycle !== "monthly") {
    metaParts.push(`≈ ${formatMoney(getMonthlyCost(subscription), currency)} / month`);
  }

  const info = el("div", "sub-info");
  info.append(title, el("p", "sub-meta", metaParts.join(" · ")));
  if (nextDate) {
    info.append(
      el(
        "p",
        "sub-next",
        `Next payment: ${formatDate(nextDate, today)} · ${formatDaysUntil(
          daysBetween(today, nextDate)
        )}`
      )
    );
  }

  // Every row has the same short button texts, so a screen reader would hear
  // "Delete, Delete, Delete". aria-label replaces the name that is read out
  // with "Delete Netflix". It starts with the visible text, so voice control
  // ("click Delete") still works.
  const nameFor = (element, label) => {
    element.setAttribute("aria-label", `${label} ${name}`);
    return element;
  };

  // A status button. data-status records the status it sets, so that after the
  // list is redrawn, focus can be moved to the button that undoes the change.
  const statusButton = (label, newStatus) => {
    const button = createButton(label, "btn", () =>
      // After the change, focus the button that sets the old status again
      // (Pause -> Resume), so pressing Enter twice returns to where you were.
      runAction(() => setSubscriptionStatus(id, newStatus), { id, status })
    );
    button.dataset.status = newStatus;
    return nameFor(button, label);
  };

  const actions = el("div", "sub-actions");
  // The id goes into the URL, so it is encoded in case it contains special characters.
  actions.append(
    nameFor(createLink("Edit", "btn", `#/subscriptions/${encodeURIComponent(id)}/edit`), "Edit")
  );
  if (status === "active") {
    actions.append(statusButton("Pause", "paused"));
  }
  if (status === "paused") {
    actions.append(statusButton("Resume", "active"));
  }
  if (status === "cancelled") {
    actions.append(statusButton("Reactivate", "active"));
  } else {
    actions.append(statusButton("Cancel", "cancelled"));
  }
  // async: the handler pauses at `await` until the dialog is answered.
  const deleteButton = createButton("Delete", "btn btn-danger", async () => {
    const confirmed = await confirmDialog({
      title: "Delete subscription?",
      message: `"${name}" will be removed permanently. This cannot be undone.`,
      confirmLabel: "Delete",
      danger: true,
    });
    if (!confirmed) {
      return;
    }
    runAction(() => deleteSubscription(id), { id });
  });
  actions.append(nameFor(deleteButton, "Delete"));

  const item = el("li", "sub-item");
  item.dataset.id = id; // lets the page find this row again after a redraw
  item.append(info, actions);
  return item;
}

function createSampleNotice(count, runAction) {
  const notice = el("div", "notice");
  notice.append(
    el("p", "notice-text", `You are viewing sample data (${count} demo subscriptions).`),
    createButton("Clear sample data", "btn", async () => {
      const confirmed = await confirmDialog({
        title: "Clear sample data?",
        message: "All sample subscriptions will be removed. Ones you added yourself are kept.",
        confirmLabel: "Clear sample data",
        danger: true,
      });
      if (!confirmed) {
        return;
      }
      // The notice disappears, so focus goes to the page title (see runAction).
      runAction(clearSampleData, {});
    })
  );
  return notice;
}

// ---------- The page ----------

// Set by the form after saving, and used once the next time the list is drawn.
let focusOnNextRender = null;

export function focusSubscriptionOnNextRender(id) {
  focusOnNextRender = id;
}

export function renderSubscriptionList(container) {
  // tabIndex -1: the title can receive focus from code (as a fallback place
  // for keyboard focus), but Tab does not stop on it.
  const pageTitle = el("h2", "page-title", "Subscriptions");
  pageTitle.tabIndex = -1;

  const header = el("div", "page-header");
  header.append(
    pageTitle,
    createLink("+ Add subscription", "btn btn-primary", "#/subscriptions/new")
  );

  // The controls are created once. Re-creating them on every keystroke would
  // make the search box lose focus, so only the parts below them are redrawn.
  const search = el("input", "control control-search");
  search.type = "search";
  search.placeholder = "Search by name or category";
  search.setAttribute("aria-label", "Search subscriptions");
  search.value = filters.search;
  search.addEventListener("input", () => {
    filters.search = search.value;
    update();
  });

  const statusSelect = createSelect("Filter by status", STATUS_OPTIONS, filters.status, (value) => {
    filters.status = value;
    update();
  });

  const categorySelect = createSelect("Filter by category", [], filters.category, (value) => {
    filters.category = value;
    update();
  });

  const sortSelect = createSelect("Sort subscriptions", SORT_OPTIONS, filters.sort, (value) => {
    filters.sort = value;
    update();
  });

  const toolbar = el("div", "toolbar");
  toolbar.append(search, statusSelect, categorySelect, sortSelect);

  const noticeSlot = el("div");
  const summary = el("p", "result-summary");
  const listCard = el("section", "card");

  // Shown when a change could not be saved (for example, storage is full).
  // It sits outside the redrawn parts, so redrawing does not erase it.
  const errorBox = el("p", "form-error page-error");
  errorBox.setAttribute("role", "alert"); // announced by screen readers
  errorBox.hidden = true;

  const getRows = () => [...listCard.querySelectorAll(".sub-item")];

  // Runs a data change, shows a message if it fails, then redraws either way.
  // Redrawing replaces every button, so the one that was pressed no longer
  // exists and keyboard focus would jump to the top of the page. `focusHint`
  // says where focus should go afterwards: { id, status } of the row that was
  // used (status = the status that row had before the change).
  function runAction(action, focusHint) {
    const rowIndexBefore = getRows().findIndex((row) => row.dataset.id === focusHint.id);

    errorBox.hidden = true;
    try {
      action();
    } catch (error) {
      errorBox.textContent = `Something went wrong: ${error.message}`;
      errorBox.hidden = false;
    }
    update();

    focusAfterUpdate(focusHint, rowIndexBefore);
  }

  // Picks the most sensible element to focus after a redraw:
  // 1. The same row's button that sets its old status again (Pause -> Resume),
  //    or the row's first status button if there is no exact match.
  // 2. If the row is gone (deleted, or hidden by a filter): the row now in the
  //    same position, or the last row if it was at the end.
  // 3. Otherwise (empty list, or no row involved): the page title.
  function focusAfterUpdate({ id, status }, rowIndexBefore) {
    const rows = getRows();
    const sameRow = rows.find((row) => row.dataset.id === id);
    let target = null;

    if (sameRow) {
      const statusButtons = [...sameRow.querySelectorAll("button[data-status]")];
      target =
        statusButtons.find((button) => button.dataset.status === status) ?? statusButtons[0];
    } else if (rowIndexBefore >= 0 && rows.length > 0) {
      const neighbour = rows[Math.min(rowIndexBefore, rows.length - 1)];
      target = neighbour.querySelector(".btn"); // its Edit link
    }

    (target ?? pageTitle).focus();
  }

  // Re-reads the data and redraws everything that can change.
  function update() {
    const today = new Date();
    const subscriptions = getAllSubscriptions();

    const sampleCount = subscriptions.filter((subscription) => subscription.isSample).length;
    noticeSlot.replaceChildren(
      ...(sampleCount > 0 ? [createSampleNotice(sampleCount, runAction)] : [])
    );

    // Categories come from the data. Reset the filter if its category is gone.
    const categories = [...new Set(subscriptions.map((subscription) => subscription.category))].sort(
      (a, b) => a.localeCompare(b)
    );
    if (filters.category !== "all" && !categories.includes(filters.category)) {
      filters.category = "all";
    }
    // Saved here, after any reset above, so every change is covered in one place.
    saveListPreferences(filters);
    setSelectOptions(
      categorySelect,
      [
        { value: "all", label: "All categories" },
        ...categories.map((category) => ({ value: category, label: category })),
      ],
      filters.category
    );

    const visible = buildRows(subscriptions, today)
      .filter(matchesFilters)
      .sort(comparers[filters.sort]);

    summary.textContent =
      subscriptions.length === 0 ? "" : `Showing ${visible.length} of ${subscriptions.length}`;

    if (visible.length === 0) {
      listCard.replaceChildren(
        el(
          "p",
          "empty-text",
          subscriptions.length === 0
            ? "No subscriptions yet."
            : "No subscriptions match your filters."
        )
      );
      return;
    }

    const list = el("ul", "sub-list");
    for (const row of visible) {
      list.append(createRow(row, today, runAction));
    }
    listCard.replaceChildren(list);
  }

  update();
  container.replaceChildren(header, errorBox, noticeSlot, toolbar, summary, listCard);

  // Back from saving: focus that subscription's Edit link. If a filter hides it,
  // nothing is focused here and the router falls back to the page title.
  if (focusOnNextRender !== null) {
    const row = getRows().find((item) => item.dataset.id === focusOnNextRender);
    focusOnNextRender = null;
    row?.querySelector(".btn").focus(); // the first .btn in a row is Edit
  }
}