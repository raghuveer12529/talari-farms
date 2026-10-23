# Farm ledger redesign: Sales, Buying, Expenses, Partners, and a Home screen for numbers at a glance

**Date:** 2026-10-23
**Status:** Draft for approval
**Supersedes:** `2026-10-23-sales-deliveries-design.md` (the Sales part is folded into this document)
**Builds on:** branch `ledger-mobile-ui` (mobile ledger UI: `Money`, `SummaryCard`, `PageHeader`, `PasswordInput`, `Reveal`, bottom-sheet forms, bottom tab bar). That work must be committed first; build this on a new branch from that commit.

## How the farm operates (from the user)

Talari Farms is three equal partners (Raghuveer, Siva, Pulender). They:

1. **Grow** Gac fruit on their own farm.
2. **Buy** Gac fruit from other farmers (e.g. Parasuram at ₹220/kg, Ravi Vijayawada at ₹200/kg, Bindu Madam, Buchi Reddy) and must keep track of whether each farmer has been paid.
3. **Deliver** fruit — their own and bought, mixed — to retail clients (Lulu Mall, Q-Mart, FirstClub, FoodStories, …), who pay later.
4. **Spend** on transport, petrol, packing boxes, fertilizer and so on, paid either from **farm money** or **out of a partner's own pocket**.

Today all of this lives in a Google Sheet (tabs: Overview, Expenditure, Income, Procurement Details, Detailed Sales, Customer Details). The sheet is messy and has to be updated by hand. The goal is for the app to replace it, and to let the partners **see the farm's numbers at a glance** on their phones.

## Goals

1. Record each client **delivery** once; record **payments received** against it. Money counts as income only when the client pays.
2. Record each **purchase** from a farmer once; record **payments made** against it, paid either from farm money or by a partner.
3. Payments received and payments made reach the ledger **automatically**; nobody types the same money twice.
4. A **Home** screen that answers: how much did we deliver and get paid; how much do clients still owe; how much did we buy and still owe farmers; what did we spend on everything else; how much farm money is in hand.
5. Partners can see, separately, who has put in what and who owes whom (**Partners** tab).
6. Everything works one-handed on a phone at 390px wide.

## Non-goals (this round)

- **Loans** — removed from the app entirely (see below).
- **Profit per fruit / on bought fruit.** The user explicitly does not want an estimate, and an exact figure is impossible because own and bought fruit go out mixed in the same deliveries, and some clients pay per piece. Not built, not estimated.
- Bills/invoices/PDFs. The ERP's GST invoice feature under `/app` stays untouched and unconnected.
- Stock/inventory tracking.
- **Importing the real sheet data.** Only test data this round. The user will explicitly say when to import from the sheet; do not import before then.

## Anti-goals (a failure even if it works)

- Ledger money and recorded payments ever disagreeing (a payment without its ledger entry, or an orphaned entry).
- A delivery counting as income before the client pays; a purchase counting as spending before the farmer is paid.
- Any per-fruit profit estimate appearing anywhere.
- Recording a delivery or purchase being slower on a phone than typing a row in the sheet.
- Test data that can be mistaken for real data, or cannot be cleanly removed.

## Names (chosen by the user — use them everywhere in the UI)

| Thing | Name in the UI |
|---|---|
| Stores we sell to | **Clients** |
| Fruit handed over to a client | **Delivery** |
| Money a client pays us | **Payment received** |
| Farmers we buy from | **Farmers** |
| Fruit bought from a farmer | **Purchase** |
| Money we pay a farmer | **Payment made** |
| Petrol, boxes, transport, fertilizer… | **Expenses** |
| A partner paid with their own money (was "Own Pocket") | **Paid by partner** — shown with the name, e.g. "Paid by Siva" |
| Paid from what the farm has earned (was "Farm Income") | **Farm money** |
| Client-side statuses | **Delivered** → **Part paid** → **Paid** |
| Farmer-side statuses | **To pay** → **Part paid** → **Paid** |

Tabs (bottom bar on phones, sidebar on desktop): **Home · Sales · Buying · Expenses · Partners**. The old "Partners" admin page (adding logins, passwords) becomes **Settings**, reached from a link in the top bar, admin only.

Internal enum/table names may stay as they are (`OWN_POCKET`, `FARM_INCOME`, …); only the UI wording changes.

## The money model

**Payments are one at a time, in both directions (confirmed by the user):** a client pays for one delivery per payment, and the farm pays a farmer for one purchase per payment. No lump sums spread across several deliveries or purchases. Part payments of a single delivery or purchase are still allowed.


All money that has actually moved is a `LedgerEntry`, as today:

| Event | Ledger entry created | Source |
|---|---|---|
| Payment received from a client | INCOME | — |
| Payment made to a farmer | EXPENDITURE | Farm money **or** Paid by partner (who) |
| Any other expense | EXPENDITURE | Farm money **or** Paid by partner (who) |

Deliveries and purchases themselves are **not** ledger entries — they are what is owed. Their status is derived from the payments against them.

The existing rules carry over unchanged and apply to all three:
- Spending from **farm money** may not exceed farm money in hand (`farmFundsAvailable`/`exceedsPool` in `src/lib/ledger-pools.ts`), checked inside the writing transaction.
- Income that farm money has already been spent against may not be deleted (`incomeDeletionOverdraws`).
- **Paid by partner** spending counts as that partner's capital in the Partners tab, exactly like today's own-pocket expenses — including payments made to farmers.

**Farm money in hand** = all payments received − everything paid from farm money (expenses and payments made). This is today's farm-funds pool.

## Sales tab (clients, deliveries, payments received)

### Clients
- Name, **unit** (`KG` or `PIECE`), agreed **rate** per unit, optional phone and notes.
- Changing a rate affects only new deliveries; each delivery stores the rate and unit it was made at.
- Only ADMIN adds clients or changes rates. All partners can see them.
- *My call:* reuse the ERP `Customer` table (`companyName` = client name) with new nullable `priceUnit` and `rate` columns. The delivery form only offers customers with a rate and unit set. The ERP customer delete must refuse a customer that has deliveries. ERP-side renames are acceptable (the ERP is unused).

### Deliveries
- Client, date, product, **accepted qty**, rejected qty (optional, informational), rate and unit (copied from client), amount, notes, who recorded it.
- **Product** is one of the existing sale categories: Fruit (`FRUIT_SALES`, default), Juice, Powder, Oil. It becomes the category of the income entries its payments create.
- *My call:* the client's rate and unit are for **fruit** (every client in the sheet buys only Gac fruit at one price). For Juice, Powder or Oil deliveries the amount is typed directly — no rate, no override notes needed. A per-product price list can come later if clients start buying other products.
- **Amount** defaults to accepted qty × rate (rounded to the paisa — the sheet has 62.375 kg × ₹220 = ₹13,722.50) and can be overridden — notes then required (real case: Grammiq weighed in kg, pays per piece). Decimal quantities allowed (6.5 kg, 62.375 kg).
- **Status** (derived): paid 0 → **Delivered**; 0 < paid < amount → **Part paid** (with balance left); paid = amount → **Paid**.
- Any partner can record. Edit/delete by recorder or ADMIN. With no payments: freely editable/deletable. *My call:* once any payment exists, client, product and date are locked; qty/rate/amount/notes stay editable but amount can never go below what has been paid; deletion needs the payments removed first.

### Payments received
- Amount (defaults to balance left; no overpayment), date (defaults to today), mode (UPI / bank transfer / cash / cheque — existing `PaymentMode` enum), optional reference/notes.
- In **one transaction**: create the payment and its linked INCOME ledger entry (category = delivery's product, `partnerId` = `recordedById` = whoever records it, notes like "Payment from Lulu Mall – (HYD) for delivery on 8 Oct 2026"). One-to-one link.
- Deleting a payment deletes its ledger entry in the same transaction, refused under `incomeDeletionOverdraws`. Recorder or ADMIN.
- *My call:* a new `DeliveryPayment` model, not the ERP `Payment` table (which is tied to invoices and receipt numbering).

### Screens
- Header with **+ Delivery** (bottom-sheet form: client first → shows "₹250 / kg" → amount updates live as qty is typed).
- Summary: **Clients owe us** (headline, all time), with delivered-this-month and received-this-month underneath.
- Filter: All · Delivered · Part paid · Paid. Delivery list newest first: client, date, product, qty + unit, amount, status chip, balance left. Tap → detail with payments, **Record payment** (bottom sheet), edit/delete as allowed.
- **Clients owe us** view: one row per client — delivered, received, still owed, oldest unpaid date — sorted by amount owed, highest first.
- **Clients** list (admin can add/edit) reachable from this tab.

## Buying tab (farmers, purchases, payments made) — mirrors Sales

### Farmers
- Name, **unit** (`KG` or `PIECE`; real data is all kg), agreed **rate** per unit, optional phone, village/notes. Real examples (not to import yet): Parasuram ₹220/kg, Ravi Vijayawada ₹200/kg, Bindu Madam ₹220/kg, Buchi Reddy ₹200/kg.
- Only ADMIN adds farmers or changes rates. Rate changes affect only new purchases.
- New `Farmer` model (no existing table fits).

### Purchases
- Farmer, date, **accepted qty**, rejected qty (optional; the sheet tracks total/accepted/rejected — farmers are paid on accepted), rate and unit (copied), amount, notes, who recorded it.
- Amount defaults to accepted qty × rate, overridable with notes required — same as deliveries.
- **Status** (derived): paid 0 → **To pay**; partial → **Part paid**; full → **Paid**.
- Edit/delete and locking rules identical to deliveries (farmer and date locked once any payment exists).

### Payments made
- Amount (defaults to balance left; no overpayment), date, mode, optional reference/notes, and **Paid from**: **Farm money** or **Paid by partner** → which partner (defaults to the person recording, as the current expense form does).
- In **one transaction**: create the payment and its linked EXPENDITURE ledger entry (category `FARMER_PAYMENT` — shown as "Paid to farmers"; source `FARM_INCOME` or `OWN_POCKET`; `partnerId` = the paying partner, or the recorder when paid from farm money; `recordedById` = recorder; notes like "Paid Parasuram for purchase on 9 Oct 2026"). Refused if paid from farm money and farm money in hand is not enough (existing rule).
- Deleting a payment made deletes its ledger entry in the same transaction. Recorder, the paying partner, or ADMIN.

### Screens
- Header with **+ Purchase** (bottom sheet, farmer first → "₹220 / kg" → live amount).
- Summary: **We owe farmers** (headline, all time), with bought-this-month and paid-this-month underneath.
- Filter: All · To pay · Part paid · Paid. Purchase list and detail with **Record payment** — mirror of Sales.
- **We owe farmers** view: one row per farmer, sorted by amount owed.
- **Farmers** list (admin can add/edit) reachable from this tab.

## Expenses tab (was "Entries")

- Lists ordinary expenses and **only** expenses. Payments received and payments made appear in Sales/Buying, not here, so nothing shows twice and nothing auto-created can be deleted from the wrong place.
- The manual form keeps working, without the Income/Expenditure toggle: it is an expense form. *My call:* manual income entry is removed from the UI — all income comes from client payments. Existing manual INCOME rows remain valid and are still counted.
- *My call:* any INCOME ledger rows **not** linked to a payment received (old manual income) are listed in a small **Other income** section at the bottom of the Sales tab, where they can be seen and deleted under the existing rules, so no counted money is ever invisible. Home's "Money in" block shows them as a separate "Other income" line when non-zero.
- "Funded From" becomes **Paid from**: Farm money / Paid by partner (+ which partner).
- *My call:* expense categories updated to match how the sheet is actually used: **Transport, Fuel, Packing, Fertilizer & pesticides, Labour, Equipment, Food, Other** (Other still requires notes). Existing categories on old rows still display correctly.

## Partners tab (was "Settlement")

- Same calculation as the current settlement page, with loans removed: per partner — paid by them (own-pocket expenses **including payments made to farmers**), equal share, income share, and **Farm owes them / They owe the farm**.
- Period filter 1M/3M/6M/1Y/All stays.
- This is the only place own-pocket and partner-balance figures appear; Home does not show them.

## Home tab (Option B — chosen by the user from mockups)

Top: title, **Farm / partner** dropdown (as built today), and a period switch **This month · Last month · All time** (default This month).

Three blocks, then one figure:

1. **Money in · from clients** — "Delivered worth ₹X" (deliveries dated in the period), a bar split into **received** (green) vs **pending** (amber) for those deliveries, with both amounts labelled.
2. **Money out · to farmers** — "Bought worth ₹X" (purchases in the period), a bar split into **paid** vs **to pay**, both labelled.
3. **Money out · other expenses** — expenses in the period grouped by category, largest first (top 3–4, rest folded into "Everything else").
4. **Farm money in hand** — current balance (always all-time, not affected by the period switch).

Choosing a partner in the dropdown narrows blocks 1–3 to what that partner recorded (deliveries, purchases, expenses); farm money in hand stays farm-wide. No own-pocket, share or loan figures on Home.

Tapping a block opens its tab (Sales, Buying, Expenses).

## Loans — removed

- Remove the Loans tab, page, forms, server actions' UI entry points, dashboard/settlement figures and any "loan" wording from the ledger UI.
- *My call:* keep the `Loan`/`LoanRepayment` tables and the retired `LOAN_FUNDS` source in the database untouched (they are empty in DEV), so loans can come back later without a destructive migration. No data is deleted.

## Test data (this round)

- Seed script (e.g. `npm run seed:farm-test`): clearly fake data, every name prefixed `TEST –` — 3 clients (one per kg, one per piece, one high-rate), 2 farmers, ~6 deliveries and ~4 purchases spread across every status, with payments received and payments made (made both from farm money and paid by a partner) created **through the same code paths as the app**, so linked ledger entries are real.
- Cleanup script (e.g. `npm run seed:farm-test:clear`) removing exactly the `TEST –` records, their payments and linked ledger entries, nothing else. *My call:* if removing test income would overdraw farm money because of later real spending, it stops without deleting anything and lists what is blocking it.
- *My call:* test payments are recorded by and credited to the first ADMIN user (the only user in DEV).
- Run against the DEV database only, and only after the user says so.

## Where this ships

*My call:* this round is built and tested against the **DEV** database only (the one in `.env` labelled DEV, which the local and phone test server use). The ledger is not on `main`, and the production database has not been inspected. Shipping to production is a separate, later step: check what the production database holds, then deploy, with the user's go-ahead. Note that `npm run build` runs `prisma migrate deploy`, so any deploy migrates whichever database it points at.

## Constraints

- Next.js 16 app, Prisma 5 + PostgreSQL, NextAuth v5, Tailwind v4. Follow the existing ledger pattern: server components for pages, client components for forms, server actions in `src/actions/` returning `{ ok: true } | { ok: false; error }`, Zod schemas in `src/lib/`, audit log via `logAudit`.
- Money as `Decimal(12,2)`; convert with `toPlainAmount`/`toNum`.
- Only ADMIN and PARTNER use any of this (`assertLedgerWriter`).
- New schema needs Prisma migrations. The DEV database is shared and holds the user's own test entries; never reset it.
- Reuse the mobile UI pieces from `ledger-mobile-ui`; must look right at 390px and on desktop.

## Left to the builder

- Exact model/field names, indexes, migration naming, route structure under `/ledger`.
- Whether filters are query params or client state.
- Unit tests — at minimum the pure rules: amount calculation, derived statuses (both sides), overpayment refusal, farm-money overdraw refusal on payments made, payment-deletion overdraw refusal — in the existing vitest style (`src/lib/*.test.ts`).
- Empty-state and error copy, in the plain sentence-case voice of the current ledger UI.
- Build order. A natural one: loans removal + renames → Buying/Sales data model and actions → their screens → Expenses/Partners changes → Home → test-data scripts.
