// Tests for the parts of SubTrack that do not need a browser.
// Run from the project folder with:  bun tests/run-tests.mjs

// assert is built in. The "strict" version compares with ===, so the number
// 999 and the text "999" are not treated as equal.
import assert from "node:assert/strict";
import { parsePriceToCents, centsToInputValue } from "../js/money.js";
import {
  parseISODate,
  formatISODate,
  addDays,
  addMonths,
  daysBetween,
} from "../js/dates.js";
import {
  getAnnualCost,
  getMonthlyCost,
  getTotalAnnualCost,
  getTotalMonthlyCost,
  getNextPaymentDate,
  getUpcomingPayments,
  getSpendingByCategory,
  getTopSubscriptions,
  getMonthlyForecast,
} from "../js/calculations.js";
import {
  loadListPreferences,
  saveListPreferences,
  PREFERENCES_KEY,
} from "../js/preferences.js";

// ---------- Test helper ----------

let passed = 0;
let failed = 0;

// Runs one test. A failed assertion throws an error, which is caught here so
// that the remaining tests still run.
function test(name, run) {
  try {
    run();
    passed++;
  } catch (error) {
    failed++;
    console.log(`FAIL: ${name}`);
    console.log(error.message);
  }
}

// ---------- money.js ----------

test("parses prices with a dot or a comma", () => {
  assert.equal(parsePriceToCents("9.99"), 999);
  assert.equal(parsePriceToCents("9,99"), 999);
});

test("fills in missing decimals", () => {
  assert.equal(parsePriceToCents("10"), 1000);
  assert.equal(parsePriceToCents("9.5"), 950);
  assert.equal(parsePriceToCents("0.5"), 50);
});

test("does not lose a cent to floating-point math", () => {
  // 19.99 * 100 would give 1998.9999999999998.
  assert.equal(parsePriceToCents("19.99"), 1999);
});

test("accepts zero, surrounding spaces and the largest price", () => {
  assert.equal(parsePriceToCents("0"), 0);
  assert.equal(parsePriceToCents("  12.30  "), 1230);
  assert.equal(parsePriceToCents("999999.99"), 99999999);
});

test("rejects text that is not a valid price", () => {
  const invalid = ["", "abc", "€5", "-5", ".5", "9.", "9.999", "1,299.99", "1000000"];
  for (const text of invalid) {
    // The third argument names the input that failed.
    assert.equal(parsePriceToCents(text), null, `"${text}" should be rejected`);
  }
});

test("turns cents back into input text", () => {
  assert.equal(centsToInputValue(1299), "12.99");
  assert.equal(centsToInputValue(1000), "10.00");
  assert.equal(centsToInputValue(50), "0.50");
  assert.equal(centsToInputValue(5), "0.05");
  assert.equal(centsToInputValue(0), "0.00");
});

// ---------- dates.js ----------

test("reads a date as local time and writes it back unchanged", () => {
  const date = parseISODate("2026-01-15");
  assert.equal(date.getFullYear(), 2026);
  assert.equal(date.getMonth(), 0); // January is month 0
  assert.equal(date.getDate(), 15);
  assert.equal(date.getHours(), 0);
  assert.equal(formatISODate(date), "2026-01-15");
});

test("accepts 29 February only in a leap year", () => {
  assert.equal(formatISODate(parseISODate("2028-02-29")), "2028-02-29");
  assert.throws(() => parseISODate("2027-02-29"));
});

test("rejects dates that do not exist or are badly written", () => {
  const invalid = ["", "2026-02-31", "2026-13-01", "2026-00-10", "2026-1-5", "15.01.2026"];
  for (const text of invalid) {
    // assert.throws passes only if the function throws an error.
    assert.throws(() => parseISODate(text), `"${text}" should be rejected`);
  }
});

test("adds days across month and year boundaries", () => {
  assert.equal(formatISODate(addDays(parseISODate("2026-12-28"), 7)), "2027-01-04");
  assert.equal(formatISODate(addDays(parseISODate("2026-03-01"), -1)), "2026-02-28");
});

test("adding months stops at the end of a shorter month", () => {
  const add = (start, months) => formatISODate(addMonths(parseISODate(start), months));
  assert.equal(add("2026-01-31", 1), "2026-02-28");
  assert.equal(add("2028-01-31", 1), "2028-02-29");
  assert.equal(add("2026-01-31", 2), "2026-03-31");
  assert.equal(add("2026-11-30", 3), "2027-02-28");
});

test("counts calendar days, also across clock changes", () => {
  const between = (from, to) => daysBetween(parseISODate(from), parseISODate(to));
  assert.equal(between("2026-01-01", "2026-01-01"), 0);
  assert.equal(between("2026-01-02", "2026-01-01"), -1);
  // The EU moves its clocks on these weekends.
  assert.equal(between("2026-03-28", "2026-03-30"), 2);
  assert.equal(between("2026-10-24", "2026-10-26"), 2);
  // The time of day is ignored.
  assert.equal(daysBetween(new Date(2026, 0, 1, 23, 59), new Date(2026, 0, 2, 0, 1)), 1);
});

// ---------- calculations.js ----------

// A valid subscription. A test passes only the fields it cares about.
function makeSubscription(changes) {
  return {
    id: "test",
    name: "Test",
    priceCents: 1000,
    currency: "EUR",
    billingCycle: "monthly",
    startDate: "2026-01-15",
    category: "Other",
    status: "active",
    notes: "",
    ...changes,
  };
}

test("calculates annual and monthly cost for every billing cycle", () => {
  // [cycle, annual cents, monthly cents] for a price of 10.00
  const expected = [
    ["weekly", 52000, 4333],
    ["monthly", 12000, 1000],
    ["quarterly", 4000, 333],
    ["semiannual", 2000, 167],
    ["annual", 1000, 83],
  ];
  for (const [billingCycle, annual, monthly] of expected) {
    const subscription = makeSubscription({ billingCycle });
    assert.equal(getAnnualCost(subscription), annual, billingCycle);
    assert.equal(getMonthlyCost(subscription), monthly, billingCycle);
  }
});

test("rejects an unknown billing cycle", () => {
  assert.throws(() => getAnnualCost(makeSubscription({ billingCycle: "daily" })));
  // Every object has a "toString", so this checks the lookup is careful.
  assert.throws(() => getAnnualCost(makeSubscription({ billingCycle: "toString" })));
});

test("totals count active subscriptions only", () => {
  const subscriptions = [
    makeSubscription({}),
    makeSubscription({ status: "paused" }),
    makeSubscription({ status: "cancelled" }),
  ];
  assert.equal(getTotalAnnualCost(subscriptions), 12000);
  assert.equal(getTotalMonthlyCost(subscriptions), 1000);
  assert.equal(getTotalAnnualCost([]), 0);
});

test("rounds the monthly total once, not per subscription", () => {
  const yearly = makeSubscription({ billingCycle: "annual" });
  // 2000 / 12 = 166.67, which rounds to 167. Rounding each one first would
  // give 83 + 83 = 166, and so would rounding the total down.
  assert.equal(getTotalMonthlyCost([yearly, yearly]), 167);
});

// Next payment date as text, so it is easy to compare.
function nextPayment(billingCycle, startDate, today) {
  const subscription = makeSubscription({ billingCycle, startDate });
  return formatISODate(getNextPaymentDate(subscription, parseISODate(today)));
}

test("monthly payments return to the 31st after a short month", () => {
  assert.equal(nextPayment("monthly", "2026-01-31", "2026-02-01"), "2026-02-28");
  assert.equal(nextPayment("monthly", "2026-01-31", "2026-03-01"), "2026-03-31");
  assert.equal(nextPayment("monthly", "2026-01-31", "2028-02-01"), "2028-02-29");
});

test("finds the next payment for the other billing cycles", () => {
  assert.equal(nextPayment("weekly", "2026-01-01", "2026-01-09"), "2026-01-15");
  assert.equal(nextPayment("quarterly", "2025-11-30", "2026-01-01"), "2026-02-28");
  assert.equal(nextPayment("semiannual", "2026-08-31", "2026-09-01"), "2027-02-28");
});

test("yearly payments from 29 February follow leap years", () => {
  assert.equal(nextPayment("annual", "2028-02-29", "2028-03-01"), "2029-02-28");
  assert.equal(nextPayment("annual", "2028-02-29", "2031-03-01"), "2032-02-29");
});

test("a payment due today or a future start date counts as next", () => {
  assert.equal(nextPayment("monthly", "2026-01-15", "2026-03-15"), "2026-03-15");
  assert.equal(nextPayment("monthly", "2026-06-10", "2026-03-15"), "2026-06-10");

  // Late in the evening, today's payment is still today's.
  const subscription = makeSubscription({ startDate: "2026-01-15" });
  const evening = new Date(2026, 2, 15, 23, 59);
  assert.equal(formatISODate(getNextPaymentDate(subscription, evening)), "2026-03-15");
});

test("lists upcoming payments in the window, soonest first", () => {
  const subscriptions = [
    makeSubscription({ name: "Day 30", startDate: "2026-03-31" }),
    makeSubscription({ name: "Day 31", startDate: "2026-04-01" }),
    makeSubscription({ name: "Beta", startDate: "2026-03-11" }),
    makeSubscription({ name: "Alpha", startDate: "2026-03-11" }),
    makeSubscription({ name: "Paused", startDate: "2026-03-02", status: "paused" }),
  ];
  const payments = getUpcomingPayments(subscriptions, 30, parseISODate("2026-03-01"));

  // deepEqual compares the contents of arrays and objects.
  assert.deepEqual(
    payments.map((payment) => [payment.subscription.name, payment.daysUntil]),
    [["Alpha", 10], ["Beta", 10], ["Day 30", 30]]
  );
});

test("groups spending by category, largest first", () => {
  const result = getSpendingByCategory([
    makeSubscription({ category: "Gaming", priceCents: 500 }),
    makeSubscription({ category: "Streaming", priceCents: 1000 }),
    makeSubscription({ category: "Streaming", priceCents: 500 }),
    makeSubscription({ category: "Software", status: "paused" }),
  ]);
  assert.deepEqual(result, [
    { category: "Streaming", annualCost: 18000, monthlyCost: 1500, share: 0.75 },
    { category: "Gaming", annualCost: 6000, monthlyCost: 500, share: 0.25 },
  ]);
});

test("gives a share of 0 when everything is free", () => {
  const [entry] = getSpendingByCategory([makeSubscription({ priceCents: 0 })]);
  assert.equal(entry.share, 0);
});

test("picks the most expensive active subscriptions by annual cost", () => {
  const top = getTopSubscriptions(
    [
      makeSubscription({ name: "Cheap", priceCents: 100 }),
      makeSubscription({ name: "Yearly", priceCents: 9000, billingCycle: "annual" }),
      makeSubscription({ name: "Monthly", priceCents: 1000 }),
      makeSubscription({ name: "Paused", priceCents: 99999, status: "paused" }),
    ],
    2
  );
  assert.deepEqual(
    top.map((entry) => entry.subscription.name),
    ["Monthly", "Yearly"]
  );
});

// ---------- Forecast ----------

// The 12 monthly totals as seen on 8 December 2026. Index 0 is December.
function forecastTotals(...subscriptions) {
  const forecast = getMonthlyForecast(subscriptions, parseISODate("2026-12-08"));
  return forecast.map((month) => month.total);
}

test("forecast covers 12 months starting with the current one", () => {
  const months = getMonthlyForecast([], parseISODate("2026-12-08")).map((month) =>
    formatISODate(month.monthStart)
  );
  assert.equal(months.length, 12);
  assert.equal(months[0], "2026-12-01");
  assert.equal(months[1], "2027-01-01");
  assert.equal(months[11], "2027-11-01");
});

test("forecast counts the current month from today on", () => {
  const dueOn = (startDate) => forecastTotals(makeSubscription({ startDate }))[0];
  assert.equal(dueOn("2026-01-07"), 0); // yesterday
  assert.equal(dueOn("2026-01-08"), 1000); // today
  assert.equal(dueOn("2026-01-09"), 1000); // tomorrow
});

test("forecast puts a yearly price in its payment month only", () => {
  const yearly = makeSubscription({
    billingCycle: "annual",
    priceCents: 9000,
    startDate: "2026-03-20",
  });
  assert.deepEqual(forecastTotals(yearly), [0, 0, 0, 9000, 0, 0, 0, 0, 0, 0, 0, 0]);
});

test("forecast places quarterly payments every third month", () => {
  const quarterly = makeSubscription({ billingCycle: "quarterly", startDate: "2026-01-31" });
  assert.deepEqual(
    forecastTotals(quarterly),
    [0, 1000, 0, 0, 1000, 0, 0, 1000, 0, 0, 1000, 0]
  );
});

test("forecast counts five weekly payments in a longer month", () => {
  const weekly = makeSubscription({
    billingCycle: "weekly",
    priceCents: 100,
    startDate: "2026-12-08",
  });
  const totals = forecastTotals(weekly);
  assert.equal(totals[0], 400); // December: 8, 15, 22, 29
  assert.equal(totals[3], 500); // March: 2, 9, 16, 23, 30
});

test("forecast keeps one payment a month for the 31st", () => {
  const monthly = makeSubscription({ startDate: "2026-01-31" });
  assert.deepEqual(forecastTotals(monthly), Array(12).fill(1000));
});

test("forecast starts counting at a future start date", () => {
  const later = makeSubscription({ startDate: "2027-02-10" });
  assert.deepEqual(forecastTotals(later).slice(0, 4), [0, 0, 1000, 1000]);

  const tooFar = makeSubscription({ startDate: "2027-12-01" });
  assert.deepEqual(forecastTotals(tooFar), Array(12).fill(0));
});

test("forecast ignores paused and cancelled subscriptions", () => {
  const paused = makeSubscription({ status: "paused" });
  const cancelled = makeSubscription({ status: "cancelled" });
  assert.deepEqual(forecastTotals(paused, cancelled), Array(12).fill(0));
});

test("forecast shares compare each month with the most expensive one", () => {
  const forecast = getMonthlyForecast(
    [
      makeSubscription({ startDate: "2026-01-15" }),
      makeSubscription({ billingCycle: "annual", priceCents: 3000, startDate: "2026-01-10" }),
    ],
    parseISODate("2026-12-08")
  );
  assert.equal(forecast[1].total, 4000); // January has both
  assert.equal(forecast[1].share, 1);
  assert.equal(forecast[2].share, 0.25);

  // With nothing to pay there is no division by zero.
  assert.equal(getMonthlyForecast([], parseISODate("2026-12-08"))[0].share, 0);
});

// ---------- preferences.js ----------

// Bun has no browser storage, so this stands in for it. A Map holds the values.
function useFakeStorage(initial = {}) {
  const values = new Map(Object.entries(initial));
  globalThis.localStorage = {
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, String(value)),
  };
  return values;
}

const defaultPreferences = { status: "all", category: "all", sort: "name" };

test("uses default list preferences when nothing is saved", () => {
  useFakeStorage();
  assert.deepEqual(loadListPreferences(), defaultPreferences);
});

test("remembers status, category and sorting, but not the search", () => {
  const values = useFakeStorage();
  saveListPreferences({ search: "net", status: "paused", category: "Gaming", sort: "cost" });
  assert.deepEqual(loadListPreferences(), {
    status: "paused",
    category: "Gaming",
    sort: "cost",
  });
  assert.equal(values.get(PREFERENCES_KEY).includes("net"), false);
});

test("replaces damaged or unknown preferences with defaults", () => {
  for (const saved of ["{broken", "null", "5", '{"status":"x","category":7,"sort":"toString"}']) {
    useFakeStorage({ [PREFERENCES_KEY]: saved });
    assert.deepEqual(loadListPreferences(), defaultPreferences, saved);
  }
});

test("works when storage is blocked", () => {
  const blocked = () => {
    throw new Error("blocked");
  };
  globalThis.localStorage = { getItem: blocked, setItem: blocked };
  assert.deepEqual(loadListPreferences(), defaultPreferences);
  // Passes as long as saving does not throw.
  saveListPreferences(defaultPreferences);
});

// ---------- Summary ----------

console.log(`${passed} passed, ${failed} failed`);
// A non-zero exit code tells other tools that something failed.
process.exitCode = failed === 0 ? 0 : 1;
