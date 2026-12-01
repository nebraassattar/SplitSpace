# SplitSpace - Specifications

SplitSpace gives roommates a shared record of expenses, balances, and chores.

Team 6 (CSE 4095): Nebraas Sattar, George Ji, Anusha Prabhakar

## 1. Scope

### MVP features

| # | Feature | Owner |
|---|---------|-------|
| F1 | Accounts and households: register, log in, create or join a household with an invite code | George |
| F2 | Shared expenses: record a payer and split equally among selected members | Nebraas |
| F3 | Balances and settlements: see who owes whom, record payments made outside the app | Nebraas |
| F4 | Chore management: assign chores with due dates, track completion | Anusha |
| F5 | Dashboard: one-page summary of balances, my chores, recent expenses | Anusha |

Shared: database design, code reviews, testing, deployment, demo.

### Out of scope for MVP (stretch)

- Unequal splits by fixed amount or shares (percentage splits are supported)
- Debt simplification (minimizing the number of payments across the household)
- Recurring expenses and recurring chores
- Leaving a household, removing members, transferring ownership
- Notifications (email, push)
- Server storage of receipt images (browser receipt scanning and itemized splits are supported)
- Real payment processing (settlements are records only)
- Multiple currencies

### Tech stack

| Layer | Technology | Responsibility |
|-------|------------|----------------|
| Front end | React + TypeScript | Browser screens for households, expenses, balances, and chores |
| Back end | Python + Flask | API requests, validation, permissions, expense shares, and balances |
| Database | PostgreSQL + SQLAlchemy | Persistent users, memberships, expenses, shares, settlements, and chores |

Example request flow: the user adds an expense in React, Flask validates it and saves it through SQLAlchemy to PostgreSQL, and React displays the updated balances.

## 2. Users and roles

- **Visitor**: not logged in. Can only register or log in.
- **Member**: belongs to a household. Can view all of that household's records and create expenses, settlements, and chores.
- **Owner**: the member who created the household. Same as member, plus can edit or delete any record in the household.

A user may belong to more than one household. Every household record is visible only to that household's members.

## 3. User stories and acceptance criteria

### F1 Accounts and households

- As a visitor I can register with email, display name, and password.
  - Email is unique (case-insensitive). Password is at least 8 characters.
  - Passwords are stored hashed, never in plain text.
- As a visitor I can log in and stay logged in until I log out.
  - Wrong email or password returns one generic error (does not reveal which was wrong).
- As a member I can create a household with a name. I become its owner and get an invite code.
- As a member I can join a household by entering its invite code.
  - Invite codes are 8 characters, random, unique. Invalid code shows an error.
  - Joining a household I already belong to is a no-op, not an error.
- As a member I can see my households and each one's member list.

### F2 Shared expenses

- As a member I can add an expense: description, total amount, date, payer (any member), participants (one or more members, payer may or may not be included).
- Choose an equal or percentage split among participants (see 5.1 for rounding).
- Percentage splits accept up to two decimal places per participant and must total exactly 100%. Editing preserves the selected method and percentages.
- A charged participant other than the payer can dispute an expense with a comment of 1–1000 characters. One open dispute per participant per expense is allowed. Household members can see comments. The disputing participant, expense creator, payer, or owner can mark a dispute resolved. Disputes flag a charge for discussion and do not change balances automatically.
- As a member I can see the household's expenses, newest first, with payer, amount, participants, and each participant's share.
- The creator of an expense, or the owner, can edit or delete it. Editing recomputes the shares. Balances update immediately.

### F3 Balances and settlements

- As a member I can see every outstanding debt in the household in the form "A owes B $X".
- As a member I can record a settlement: "A paid B $X" on a date, with an optional note.
  - Only the two people involved (A or B) or the owner can record it.
  - Amount must be greater than 0 and no more than what A currently owes B.
- As a member I can see the settlement history.
- The creator of a settlement, or the owner, can delete it. Balances update immediately.

### F4 Chores

- As a member I can create a chore: title, assignee (any member), due date.
- As a member I can mark a chore done, or undo that.
- As a member I can filter chores to open / done and see overdue open chores highlighted.
- The creator of a chore, or the owner, can edit or delete it.

### F5 Dashboard

- After picking a household, I land on a dashboard showing:
  - my net balance and the debts that involve me,
  - my open chores, soonest due first, overdue highlighted,
  - the 5 most recent expenses.

### Worked example (from the proposal)

1. Nebraas pays $60.00 for groceries, participants Nebraas, George, Anusha. Shares: $20.00 each.
2. Balances: George owes Nebraas $20.00. Anusha owes Nebraas $20.00.
3. George records a $20.00 settlement to Nebraas.
4. Balances: George owes $0. Anusha still owes Nebraas $20.00.

This example must pass as an automated test.

## 4. Screens

Layouts for each screen are in `wireframes.md`.

| Screen | Path | Contents |
|--------|------|----------|
| Login | `/login` | Email, password, link to register |
| Register | `/register` | Email, display name, password |
| My households | `/households` | List of my households; "Create household" form; "Join with code" form |
| Dashboard | `/households/:id` | F5 summary; nav to the screens below |
| Expenses | `/households/:id/expenses` | Expense list; add / edit form (description, amount, date, payer dropdown, participant checkboxes, all checked by default) |
| Balances | `/households/:id/balances` | "A owes B $X" list; "Record payment" form prefilled from a debt row; settlement history |
| Chores | `/households/:id/chores` | Open / done tabs; add / edit form (title, assignee, due date); done checkbox |
| Members | `/households/:id/members` | Member list with roles; invite code with copy button |

Navigation: logged-out users are redirected to `/login`. Visiting a household you don't belong to shows "Not found". Layout must be usable at phone width (360px).

## 5. Business rules

### 5.1 Money

- All amounts are stored and transmitted as **integer cents**. No floating point anywhere in money math.
- The UI accepts dollars (e.g. `12.34`), converts to cents, and rejects more than 2 decimal places, zero, or negative values.
- **Equal split**: `base = amount // n`, `remainder = amount % n`. The first `remainder` participants, ordered by user id, get `base + 1`; the rest get `base`. Shares always sum exactly to the amount.
  - Example: $10.00 among 3 = 334, 333, 333 cents.
- **Percentage split**: transmit percentages as integer hundredths of a percent (`percentage_bps`, 6000 = 60%). Values range from 0 to 10000 and sum to 10000 over exactly the selected participants. Floor each `amount_cents * percentage_bps / 10000`, then distribute leftover cents to the largest fractional remainders, breaking ties by user id. Zero-percent participants are allowed. Shares sum exactly to the expense total.
- **Partial payments**: the Balances screen offers full and partial payment buttons. Any positive payment up to the outstanding debt reduces it by that amount. Show the outstanding amount and remaining balance before recording, then confirm the amount recorded and remaining balance. The settlement history retains every payment.
- Maximum single expense: $100,000.00 (10,000,000 cents).

### 5.2 Balances

Computed from records every time, never stored.

For each ordered pair (A, B):

```
owed(A -> B) = sum of A's shares in expenses B paid
             - sum of B's shares in expenses A paid
             - settlements A paid B
             + settlements B paid A
```

If the result is positive, "A owes B" that amount. If negative, flip it to "B owes A". If zero, show nothing. A payer's own share creates no debt.

Net balance for a user = total they are owed minus total they owe. Sum of all net balances in a household is always 0.

### 5.3 Access

- Every household request checks membership on the server. Non-members get 404 (do not reveal that the household exists).
- Payer, participants, settlement parties, and chore assignees must all be members of that household.
- Edit/delete: creator of the record or the household owner. Others get 403.

## 6. Data model

PostgreSQL tables, defined as SQLAlchemy models.

| Table | Columns | Constraints |
|-------|---------|-------------|
| users | id, email, password_hash, display_name, created_at | email unique, stored lowercase |
| households | id, name, invite_code, created_by -> users, created_at | invite_code unique |
| memberships | id, user_id -> users, household_id -> households, role, joined_at | unique (user_id, household_id); role in (owner, member) |
| expenses | id, household_id, payer_id -> users, description, amount_cents, date, created_by -> users, created_at, updated_at | amount_cents > 0 |
| expense_shares | id, expense_id -> expenses, user_id -> users, share_cents | unique (expense_id, user_id); share_cents >= 0; deleted with expense; sum = expense amount |
| settlements | id, household_id, from_user_id -> users, to_user_id -> users, amount_cents, date, note, created_by -> users, created_at | amount_cents > 0; from_user_id != to_user_id |
| chores | id, household_id, title, assignee_id -> users, due_date, completed_at (null = open), created_by -> users, created_at | |

```
users 1--* memberships *--1 households
households 1--* expenses 1--* expense_shares *--1 users
households 1--* settlements (from_user, to_user -> users)
households 1--* chores (assignee -> users)
```

## 7. API contracts

### Expense extensions

#### Itemized receipts

The expense form also accepts `split_method: "itemized"` and `receipt: {items: [{name, amount_cents, participant_ids}], tax_cents, tip_cents, discount_cents}`. Each item's amount is its full line total, including all quantities. Include 1–100 items with positive integer-cent amounts and names of 1–120 characters. Assign every item to one or more distinct household members. The expense's `participant_ids` must exactly match the union of those assignments. Split each shared item equally using user id to break cent-rounding ties.

Allocate tax, tip/service charge and receipt-wide discounts proportionally to each participant's item subtotal. For each adjustment, floor each proportional share and give leftover cents to the largest fractional remainders, breaking ties by user id. Adjustments must be nonnegative integer cents, discounts cannot exceed the item subtotal, and `sum(items) + tax + tip - discount` must exactly match `amount_cents`. The total and item subtotal cannot exceed $100,000. For an item-specific discount, reduce that item's line total instead of applying a receipt-wide discount.

The client uses Tesseract.js for English browser OCR, with local image decoding limited to JPG, PNG and WebP up to 10 MB and 24 megapixels. Worker code is bundled locally, while the OCR engine and language files download from jsDelivr. No API key is required. Images and raw OCR text stay in the browser. Only reviewed items and allocations reach the backend. Scanning never creates an expense automatically. The UI requires explicit review confirmation and a matching receipt total, with editable prices, assignments and adjustments. Text extraction and manual item entry remain available if OCR fails or the user has no image. Common dollar receipt layouts are the initial scope. PDF/HEIC and complex quantity/discount formats may need conversion or manual correction.

The `expense_receipts` table stores one JSON object of reviewed item details per expense. Responses include `receipt` (null for other split modes). Itemized details survive edits and are deleted with their expense. Switching back to equal/percentage removes the stored receipt details. App startup creates the new table without altering existing expense records.

Expense POST and PUT accept optional `split_method` (`equal` by default, or `percentage`). Percentage requests also send `percentage_shares: [{user_id, percentage_bps}]`, with one entry for every `participant_ids` member. Responses include `split_method`, `percentage_shares` (empty for equal splits), and `disputes`.

`POST /api/households/:hid/expenses/:eid/disputes` accepts `{comment}` and returns the new dispute (201). Only a participant with a positive charge who is not the payer can create one. Duplicate open disputes return 409. `PATCH /api/households/:hid/expenses/:eid/disputes/:did` accepts `{resolved: true}`. The dispute author, expense creator, payer, or household owner can resolve it. Both routes require household membership and scope expense/dispute ids to that household. Dispute responses include `id`, `raised_by`, `comment`, `created_at`, `resolved_at`, and `resolved_by`.

The `expense_percentage_splits` table stores one JSON map of user ids to integer percentage basis points per percentage expense. `expense_disputes` stores comments, authors, creation dates, and resolution details. Both refer to expenses and are deleted with their expense. The app creates these new tables on startup without altering existing expense tables. Existing expenses continue to use equal splitting.

JSON over HTTP between the React front end and the Flask back end. All paths start with `/api`. Auth uses Flask's session cookie set at login.

Conventions:

- Money fields end in `_cents` and are integers. Dates are `YYYY-MM-DD`. Timestamps are ISO 8601 UTC.
- Errors: `{"error": "human readable message"}` with status 400 (validation), 401 (not logged in), 403 (not allowed), 404 (not found / not a member), 409 (conflict, e.g. email taken).
- Every `/api/households/:hid/...` route requires login and membership.

Shared object shapes:

```json
User:       {"id": 1, "email": "a@b.com", "display_name": "George"}
Household:  {"id": 1, "name": "727 Apt", "invite_code": "K7Q2M9XP", "role": "owner",
             "members": [{"id": 1, "display_name": "George", "role": "owner"}]}
Expense:    {"id": 1, "description": "Groceries", "amount_cents": 6000, "date": "2026-11-11",
             "payer_id": 1, "created_by": 1,
             "shares": [{"user_id": 1, "share_cents": 2000}, {"user_id": 2, "share_cents": 2000}]}
Settlement: {"id": 1, "from_user_id": 2, "to_user_id": 1, "amount_cents": 2000,
             "date": "2026-11-12", "note": "venmo", "created_by": 2}
Chore:      {"id": 1, "title": "Take out trash", "assignee_id": 3, "due_date": "2026-11-14",
             "completed_at": null, "created_by": 1}
```

### Auth (George)

| Method | Path | Body | Success |
|--------|------|------|---------|
| POST | `/api/auth/register` | `{email, display_name, password}` | 201 User, logged in |
| POST | `/api/auth/login` | `{email, password}` | 200 User |
| POST | `/api/auth/logout` | | 204 |
| GET | `/api/auth/me` | | 200 User, or 401 |

### Households (George)

| Method | Path | Body | Success |
|--------|------|------|---------|
| GET | `/api/households` | | 200 `[Household]` (mine) |
| POST | `/api/households` | `{name}` | 201 Household |
| POST | `/api/households/join` | `{invite_code}` | 200 Household; 404 bad code |
| GET | `/api/households/:hid` | | 200 Household |

### Expenses (Nebraas)

| Method | Path | Body | Success |
|--------|------|------|---------|
| GET | `/api/households/:hid/expenses` | | 200 `[Expense]` newest first |
| POST | `/api/households/:hid/expenses` | `{description, amount_cents, date, payer_id, participant_ids}` | 201 Expense |
| PUT | `/api/households/:hid/expenses/:eid` | same as POST | 200 Expense |
| DELETE | `/api/households/:hid/expenses/:eid` | | 204 |

### Balances and settlements (Nebraas)

| Method | Path | Body | Success |
|--------|------|------|---------|
| GET | `/api/households/:hid/balances` | | 200 `{"debts": [{"from_user_id", "to_user_id", "amount_cents"}], "net": [{"user_id", "net_cents"}]}` |
| GET | `/api/households/:hid/settlements` | | 200 `[Settlement]` newest first |
| POST | `/api/households/:hid/settlements` | `{from_user_id, to_user_id, amount_cents, date, note?}` | 201 Settlement |
| DELETE | `/api/households/:hid/settlements/:sid` | | 204 |

### Chores (Anusha)

| Method | Path | Body | Success |
|--------|------|------|---------|
| GET | `/api/households/:hid/chores?status=open\|done` | | 200 `[Chore]` by due date |
| POST | `/api/households/:hid/chores` | `{title, assignee_id, due_date}` | 201 Chore |
| PATCH | `/api/households/:hid/chores/:cid` | any of `{title, assignee_id, due_date, completed}` | 200 Chore |
| DELETE | `/api/households/:hid/chores/:cid` | | 204 |

The dashboard (F5) is built on the client from the balances, chores, and expenses endpoints. No separate dashboard endpoint.

## 8. Non-functional requirements

- **Security**: hashed passwords; HTTP-only session cookie; all permission checks on the server; no secrets committed to the repo.
- **Correctness**: money math covered by automated tests (rounding, edits, deletes, partial settlements, the worked example).
- **Privacy**: tests confirm a user in household A cannot read or change anything in household B.
- **Usability**: works on desktop and phone-width browsers.
- **Deployment**: publicly reachable URL with a persistent database.

## 9. Testing plan

- Unit tests: equal split (even, remainder, single participant, payer not a participant); pairwise balance calculation.
- API tests: each endpoint's success path, validation errors, 401, 403, 404 for non-members.
- Multi-account manual test: three accounts in one household plus one outsider account, run the worked example end to end.
- Mobile check of every screen at 360px width.

## 10. Open questions for the team

- Hosting provider for deployment.
- Should settlements be allowed to exceed the current debt (creating a reverse debt)? Current spec: no.
