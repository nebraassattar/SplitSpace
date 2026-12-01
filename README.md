# SplitSpace

Shared expenses and household chores for roommates. CSE 4095, Team 6: Nebraas Sattar, George Ji, Anusha Prabhakar.

- [specifications.md](specifications.md): what we're building (features, rules, data model, API)
- [TODO.md](TODO.md): tasks by milestone and owner
- [wireframes.md](wireframes.md): screen layouts

## Stack

React + TypeScript (`frontend/`), Python + Flask (`backend/`), PostgreSQL + SQLAlchemy.

## Expense and payment features

- Split expenses equally or by percentages such as 60/40. Percentages must total 100%, and the form previews each roommate's amount. Percentage splits persist when editing.
- Record full or partial external payments on Balances. The form shows the debt remaining, and Payment history tracks each payment.
- Charged roommates can dispute an expense and leave a comment in Expense history. Disputes remain visible until resolved and do not automatically change the debt.
- Choose **Split receipt items** to scan a JPG, PNG or WebP receipt in the browser, or paste receipt text / enter items manually. Correct the extracted line totals, assign each item to one or more roommates, and confirm the review before saving. Tax, tips and receipt-wide discounts are allocated in proportion to item costs. The itemized details persist for later review and editing.

Receipt OCR uses Tesseract.js with English recognition. It needs no API key or paid service. The browser downloads its worker, OCR engine and language data (the engine and English data come from jsDelivr), then processes the image locally. The backend receives only the reviewed expense items and allocations, never the photo or raw OCR text. Support currently covers common receipts in dollars, up to 10 MB and 24 megapixels. Blurry photos, complex layouts and quantity/discount formatting may need manual corrections. PDF and HEIC files are not supported. The scanner always requires a review and a matching total.

Restart the backend after updating to create the new percentage-split, dispute and receipt-detail tables. Existing expense data stays in place. Tests use isolated SQLite, not the deployed database.

## Run locally

Prerequisites: Python 3.12+, Node 22.18+ (including frontend parsing tests), PostgreSQL.

**Database** (once):

```sh
createdb splitspace
```

**Backend** (terminal 1):

```sh
cd backend
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
cp .env.example .env   # edit DATABASE_URL if your Postgres needs a user/password:
                       # postgresql+psycopg://USER:PASSWORD@localhost/splitspace
flask --app app run --port 5001 --debug
```

Tables are created automatically on startup. Port 5001 because macOS uses 5000 for AirPlay.

**Frontend** (terminal 2):

```sh
cd frontend
npm install
npm run dev
```

Open http://localhost:5173. The page should say `API: ok`. Vite forwards `/api/*` to Flask on port 5001.

**Tests:**

```sh
cd backend && .venv/bin/python -m pytest
```

Frontend receipt parsing and allocation tests: `cd frontend && npm test`. Build and lint: `npm run build` and `npm run lint` in `frontend/`.

## Team workflow (proposed, needs team sign-off)

1. Pick a task from `TODO.md`. Create a branch off `main` named `<your-name>/<short-task>` (e.g. `george/login-api`).
2. Keep PRs small: one task per PR. Update `TODO.md` checkboxes in the same PR.
3. If your change touches an API shape or a table, update `specifications.md` in the same PR.
4. At least one teammate reviews and approves before merging. Don't push directly to `main`.
5. Backend tests must pass before merging.
6. Never commit `.env` or passwords.
