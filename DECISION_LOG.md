# Architecture & Design Decisions

Before writing the app code, I went through the mock API data and requirements and locked in a few core engineering decisions so the app stays fast and doesn't lose money precision.

## 1. Local Storage: SQLite (`expo-sqlite`) instead of AsyncStorage
- **What I chose:** `expo-sqlite` with WAL mode turned on and indexes on `(month_key, posted_at DESC, id DESC)` and `deleted_at`.
- **Why:** There are 4,686 transactions in the seed dataset, plus incremental updates, deletes, search, and monthly totals. Storing all of that as one giant JSON string in AsyncStorage and parsing it on every search keystroke or sync would lag the JS thread. With SQLite, filtering, grouping, and `SUM` queries run natively and keep the UI responsive.

## 2. Money Math: Integer Paise instead of Floating-Point Rupees
- **What I chose:** Store and add every amount in integer paise (`amount_paise`), and only divide by 100 when formatting text for the screen.
- **Why:** Adding thousands of decimal numbers in JavaScript (`19.99 + 0.01`) eventually creates floating-point rounding errors (`.00000000004`). Keeping everything in integer paise ensures the totals match `checkpoint.json` down to the exact paisa.

## 3. Timezone Handling: Fixed IST (`UTC+05:30`) Month Bucketing
- **What I chose:** Convert timestamps to IST (`+05:30`) before extracting the `YYYY-MM` month key, instead of slicing the raw UTC ISO string or relying on whatever timezone the phone/test runner is set to.
- **Why:** A transaction at `2026-09-01T01:15:00+05:30` is `2026-08-31T19:45:00Z` in UTC. If you just slice the UTC date string, early-morning UPI payments on the 1st of the month end up in the previous month. Shifting by `+05:30` fixes that regardless of device timezone.

## 4. Sync Reliability: Single-Flight Lock & Saved Cursors
- **What I chose:** Wrap `syncAll()` with an active-promise lock so two syncs can't run at the same time, and save `transactions_cursor` / `changes_cursor` in a `sync_state` SQLite table after each page is written.
- **Why:** If the user pulls to refresh while the app is still syncing on startup, overlapping loops would fight over cursors and duplicate network calls. Saving the cursor per committed page also means if the network drops mid-sync, the next retry picks up where it left off.

## 5. List Performance: `@shopify/flash-list` instead of `ScrollView`
- **What I chose:** Flatten month headers and transaction rows into one typed list rendered by `FlashList` with sticky headers.
- **Why:** Rendering 4,686 items inside a regular `ScrollView` mounts everything at once and freezes the screen on launch. `FlashList` recycles views so scrolling through thousands of rows stays smooth on Android.