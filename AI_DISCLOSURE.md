# AI Tooling Disclosure

## Tools Used
- **Gemini:** Used as a coding assistant for generating TypeScript/SQLite boilerplate, Jest unit test templates, documentation formatting, and debugging Expo EAS Android build config (`expo-build-properties`).

## How Everything Was Verified
All generated code and data rules were checked manually against the actual `track-api-mock` dataset:
1. Inspected `checkpoint.json`, `summary_months.json`, `transactions_p*.json`, and `changes.json` directly to verify the `₹32,000.00` `OWN_ACCOUNT` transfer difference (`txn_03812`), legacy numeric-ID transactions, `USD` `fx.inr_minor` conversions, and sparse delta payloads.
2. Ran the Jest test suite (`npm test`) to verify `en-IN` currency formatting, IST (`+05:30`) month boundaries, multi-schema normalization, and SQLite partial-delta/tombstone updates.
3. Tested the app live on a physical Android device against `track-api-mock` on port `4010` (covering full sync, search, offline mode, and transaction detail inspection).