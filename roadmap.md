# Roadmap

## Unified international commercial pricing
- [x] Add Tanzania and international catalogs, annual prices, add-ons, services and SMS packages with preserved entitlements.
- [x] Add administrator pricing, currencies, taxes, costs, region assignments and offers.
- [x] Add quotations, immutable currency-specific paid billing and revenue separation.
- [x] Validate invoice immutability, duplicate references, zero cash/manual fees and admin-only writes; verify signed-in admin billing, currencies, CSV, reload and mobile display.
- [ ] Connect verified international processor events and provider catalog prices (requires provider approval and availability checks; never simulate payments).

## Smart Guest Registration (NIDA scan, Dec 10)
- [x] Read NIDA number, names, birth date, sex and expiry with staff review, flags for doubtful fields, and no guessing.
- [x] Camera frame with the colour guide, light/focus hints, automatic and manual reading, photo upload.
- [x] Consent, returning-guest lookup, duplicate warning, registration number and Guests register with hidden ID numbers.
- [x] 212 tests; in-app check with the sample card as a camera feed read all six fields and completed check-in.
- [ ] Try real NIDA cards on a phone and adjust line positions (blocked: needs physical cards; only the owner's sample picture was available).
- [ ] Not built: saving the signature picture, back-of-card scan, access log for opened ID numbers, automatic deletion after a set time, official NIDA verification (needs an authorised service).

## Hospitality device layouts
- [x] Preserve all existing screens and improve shared staff navigation on phone, tablet and desktop.
- [x] Make hotel rooms, guest registration, folios, memberships, tables and settings fit narrow screens with readable labels.
- [x] Run 196 regression tests and isolated populated UI checks at 320, 390, 768, 1024 and 1440 px; registration updates room status and survives reload.
- [ ] Verify live hotel/POS payment and ID camera flows (blocked: real staff session and physical camera/payment devices unavailable; isolated tests do not verify shared-data authorization).

## Manager recipe screen organization
- [x] Separate recipe setup, costs and production history without deleting records or legacy manager tools.
- [x] Clarify recipe ratios, output, dish links and estimated extras; keep cooks on approved recipes.
- [ ] Check regression tests and phone/desktop navigation; live staff verification requires an available staff session.

## Multi-ingredient pot recipes (Nov 22; resumed Nov 24)
- [x] Review requested recipe scaling, yield, stock deductions, costing and existing kitchen/POS safeguards; prepare the approval plan.
- [x] Implement manager recipes, fast recipe-based cooking, immutable ingredient usage and evidenced costing.
- [x] Fix interrupted build; 177 tests cover scaling, stock rejection, permissions, merges, costing, waste and carry-over.
- [ ] Verify signed-in manager→cook→POS flow on phone/desktop (needs a real staff session; no test records uploaded to shared data).

## Evening kitchen closure (Nov 20)
- [x] Add default-off safe carry-over setting and immutable closure/release records without changing paid orders or recipe costs.
- [x] Add per-pot closure dialog, next-day safety confirmation and kitchen/inventory/shift summaries in EN/SW/FR.
- [x] Run 158 regression tests and isolated desktop/mobile closure, POS sold-out, next-day release and reload checks; no test records uploaded. Live cross-device checks require deployment and real staff use.

## Finance costing and navigation (Nov 10)
- [x] Recognize hospitality COGS only for evidenced sales, preserve unsold inventory and reverse refunded costs.
- [x] Group all Finance tools into Overview, Money In & Out, and Reports & Books without removing workflows.
- [x] Verify costing regressions (125 tests), consistent journal/books and all eight views on phone/desktop with isolated local records; live account verification remains unavailable.

## Purchase vouchers and margin controls (Nov 9)
- [x] Add validated business-specific margin settings and pure costing rules.
- [x] Add multi-line supplier vouchers with one settlement/AP bill and compatible stock reads.
- [x] Show purchase-cost changes and optional retail selling-price updates.
- [x] Show evidenced per-dish costs and margin safety alerts.
- [x] Run regression tests (costing rules covered).
- [ ] Verify signed-in voucher save on the live site (needs a real owner session; no test uploads to shared data).

## Retail & trade and account packages (Nov 1)
- [x] Batch 1: Add shop, hardware, supermarket and wholesale families without changing hospitality defaults.
- [x] Batch 2: Centralize business visibility and package eligibility; preserve all hospitality workflows and historical records.
- [x] Batch 3: Add trade units, SKU/barcode, costs, opening stock and owner-selected starter goods.
- [x] Batch 4: Apply agreed package prices and account-wide store limits.
- [x] Batch 5: Enforce branch creation and verified subscription changes without deleting records.
- [x] Batch 6: Align setup, Settings, inventory, POS, navigation, finance, admin and launch guide.
- [x] Batch 7: Run regressions and isolated retail-sale readback and hospitality screen checks without shared-data writes.
- [ ] Verify live signed-in registration, branch uploads and admin billing after deployment (requires a real session; local test uploads remain prohibited).

## Wallet reliability and shift handover (Oct 26)
- [x] Fix duplicate wallet additions, ledger-backed saved change and customer visibility.
- [x] Add configurable loyalty (0 disables), debt/top-up accounting and regression tests.
- [x] Add blind shift counting, retained float, witnessed handover and permanent printable reports.
- [x] Back up and repair the two proven distorted balances; preserve original payloads and all history.
- [x] Verify signed-in customer readback, isolated POS wallet purchase and phone/desktop count screens without uploading test sales.
- [ ] Verify live witnessed handover (requires redeployment and a distinct receiving cashier/manager with a PIN).
- [ ] Reconcile the remaining ambiguous legacy customer balance (requires evidence of missing opening funds/top-ups; do not infer a negative balance from incomplete history).

## Direct POS payment actions (Oct 25)
- [x] Replace change toggles and the extra payment button with direct Confirm and Lipa-only Return cash change actions; keep existing settlement records and permissions.
- [ ] Verify the signed-in payment flow (blocked: real staff session unavailable in the sandbox; do not upload test sales to shared records).

## Unified POS payments (Oct 23)
- [x] Add capped wallet debt, cash/mobile received amounts, saved change and customer change payouts without removing existing payments.
- [x] Connect receipts, financial entries and aging; automated payment and preservation tests pass.
- [ ] Verify real account payment and responsive screens (blocked: staff sign-in failed; isolated browser check could not reach POS). No test records uploaded.
- [ ] Enforce debt caps atomically across simultaneous offline tills (blocked: existing snapshot-based wallet writes are not atomic payment reservations).

## Store signup and silent offline saving
- [x] Remove global-owner signup blocking, validate inputs before registration, and commit canonical onboarding records with the account.
- [x] Save changes on the device before network initialization; retry prerequisite downloads and queued uploads automatically, preserving edits made during uploads and device-local shift state.
- [x] Verify signup validation, database connectivity, local settings saving and reload, plus preservation tests without uploading fixtures.
- [ ] Verify completed account creation and reconnect upload on the live site (blocked: requires redeployment and a real signup; localhost uploads remain deliberately prohibited).

## Current sales and historical recovery
- [x] Archive current sales, payments, inventory and balances and verify the saved copy.
- [x] Inspect available snapshot versions, recovery archives and audit evidence; archived sales belong only to quarantined test fixtures.
- [ ] Restore evidenced missing history without replacing current records (blocked: available archives contain no real historical sales; needs an older hosting backup or unaffected device copy).

## Data recovery and protection
- [x] Archive shared records and recover six evidenced stores, owner accounts and treasury balances.
- [x] Block local-test uploads, destructive replacement and stale revisions; retain database versions.
- [x] Verify database protections and recovered browser data persistence with isolated tests.
- [ ] Verify recovered owner sign-in end to end (requires the owner to sign in with their existing password).
- [ ] Recover unavailable history (requires an older backup or an unaffected device).
- [ ] Apply updated application protections on the self-hosted site (requires redeployment).

## Business modes and waiter service (Oct 18)
- [x] Add unpaid POS bill printing and additive business-type settings with food/beverage service tools.
- [x] Enable single-sale QR-only waiter wallet payments without wallet browsing or top-ups.
- [x] Add assigned-table access, preparation notes, ready alerts and manager-approved refund requests with a decision log.
- [x] Test rules and isolated owner/waiter POS flows, including actual camera decoding and refund approval. Live cross-device/payment verification requires redeployment and real accounts.

## Team and waiter access (Oct 17)
- [x] Fix team creation and show failed submissions inside the form.
- [x] Allow waiter creation and sales without a staff PIN; deny wallets and top-ups.
- [x] Test isolated owner creation flow and waiter restrictions; suggest table service, kitchen notes and ready-order alerts (live cross-device verification not performed).

- [x] Finish delivery pricing, saved addresses, staff delivery details, notification text, and automatic sync recovery.
- [x] Inspect current inventory, finished-goods batch, recipe, and POS deduction flows.
- [x] Add bulk cooked commodity batches with active-batch balances.
- [x] Add standardized full/sub-portion mappings from menu items to cooked commodities.
- [x] Deduct mapped portions from active batches when POS/customer sales complete.
- [x] Add batch reconciliation showing initial, sold, and estimated remaining quantities.
- [x] Verify responsive UI, types, app routes, and current build health.

## New requests (Oct 3)
- [x] Android install (home-screen app) that asks for notification permission
- [x] Publish app for phone install + alert test
- [x] Mobile staff layout: swipeable order board, cart, My performance
- [x] Automatic nightly commission payout (Labor expense + waiter balances)
- [x] Dish photos to file storage + rebuilt sync retry
- [x] Cooked-stock waste log reconciled per batch
- [x] POS stock limits with saved-bill reservations
- [x] Finished goods edit / delete (archive) / restore
- [x] 7-step first setup with raw materials and menu starter pack
- [x] Owner launch checklist and installable-app icons
- [ ] Generate APK at pwabuilder.com after publishing (owner action)

## New requests (Nov 10)
- [x] Supplier pack (crate/carton/box…) and pieces-per-pack on Raw Materials, edit action included
- [x] Raw Materials screen redesigned: summary tiles, search + status filter, ledger table, phone cards

## Hotel front desk on POS (Dec 6)
- [x] Rooms section on POS beside Food/Drinks: room board, building filter, quick check-in with check-in time, nights and paid / deposit / not yet paid
- [x] Room service bill switch on the POS bill: pick guest room, see all debts, charge to room
- [x] Room bill with pay-all-and-check-out from POS
- [x] Building name on rooms (add + edit) and Buildings comparison for supervisor/owner
- [ ] Try with a real cashier account, a real Lipa payment and the receipt printer (needs live staff access)

## Card payments for BitePay packages (in progress)
- [ ] Add the four packages to payments (USD monthly) — waits for the owner's approval; then set CARD_CHECKOUT_ENABLED to true and test a card payment in the preview
- [x] Activate / renew / cancel / change package from verified payment events
- [x] Policy pages for payments readiness: update Privacy; add Terms and Refund policy (seller: Computerized Africa Company Limited)
