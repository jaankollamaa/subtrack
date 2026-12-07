# SubTrack

A personal subscription tracker that shows what you spend on recurring payments and what is due next. It runs entirely in the browser: no backend, no account, no dependencies. Your data is stored in your browser's LocalStorage, and can be exported to and restored from a file.

SubTrack is a learning project built with plain HTML, CSS and JavaScript, with the goal of understanding the fundamentals (modules, state, dates, validation, persistence) instead of hiding them behind a framework.

![SubTrack dashboard showing spending totals, upcoming payments, a 12-month forecast and spending by category](docs/dashboard.png)

## Features

- **Dashboard** with monthly and annual spending, active subscription count, next payment, upcoming payments (next 30 days), a 12-month payment forecast, spending by category, and the most expensive subscriptions
- **Add, edit, pause, resume, cancel and delete** subscriptions
- **Billing cycles:** weekly, monthly, quarterly, every 6 months, yearly. Costs are shown per month and per year whatever the cycle
- **Next payment dates** calculated from the start date, including month-end and leap-year cases
- **Search, filters and sorting** by name, category, status, cost or next payment. The status filter, category filter and sort order are remembered between visits
- **Export and import** of all data as a JSON backup file, with validation before anything is replaced
- **Accessible confirmation dialogs** before anything is deleted or replaced, styled for both themes and usable with the keyboard (Escape cancels)
- **Storage warning:** a banner on every page explains when the browser blocks storage or storage is full, so changes cannot be saved, and when saved data was damaged, including whether a backup copy could be kept
- **Dark theme by default, with an optional light theme**, chosen with a sliding moon and sun switch and remembered between visits. Screen readers announce it as a switch, and it works with the keyboard
- **Responsive layout** for desktop and mobile
- **Visual effects** in plain CSS: coloured summary cards, gradient charts that grow in, cards that appear one after another, and button feedback. Animations are switched off for people who ask their system to reduce motion
- **Sample data** on first launch, which can be cleared without touching your own entries
- **Euro (€) only:** all amounts are in euros, and import rejects other currencies

## Getting started

No build step or installation is needed. The code uses ES modules, which browsers will not load when `index.html` is opened directly from disk, so it has to be served over HTTP.

**With VS Code:**

1. Install the **Live Server** extension.
2. Open the project folder in VS Code.
3. Right-click `index.html` and choose **Open with Live Server**.

**Or with any static server**, for example:

```
python -m http.server 8000
```

then open `http://localhost:8000`.

## Running the tests

The app itself needs nothing installed, but the tests need a JavaScript runtime. With [Bun](https://bun.sh), from the project folder:

```
bun tests/run-tests.mjs
```

The tests use no libraries. They cover price parsing (`money.js`), date handling including month ends and leap years (`dates.js`), costs, next payment dates, the monthly forecast and statistics (`calculations.js`), the rules for a valid subscription (`validation.js`), reading backup files (`backup.js`), saving, loading and damaged data (`storage.js`, with a stand-in for LocalStorage), and remembered list preferences (`preferences.js`). Tests pass fixed dates instead of using today, so they give the same result every day.

## Backing up your data

Open the **Data** page to export everything to a file named `subtrack-backup-YYYY-MM-DD.json`, and to restore from one. Importing **replaces** all current data with the contents of the file, after a confirmation. The file is checked first and is imported completely or not at all: if any entry is invalid, not in euros or priced above 999,999.99, nothing changes and the first problems are listed. Files over 20 MB or with more than 5,000 subscriptions are refused.

## How it works

### Project structure

```
subtrack/
├── index.html
├── docs/
│   └── dashboard.png        screenshot shown in this README
├── tests/
│   └── run-tests.mjs        tests for code that does not need a browser
├── css/
│   ├── styles.css           theme variables, layout, cards, charts, animations
│   └── forms.css            buttons, forms, dialog and data page styling
└── js/
    ├── main.js              entry point and router
    ├── constants.js         billing cycles, statuses, currency, locale
    ├── dates.js             date parsing and arithmetic
    ├── money.js             price text <-> cents conversion
    ├── validation.js        rules for what a valid subscription is
    ├── storage.js           reading and writing LocalStorage
    ├── preferences.js       remembered list filters and sorting
    ├── subscriptions.js     add / update / delete operations
    ├── backup.js            building and validating backup files
    ├── calculations.js      costs, next payment dates, statistics
    ├── sampleData.js        demo subscriptions for first launch
    ├── format.js            display formatting (money, dates, percentages)
    ├── theme.js             dark/light theme toggle
    └── ui/
        ├── dom.js               helpers for building elements and downloads
        ├── dialog.js            confirmation dialog
        ├── storageWarning.js    banner shown when data cannot be saved
        ├── dashboard.js         dashboard page
        ├── subscriptionList.js  list with search, filters, sorting
        ├── subscriptionForm.js  add and edit form
        └── dataPage.js          export and import page
```

The code is split into layers, and each file has one job:

- **Storage, validation and backup** know nothing about the screen.
- **Calculations** know nothing about storage or the screen.
- **Formatting** turns raw values into text and does no math.
- **The UI** only displays what the other layers return.

### Data model

Each subscription is a plain object:

```js
{
  id: "…",                 // unique, never changes
  name: "Netflix",
  priceCents: 1299,        // 12.99 EUR stored as an integer
  currency: "EUR",
  billingCycle: "monthly", // weekly | monthly | quarterly | semiannual | annual
  startDate: "2026-01-15", // a real payment date; later payments are calculated from it
  category: "Streaming",
  status: "active",        // active | paused | cancelled
  notes: "",
  isSample: true           // optional: marks demo data
}
```

A backup file wraps a list of these as `{ app: "subtrack", version: 1, exportedAt, subscriptions }`.

### Design decisions

- **Money is stored as integer cents.** JavaScript numbers are floating point (`0.1 + 0.2` is `0.30000000000000004`), and small errors add up across many subscriptions. Prices are parsed from text without floating-point math.
- **Annual cost is the base unit.** Every billing cycle fits a whole number of times into a year, so annual cost is always an exact number of cents. Monthly cost is derived from it with a single rounding step, so totals do not accumulate rounding errors.
- **Next payment dates are calculated, not stored.** A stored "next payment" would go stale. Instead, each payment is calculated from the original start date, so a subscription that started on the 31st returns to the 31st in months that have one (Jan 31, Feb 28, Mar 31, …).
- **The monthly forecast uses real payment dates, not averages.** A yearly price counts fully in the month it is paid. The forecast covers 12 calendar months, and the current month only counts payments from today on, matching the upcoming payments list. Paused and cancelled subscriptions are left out.
- **Dates are handled in local time.** `YYYY-MM-DD` strings are parsed manually, because `new Date("2026-01-15")` is interpreted as UTC and can land on the previous day in some time zones.
- **Stored data is validated on load.** Corrupted or hand-edited LocalStorage cannot crash the app: unreadable data is backed up and ignored, and invalid entries are skipped. If two entries share an id, only the first is kept, because saving refuses duplicate ids and the app could otherwise no longer save anything. When any of this happens, the app tries to copy the original data to the `subtrack:subscriptions:backup` key, and the warning banner says whether that worked. A copy is only reported after the write has succeeded; if it failed, the banner explains how to rescue the original before it is overwritten. The banner keeps appearing on each visit until the next save writes cleaned data. Data is saved in a versioned format so the model can change later.
- **Imported files are not trusted.** A backup is checked for size, format, version, every field of every entry, and duplicate ids before anything is replaced. Only known fields are copied, so extra data in a hand-edited file is dropped, and spaces around names, categories and notes are removed, the same cleanup the form does. Prices have the same upper limit as in the form; like the currency check, it applies to imports only, so that existing saved data is never dropped because of it. The 20 MB file limit is far above what an export can realistically produce, since LocalStorage holds only a few megabytes.
- **One currency (EUR).** Adding amounts in different currencies needs exchange rates, which would have to be typed in and kept current, or fetched from an outside service. Instead, import rejects other currencies. The check is made on import rather than in the general validation, which also runs on saved data and would leave such entries out as damaged. Each subscription still has a `currency` field, so support can be added later without changing the data model.
- **Category spelling is reused.** If a typed category matches a suggestion or another subscription's category apart from capital letters, the form uses the existing spelling, so "streaming" does not appear next to "Streaming". The subscription being edited is not compared with itself, so a category used only once can be re-capitalised.
- **List preferences are remembered, the search text is not.** An old search left in the box could make subscriptions seem to have disappeared. Preferences are stored separately from subscription data (`subtrack:list-preferences`), each value is checked when read, and anything unreadable simply falls back to the default.
- **User text is never inserted as HTML.** Elements are built with `textContent`, so a subscription name cannot inject markup.
- **Routing uses the URL hash** (`#/subscriptions`), which works with any static server and supports the back button.
- **Charts are plain HTML and CSS bars** rather than a charting library, to keep the project dependency-free.
- **Confirmations use the built-in `<dialog>` element** instead of the browser's `confirm()`, which cannot be styled. Opened with `showModal()`, the browser itself keeps keyboard focus inside the dialog, makes the page behind it unreachable, and closes it on Escape, so little custom code is needed. Focus starts on Cancel for destructive actions, returns to the button that opened the dialog, and leaving the page while a dialog is open counts as cancelling. Errors on the subscriptions page are shown as a message on the page rather than in a dialog.
- **Keyboard focus is placed deliberately after list actions.** The list is redrawn after every change, which replaces the button that was pressed. So the page moves focus to the button that undoes the change (Pause, then Resume), to the next row after a delete, or to the page title when nothing is left. Each row's buttons also have a label that includes the subscription's name ("Delete Netflix"), so screen reader users know which row a button belongs to.
- **Focus follows page changes.** Changing page replaces the content, which would leave keyboard focus nowhere. The router moves it to the new page's title (the dashboard's title is visually hidden but readable by screen readers). After saving the form, focus goes to the saved subscription's Edit button instead, or to the title if a filter hides it. The first page load leaves focus alone.
- **Storage is checked once at startup.** The app tries to write and remove a test value, because some browsers allow reading but refuse writing. If that fails, a banner explains whether storage is blocked or full, instead of the app silently showing an empty dashboard. The banner lives outside the area the router redraws, so it stays on every page. Running out of space later is still reported at the moment a save fails, since browsers offer no reliable way to ask how much LocalStorage space is left.

## Known limitations

- Only euros are supported. A non-euro entry already in saved data (possible through an import made before the currency check existed) is still added to totals unconverted, and a backup containing it is rejected on import. Deleting it and adding it again in euros fixes both.
- Automated tests do not cover the pages themselves (`js/ui/`), the router, the theme, display formatting or the add, update and delete operations (`subscriptions.js`); those are checked by hand.
- A remembered filter can hide a newly added subscription; the "Showing X of Y" line above the list is the only hint.
- The capitalisation of a category shared by several subscriptions cannot be changed by editing them one at a time, and there is no way to rename a category for all of them at once.
- Weekly subscriptions are counted as 52 payments a year, a small simplification.
- Data lives only in this browser unless exported. Clearing site data, or using another browser or device, starts fresh.
- Import replaces all data and cannot be undone, so export first if you might need the current data.
- With the app open in two tabs, the last tab to save wins.
- If damaged data cannot be backed up (for example, storage is full), the app warns but does not block saving, so the next successful save overwrites the original.

## Future improvements

- Currency selection with currency-aware totals
- Merge option when importing
- Donut chart, or Chart.js for richer charts; the current bars were chosen to avoid a dependency

## Tech

HTML5, CSS3 (custom properties, grid, flexbox), vanilla JavaScript (ES modules), LocalStorage.