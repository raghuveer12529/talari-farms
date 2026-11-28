# Edit permissions and change history (farm ledger)

## Why

Three partners share one ledger. Mistakes need fixing (a wrong payment date, a typo in an
expense), but nobody should be able to quietly change a number. So: people fix their own
entries, an admin can fix anything, and every edit or delete leaves a record that **all
partners can see**.

## Goals

- A partner can edit or delete entries **they recorded**. An admin can edit or delete **any**
  entry. A partner can never edit or delete another partner's entry; the buttons don't show.
- Payments (received and made) and expenses / other income become **editable**. Today they
  are delete-and-redo.
- Every edit records **who, when, and each changed field before → after**. Every delete
  records **who, when, and what the entry was**.
- All partners see this history in two places: a **History** section on each delivery and
  purchase page, and a **Changes** page listing every edit and delete.

## Non-goals

- Changing who may *create* things. Partners keep recording deliveries, purchases,
  payments (including Mark paid) and expenses as today.
- Undo / restore from history.
- Backfilling before → after for old records (there is no "before" to recover). Old one-line
  audit records may simply not appear, or appear as-is. Builder's choice.
- The ERP audit page at `/app/audit` stays as it is.

## Anti-goals (would be a failure even if it works)

- Any way for anyone, including an admin, to edit or delete a history record.
- A change that saves without its history record (history must not be best-effort).
- An edit that bypasses a safety check that create/delete already enforce.

## Rules

**Ownership.** An entry belongs to whoever recorded it (`recordedById`). For legacy ledger
entries where `recordedById` is null, the owner is `partnerId`. Confirmed: the recorder is
the owner. Today `canDeleteEntry` also lets the partner whose money it was delete an entry
someone else recorded on their behalf; that goes away (an admin can still change it).

**Permission.** `ADMIN` → any entry. `PARTNER` → own entries only. Enforced on the server
in every edit/delete action. The UI hides Edit/Delete when not allowed.

**Safety checks apply to everyone, admins included:**
- A delivery/purchase with payments can't be deleted until its payments are removed.
- Once a delivery/purchase has payments, its client/farmer, date and product are locked, and
  its amount can't go below what's already paid (existing `checkTradeEdit`).
- Income can't be reduced or removed below what farm money has already spent
  (existing `incomeDeletionOverdraws`, applied to the *reduction* on edit).
- Farm-money spending can't exceed what's available (existing `exceedsPool`, applied to the
  *increase* on edit).
- A payment's amount can't exceed the delivery/purchase balance, counting this payment's
  current amount as available again.
- A ledger entry that came from a payment can't be edited or deleted directly; it is changed
  through its payment (as delete already works today).

## What becomes editable

| Thing | Editable fields | Notes |
|---|---|---|
| Delivery, purchase | as today | Permission tightens to the rule above (already recorder-or-admin). |
| Payment received | amount, date, mode, reference, notes | Its linked INCOME ledger entry's amount and date change with it, in the same transaction. |
| Payment made (farmer) | amount, date, mode, reference, notes | Linked EXPENDITURE entry follows. *My call: "paid from" (farm money / partner) is not editable; delete and re-record to change it, to keep the pool logic simple.* |
| Expense | everything the add form has | Through the same form used to add it, prefilled. |
| Other income | not editable (delete only, with history) | Found while planning: new income can't be added any more (it comes from client payments), so there's no form to edit it with. Only older rows exist. |
| Client rate, farmer | as today (admin-only already) | Only gains before → after history. |

Where edits happen: on the delivery/purchase detail page for the item and its payments
(each payment row gets Edit next to its existing Delete), and on the expenses / other-income
lists for ledger entries.

## History records

- Written **inside the same database transaction** as the change. If the history write
  fails, the change fails.
- Stored in the existing `AuditLog` table: action, entity, entityId, user, time, a summary
  line, and `metadata` with either `changes: [{ field, label, before, after }]` (edit) or
  `snapshot: {...}` (delete). Values are stored display-ready (₹ formatted, dates as
  "16 Oct 2026", mode labels) so the UI doesn't need to know every field type.
- Only changed fields are recorded. An edit that changes nothing writes nothing.
- Each record knows the **delivery or purchase it belongs to** (for payments too, even after
  the payment is deleted), so a page can show its own history. A nullable, indexed
  `parentId` column on `AuditLog` is the suggested way; the builder may choose another that
  keeps the lookup indexed.

## Where it's shown

**History section** on `/ledger/sales/[id]` and `/ledger/buying/[id]`, below payments,
newest first:

> **Raghu** edited payment · 28 Oct 2026, 4:12 pm
> Amount ₹9,000 → ₹10,000 · Date 15 Oct → 16 Oct

> **Suresh** deleted a payment · 27 Oct 2026, 9:03 am
> ₹5,000 · UPI · 20 Oct 2026

Starts with a "Recorded by X on <date>" line from the row itself. Empty state: "No changes
since it was recorded."

**Changes page** at `/ledger/changes`, a new item in the ledger menu, visible to ADMIN and
PARTNER:
- Every edit and delete across deliveries, purchases, payments, expenses/other income,
  client rates and farmers, newest first, paginated.
- Each line: who, what (e.g. "edited delivery · TEST – Cafe BLR, 15 Oct"), when, and the
  before → after lines. Links to the item if it still exists.
- A partner filter (All / each partner). Uses the app's existing list/card styling.

## Constraints

- Next.js app router, Prisma on hosted Postgres, existing ledger patterns: server actions
  in `src/actions/*` calling services in `src/lib/*-service.ts`, Zod schemas in
  `src/lib/trade-schemas.ts` / ledger schemas, pure rules in `src/lib/trade.ts` with
  Vitest tests.
- Any schema change ships as a Prisma migration in `prisma/migrations`.
- Money and farm-money checks keep using the existing locks (`lockFarmFunds`, row
  `FOR UPDATE`) inside the transaction that writes.

## Left to the builder

- Exact component structure, the before → after diff helper's shape (should be pure and
  unit-tested), pagination size, and whether old summary-only audit rows appear on the
  Changes page.
