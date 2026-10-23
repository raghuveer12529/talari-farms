# Farm Ledger Redesign Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace the partners' Google Sheet with a phone-first ledger: Sales (clients → deliveries → payments received), Buying (farmers → purchases → payments made), Expenses, Partners, and an at-a-glance Home — with loans removed.

**Architecture:** Deliveries and purchases are "what is owed"; every payment against them creates exactly one linked `LedgerEntry` (INCOME for payments received, EXPENDITURE for payments made) in the same transaction, so the existing ledger maths (farm money pool, partner settlement) keeps working unchanged. Business rules live in pure, unit-tested functions in `src/lib/`; DB work lives in auth-free service functions in `src/lib/` (callable from server actions *and* the test-data scripts); server actions in `src/actions/` only do auth → parse → service → audit → revalidate.

**Tech Stack:** Next.js 16 (App Router, server actions), React 19, Prisma 5 + PostgreSQL, NextAuth v5, Tailwind v4, Zod, Vitest 4, `tsx` (new dev dependency, for scripts that import `@/…`).

**Spec:** `docs/superpowers/specs/2026-10-23-farm-ledger-redesign-design.md`

## Global Constraints

- UI names exactly: tabs **Home · Sales · Buying · Expenses · Partners**; **Clients**, **Delivery**, **Payment received**, **Farmers**, **Purchase**, **Payment made**, **Expenses**, **Paid by partner** (shown as "Paid by <name>"), **Farm money**; client statuses **Delivered / Part paid / Paid**; farmer statuses **To pay / Part paid / Paid**; admin page is **Settings** (top-bar link, ADMIN only).
- Internal enum values stay: `OWN_POCKET`, `FARM_INCOME`, `LOAN_FUNDS`, `INCOME`, `EXPENDITURE`.
- Only `ADMIN` and `PARTNER` may use any ledger feature (`assertLedgerWriter`). Only `ADMIN` adds/edits clients' and farmers' rates.
- Money: `Decimal(12,2)` in DB; `toNum`/`toPlainAmount` at boundaries; amounts rounded to paise (2 dp), never to the rupee.
- Every payment ↔ ledger entry pair is created and deleted in one `prisma.$transaction`.
- Farm-money rules reused unchanged: `farmFundsAvailable`, `exceedsPool`, `incomeDeletionOverdraws`, `getFarmFundsTotals` (`src/lib/ledger-pools.ts`), read inside the writing transaction.
- No per-fruit profit, estimate or margin anywhere. No loans anywhere in the UI. `Loan`/`LoanRepayment` tables and `LOAN_FUNDS` stay in the schema; no data deleted.
- Server-action result contract: `{ ok: true } | { ok: false; error: string }` (`LedgerResult` in `src/lib/ledger-auth.ts`); audit via `logAudit`.
- DEV database only (the active `DATABASE_URL` in `.env`). Never reset it; migrations are additive and applied with `prisma migrate deploy`. Do not run anything against production. Do not import the Google Sheet.
- Must look right at 390px wide and on desktop; reuse `Money`, `SummaryCard`, `PageHeader`, `Reveal` (in `EntryForm.tsx`), bottom-sheet modal classes, plain sentence-case copy.
- Commit messages end with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`. Never commit `next.config.ts` (holds a local IP for phone testing).

## Review Focus

1. **Double-tap on "Record payment"** — two requests racing must not overpay: the balance is re-read inside the transaction (Task 4/5 service test via `exceedsBalance` + transaction read; manual double-submit check in Task 6/7).
2. **Fractional quantities** — 62.375 kg × ₹220 must give ₹13,722.50, and 5.7 × ₹350 = ₹1,995.00, not a rupee-rounded or float-noisy figure (Task 3 tests).
3. **Paying a farmer from farm money with too little in hand** — refused with "Only ₹X available in farm money." and nothing written (Task 3 rule test + Task 5 service).
4. **Deleting a client/farmer/delivery/purchase that has history** — refused with a clear message, never a raw FK error (Task 3 rule tests for deliveries/purchases; Task 4 `deleteCustomer` guard; Task 5 farmer delete guard).
5. **Month boundaries on Home** — an entry dated the 1st is in "This month", one dated the last day of the previous month is not; dates from `<input type="date">` are stored as UTC midnight (Task 9 `periodRange` tests).

---

## File Structure

| File | Responsibility |
|---|---|
| `src/lib/ledger-labels.ts` (new) | Category/source/status display labels; replaces the copy-pasted `formatCategory` helpers |
| `src/lib/ledger-schemas.ts` (modify) | Expense categories; remove loan schemas; `FUND_SOURCE_LABELS` renamed |
| `src/lib/trade.ts` (new) | Pure rules shared by Sales and Buying: amounts, statuses, balance/overpay, edit/delete guards |
| `src/lib/trade-schemas.ts` (new) | Zod schemas for clients' rates, farmers, deliveries, purchases, payments |
| `src/lib/sales-service.ts` (new) | DB operations for deliveries and payments received (auth-free, take an actor) |
| `src/lib/buying-service.ts` (new) | DB operations for farmers, purchases and payments made |
| `src/lib/home-summary.ts` (new) | Pure period range + Home aggregation |
| `src/actions/sales.ts`, `src/actions/buying.ts` (new) | Server actions wrapping the services |
| `src/actions/ledger.ts` (modify) | Expense-only create; refuse deleting payment-linked entries |
| `src/app/ledger/(protected)/sales/**`, `buying/**`, `expenses/`, `partners/`, `settings/` | Pages |
| `src/components/ledger/sales/*`, `buying/*` | Forms (bottom sheets) and list rows |
| `prisma/schema.prisma` + new migration | Trade models |
| `scripts/farm-test-data.ts` (new) | Seed and clear `TEST –` data through the services |

---

### Task 1: Remove loans, rename tabs and money labels, new expense categories

**Files:**
- Create: `src/lib/ledger-labels.ts`, `src/lib/ledger-labels.test.ts`
- Move: `src/app/ledger/(protected)/entries/page.tsx` → `expenses/page.tsx`; `settlement/*` → `partners/*`; `admin/*` → `settings/*`
- Create redirects: `src/app/ledger/(protected)/entries/page.tsx`, `settlement/page.tsx`, `admin/page.tsx` each `redirect()` to the new path
- Delete: `src/app/ledger/(protected)/loans/page.tsx`, `src/components/ledger/LoanForm.tsx`, `src/actions/loans.ts`
- Modify: `src/lib/ledger-schemas.ts` (+ its test), `src/components/ledger/LedgerSidebar.tsx`, `src/components/ledger/EntryForm.tsx`, `src/app/ledger/(protected)/partners/page.tsx` + `SettlementClient.tsx`, `src/app/ledger/(protected)/DashboardClient.tsx`, `src/actions/ledger.ts:21-25`, `src/actions/admin.ts` (revalidate `/ledger/settings`)

**Interfaces:**
- Produces:
  - `EXPENSE_CATEGORIES = ['TRANSPORT','FUEL','PACKING','FERTILIZER_PESTICIDES','LABOUR','EQUIPMENT','FOOD','OTHER'] as const` and `SALE_PRODUCTS = ['FRUIT_SALES','JUICE_SALES','POWDER_SALES','OIL_SALES'] as const` and `FARMER_PAYMENT_CATEGORY = 'FARMER_PAYMENT'` in `ledger-schemas.ts`
  - `categoryLabel(category: string): string` — known codes map to: Transport, Fuel, Packing, Fertilizer & pesticides, Labour, Equipment, Food, Other, Paid to farmers, Fruit, Juice, Powder, Oil; legacy codes (SETUP, FERTILIZER, LABOR, MAINTENANCE, UTILITIES) map to sentence case; unknown codes → underscores to spaces, sentence case
  - `sourceLabel(source: 'OWN_POCKET'|'FARM_INCOME'|'LOAN_FUNDS', partnerName?: string): string` → `"Paid by Siva"` / `"Paid by partner"` / `"Farm money"` / `"Loan funds"`
  - `FUND_SOURCE_LABELS` values become `'Paid by partner' | 'Farm money' | 'Loan funds'`
  - Nav items: `/ledger` Home, `/ledger/sales` Sales, `/ledger/buying` Buying, `/ledger/expenses` Expenses, `/ledger/partners` Partners; admin-only `/ledger/settings` "Settings" link in the mobile top bar and at the bottom of the desktop sidebar

- [ ] **Step 1: Write failing tests** in `src/lib/ledger-labels.test.ts`:
  `categoryLabel('FERTILIZER_PESTICIDES') === 'Fertilizer & pesticides'`, `categoryLabel('FARMER_PAYMENT') === 'Paid to farmers'`, `categoryLabel('FRUIT_SALES') === 'Fruit'`, `categoryLabel('EQUIPMENT') === 'Equipment'`, `categoryLabel('SOME_NEW_THING') === 'Some new thing'`; `sourceLabel('OWN_POCKET','Siva') === 'Paid by Siva'`, `sourceLabel('OWN_POCKET') === 'Paid by partner'`, `sourceLabel('FARM_INCOME') === 'Farm money'`.
  In `src/lib/ledger-schemas.test.ts`: delete the `loanSchema`/`repaymentSchema` describes; add that an EXPENDITURE with `category: 'FUEL'` and `source: 'FARM_INCOME'` parses.
- [ ] **Step 2: Run** `npx vitest run src/lib/ledger-labels.test.ts src/lib/ledger-schemas.test.ts` — expect FAIL (module not found).
- [ ] **Step 3: Implement** `ledger-labels.ts` and the `ledger-schemas.ts` changes (remove `loanSchema`, `repaymentSchema`, their types). Replace every local `formatCategory`/`formatCategoryLabel` in ledger pages/components with `categoryLabel`, and source text with `sourceLabel(e.source, e.partner.name)`.
- [ ] **Step 4: Move pages and rewire nav/headers/revalidation.** `EntryForm` offers `EXPENSE_CATEGORIES` for expenditure; its "Funded From" label becomes "Paid from" with options "Paid by partner (adds to your capital)" / "Farm money". Remove every loan figure and the "legacy loan-funded" text from the Partners page (`SettlementClient` loses the `loans` prop and the loan card; summary becomes three cards). Page titles: "Partners", "Expenses", "Settings".
- [ ] **Step 5: Verify** `npx vitest run && npx tsc --noEmit -p . && npx eslint src` — all pass; `grep -rni "loan" src/app/ledger src/components/ledger` returns only the `LOAN_FUNDS` label/style entries.
- [ ] **Step 6: Commit** `refactor(ledger): remove loans, rename tabs to Home/Sales/Buying/Expenses/Partners, new expense categories`

---

### Task 2: Trade data model and migration

**Files:**
- Modify: `prisma/schema.prisma`, `package.json` (add devDependency `tsx`)
- Create: `prisma/migrations/<timestamp>_trade_sales_buying/migration.sql`

**Interfaces:**
- Produces (Prisma models; field names are fixed for later tasks):
  - `enum PriceUnit { KG PIECE }`
  - `Customer`: `+ priceUnit PriceUnit?`, `+ rate Decimal? @db.Decimal(12,2)`, `+ deliveries Delivery[]`
  - `Delivery { id, customerId, date DateTime, product String, acceptedQty Float, rejectedQty Float?, unit PriceUnit?, rate Decimal?(12,2), amount Decimal(12,2), notes String?, recordedById, createdAt, updatedAt, payments DeliveryPayment[] }` — `unit`/`rate` null for non-fruit products
  - `DeliveryPayment { id, deliveryId, amount Decimal(12,2), date, mode PaymentMode, reference String?, notes String?, ledgerEntryId String @unique, recordedById, createdAt }`
  - `Farmer { id, name String @unique, phone String?, notes String?, priceUnit PriceUnit, rate Decimal(12,2), createdAt, updatedAt, purchases Purchase[] }`
  - `Purchase { id, farmerId, date, acceptedQty Float, rejectedQty Float?, unit PriceUnit, rate Decimal(12,2), amount Decimal(12,2), notes String?, recordedById, createdAt, updatedAt, payments PurchasePayment[] }`
  - `PurchasePayment { id, purchaseId, amount Decimal(12,2), date, mode PaymentMode, reference String?, notes String?, ledgerEntryId String @unique, recordedById, createdAt }`
  - `LedgerEntry`: `+ deliveryPayment DeliveryPayment?`, `+ purchasePayment PurchasePayment?` (back-relations; the FK lives on the payment)
  - All `recordedById` relate to `User` with named relations; indexes on every FK; FKs `Restrict` (deletes are guarded in code)

- [ ] **Step 1: Edit `schema.prisma`** as above; `npx prisma validate` → "The schema at prisma/schema.prisma is valid".
- [ ] **Step 2: Generate the migration SQL without a shadow DB:** `npx prisma migrate diff --from-migrations prisma/migrations --to-schema-datamodel prisma/schema.prisma --script > prisma/migrations/<timestamp>_trade_sales_buying/migration.sql`. Review: only `CREATE TYPE`, `CREATE TABLE`, `ALTER TABLE "Customer" ADD COLUMN`, indexes, FKs — no `DROP`.
- [ ] **Step 3: Apply to DEV** `npx prisma migrate deploy` → "All migrations have been successfully applied." Then `npx prisma migrate status` → "Database schema is up to date!"
- [ ] **Step 4:** `npm i -D tsx@4` ; `npx prisma generate` ; `npx tsc --noEmit -p .` passes.
- [ ] **Step 5: Commit** `feat(db): clients' rates, deliveries, farmers, purchases and their payments`

---

### Task 3: Pure trade rules and validation

**Files:**
- Create: `src/lib/trade.ts`, `src/lib/trade.test.ts`, `src/lib/trade-schemas.ts`, `src/lib/trade-schemas.test.ts`

**Interfaces:**
- Produces (`trade.ts`):
  - `lineAmount(qty: number, rate: number): number` — paise-rounded product
  - `type PayState = 'UNPAID' | 'PART_PAID' | 'PAID'`; `payState(amount: number, paid: number): PayState` (≤ ₹0.005 tolerance)
  - `DELIVERY_STATUS_LABELS: Record<PayState,string>` = Delivered / Part paid / Paid; `PURCHASE_STATUS_LABELS` = To pay / Part paid / Paid
  - `balanceLeft(amount: number, paid: number): number` (paise-rounded, never below 0)
  - `exceedsBalance(payment: number, amount: number, paid: number): boolean`
  - `checkTradeEdit(current: { partyId: string; date: Date; product?: string }, next: { partyId: string; date: Date; product?: string; amount: number }, paid: number): string | null` — returns the user-facing error or null: locked fields changed while `paid > 0` → "This has payments recorded, so the client/farmer, date and product can't be changed."; `next.amount < paid` → "Amount can't be less than the ₹X already paid."
  - `checkTradeDelete(paymentCount: number): string | null` → "Remove its payments first." when > 0
- Produces (`trade-schemas.ts`), all returning parsed numbers/dates like `ledgerEntrySchema`:
  - `clientRateSchema { customerId, priceUnit: 'KG'|'PIECE', rate: money }`
  - `farmerSchema { name (trimmed, 1–80), phone?, notes?, priceUnit, rate: money }`
  - `deliverySchema { customerId, date, product ∈ SALE_PRODUCTS, acceptedQty > 0, rejectedQty ≥ 0 optional, amount: money, notes? }` + refine: for `FRUIT_SALES`, when `amount` differs from `lineAmount(acceptedQty, clientRate)` notes are required — the client rate is passed in via `deliverySchemaFor(clientRate: number | null)` factory; message "Add a note explaining why the amount differs from qty × rate."
  - `purchaseSchema` — same shape with `farmerId`, always rate-checked via `purchaseSchemaFor(farmerRate: number)`
  - `paymentReceivedSchema { amount: money, date, mode ∈ PaymentMode, reference?, notes? }`
  - `paymentMadeSchema` = `paymentReceivedSchema` + `paidFrom: 'FARM_MONEY' | 'PARTNER'`, `paidById?` — `paidById` required when `PARTNER`, forbidden when `FARM_MONEY`

- [ ] **Step 1: Write failing tests** (`trade.test.ts`): `lineAmount(62.375, 220) === 13722.5`; `lineAmount(5.7, 350) === 1995`; `lineAmount(0.1, 3) === 0.3`; `payState(100, 0) === 'UNPAID'`; `payState(100, 40) === 'PART_PAID'`; `payState(0.3, 0.1 + 0.2) === 'PAID'`; `balanceLeft(100, 120) === 0`; `exceedsBalance(60.01, 100, 40) === true`; `exceedsBalance(60, 100, 40) === false`; `checkTradeEdit` returns the locked-fields message when only `date` changes and `paid = 1`, returns null when `paid = 0`, returns the amount message for `amount 50, paid 60`; `checkTradeDelete(1)` is the message, `checkTradeDelete(0)` is null. Also add a `farmFundsAvailable`-based case: paying ₹5,000 from farm money when `farmFundsAvailable(4000, 0)` → `exceedsPool(5000, 4000) === true` (pins Review Focus 3 to the reused rule).
  (`trade-schemas.test.ts`): fruit delivery with qty 70, rate 250, amount 17500, no notes → parses; same with amount 17000 and no notes → error message above; with notes → parses; juice delivery with any amount and no rate → parses; `paymentMadeSchema` with `PARTNER` and no `paidById` → error; with `FARM_MONEY` and a `paidById` → error.
- [ ] **Step 2: Run** `npx vitest run src/lib/trade*.test.ts` → FAIL.
- [ ] **Step 3: Implement** both modules (money refinements imported from `ledger-schemas.ts` — export its `money` and `optionalText` helpers).
- [ ] **Step 4: Run** `npx vitest run` → all pass.
- [ ] **Step 5: Commit** `feat(ledger): trade rules and validation for deliveries, purchases and payments`

---

### Task 4: Sales service and actions (clients' rates, deliveries, payments received)

**Files:**
- Create: `src/lib/sales-service.ts`, `src/actions/sales.ts`
- Modify: `src/actions/customers.ts:75-85` (refuse delete when deliveries exist), `src/actions/ledger.ts` (refuse deleting an entry linked to a delivery/purchase payment: "This came from a payment — remove it from the delivery or purchase instead.")

**Interfaces:**
- Consumes: Task 2 models; Task 3 rules/schemas; `getFarmFundsTotals`, `incomeDeletionOverdraws`.
- Produces (`sales-service.ts`; `Db = typeof prisma`; `Actor = { id: string; role: string }`; all return `Promise<LedgerResult & { id?: string }>`):
  - `setClientRate(db, actor, input: ClientRateInput)` — ADMIN only
  - `createDelivery(db, actor, input: DeliveryInput)` — copies client `priceUnit`/`rate` for `FRUIT_SALES`; refuses a client with no rate for fruit ("Set a price for this client first.")
  - `updateDelivery(db, actor, id, input)` — recorder or ADMIN; `checkTradeEdit` with paid summed inside the transaction
  - `deleteDelivery(db, actor, id)` — recorder or ADMIN; `checkTradeDelete`
  - `recordPaymentReceived(db, actor, deliveryId, input: PaymentReceivedInput)` — in one transaction: re-sum paid, refuse `exceedsBalance` ("Only ₹X is left to pay on this delivery."), create `LedgerEntry { type: 'INCOME', amount, date, category: delivery.product, source: null, partnerId: actor.id, recordedById: actor.id, notes: "Payment from <client> for delivery on <d MMM yyyy>" }`, then `DeliveryPayment` with its `ledgerEntryId`
  - `deletePaymentReceived(db, actor, paymentId)` — recorder or ADMIN; in one transaction refuse under `incomeDeletionOverdraws` (same message as `deleteLedgerEntry`), delete payment then its ledger entry
- Produces (`actions/sales.ts`): one action per service function with the same name, `(…args) => Promise<LedgerResult>`; each: `auth()` → `assertLedgerWriter` → schema parse → service → `logAudit({ action: 'sales.<verb>', … })` → `revalidatePath` for `/ledger`, `/ledger/sales`, `/ledger/partners`

- [ ] **Step 1: Write failing test** in `src/lib/trade.test.ts` for the one remaining pure piece this task adds: `paymentNote('Lulu Mall – (HYD)', new Date('2026-10-08'))` → `'Payment from Lulu Mall – (HYD) for delivery on 8 Oct 2026'` (export `paymentNote` and `farmerPaymentNote(name, date)` → `'Paid Parasuram for purchase on 9 Oct 2026'` from `trade.ts`).
- [ ] **Step 2: Run** → FAIL. **Step 3:** implement the note helpers, the service and the actions. **Step 4:** `npx vitest run && npx tsc --noEmit -p . && npx eslint src` → pass.
- [ ] **Step 5: Smoke against DEV** with a throwaway `tsx -e` snippet that creates a `TEST – smoke` client with rate, a delivery, a ₹1 payment, asserts one INCOME ledger entry linked to it, deletes payment, delivery and client, and asserts nothing remains. Expected output: `smoke ok`.
- [ ] **Step 6: Commit** `feat(sales): deliveries and payments received create linked ledger income`

---

### Task 5: Buying service and actions (farmers, purchases, payments made)

**Files:**
- Create: `src/lib/buying-service.ts`, `src/actions/buying.ts`

**Interfaces:**
- Consumes: as Task 4, plus `farmFundsAvailable`, `exceedsPool`.
- Produces (`buying-service.ts`, same `Db`/`Actor`/result conventions):
  - `createFarmer(db, actor, input)`, `updateFarmer(db, actor, id, input)` — ADMIN only; `deleteFarmer(db, actor, id)` — ADMIN, refused when purchases exist ("This farmer has purchases, so they can't be deleted.")
  - `createPurchase`, `updatePurchase`, `deletePurchase` — mirror of deliveries (copy farmer `priceUnit`/`rate`; `checkTradeEdit`/`checkTradeDelete`)
  - `recordPaymentMade(db, actor, purchaseId, input: PaymentMadeInput)` — one transaction: re-sum paid and refuse `exceedsBalance` ("Only ₹X is left to pay on this purchase."); if `FARM_MONEY`, refuse when `exceedsPool(amount, farmFundsAvailable(...))` with "Only ₹X available in farm money."; if `PARTNER`, verify `paidById` is an ADMIN/PARTNER user ("That partner was not found."); create `LedgerEntry { type: 'EXPENDITURE', category: FARMER_PAYMENT_CATEGORY, source: FARM_MONEY ? 'FARM_INCOME' : 'OWN_POCKET', partnerId: PARTNER ? paidById : actor.id, recordedById: actor.id, notes: farmerPaymentNote(...) }`, then `PurchasePayment`
  - `deletePaymentMade(db, actor, paymentId)` — recorder, the paying partner, or ADMIN; deletes payment then ledger entry in one transaction
- Produces (`actions/buying.ts`): one action per service function, same wrapper pattern, audit `buying.<verb>`, revalidate `/ledger`, `/ledger/buying`, `/ledger/partners`

- [ ] **Step 1:** No new pure logic — rules come from Task 3. **Implement** service and actions.
- [ ] **Step 2: Verify** `npx vitest run && npx tsc --noEmit -p . && npx eslint src` → pass.
- [ ] **Step 3: Smoke against DEV** (`tsx -e`): `TEST – smoke farmer` at ₹220/kg, purchase 10 kg (amount 2200), pay ₹200 with `PARTNER` = admin → one EXPENDITURE `OWN_POCKET` `FARMER_PAYMENT` entry linked; attempt ₹2,001 → "Only ₹2,000 is left…"; attempt `FARM_MONEY` larger than available → "Only ₹… available in farm money."; clean up; print `smoke ok`.
- [ ] **Step 4: Commit** `feat(buying): farmers, purchases and payments made create linked ledger expenses`

---

### Task 6: Sales screens

**Files:**
- Create: `src/app/ledger/(protected)/sales/page.tsx` (summary + status filter + delivery list + "Other income" section), `sales/[id]/page.tsx` (detail, payments, edit/delete), `sales/owed/page.tsx` ("Clients owe us"), `sales/clients/page.tsx`; components `src/components/ledger/sales/DeliveryForm.tsx`, `PaymentReceivedForm.tsx`, `ClientRateForm.tsx`, `DeliveryRow.tsx`
- Modify: `LedgerSidebar.tsx` (Sales tab live)

**Interfaces:**
- Consumes: Task 4 actions; `payState`, `DELIVERY_STATUS_LABELS`, `balanceLeft`, `lineAmount`, `categoryLabel`; `Money`, `SummaryCard`, `PageHeader`, bottom-sheet classes.
- Behaviour pinned by the spec:
  - `/ledger/sales` header "Sales" + "+ Delivery"; `SummaryCard` main **Clients owe us** (all time), others "Delivered this month", "Received this month"; filter chips All · Delivered · Part paid · Paid via `?status=`; rows: client, date, product, qty + unit, amount, status chip, "₹X left" when part paid; links to "Clients owe us" and "Clients".
  - **Other income**: INCOME ledger entries with no `deliveryPayment`, listed at the bottom only when any exist, deletable under the existing `deleteLedgerEntry` rules.
  - Delivery form: client picker first (only clients with a rate) → shows "₹250 / kg" → amount updates live from accepted qty; product defaults to Fruit; choosing Juice/Powder/Oil hides rate and asks for amount; notes become required (label "Notes *") when the fruit amount differs from qty × rate.
  - Payment form: amount pre-filled with balance left, date today, mode (UPI default), reference, notes; submit button disabled while pending (Review Focus 1).
  - `/ledger/sales/owed`: one row per client — delivered, received, still owed, oldest unpaid date — sorted by owed desc; tap → `/ledger/sales?client=<id>`.
  - `/ledger/sales/clients`: list with unit and rate; ADMIN sees "Add client" / edit (creates the `Customer` with `companyName`, `priceUnit`, `rate`).
- [ ] **Step 1: Build pages/components.** **Step 2: Verify** `npx tsc --noEmit -p . && npx eslint src && npx vitest run`. **Step 3: Drive it** with Playwright at 390×844 against the dev server: create `TEST – UI` client, a delivery, a part payment, full payment; screenshot list/detail/owed; confirm status chips change Delivered → Part paid → Paid, a double click on "Save payment" records one payment, and the Expenses page shows nothing new; then delete test rows. **Step 4: Commit** `feat(sales): sales tab with deliveries, payments received and clients owe us`

---

### Task 7: Buying screens

**Files:**
- Create: `src/app/ledger/(protected)/buying/page.tsx`, `buying/[id]/page.tsx`, `buying/owed/page.tsx` ("We owe farmers"), `buying/farmers/page.tsx`; components `src/components/ledger/buying/PurchaseForm.tsx`, `PaymentMadeForm.tsx`, `FarmerForm.tsx`, `PurchaseRow.tsx`

**Interfaces:**
- Consumes: Task 5 actions; `PURCHASE_STATUS_LABELS`; the same UI pieces as Task 6.
- Behaviour: mirror of Task 6 with "Buying", "+ Purchase", summary main **We owe farmers**, others "Bought this month", "Paid this month", filters All · To pay · Part paid · Paid. Payment-made form adds **Paid from**: Farm money / Paid by partner, and when partner → partner picker defaulting to the current user (label "Paid by"), using `Reveal` for the picker. Error text from the service shown inline.
- [ ] **Step 1: Build.** **Step 2: Verify** tsc/eslint/vitest. **Step 3: Drive it** at 390×844: farmer, purchase, pay part from a partner, then try paying the rest from farm money with insufficient funds (expect the inline "Only ₹X available in farm money."), check the Partners tab credits the partner's own-pocket payment; clean up. **Step 4: Commit** `feat(buying): buying tab with purchases, payments made and we owe farmers`

---

### Task 8: Expenses and Partners tabs

**Files:**
- Modify: `src/app/ledger/(protected)/expenses/page.tsx`, `src/components/ledger/EntryForm.tsx`, `src/actions/ledger.ts`, `src/app/ledger/(protected)/partners/SettlementClient.tsx`

**Interfaces:**
- Consumes: Task 1 labels/categories; Task 4 delete guard.
- Behaviour:
  - Expenses list = `EXPENDITURE` entries **without** a linked `purchasePayment`; summary card main "Spent", others "Paid by partners" / "From farm money"; rows show `sourceLabel(source, partner.name)`.
  - `EntryForm` becomes an expense form: no Income/Expenditure toggle (hidden `type=EXPENDITURE`), title "New expense", button "+ Expense". `ledgerEntrySchema` rejects `type: 'INCOME'` with "Income comes from client payments in Sales." (so `createLedgerEntry` does too).
  - Partners tab: per-partner "Paid by them" now includes farmer payments paid by that partner (they are `OWN_POCKET` entries already — verify, no code change expected beyond labels); no loan figures.
- [ ] **Step 1: Write failing test** in `src/lib/ledger-schemas.test.ts`: `ledgerEntrySchema.safeParse({ type: 'INCOME', amount: 100, category: 'FRUIT_SALES', date: '2026-10-01' })` fails with message "Income comes from client payments in Sales." (the refusal lives in the schema, so the action inherits it).
- [ ] **Step 2: Run** `npx vitest run src/lib/ledger-schemas.test.ts` → FAIL. **Step 3: Implement** the schema refinement, the Expenses page and the `EntryForm` changes.
- [ ] **Step 4: Verify** tsc/eslint/vitest; **drive it**: the Expenses page lists a manual expense but not a farmer payment.
- [ ] **Step 5: Commit** `feat(ledger): expenses-only tab and partners tab without loans`

---

### Task 9: Home (Option B)

**Files:**
- Create: `src/lib/home-summary.ts`, `src/lib/home-summary.test.ts`
- Replace: `src/app/ledger/(protected)/page.tsx`, `DashboardClient.tsx` → `HomeClient.tsx`

**Interfaces:**
- Produces:
  - `type Period = 'THIS_MONTH' | 'LAST_MONTH' | 'ALL'`; `periodRange(period: Period, now: Date): { from: Date | null; to: Date | null }` — UTC month boundaries, `to` exclusive
  - `buildHomeSummary(input: { deliveries: {amount, paid, date, recordedById}[]; purchases: same; expenses: {amount, category, date, partnerId}[]; otherIncome: {amount, date}[]; farmMoneyInHand: number }, period: Period, now: Date, partnerId?: string): { moneyIn: { deliveredWorth, received, pending, otherIncome }, moneyOut: { boughtWorth, paid, toPay }, expenses: { category: string; amount: number }[] /* top 3 + 'EVERYTHING_ELSE' */, farmMoneyInHand: number }`
- Behaviour: period chips This month · Last month · All time (default This month); Farm/partner dropdown (as today); three blocks with two-segment bars (received green / pending amber; paid blue / to pay red), each labelled with both amounts; "Other income" line only when non-zero; "Farm money in hand" all-time and unaffected by period or partner; each block links to its tab. No own-pocket, share or loan figures.
- [ ] **Step 1: Write failing tests:** `periodRange('THIS_MONTH', new Date('2026-10-23T10:00:00Z'))` → from `2026-10-01T00:00:00Z`, to `2026-11-01T00:00:00Z`; `'LAST_MONTH'` → Sep 1 → Oct 1; `'ALL'` → nulls; an expense dated `2026-10-01` counts in THIS_MONTH and one dated `2026-09-30` does not; `buildHomeSummary` with deliveries `[ {amount: 17500, paid: 0}, {amount: 12000, paid: 12000} ]` → `deliveredWorth 29500, received 12000, pending 17500`; five expense categories collapse into top three + `EVERYTHING_ELSE`; passing `partnerId` keeps only that partner's rows but leaves `farmMoneyInHand` unchanged.
- [ ] **Step 2: Run** → FAIL. **Step 3: Implement** lib + page + `HomeClient`. **Step 4: Verify** vitest/tsc/eslint; screenshot at 390×844 and 1280×900. **Step 5: Commit** `feat(home): money in, money out, expenses and farm money at a glance`

---

### Task 10: Test data scripts and final check

**Files:**
- Create: `scripts/farm-test-data.ts`
- Modify: `package.json` scripts: `"farm-test:seed": "tsx scripts/farm-test-data.ts seed"`, `"farm-test:clear": "tsx scripts/farm-test-data.ts clear"`

**Interfaces:**
- Consumes: Task 4/5 services only (never writes ledger rows directly); actor = first ADMIN user by `createdAt`.
- Behaviour: `seed` refuses if any `TEST –` client/farmer exists ("Test data already present — run farm-test:clear first."). Creates: clients `TEST – Mart HYD` (KG ₹250), `TEST – Club BLR` (PIECE ₹120), `TEST – Cafe BLR` (KG ₹600); farmers `TEST – Farmer A` (KG ₹220), `TEST – Farmer B` (KG ₹200); 6 deliveries covering Delivered, Part paid, Paid (dated across this and last month); 4 purchases covering To pay, Part paid, Paid; payments made both from farm money (after enough income exists) and paid by the admin. `clear` deletes, in order, test payments (via the service delete functions, so linked ledger entries go too), then deliveries/purchases, then clients/farmers; if a payment delete is refused for overdrawing farm money, it stops before deleting anything else and prints the refusal plus the farm-money expenses dated after the seed. Both print a summary.
- [ ] **Step 1: Implement.** **Step 2: Do not run against DEV until the user says so** — dry-check with `npx tsc --noEmit -p .`.
- [ ] **Step 3: Final verification:** `npx vitest run && npx tsc --noEmit -p . && npx eslint src` all pass; Playwright screenshots of every tab at 390×844 show no horizontal scroll (`scrollWidth === 390`).
- [ ] **Step 4: Commit** `chore: farm test-data seed and clear scripts`
