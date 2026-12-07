import { DEFAULT_CURRENCY, UPCOMING_WINDOW_DAYS } from "../constants.js";
import { getAllSubscriptions } from "../subscriptions.js";
import {
  getTotalMonthlyCost,
  getTotalAnnualCost,
  getUpcomingPayments,
  getSpendingByCategory,
  getTopSubscriptions,
  getMonthlyForecast,
} from "../calculations.js";
import {
  formatMoney,
  formatDate,
  formatMonth,
  formatDaysUntil,
  formatPercent,
} from "../format.js";
import { el } from "./dom.js";

const TOP_SUBSCRIPTION_COUNT = 5;

function createStatCard(label, value, hint) {
  const card = el("article", "card");
  card.append(el("p", "stat-label", label), el("p", "stat-value", value));
  if (hint) {
    card.append(el("p", "stat-hint", hint));
  }
  return card;
}

function createUpcomingCard(payments, today) {
  const card = el("section", "card");
  card.append(
    el("h2", "card-title", `Upcoming payments · next ${UPCOMING_WINDOW_DAYS} days`)
  );

  if (payments.length === 0) {
    card.append(el("p", "empty-text", "No payments due in this period."));
    return card;
  }

  const list = el("ul", "payment-list");
  for (const { subscription, date, daysUntil } of payments) {
    const info = el("div", "payment-info");
    info.append(
      el("span", "payment-name", subscription.name),
      el(
        "span",
        "payment-date",
        `${formatDate(date, today)} · ${formatDaysUntil(daysUntil)}`
      )
    );

    const item = el("li", "payment-item");
    item.append(
      info,
      el(
        "span",
        "payment-amount",
        formatMoney(subscription.priceCents, subscription.currency)
      )
    );
    list.append(item);
  }

  card.append(list);
  return card;
}

// A simple bar chart. Each row is { label, amount, share }: label and amount
// are text on top, and share (0 to 1) sets the length of the bar below.
// The bar is decoration only (aria-hidden): the amount is already in the text.
// compact: true puts label, bar and amount on one line (see styles.css).
function createBarList(rows, { compact = false } = {}) {
  const list = el("ul", compact ? "bar-list bar-list-compact" : "bar-list");

  for (const { label, amount, share } of rows) {
    const header = el("div", "bar-header");
    header.append(el("span", "bar-label", label), el("span", "bar-amount", amount));

    const track = el("div", "bar-track");
    track.setAttribute("aria-hidden", "true");
    // No fill at all for zero: the style gives every fill a visible minimum width.
    if (share > 0) {
      const fill = el("div", "bar-fill");
      // The inline style is the one place the width needs a computed value.
      fill.style.width = `${(share * 100).toFixed(1)}%`;
      track.append(fill);
    }

    const item = el("li");
    item.append(header, track);
    list.append(item);
  }

  return list;
}

function createForecastCard(forecast, today) {
  const card = el("section", "card forecast-card");
  card.append(el("h2", "card-title", "Payments · next 12 months"));

  if (forecast.every((month) => month.total === 0)) {
    card.append(el("p", "empty-text", "Nothing to pay in this period."));
    return card;
  }

  card.append(
    createBarList(
      forecast.map(({ monthStart, total, share }, index) => {
        const month = formatMonth(monthStart, today);
        return {
          // The first month only counts what is still to be paid.
          label: index === 0 ? `Rest of ${month}` : month,
          amount: formatMoney(total, DEFAULT_CURRENCY),
          share,
        };
      }),
      { compact: true }
    )
  );
  return card;
}

function createCategoryCard(categories) {
  const card = el("section", "card");
  card.append(el("h2", "card-title", "Spending by category"));

  if (categories.length === 0) {
    card.append(el("p", "empty-text", "No active subscriptions yet."));
    return card;
  }

  card.append(
    createBarList(
      categories.map(({ category, monthlyCost, share }) => ({
        label: category,
        amount: `${formatMoney(monthlyCost, DEFAULT_CURRENCY)} / month · ${formatPercent(share)}`,
        share,
      }))
    )
  );
  return card;
}

function createTopCard(top) {
  const card = el("section", "card");
  card.append(el("h2", "card-title", "Most expensive subscriptions"));

  if (top.length === 0) {
    card.append(el("p", "empty-text", "No active subscriptions yet."));
    return card;
  }

  const list = el("ol", "payment-list");
  for (const { subscription, annualCost, monthlyCost } of top) {
    const info = el("div", "payment-info");
    info.append(
      el("span", "payment-name", subscription.name),
      el(
        "span",
        "payment-date",
        `${formatMoney(monthlyCost, subscription.currency)} / month`
      )
    );

    const item = el("li", "payment-item");
    item.append(
      info,
      el(
        "span",
        "payment-amount",
        `${formatMoney(annualCost, subscription.currency)} / year`
      )
    );
    list.append(item);
  }

  card.append(list);
  return card;
}

// Draws the whole dashboard into `container`, replacing what was there.
export function renderDashboard(container) {
  const subscriptions = getAllSubscriptions();
  const today = new Date();

  const activeCount = subscriptions.filter(
    (subscription) => subscription.status === "active"
  ).length;

  // One calculation feeds both the "next payment" card and the list.
  const allUpcoming = getUpcomingPayments(subscriptions, Infinity, today);
  const next = allUpcoming[0];
  const inWindow = allUpcoming.filter(
    (payment) => payment.daysUntil <= UPCOMING_WINDOW_DAYS
  );

  const statGrid = el("section", "stat-grid");
  statGrid.append(
    createStatCard(
      "Monthly spending",
      formatMoney(getTotalMonthlyCost(subscriptions), DEFAULT_CURRENCY)
    ),
    createStatCard(
      "Annual spending",
      formatMoney(getTotalAnnualCost(subscriptions), DEFAULT_CURRENCY)
    ),
    createStatCard(
      "Active subscriptions",
      String(activeCount),
      `${subscriptions.length} in total`
    ),
    createStatCard(
      "Next payment",
      next ? next.subscription.name : "None",
      next
        ? `${formatDate(next.date, today)} · ${formatDaysUntil(next.daysUntil)}`
        : "No active subscriptions"
    )
  );

  const lowerGrid = el("div", "dashboard-grid");
  lowerGrid.append(
    createCategoryCard(getSpendingByCategory(subscriptions)),
    createTopCard(getTopSubscriptions(subscriptions, TOP_SUBSCRIPTION_COUNT))
  );

  // Not shown on screen (the cards speak for themselves), but it gives screen
  // reader users a title, and the router a place to put focus.
  const pageTitle = el("h2", "page-title visually-hidden", "Dashboard");

  container.replaceChildren(
    pageTitle,
    statGrid,
    createUpcomingCard(inWindow, today),
    createForecastCard(getMonthlyForecast(subscriptions, today), today),
    lowerGrid
  );
}