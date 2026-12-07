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
import {
  FIELD_LIMITS,
  validateSubscriptionFields,
  validateSubscription,
} from "../js/validation.js";
import { createBackup, parseBackup, MAX_BACKUP_BYTES } from "../js/backup.js";
import { MAX_PRICE_CENTS } from "../js/constants.js";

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

// ---------- validation.js ----------

test("accepts a valid subscription", () => {
  assert.deepEqual(validateSubscriptionFields(makeSubscription({})), {});
  assert.deepEqual(validateSubscription(makeSubscription({ isSample: true })), []);
});

test("accepts values exactly at the limits", () => {
  const atLimit = makeSubscription({
    name: "x".repeat(FIELD_LIMITS.name),
    category: "x".repeat(FIELD_LIMITS.category),
    notes: "x".repeat(FIELD_LIMITS.notes),
    priceCents: 0,
  });
  assert.deepEqual(validateSubscription(atLimit), []);
});

test("reports each invalid field under its own name", () => {
  // [field, bad value]
  const cases = [
    ["name", ""],
    ["name", "   "],
    ["name", "x".repeat(FIELD_LIMITS.name + 1)],
    ["priceCents", -1],
    ["priceCents", 9.5],
    ["priceCents", "100"],
    ["priceCents", NaN],
    ["currency", "eur"],
    ["currency", "EU"],
    ["billingCycle", "daily"],
    ["startDate", "2026-02-31"],
    ["startDate", ""],
    ["category", ""],
    ["category", "x".repeat(FIELD_LIMITS.category + 1)],
    ["status", "stopped"],
    ["notes", null],
    ["notes", "x".repeat(FIELD_LIMITS.notes + 1)],
  ];
  for (const [field, value] of cases) {
    const errors = validateSubscriptionFields(makeSubscription({ [field]: value }));
    // Only the broken field is reported, and nothing else.
    assert.deepEqual(Object.keys(errors), [field], `${field}: ${value}`);
  }
});

test("checks the id, the sample flag and that it is an object", () => {
  assert.equal(validateSubscription(makeSubscription({ id: "" })).length, 1);
  assert.equal(validateSubscription(makeSubscription({ isSample: "yes" })).length, 1);
  for (const value of [null, undefined, "text", 5, []]) {
    assert.deepEqual(validateSubscription(value), ["Subscription must be an object."]);
  }
});

// ---------- backup.js ----------

// The text of a backup file holding these subscriptions.
function backupText(subscriptions) {
  return JSON.stringify(createBackup(subscriptions));
}

test("a backup can be read back unchanged", () => {
  const subscriptions = [makeSubscription({ id: "a" }), makeSubscription({ id: "b" })];
  assert.deepEqual(parseBackup(backupText(subscriptions)), subscriptions);
  assert.deepEqual(parseBackup(backupText([])), []);
});

test("rejects files that are not a supported backup", () => {
  const valid = createBackup([]);
  assert.throws(() => parseBackup("{broken"), /not valid JSON/);
  assert.throws(() => parseBackup("null"), /not a SubTrack backup/);
  assert.throws(() => parseBackup(JSON.stringify({ ...valid, app: "other" })), /not a SubTrack/);
  assert.throws(
    () => parseBackup(JSON.stringify({ ...valid, subscriptions: {} })),
    /not a SubTrack/
  );
  assert.throws(() => parseBackup(JSON.stringify({ ...valid, version: 2 })), /does not support/);
  assert.throws(() => parseBackup(backupText(Array(5001).fill({}))), /more than 5000/);
});

test("imports nothing if one entry is invalid, duplicated or not in euros", () => {
  const good = makeSubscription({ id: "a" });
  const second = (changes) => backupText([good, makeSubscription({ id: "b", ...changes })]);

  assert.throws(() => parseBackup(second({ priceCents: -1 })), /Item 2: Price/);
  assert.throws(() => parseBackup(second({ id: "a" })), /Item 2: duplicate ID/);
  assert.throws(() => parseBackup(second({ currency: "USD" })), /Item 2: currency is USD/);
});

test("rejects a price above what the form accepts", () => {
  const priced = (priceCents) => backupText([makeSubscription({ priceCents })]);
  assert.equal(parseBackup(priced(MAX_PRICE_CENTS)).length, 1);
  assert.throws(() => parseBackup(priced(MAX_PRICE_CENTS + 1)), /Item 1: price is above/);
});

test("the form and import agree on the largest price", () => {
  const text = centsToInputValue(MAX_PRICE_CENTS);
  assert.equal(parsePriceToCents(text), MAX_PRICE_CENTS);
  assert.equal(parsePriceToCents(centsToInputValue(MAX_PRICE_CENTS + 1)), null);
});

test("the largest list import allows, with full notes, is not too big a file", () => {
  const subscriptions = Array.from({ length: 5000 }, (_, index) =>
    makeSubscription({
      id: `id-${index}`,
      name: "x".repeat(FIELD_LIMITS.name),
      category: "x".repeat(FIELD_LIMITS.category),
      notes: "x".repeat(FIELD_LIMITS.notes),
    })
  );
  // Written the same way as the Data page exports it, and measured in bytes.
  const file = JSON.stringify(createBackup(subscriptions), null, 2);
  assert.ok(new TextEncoder().encode(file).length <= MAX_BACKUP_BYTES);
});

test("lists only the first five problems", () => {
  const invalid = Array.from({ length: 7 }, (_, index) =>
    makeSubscription({ id: `id-${index}`, name: "" })
  );
  assert.throws(() => parseBackup(backupText(invalid)), /Item 5.*\(and 2 more\)/);
});

test("drops unknown fields and trims text on import", () => {
  const messy = makeSubscription({
    name: "  Netflix ",
    category: " Streaming ",
    notes: " family plan ",
    extra: "not wanted",
  });
  const [imported] = parseBackup(backupText([messy]));
  assert.equal(imported.name, "Netflix");
  assert.equal(imported.category, "Streaming");
  assert.equal(imported.notes, "family plan");
  assert.equal("extra" in imported, false);
});

// ---------- storage.js ----------

// storage.js remembers whether it has found damaged data. Adding a different
// "?..." to the path makes JavaScript load a separate copy with fresh memory.
// `saved` is the raw text already in storage; failWrites makes writing throw.
let storageCopies = 0;
async function setUpStorage(saved, { failWrites = false } = {}) {
  const storage = await import(`../js/storage.js?copy=${storageCopies++}`);
  const values = new Map();
  if (saved !== undefined) {
    values.set(storage.STORAGE_KEY, saved);
  }
  globalThis.localStorage = {
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => {
      if (failWrites) {
        // The name browsers use for the "out of space" error.
        throw Object.assign(new Error("full"), { name: "QuotaExceededError" });
      }
      values.set(key, String(value));
    },
    removeItem: (key) => values.delete(key),
  };
  return { storage, values };
}

const stored = (subscriptions) => JSON.stringify({ version: 1, subscriptions });

// The damaged-data warnings are expected here and would clutter the output.
console.warn = () => {};

// Setting up is asynchronous (it imports a file), so each case is prepared with
// `await` first and then checked by an ordinary test.
{
  const { storage } = await setUpStorage();
  test("starts empty when nothing has been saved", () => {
    assert.equal(storage.hasSavedData(), false);
    assert.deepEqual(storage.loadSubscriptions(), []);
    assert.equal(storage.wasDamagedDataFound(), false);
  });
}

{
  const { storage } = await setUpStorage();
  test("saves and loads subscriptions, including an empty list", () => {
    storage.saveSubscriptions([makeSubscription({})]);
    assert.deepEqual(storage.loadSubscriptions(), [makeSubscription({})]);
    storage.saveSubscriptions([]);
    assert.equal(storage.hasSavedData(), true);
    assert.deepEqual(storage.loadSubscriptions(), []);
  });
}

{
  const original = stored([makeSubscription({})]);
  const { storage, values } = await setUpStorage(original);
  test("refuses to save invalid or duplicate data and keeps the old data", () => {
    assert.throws(() => storage.saveSubscriptions([makeSubscription({ name: "" })]), /invalid/);
    assert.throws(
      () => storage.saveSubscriptions([makeSubscription({}), makeSubscription({})]),
      /duplicate id/
    );
    assert.throws(() => storage.saveSubscriptions("not a list"), /array/);
    assert.equal(values.get(storage.STORAGE_KEY), original);
  });
}

for (const damaged of ["{broken", "null", '{"version":99,"subscriptions":[]}']) {
  const { storage, values } = await setUpStorage(damaged);
  test(`backs up unreadable data: ${damaged}`, () => {
    assert.deepEqual(storage.loadSubscriptions(), []);
    assert.equal(storage.wasDamagedDataFound(), true);
    assert.equal(storage.wasDamagedDataBackedUp(), true);
    assert.equal(values.get(storage.BACKUP_KEY), damaged);
  });
}

{
  const damaged = stored([
    makeSubscription({ id: "a", name: "First" }),
    makeSubscription({ id: "a", name: "Second" }),
    makeSubscription({ id: "b", priceCents: -1 }),
  ]);
  const { storage, values } = await setUpStorage(damaged);
  test("skips invalid and duplicate entries, keeping the first", () => {
    const names = storage.loadSubscriptions().map((subscription) => subscription.name);
    assert.deepEqual(names, ["First"]);
    assert.equal(values.get(storage.BACKUP_KEY), damaged);
  });
}

{
  const { storage, values } = await setUpStorage("{broken", { failWrites: true });
  test("does not claim a backup that could not be written", () => {
    storage.loadSubscriptions();
    assert.equal(storage.wasDamagedDataFound(), true);
    assert.equal(storage.wasDamagedDataBackedUp(), false);
    assert.equal(values.has(storage.BACKUP_KEY), false);
    assert.equal(values.get(storage.STORAGE_KEY), "{broken");
  });
}

{
  const { storage } = await setUpStorage(undefined, { failWrites: true });
  test("reports full storage and failed saves", () => {
    assert.equal(storage.getStorageStatus(), "full");
    assert.throws(() => storage.saveSubscriptions([]), /Could not save/);
  });
}

{
  const { storage, values } = await setUpStorage();
  test("reports working storage and leaves no test value behind", () => {
    assert.equal(storage.getStorageStatus(), "ok");
    assert.equal(values.size, 0);
  });
}

{
  const { storage } = await setUpStorage();
  test("copes with storage that is blocked completely", () => {
    const blocked = () => {
      throw new Error("blocked");
    };
    globalThis.localStorage = { getItem: blocked, setItem: blocked, removeItem: blocked };
    assert.equal(storage.getStorageStatus(), "blocked");
    assert.equal(storage.hasSavedData(), false);
    assert.deepEqual(storage.loadSubscriptions(), []);
  });
}

// ---------- Summary ----------

console.log(`${passed} passed, ${failed} failed`);
// A non-zero exit code tells other tools that something failed.
process.exitCode = failed === 0 ? 0 : 1;
