# Desktop board and KPI release

Applies to the desktop release identified in manifest.json. Verify the exact source and entry hashes before staging. Run prepare.py against its source snapshot, build into a separate output directory with the existing Vite settings and confirm the resulting entry digest. Retain old hashed assets for open tabs.

## Scope

* Restore the default detailed creative cards, performance editor and previous profit cockpit. Keep the saved-plan protections, account-specific toolkit and four themes.
* Read monthly performance targets by the saved plan month. Group targets use the 100-point gross-margin row. Department totals use the head assessment formula. Unset months stay empty. A revision stream notifies the active profit dashboard after a successful save.
* Show team tasks first, share vertical scrolling, group multi-project weeks and widen account bookings. Keep application actions accessible. Reflow maintenance at browser zoom changes and restore the floating pet by default.
* Query TikHub on an explicit user request. Only return matching positive counts. Collapse duplicate requests, validate short links and keep credentials on the server.

## Service

Run backend/prepare.py with --base pointing to the exact prior installation snapshot and --out pointing to a new directory. It verifies source and module hashes and produces runtime route snapshots, the associated application edits, two helper modules with tests and a candidate loader. The existing environment supplies SQLite, the performance definitions, and either TIKHUB_API_KEY or a Windows user-protected configuration file. Credentials and database contents are excluded.

Stage the verified runtime modules under output/profit-kpi-20261229 using the logical paths in backend/manifest.json. The workspace copy of the tools route has a different baseline from the running snapshot. Use the runtime mapping for production. Activate the loader only during an idle window with the API supervisor present. Switch the desktop entry atomically after API health and authorization checks. To roll back, restore the prior entry and loader by digest. No database migration or historic target deletion is involved.

Browser checks use synthetic records and a temporary performance store. Verification details and baseline limitations are recorded in verification.json.
