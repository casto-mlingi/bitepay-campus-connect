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
- Room-service bills are unpaid orders linked by room_stay_id and mirrored as folio charges; folio payments settle those orders first (allocateFolioPayment) and only the remainder becomes a room sale, so revenue and cash are never counted twice.
- Hotel nights are the booked nights plus one per day past check-out grace (nightsFor); check-in screens (POS board, Rooms page, kiosk) share GuestRegisterForm and FolioDialog so billing stays identical.
