# Edit Permissions and Change History Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Recorder-or-admin edit/delete everywhere in the farm ledger, editable payments and expenses, and a before → after history every partner can see.

**Architecture:** Pure helpers (`src/lib/change-log.ts`) turn rows into display-ready field diffs and snapshots; a server helper (`src/lib/change-record.ts`) writes them to `AuditLog` inside the same Prisma transaction as the change, tagged with the delivery/purchase they belong to (`parentId`). Services gain edit functions for payments; actions stop using best-effort `logAudit` for edits/deletes. Two read views: a History section on item pages and a `/ledger/changes` page.

**Tech Stack:** Next.js app router (server actions), Prisma + hosted Postgres, Zod, Vitest, Tailwind.

**Spec:** `docs/superpowers/specs/2026-10-28-edit-permissions-and-history-design.md`

## Global Constraints

- Owner of an entry = `recordedById`; legacy ledger entries with null `recordedById` are owned by `partnerId`.
- `ADMIN` may edit/delete any entry; `PARTNER` only entries they own. Enforced server-side in every edit/delete; UI hides buttons otherwise.
- All existing safety checks apply to admins too (payments-exist delete block, `checkTradeEdit` locks, farm-money overdraw, payment ≤ balance, payment-linked ledger entries only via their payment).
- History is written in the same transaction as the change; if it fails, the change fails. Nobody can edit or delete history.
- Edits record only changed fields, as display-ready strings (`₹9,000`, `16 Oct 2026`, `UPI`). An edit with no changed field writes no record.
- Deletes record a snapshot of the entry.
- Creates keep using the existing `logAudit` (best-effort) and are **not** shown on the Changes page.
- Farmer payment "paid from" is not editable. Payment-edit fields: amount, date, mode, reference, notes.
- `/app/audit` (ERP) is unchanged.
- Before any migration or DB command, run the dev-DB guard (`scripts/dev-guard.ts` → `requireDevDatabase()`); stop if it refuses.

## Review Focus

1. An edit that "changes" nothing (amount `9000` vs `9000.00`, same calendar date at a different time, empty vs missing notes) → saves with no history row, no error. Pinned in Task 2.
2. A partner editing or deleting a payment someone else recorded, on a delivery they recorded themselves → refused. Pinned in Task 1 (rule) and Task 5 (service uses the payment's own recorder).
3. Lowering a received payment after farm money was spent from it → refused with the existing overdraw message; raising a farm-money farmer payment beyond what's available → refused. Pinned in Task 5.
4. Editing a payment to exactly the remaining balance (paying off) is allowed; a paisa over is refused. Pinned in Task 5.
5. A deleted payment's record still shows in its delivery's History. Pinned by `parentId` in Tasks 3–4 and checked manually in Task 7.

---

### Task 1: Ownership rule

**Files:**
- Modify: `src/lib/ledger-auth.ts` (replace `canDeleteEntry`)
- Modify: `src/lib/ledger-auth.test.ts`
- Modify callers: `src/actions/ledger.ts`, `src/lib/buying-service.ts` (payment delete), `src/app/ledger/(protected)/expenses/page.tsx`, `src/app/ledger/(protected)/sales/page.tsx`

**Interfaces:**
- Produces: `canModifyEntry(user: { id: string; role?: string }, entry: { recordedById: string | null; partnerId?: string | null }): boolean` — admin → true; else `(entry.recordedById ?? entry.partnerId) === user.id`. Used by every later task for trade rows, payments and ledger entries.

- [ ] **Step 1: Rewrite the `canDeleteEntry` tests as `canModifyEntry` tests** using the existing fixtures:
  - `canModifyEntry(MAHESH, onBehalf)` → `true` (recorder)
  - `canModifyEntry(SURESH, onBehalf)` → `false` (money is his, but Mahesh recorded it)
  - `canModifyEntry(RAGHU, onBehalf)` → `false`
  - `canModifyEntry(ADMIN, onBehalf)` → `true`
  - `canModifyEntry(SURESH, selfMade)` → `true` (legacy: owner is partnerId)
  - `canModifyEntry(MAHESH, selfMade)` → `false`
  - `canModifyEntry(SURESH, { recordedById: SURESH.id })` → `true` (trade row, no partnerId)
- [ ] **Step 2:** `npx vitest run src/lib/ledger-auth.test.ts` → FAIL (`canModifyEntry` not exported).
- [ ] **Step 3:** Implement `canModifyEntry`, delete `canDeleteEntry`, update the callers. In `buying-service.ts` `deletePaymentMade`, the check becomes `canModifyEntry(actor, payment)` only (drop the "or made" branch) with error `'You can only change payments you recorded.'`. In `actions/ledger.ts` the delete error becomes `'You can only change entries you recorded.'`.
- [ ] **Step 4:** `npx vitest run && npx tsc --noEmit -p . && npx eslint src` → all pass (ignore pre-existing errors under `.next/`).
- [ ] **Step 5:** Commit `feat(ledger): recorder-or-admin ownership rule`.

### Task 2: Change-log core

**Files:**
- Create: `src/lib/change-log.ts`, `src/lib/change-log.test.ts`
- Create: `src/lib/change-record.ts`
- Modify: `prisma/schema.prisma` (`AuditLog`), new migration `prisma/migrations/<timestamp>_audit_log_parent/`

**Interfaces:**
- Produces (pure, `change-log.ts`):
  - `type FieldKind = 'money' | 'date' | 'text' | 'qty' | 'mode' | 'source' | 'unit'`
  - `interface FieldSpec { key: string; label: string; kind: FieldKind }`
  - `interface FieldChange { field: string; label: string; before: string; after: string }`
  - `interface SnapshotLine { label: string; value: string }`
  - `formatFieldValue(kind: FieldKind, value: unknown): string` — money → `formatRupees` (accepts number/Decimal/string), date → `"16 Oct 2026"` (UTC), mode → `PAYMENT_MODE_LABELS`, source → `FUND_SOURCE_LABELS`, unit → `kg`/`piece`, qty → `formatNumber(n, 3)`, text → trimmed; null/undefined/'' → `'—'`.
  - `diffFields(before: Record<string, unknown>, after: Record<string, unknown>, fields: FieldSpec[]): FieldChange[]` — compares formatted strings, returns only differing fields in `fields` order.
  - `snapshotOf(row: Record<string, unknown>, fields: FieldSpec[]): SnapshotLine[]` — skips `'—'` values.
  - Field lists: `DELIVERY_FIELDS` (customerId as text label "Client" is **not** included — client name goes in the summary; include date, product (text), acceptedQty, rejectedQty, rate, amount, notes), `PURCHASE_FIELDS` (date, acceptedQty, rejectedQty, rate, amount, notes), `PAYMENT_FIELDS` (amount, date, mode, reference, notes), `ENTRY_FIELDS` (amount, date, category (text, via `categoryLabel` before diffing), source, notes), `CLIENT_RATE_FIELDS` (unit, rate), `FARMER_FIELDS` (name, phone, unit, rate, notes).
- Produces (server, `change-record.ts`):
  - `recordChange(tx: Prisma.TransactionClient, actor: { id: string; role: string }, input: { action: string; entity: string; entityId: string; parentId: string | null; summary: string; changes?: FieldChange[]; snapshot?: SnapshotLine[] }): Promise<void>` — reads the actor's name with `tx.user.findUnique`, writes one `AuditLog` row with `metadata: { changes } | { snapshot }`. Throws on failure (no try/catch).
  - `recordEdit(tx, actor, input & { before, after, fields }): Promise<boolean>` — computes `diffFields`; writes nothing and returns `false` when empty.
- Schema: `AuditLog.parentId String?` + `@@index([parentId])`. For payments, parentId = deliveryId/purchaseId; for deliveries/purchases, parentId = their own id; for ledger entries, client rates, farmers: `null`.

- [ ] **Step 1: Failing tests in `change-log.test.ts`:**
  - `diffFields({amount: 9000}, {amount: '9000.00'}, [{key:'amount',label:'Amount',kind:'money'}])` → `[]`
  - `diffFields({amount: 9000, date: new Date(Date.UTC(2026,9,15))}, {amount: 10000, date: new Date(Date.UTC(2026,9,16))}, PAYMENT_FIELDS)` → `[{field:'amount',label:'Amount',before:'₹9,000',after:'₹10,000'}, {field:'date',label:'Date',before:'15 Oct 2026',after:'16 Oct 2026'}]`
  - `diffFields({notes: null}, {notes: ''}, …notes text)` → `[]`; `{notes:'a'}`→`{notes:' a '}` → `[]`
  - `diffFields({mode:'UPI'},{mode:'CASH'}, …)` → `before:'UPI', after:'Cash'`
  - `snapshotOf({amount: 5000, mode: 'UPI', date: …20 Oct, reference: null, notes: ''}, PAYMENT_FIELDS)` → `[{label:'Amount',value:'₹5,000'},{label:'Date',value:'20 Oct 2026'},{label:'Mode',value:'UPI'}]`
- [ ] **Step 2:** `npx vitest run src/lib/change-log.test.ts` → FAIL.
- [ ] **Step 3:** Implement `change-log.ts`, then `change-record.ts`.
- [ ] **Step 4:** Run the dev-DB guard, then add `parentId` to `AuditLog` and run `npx prisma migrate dev --name audit_log_parent`. Expect a new migration folder and regenerated client.
- [ ] **Step 5:** `npx vitest run && npx tsc --noEmit -p .` → pass.
- [ ] **Step 6:** Commit `feat(ledger): change-log diff helpers and transactional change records`.

### Task 3: History for sales edits and deletes

**Files:**
- Modify: `src/lib/sales-service.ts` (`setClientRate`, `updateDelivery`, `deleteDelivery`, `deletePaymentReceived`)
- Modify: `src/actions/sales.ts` (drop `logAudit` for update/delete/rate-set; keep for creates and payment record)

**Interfaces:**
- Consumes: `recordEdit`, `recordChange`, `snapshotOf`, field lists (Task 2); `canModifyEntry` (Task 1).
- Produces: actions `sales.delivery.update`, `sales.delivery.delete`, `sales.payment.delete`, `sales.rate.set` written in-transaction. Summaries: `` `Edited delivery · ${clientName}, ${noteDate}` ``, `` `Deleted delivery · ${clientName}, ${noteDate}` ``, `` `Deleted payment · ${clientName}, delivery on ${noteDate}` ``, `` `Changed rate · ${clientName}` `` (use the existing `noteDate` format via `paymentNote`'s helper — export `noteDate` from `trade.ts`).

- [ ] **Step 1:** In each service function, after the safety checks pass and inside the same `$transaction`, call `recordEdit` (update/rate) with the row before and the input after, or `recordChange` with `snapshotOf(row, …)` (deletes) before deleting. Replace local `canModify` with `canModifyEntry`.
- [ ] **Step 2:** Remove the now-duplicate `logAudit` calls in `src/actions/sales.ts`.
- [ ] **Step 3:** `npx vitest run && npx tsc --noEmit -p . && npx eslint src` → pass.
- [ ] **Step 4:** On the dev server: edit a test delivery's amount, then check `AuditLog` has one `sales.delivery.update` row with `parentId` = the delivery id and `metadata.changes[0].before/after` (`npx prisma studio` or a one-off `tsx` query run after the dev-DB guard). Re-saving without changes adds no row.
- [ ] **Step 5:** Commit `feat(sales): record before/after history for edits and deletes`.

### Task 4: History for buying edits and deletes

**Files:**
- Modify: `src/lib/buying-service.ts` (`updateFarmer`, `deleteFarmer`, `updatePurchase`, `deletePurchase`, `deletePaymentMade`)
- Modify: `src/actions/buying.ts` (drop `logAudit` for those)

**Interfaces:** Same pattern as Task 3. Actions: `buying.farmer.update`, `buying.farmer.delete`, `buying.purchase.update`, `buying.purchase.delete`, `buying.payment.delete`. Summaries use the farmer name: `Edited purchase · <farmer>, <date>`, etc.

- [ ] **Step 1:** Add `recordEdit`/`recordChange` calls in-transaction as in Task 3; use `canModifyEntry`.
- [ ] **Step 2:** Remove duplicate `logAudit` calls.
- [ ] **Step 3:** `npx vitest run && npx tsc --noEmit -p . && npx eslint src` → pass.
- [ ] **Step 4:** Dev-server check as in Task 3 for a purchase edit and a payment delete (record has `parentId` = purchase id).
- [ ] **Step 5:** Commit `feat(buying): record before/after history for edits and deletes`.

### Task 5: Editable payments

**Files:**
- Modify: `src/lib/trade.ts`, `src/lib/trade.test.ts` (pure check)
- Modify: `src/lib/trade-schemas.ts` (`paymentEditSchema = paymentReceivedSchema`, `PaymentEditInput`)
- Modify: `src/lib/sales-service.ts` (`updatePaymentReceived`), `src/lib/buying-service.ts` (`updatePaymentMade`)
- Modify: `src/actions/sales.ts`, `src/actions/buying.ts` (new actions)
- Modify: `src/components/ledger/sales/PaymentReceivedForm.tsx`, `src/components/ledger/buying/PaymentMadeForm.tsx` (edit mode)
- Modify: `src/app/ledger/(protected)/sales/[id]/page.tsx`, `src/app/ledger/(protected)/buying/[id]/page.tsx` (Edit per payment row)

**Interfaces:**
- Produces: `paymentEditExceeds(newAmount: number, oldAmount: number, tradeAmount: number, paidTotal: number): boolean` in `trade.ts` → `exceedsBalance(newAmount, tradeAmount, paidTotal - oldAmount)`.
- Produces: `updatePaymentReceived(db: Db, actor: Actor, paymentId: string, input: PaymentEditInput): Result` and `updatePaymentMade(db, actor, paymentId, input)`; actions `updatePaymentReceived(paymentId, input)` / `updatePaymentMade(paymentId, input)` in the action files, revalidating like their record counterparts. History action names `sales.payment.update` / `buying.payment.update`, parentId = delivery/purchase id, summary `Edited payment · <party>, delivery|purchase on <date>`.
- Produces: `PaymentReceivedForm` / `PaymentMadeForm` accept optional `payment?: { id: string; amount: number; date: string; mode: PaymentModeKey; reference: string | null; notes: string | null }`; when set, the button reads "Edit", the sheet title "Edit payment", fields prefill, `max` = balance + payment.amount, and `PaymentMadeForm` hides "Paid from"/"Paid by".

- [ ] **Step 1: Failing tests** for `paymentEditExceeds`:
  - `(18000, 9000, 18000, 9000)` → `false` (raising to pay off exactly)
  - `(18000.01, 9000, 18000, 9000)` → `true`
  - `(5000, 9000, 18000, 18000)` → `false` (lowering)
- [ ] **Step 2:** `npx vitest run src/lib/trade.test.ts` → FAIL; implement; → PASS.
- [ ] **Step 3:** Implement the services. Order inside one transaction: `lockFarmFunds` (sales always; buying when the payment's ledger entry source is `FARM_INCOME`), lock the delivery/purchase row, load payment + ledger entry + trade, permission via `canModifyEntry(actor, payment)`, then checks:
  - `paymentEditExceeds` → `` `Only ${formatRupees(balanceLeft(amount, paid - old))} is left to pay on this delivery.` `` (purchase wording for buying)
  - sales, `new < old`: `incomeDeletionOverdraws(totalIncome, spent, old - new)` → existing "farm money has already been spent against it" message
  - buying, `FARM_INCOME` and `new > old`: `exceedsPool(new - old, farmFundsAvailable(totalIncome, spent))` → `` `Only ${formatRupees(available)} available in farm money.` ``
  - then update the payment and its ledger entry (`amount`, `date`) and `recordEdit` with `PAYMENT_FIELDS`.
- [ ] **Step 4:** Add the actions (Zod-parse with `paymentEditSchema`, `firstError` on failure) and the form edit mode; on the detail pages show Edit next to Delete only when `canModifyEntry(user, payment)`.
- [ ] **Step 5:** `npx vitest run && npx tsc --noEmit -p . && npx eslint src` → pass.
- [ ] **Step 6:** Dev server: edit a payment's date and amount; the delivery's status, the Sales strip and Home update; a second partner's login sees no Edit/Delete on it; lowering a received payment below what farm money spent shows the refusal.
- [ ] **Step 7:** Commit `feat(ledger): edit payments with balance and farm-money checks`.

### Task 6: Editable expenses (and history for ledger-entry deletes)

**Files:**
- Modify: `src/actions/ledger.ts` (`updateLedgerEntry`, history in `deleteLedgerEntry`)
- Modify: `src/components/ledger/EntryForm.tsx` (edit mode)
- Modify: `src/app/ledger/(protected)/expenses/page.tsx` (Edit per row)

**Interfaces:**
- Produces: `updateLedgerEntry(id: string, formData: FormData): Promise<LedgerResult>` — same fields and Zod schema as create (`ledgerEntrySchema`, so `type` stays `EXPENDITURE`). History action `ledger.entry.update`, summary `Edited expense · <category label>, <date>`; delete writes `ledger.entry.delete` with `snapshotOf(entry, ENTRY_FIELDS)` and summary `Deleted expense|income · <category>, <date>`, both inside the transaction (move the delete into one `$transaction` if it isn't already).
- Produces: `EntryForm` optional `entry?: { id: string; amount: number; category: string; date: string; source: 'OWN_POCKET' | 'FARM_INCOME' | null; notes: string | null; partnerId: string }` → "Edit" button, title "Edit expense", prefilled, submits to `updateLedgerEntry`.

- [ ] **Step 1:** Implement `updateLedgerEntry`: auth + `assertLedgerWriter`; load entry; refuse when it has a linked payment (`'This came from a payment — change it from the delivery or purchase instead.'`); `canModifyEntry`; parse; in one transaction with `lockFarmFunds` when old or new source is `FARM_INCOME`: available = `farmFundsAvailable(totalIncome, spent - (old source FARM_INCOME ? old amount : 0))`, refuse with the create-path message if `exceedsPool(new, available)` for a `FARM_INCOME` result; validate `paidById` as create does; update; `recordEdit` with `ENTRY_FIELDS` plus a "Paid by" text field (partner name) when it changes.
- [ ] **Step 2:** Add history to `deleteLedgerEntry` inside its transaction.
- [ ] **Step 3:** EntryForm edit mode; Expenses rows show Edit when `canModifyEntry(user, entry)` and the entry has no linked payment.
- [ ] **Step 4:** `npx vitest run && npx tsc --noEmit -p . && npx eslint src` → pass.
- [ ] **Step 5:** Dev server: edit an expense's amount and source; farm-money total on Home moves accordingly; overspending farm money is refused.
- [ ] **Step 6:** Commit `feat(expenses): edit expenses with farm-money checks and history`.

### Task 7: History section on item pages

**Files:**
- Create: `src/lib/change-history.ts` (query + row shaping)
- Create: `src/components/ledger/ChangeHistory.tsx`
- Modify: `src/app/ledger/(protected)/sales/[id]/page.tsx`, `src/app/ledger/(protected)/buying/[id]/page.tsx`

**Interfaces:**
- Produces: `interface ChangeRow { id: string; at: Date; who: string; verb: 'edited' | 'deleted' | 'changed'; what: string; summary: string; lines: string[]; entity: string; entityId: string | null }`
- Produces: `toChangeRow(log: AuditLog): ChangeRow` (pure; `lines` = `"Amount ₹9,000 → ₹10,000"` per change, or one `"₹5,000 · UPI · 20 Oct 2026"` line joined from the snapshot values; rows without `metadata.changes/snapshot` yield `lines: []`) — unit-test it in `src/lib/change-history.test.ts` with one edit row and one delete row.
- Produces: `getItemHistory(parentId: string): Promise<ChangeRow[]>` — `AuditLog` where `parentId` = id and action ends in `.update` or `.delete`, newest first.
- Produces: `<ChangeHistory rows={ChangeRow[]} recorded={{ by: string; at: Date }} />` — heading "History"; first line "Recorded by <name> on <date>"; each row "**<who>** <verb> <what> · <date, time>" then its lines; empty: "No changes since it was recorded."

- [ ] **Step 1:** Write `toChangeRow` tests (edit → two lines exactly `Amount ₹9,000 → ₹10,000`, `Date 15 Oct 2026 → 16 Oct 2026`; delete → `₹5,000 · 20 Oct 2026 · UPI`) → FAIL → implement → PASS.
- [ ] **Step 2:** Implement `getItemHistory` and the component (use `glass-card rounded-2xl` sections like the payments list); render below payments on both detail pages.
- [ ] **Step 3:** `npx vitest run && npx tsc --noEmit -p . && npx eslint src` → pass.
- [ ] **Step 4:** Dev server: a delivery whose payment was edited then deleted shows both rows, newest first, after the payment is gone.
- [ ] **Step 5:** Commit `feat(ledger): history section on delivery and purchase pages`.

### Task 8: Changes page

**Files:**
- Create: `src/app/ledger/(protected)/changes/page.tsx`
- Modify: `src/lib/change-history.ts` (`getChanges`)
- Modify: `src/components/ledger/LedgerSidebar.tsx` (menu item)

**Interfaces:**
- Consumes: `ChangeRow`, `toChangeRow`, `ChangeHistory` row markup (extract the row into an exported `ChangeHistoryRow` if reused).
- Produces: `getChanges(opts: { userId?: string; page: number; pageSize: number }): Promise<{ rows: (ChangeRow & { href: string | null })[]; total: number }>` — actions with prefixes `sales.`, `buying.`, `ledger.entry.` ending `.update` or `.delete`; `href` = `/ledger/sales/<parentId>` or `/ledger/buying/<parentId>` when that row still exists, `/ledger/expenses` for ledger entries, `/ledger/sales/clients` / `/ledger/buying/farmers` for rate/farmer, else null.
- Page: title "Changes", partner picker (reuse `PartyFilter` with `param="by"`, options = ADMIN/PARTNER users), list newest first, 25 per page with Previous/Next links, empty state "No edits or deletes yet." Visible to every ledger user (layout already gates ADMIN/PARTNER).
- Sidebar: `{ label: 'Changes', href: '/ledger/changes', icon: History }` after Partners.

- [ ] **Step 1:** Implement `getChanges`, the page and the menu item.
- [ ] **Step 2:** `npx vitest run && npx tsc --noEmit -p . && npx eslint src` → pass.
- [ ] **Step 3:** Dev server, logged in as a partner (not admin): Changes is in the menu, lists the edits from earlier tasks, filters by partner, links open the right items; nothing on the page offers edit or delete.
- [ ] **Step 4:** Commit `feat(ledger): changes page visible to all partners`.
