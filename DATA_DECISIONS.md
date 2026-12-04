# Data & Ledger Reconciliation Notes

While inspecting the JSON fixtures in `track-api-mock/data/`, a few data quirks stood out that directly affect the numbers shown on screen.

## 1. Why September 2026 (`2026-09`) Spend is `₹2,39,609.82` instead of `₹2,71,609.82`
- **What I found:**
  - `checkpoint.json` lists `2026-09` spend as **`₹2,39,609.82`** (`23,960,982` paise).
  - `/v1/summary/months` returns `2026-09` spend as **`₹2,71,609.82`** (`27,160,982` paise).
  - The difference is **`₹32,000.00`** (`3,200,000` paise).
- **Why they differ:** Transaction `txn_03812` is a `₹32,000.00` debit tagged with `transfer_scope: "OWN_ACCOUNT"`. It is an internal transfer between the user's own accounts, not real spending. `/v1/summary/months` blindly sums all debits without checking `transfer_scope`.
- **How I handled it:** Any transaction with `transfer_scope === "OWN_ACCOUNT"` is excluded from monthly **Spend**, **Income**, and **Net** totals so the ledger reconciles with `checkpoint.json`. The row still appears in the transaction list with a **"Self Transfer"** badge so the user can see the movement.

## 2. Handling Two Different Transaction Shapes
- **What I found:** The `/v1/transactions` feed mixes two payload formats:
  1. **Standard format:** String IDs (`"txn_00001"`), signed `amount_minor`, `currency`, and ISO `posted_at`.
  2. **Legacy format:** Numeric IDs (`10042`), unsigned `amt_paise`, separate `direction: "DR" | "CR"`, and `posted_ist`.
- **How I handled it:** Both shapes are normalized into a single `CanonicalTransaction` format inside `src/domain/normalize.ts` right when fetched (converting IDs to strings and applying `-` for `"DR"` and `+` for `"CR"`). That way the database and UI don't need special-case logic scattered everywhere.

## 3. `USD` Card Subscriptions (`fx.inr_minor`)
- **What I found:** Some international card charges come through with `currency: "USD"` alongside an `fx` object containing `inr_minor` and the conversion rate.
- **How I handled it:** I use `fx.inr_minor` (keeping the debit/credit sign) for `amount_paise` so INR monthly totals stay accurate, while saving the original `USD` amount and FX rate to display inside the transaction detail modal.

## 4. Partial Updates & Deletes from `/v1/changes`
- **What I found:** Incremental delta events in `/v1/changes` only send the fields that changed (for example, just a new `category` or `merchant_name` without resending `amount_minor` or `posted_at`), and deleted items come through with `deleted: true`.
- **How I handled it:** Upserts use SQLite's `COALESCE(excluded.col, transactions.col)` so missing fields in a partial update don't overwrite existing columns with `NULL`. Deleted items set `deleted_at` and are filtered out of active queries (`WHERE deleted_at IS NULL`).