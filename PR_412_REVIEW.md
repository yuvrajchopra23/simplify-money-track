# Code Review: PR #412 (`TrackScreen` Prototype)

**Status:** Request Changes

The layout direction in PR 412 is clean, but there are several bugs around money math, API data handling, and scrolling performance that will break on the real dataset.

---

### 1. Floating-point math on money amounts
- **Where:** Monthly summary calculation (`txn.amount / 100` summed in JS).
- **Problem:** Adding thousands of decimal rupee values in standard floating-point math causes precision drift, so monthly totals won't match backend checkpoints.
- **Fix:** Sum everything in integer paise and only convert/format with `Intl.NumberFormat('en-IN')` when rendering the string.

### 2. Internal self-transfers (`OWN_ACCOUNT`) counted as spending
- **Where:** Monthly spend aggregation.
- **Problem:** Every negative transaction is added to Spend without checking `transfer_scope`. Moving money between your own accounts (like `txn_03812` for `₹32,000` in Sept 2026) inflates Spend from `₹2,39,609.82` to `₹2,71,609.82`.
- **Fix:** Skip `transfer_scope === 'OWN_ACCOUNT'` in Spend/Income totals, and show a "Self Transfer" badge on the row instead.

### 3. Assumed single API schema & unguarded `JSON.parse`
- **Where:** Transaction mapping and metadata parsing.
- **Problem:** The mapper expects every item to have a string `txn_...` ID and `amount_minor`, and calls `JSON.parse` without a `try/catch`. Legacy numeric-ID items (`amt_paise`, `direction: "DR"`, `posted_ist`) and `USD` transactions with `fx.inr_minor` will either show `NaN` or crash the app.
- **Fix:** Normalize both payload shapes in one adapter function and wrap JSON parsing in `try/catch`.

### 4. Wrong month grouping around midnight IST
- **Where:** Grouping transactions by month using `posted_at.slice(0, 7)`.
- **Problem:** Slicing the UTC string puts transactions made between `12:00 AM` and `5:29 AM` IST on the 1st of a month into the previous month.
- **Fix:** Shift timestamps to `UTC+05:30` before deriving the `YYYY-MM` month key.

### 5. Rendering 4,686 rows inside a `ScrollView`
- **Where:** Main transaction feed list.
- **Problem:** `.map()` inside a `ScrollView` mounts all 4,686 rows upfront, causing a noticeable freeze on startup and choppy scrolling on Android.
- **Fix:** Switch to `@shopify/flash-list` with typed `header` and `row` items so views are recycled.

### 6. Partial deltas overwrite fields & deleted items stay visible
- **Where:** Sync update handler.
- **Problem:** Replacing entire objects on `/v1/changes` wipes existing fields when a delta only sends partial updates, and `deleted: true` tombstones aren't removed. Also, pulling to refresh repeatedly fires overlapping sync requests.
- **Fix:** Merge partial updates using SQLite `COALESCE`, filter out `deleted_at IS NOT NULL`, and block concurrent sync runs with an in-flight lock.

### 7. Missing accessibility labels & silent network failures
- **Where:** Transaction rows and initial fetch error handling.
- **Problem:** Tappable rows don't have `accessibilityRole` or clear `accessibilityLabel` text for screen readers, and if the API is offline, the user just sees an empty screen with no retry button.
- **Fix:** Add readable `accessibilityLabel` strings to rows/buttons and show an offline banner with cached status + a Retry button.