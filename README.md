# Simplify Money - Track Screen (Offline First Expo Mobile Client)

An offline-first React Native (Expo + TypeScript) implementation of the **Track** personal finance ledger screen, Engineered for deterministic integer-paise arithmetic, IST(`+05:30`) month bucketing, multi-Schema API normalization, and smooth 60fps scrolling over 4600+ transactions.

## Project Structure

simplify-money/
├── track-api-mock/                  # Local mock REST API server (port 4010)
│   ├── data/                        # Seed accounts, paginated transactions, changes & checkpoint.json
│   └── server.js
└── track-app/                       # Expo TypeScript mobile client
    ├── src/
    │   ├── __tests__/
    │   │   ├── mocks/
    │   │   │   └── reactNativeMock.ts
    │   │   └── ledgerAndSync.test.ts # Jest unit & integration tests (paise math, IST, deltas, tombstones)
    │   ├── db/
    │   │   ├── database.ts          # expo-sqlite initialization & WAL pragma setup
    │   │   ├── queries.ts           # COALESCE upserts, month aggregations, search & tombstone queries
    │   │   └── schema.ts            # SQLite tables & composite indexes
    │   ├── domain/
    │   │   ├── money.ts             # Integer-paise math, en-IN formatting & IST (+05:30) month bucketing
    │   │   └── normalize.ts         # v2, legacy numeric-ID, and USD fx.inr_minor payload normalization
    │   ├── screens/
    │   │   ├── TrackScreen.tsx      # Main Track screen (sticky month headers, FlashList, search, offline banner)
    │   │   └── TransactionDetailModal.tsx # Full transaction metadata, FX breakdown & raw/canonical inspector
    │   └── sync/
    │       └── syncEngine.ts        # Single-flight mutex, paginated bootstrap & incremental /v1/changes sync
    ├── App.tsx
    ├── app.json                     # Expo config + expo-build-properties (usesCleartextTraffic: true)
    ├── eas.json                     # EAS Build preview APK configuration
    ├── jest.config.js
    ├── AI_DISCLOSURE.md
    ├── DATA_DECISIONS.md
    ├── DECISION_LOG.md
    ├── PR_412_REVIEW.md
    ├── README.md
    └── UNFINISHED.md


## Getting Started

## Prerequisites

Node.js 18+ and npm

Android Emulator (Android Studio) or a physical Android device on the same Wi-Fi / mobile hotspot network

### 1. Start the Mock API Server (track-api-mock)

cd track-api-mock
npm install
node server.js


The mock server binds to 0.0.0.0:4010 and exposes:

GET /v1/accounts

GET /v1/transactions?cursor=...&limit=...

GET /v1/changes?since=...

GET /v1/summary/months

### 2. Configure Environment Variables (track-app/.env)

Create or edit .env inside track-app/:

### Use http://10.0.2.2:4010 for Android Emulator
### Use http://<YOUR-PC-LAN-IP>:4010 for a physical Android device on the same Wi-Fi/hotspot
EXPO_PUBLIC_API_URL=http://10.144.214.142:4010


### 3. Install Dependencies & Run the App

cd track-app
npm install
npx expo start


Press a in the Metro terminal to launch on a connected Android emulator/device, or scan the QR code in Expo Go / development build.

### 4. Run Automated Tests

cd track-app
npm test


Runs the Jest suite verifying:

en-IN lakh/crore currency formatting and integer-paise summation

IST (+05:30) midnight month boundary bucketing

Multi-schema normalization (txn_... vs. numeric IDs with DR/CR and posted_ist)

USD to INR conversion via fx.inr_minor

OWN_ACCOUNT transfer exclusion from Spend/Income totals

Sparse /v1/changes COALESCE partial merges and soft-delete tombstones (deleted: true)

### 5. Build an Installable Android APK (EAS Build)

app.json configures the expo-build-properties plugin with usesCleartextTraffic: true so standalone Android builds can communicate with local http:// mock servers over LAN/hotspot:

cd track-app
npx eas-cli build -p android --profile preview


## Key Architecture & Data Highlights

Checkpoint Reconciliation (2026-09): Reconciles September 2026 Spend to ₹2,39,609.82 (23,960,982 paise), identifying and excluding txn_03812 (₹32,000.00 OWN_ACCOUNT self-transfer) that caused /v1/summary/months to over-report ₹2,71,609.82.

Non-Destructive Incremental Sync: Sparse delta events from /v1/changes update only supplied columns via SQLite COALESCE(excluded.col, transactions.col) so partial updates never wipe existing fields.

Accessibility: Interactive rows, sync controls, search clear buttons, and modal actions expose descriptive accessibilityRole and accessibilityLabel attributes for TalkBack/VoiceOver users.

### Documentation Index

DECISION_LOG.md — Pre-implementation architectural choices (SQLite WAL, integer paise, IST bucketing, single-flight sync, FlashList).

DATA_DECISIONS.md — Payload schema discoveries, OWN_ACCOUNT reconciliation, FX conversion, and tombstone handling.

PR_412_REVIEW.md — Detailed code review of PR #412 covering financial math, performance, crash, and accessibility issues.

AI_DISCLOSURE.md — Transparent record of AI tooling usage and manual verification steps.


