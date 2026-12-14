<!-- LOVABLE:BEGIN -->
> [!IMPORTANT]
> This project is connected to [Lovable](https://lovable.dev). Avoid rewriting
> published git history — force pushing, or rebasing/amending/squashing commits
> that are already pushed — as it rewrites history on Lovable's side and the
> user will likely lose their project history.
>
> Commits you push to the connected branch sync back to Lovable and show up in
> the editor, so keep the branch in a working state.
<!-- LOVABLE:END -->

- Shared cooked-stock balances are derived from immutable per-order usage rows so offline device merges preserve every deduction.
- Staff permissions and PIN requirements live in the shared staff-rules module; forms and store actions use it so waiter restrictions remain consistent.
- Business modes add service tools without removing existing workflows; business-rules centralizes mode and payment/refund checks.
- Waiter wallet sales require an expiring, one-use in-memory scan grant scoped to customer, staff and store, including customer PIN verification when set; never queue these grants offline.
- Refund requests and decisions live on their order with updated timestamps for snapshot merging; only manager actions execute reversals.
- Order identifiers use UUIDs rather than per-session counters so refunds and cross-device orders cannot overwrite original sales.
- Snapshot writes require a verified server session, reject local-development requests, use exact base-revision checks, and retain immutable database versions; this prevents test and stale-device replacement of customer data.
- Recovery only reconstructs evidenced records and preserves the pre-recovery payload; missing historical transactions must never be fabricated.
- Operational backups use a verified, repeatable-read internal archive of the current snapshot and requested business tables before any recovery; this protects current records without exposing private data in exports or logs.
- Owner onboarding persists canonical database IDs before creating local state, so reloads and recovery cannot split one owner into unrelated accounts.
- Owner registration commits its visible snapshot records in the same database transaction as the canonical account; interrupted onboarding must not strand an account without a store in the app.
- Snapshot acks compare the exact sent payload to current device state and hydration never waits for network, so offline edits stay queued.
- Preserve store context identity in Vite hot-module data during preview edits, never in an SSR global; provider and split-route consumers must keep the same context without sharing user state between requests.
- Server calls send the signed session as a partitioned cookie plus an x-bp-session header, renewed each launch, so phones blocking framed cookies still sync.
- Saved POS bills are never-deleted status rows (open/paid/cancelled) with updated_at so merges cannot revive closed bills; an explicit waiter pick overrides table attribution.

- Supplier bills are credit purchases; amounts owed are derived from append-only supplier payment rows so offline merges keep every payment.
- Customer balances (receivables) are a read-only aging view built from unpaid delivery orders, approved pay-later wallet debt and open tabs; collections go through each source's existing payment action.
- POS settlement rules live in pos-payments; orders retain separate tender receipts, treasury deltas, wallet charges and saved change so debt, refunds and shift reports do not mistake tendered money for sales revenue.
- POS completion actions pass the change disposition directly to the sale handler rather than setting a toggle first, preventing stale selection state from changing the financial outcome.
- Wallet reads use a group-level opening anchor plus unique subsequent transaction rows; a group wallet never adds its legacy display balance, preserving deductions across device merges without inventing missing history.
- Witnessed shift closes are verified and frozen server-side; drawer float and safe handovers are locations of existing cash, not new revenue or expenses.
- POS stock reservation (pos-stock) counts the active bill plus other open saved bills; real stock deductions still happen only at sale completion.
- Products are archived (archived_at), never deleted, so old orders and receipts resolve.
- Raw and product items carry optional supplier-pack fields (pack_unit/pack_size) normalized by pack-units.normalizePack, so buying by the crate converts to stocking pieces and an invalid pack is dropped rather than saved.
- First-run starter raw materials/products are owner-selected in setup and inserted by completeSetup with zero stock; nothing is seeded automatically.
- The owner launch checklist is derived from live records only (launch-guide), never stored.
- Account packages, prices, owner-group store caps and business eligibility live in subscription-rules; existing hospitality tools remain grandfathered to avoid daily-work regressions.
- Retail stock is derived from immutable opening quantities, purchase rows and signed sale/refund quantities in retail-stock, never a mutable display balance, so offline merges retain deductions.
- New branches inherit verified account billing at the locked snapshot boundary; staff snapshot uploads cannot modify subscriptions or opening-stock anchors, preventing self-upgrades and stock inflation.
- Gateway SMS payments use devices with hashed secrets, provider+reference-unique SMS rows and expiring checkouts; only an exact amount with one unambiguous checkout auto-pays.
- Lipa Namba top-ups mirror to gateway_topups (10-min window), match on receipt number only, credit the SMS amount idempotently (gw:<id>); staff confirmations lock the receipt server-side first, so nothing is credited twice.
- Hospitality finished goods are direct_sale products with ingredient-free batches; converted raw items keep converted_product_id so old batches resolve.
- Finance uses hospitality-costing; Journal and Books share buildLedger to prevent report drift.
- Sector wording comes from business-rules sectorTerms; shared screens stay neutral.
- Safe custody (supervisor→owner) derives expected safe cash from closed-shift drops minus out-of-shift cash expenses, bank deposits and owner handovers (safe-custody); owner handovers need the owner's PIN and move custody, not revenue.
- Kitchen staff log shared cooked pots (cooked-availability derives dish plates from pot portions); extra pots add to open ones instead of replacing them, so rush top-ups never lose remaining portions.
- Kitchen cooks only via manager pot recipes (no manual pot/raw form) so stock follows official ratios.

- Downloads are scoped per viewer (snapshot-scope.clientView): staff get their owner group's stores, customers their own records and canteen menus, signed-out devices only the store directory and price catalog. pullSnapshot never returns the unscoped snapshot.
- Passwords and PINs leave the server only as profile-salted `h1:` hashes (secret-hash); every PIN/password check uses secretMatches (accepts legacy plain copies). Uploads keep the stored secret when a device sends a hash marker or nothing, and store new values hashed.
- Uploads send only rows whose object changed since the last agreed copy (changedRows); the server overlays them on its locked copy (overlayDelta) so every rule still sees a full snapshot. A full upload runs every 30 minutes only for small stores (<1 MB). Store actions must replace edited rows, never mutate them in place.
- Unchanged views answer "not modified" by etag; when another business saved (stale revision) and our view is unchanged, the device retries at the new revision instead of merging.
- The database guard (scripts/phase0-snapshot-performance.sql) checks record preservation with a set EXCEPT, not a nested loop, and writes one version per revision.
- Shift stock count is a store setting (shift-stock): unset means off for shops/supermarkets and on for food & hospitality. Shops count only items moved on the shift. Autofilled lines carry is_autofilled/autofilled_by/autofilled_at; any edit drops the mark, cashiers autofill only with allow_cashier_count_autofill, and reports label autofilled lines.
- The device copy lives in IndexedDB (device-store), not localStorage (5 MB, fails silently on big catalogs); old localStorage copies migrate on first save and the pre-update copy is kept once under the recovery key. A failed device save shows "Not saved on phone!".
- Uploads are split into ~400 KB pieces in dependency order (chunkDelta); only the last piece returns the view. A device with unsent work but no agreed copy pulls, merges, and sends only rows the server lacks, limited to its own business (limitToView) — never the whole store.
- The server keeps the decoded snapshot in memory keyed by revision + write timestamp (snapshot-cache.server); every writer bumps both, so a stale or rolled-back copy is never served. Upload rules must not modify their input objects (tested by freezing).
- Downloads and upload replies are change sets (view-delta) when the device holds a known view tag; the device keeps that view (etagViewRef) and saves per changed field in IndexedDB.
- Hidden tabs check every 60 s; visible screens every ~5 s. Responses are gzipped and built files pre-compressed; the server entry serves /sw.js and workbox files (copied after build) so the offline cache installs on the Docker deploy.
- Phase 5 mirror: stores listed in normalized_sync_stores get products and stock movements (ids fixed by source: open:/buy:/sale:) written to the Phase 2 tables after each committed upload, never inside it; scripts/catalog-mirror.ts enables, backfills and reconciles. The snapshot stays the source of truth until a store matches for 7 days.
- GRN (grn.ts): goodsReceipts headers (draft/posted/reversed, never deleted). Posting writes ordinary Purchase rows with ids fixed by the GRN (grn:<id>:<line>) so offline double-posting merges; a VRN store costs stock without VAT and writes a VAT row (account 1300). Corrections are negative rows (returns / full reversal) with credit_for reducing the supplier bill; paid_from (drawer/safe/bank/credit) drives shift, safe and treasury. The server freezes posted GRNs (keeps its version, never throws) and flags duplicate invoices instead of rejecting uploads. Role grn_manager has grn.receive only; supervisors/owners also grn.approve.
- Store modules (store-modules): screens read storeFeatures(store) = business type + package + owner switches (store.modules). Owners can switch kitchen and prepaid wallets off, never on beyond what the setup allows; a kitchen inside a shop/supermarket stays unavailable until the mixed-stock setup exists. Team offers only roles the store uses (rolesFor). Shops show POS sections only when explicitly set on products (no guessed "Food" tab).
- Online orders & delivery (delivery.ts, online-order.ts): shops opt in with store.modules.delivery (storeFeatures.onlineOrders; food businesses keep it unless switched off). Orders of a shop are written only by the server (online-order.functions → online-order.server, under the snapshot row lock): prices, stock, distance fee, wallet balance and loyalty come from the shared records, never the phone; snapshot-safety ignores customer uploads of shop/online orders. Wallet payment = deduction + loyalty rows (t-<order>, tl-<order>) written server-side. Lipa Namba orders get a gateway checkout with the order id; a matched SMS or typed receipt settles them once (payment id lipa-<order>, bank += amount); unpaid ones expire after 30 min with a credit note that returns stock. Guests may only prepay by Lipa; pay on delivery is for account holders up to store.pod_limit. Delivery fee = every started km past delivery_free_km × delivery_per_km (straight line from store_lat/lng).
- Riders (staff role delivery, permission delivery.ride) see only orders assigned to them. Cash they collect is an OrderPayment with held_by=rider (no drawer delta); a counter user (delivery.manage) receives it with the rider's PIN as a riderHandovers row (received_by_*, shift_id of the receiver's open shift), which adds drawer cash and counts in the server shift close. Mobile money collected on delivery goes straight to bank.
- Settings is grouped by function (profile, receipts & tax, payments, customers & wallets, online orders, pricing & stock, staff & shifts, kitchen, subscription): side menu on desktop, scrolling chips on phones/tablets, one group at a time (deep link #group), each group its own form with a sticky Save; supervisors see only customer credit. Self-saving cards (Lipa numbers, Selcom, delivery) sit outside those forms.
- VAT (vat.ts): products carry a TRA tax_code (A standard 18% default; B–E no VAT). The monthly VAT report (Finance → Reports → VAT report, #vat) treats prices as VAT-inclusive, counts orders and credit notes of the month, adds delivery fees/service charges as standard-rated, takes input VAT from GRN vat_line purchases, and shows the return/payment due date (20th of next month, weekend-adjusted). No VRN = no VAT counted or claimed. BitePay does not fiscalise receipts yet: Settings → Receipts & tax says so (FiscalStatus) and explains that EFD/VFD reports sales while VAT is paid through the TRA return (TaxPaymentNote). Category tax codes can be set in bulk (setCategoryTaxCode).
