# Ledger

A double-entry general ledger for small organizations, with a Django REST API, a React client
and PostgreSQL. It covers the whole cycle: chart of accounts, vouchers, posting, financial
statements and year-end closing.

![Overview: income, expenses, profit and the latest vouchers](docs/overview.png)

## What it does

- **Vouchers** are drafted, checked and posted. A posted voucher never changes, it can only be
  reversed, and its number leaves no gaps.
- **Reports** on screen and as PDF: trial balance, general ledger, income statement, balance
  sheet and chart of accounts. Every figure leads to the entries behind it.
- **Year-end closing** moves the result into equity and locks the year. It can be undone, visibly.
- **Roles** give read, write, delete and post access for each part of the system.
- **An audit log** records who changed what, with the values before and after.
- **Every screen fits without scrolling** and works fully by mouse or by keyboard.

| | |
|---|---|
| ![A voucher being entered](docs/voucher.png) | ![Balance sheet](docs/balance-sheet.png) |
| ![A role and its access](docs/roles.png) | |

## Decisions worth a look

- **Exact money.** Amounts are decimals in the database, text in the API and whole cents in the
  browser. They never pass through a floating-point number, except to draw the bars of the chart.
- **One change at a time.** Every write locks its organization, so checks such as "the last
  admin" or "the next number" hold when people work at once. Tests post, reverse and close the
  year from several threads at the same time.
- **Closed by default.** An API view that doesn't name the module that guards it is refused.
- **Rules outside the web layer.** Views only read the request and shape the answer. The rules sit
  in services that know nothing about HTTP, so a command or an import can't get around them.
- **The database has the last word.** PostgreSQL itself refuses to post a voucher that doesn't
  balance, to change a posted one, or to touch the audit log, whatever program tries.
- **Separate organizations.** The data model holds several from the start, and every query is
  limited to the user's own.

| Part | Where |
|---|---|
| Users, roles, organizations, permissions | `backend/access` |
| Accounts, vouchers, periods, reports, PDFs | `backend/ledger` |
| Audit log | `backend/audit` |
| What they share: base view, errors of the rules, helpers | `backend/common` |
| Screens | `frontend/src/features` |

Within a module, `views.py` handles requests, `serializers.py` checks the form of the input, and
the rules are in the services: `access/services.py`, and `services.py` (vouchers), `records.py`
(accounts, types, periods) and `closing.py` in `ledger`. `common` never imports `access` or
`ledger`, and `access` never imports `ledger`.

The client has the same kind of order, and `frontend/src/test/structure.test.ts` enforces it:

| Layer | Holds | May use |
|---|---|---|
| `app` | The menu, the routes, how data is kept fresh | everything |
| `features` | One folder for each part of the product | `shared`, and the `index` of another feature |
| `shared` | Requests, session, lists, forms, dialogs | nothing above it |

Every piece of state has one home:

- **Data from the server** is in TanStack Query. A feature describes its records once with
  `resource()`, which holds the requests and the cache keys. After any change, `app/client.ts`
  refreshes what is on screen, so no screen has to remember to.
- **What someone is looking at** (search, page, filter, report) is in the address, so Back, a
  reload and a link all work.
- **What someone is typing** stays in its form. The voucher has the most rules, so its state is
  plain functions in `features/vouchers/draft.ts`, tested without a browser.

To add a screen, make a folder in `features` that exports a `Screen`, and add it to
`app/screens.ts`. To add a report, write one file in `features/reports/views` and add it to the
list in `ReportsPage.tsx`.

## Run it locally

Needs Python 3.12+, Node 22.12+ and Docker Desktop. Commands are for PowerShell.

The database, from the project folder. It comes back by itself whenever Docker starts:

```powershell
docker compose up -d --wait
```

Terminal 1, the API:

```powershell
cd backend
python -m venv .venv
.venv\Scripts\python -m pip install -r requirements-dev.txt
copy .env.example .env
.venv\Scripts\python manage.py migrate
.venv\Scripts\python manage.py seed_demo
.venv\Scripts\python manage.py runserver
```

Terminal 2, the client:

```powershell
cd frontend
npm install
npm run dev
```

Open http://localhost:5173 and sign in as `admin@example.com` with `ledger-demo-2026`.
`accountant@`, `entry@` and `viewer@example.com` use the same password. The demo is a small
trading company with vouchers from last January until today.

For a real organization, use this in place of `seed_demo` (it asks for the password):

```powershell
.venv\Scripts\python manage.py create_organization "My Company" --currency USD --admin-email you@company.com --admin-name "Your Name"
```

### The database

PostgreSQL 17 on port 5433, so it can sit beside an installed one. `backend/.env` holds its
address. The data lives in a Docker volume: `docker compose down` keeps it, and adding `-v`
**deletes it**. To make a backup, from the project folder:

```powershell
docker compose exec db pg_dump -U ledger -Fc -f /tmp/ledger.dump ledger
docker compose cp db:/tmp/ledger.dump ledger.dump
```

## Tests

The backend tests use their own database on the same PostgreSQL server, never your data.

```powershell
cd backend;  .venv\Scripts\python -m pytest -n 4
cd frontend; npm test; npm run build
```

On GitHub, `.github/workflows/tests.yml` runs all of this and builds the image on every push.

## The API

[docs/openapi.yaml](docs/openapi.yaml) describes every address, with the access it needs. With the
local server running, http://localhost:8000/api/docs/ shows it as a page to read and try. A real
server doesn't have that page. After changing the API, write the file again; a test checks it:

```powershell
cd backend;  .venv\Scripts\python manage.py spectacular --validate --file ../docs/openapi.yaml
```

## Access rules

- The server checks the role on every request. The client only hides what a user can't use.
- Nobody can grant, edit or take over access that they don't have themselves.
- The built-in Admin role is fixed, and an organization always keeps one active Admin.
- Every query is limited to the user's organization.

The module list is in `backend/access/catalogue.py`. A new API view sets `module` to one of
its names; a view that sets none is refused.

## Account rules

- An account is either a group or takes entries, never both.
- An account has the same type as its group, and can't sit inside itself.
- A group can be deleted, or switched off, only once no accounts (or active accounts) are in it.
- A new organization starts empty. Both lists offer to add a standard set.

## Voucher rules

- A draft can be changed, left unfinished or deleted. It has no number yet.
- Posting needs at least two lines, an active account and one amount on each, equal debits and
  credits, and an open fiscal period. It gives the next number of the voucher type, without gaps.
- A posted voucher is never edited or deleted. Reversing it posts a second one with the sides swapped.
- Saving or posting an outdated copy is refused, so nobody overwrites or approves unseen changes.
- Amounts go up to 9,999,999,999,999.99 with two decimals.

## Year-end closing

- **Fiscal periods > Close year** posts one voucher that moves all income and expenses into an
  equity account, and closes every period up to that day. It needs post access to both fiscal
  periods and vouchers, and no drafts may be left up to that day.
- Nothing up to that day can change afterwards, not even through a period that is added later.
- Only the latest closing can be undone. That posts a reversal, so both stay visible.
- The income statement leaves closing vouchers out, so a closed year still shows its result. The
  trial balance includes them.
- Until a year is closed, the balance sheet shows its result as "Profit not closed yet".

## Keyboard

| Key | Action |
|---|---|
| Alt+1 to Alt+9, Alt+0 | Switch screen, in menu order |
| Up / Down, Enter | Move through a list, open a row |
| Right / Left | Open or close a group of accounts, move along the chart |
| PgUp / PgDn | Previous or next page |
| Ctrl+S or Ctrl+Enter | Save a form |
| Esc | Close a form or a voucher |
| Enter, Up / Down | In a voucher: next cell, line above or below |
| F2, F4, F8 | In a voucher: find an account, add a line, remove a line |
| Ctrl+S, Ctrl+Enter | In a voucher: save the draft, post |
| Arrows, Space | Move in the access grid, tick a box |

## Put it on a server

Needs a Linux server with Docker, ports 80 and 443 open, and a domain name that points to it.
Caddy gets the HTTPS certificate and renews it. From the project folder on the server:

```bash
cp .env.production.example .env.production   # then fill it in
alias ledger='docker compose -f docker-compose.prod.yml --env-file .env.production'
ledger up -d --build --wait
ledger exec app python manage.py create_organization "My Company" --currency USD --admin-email you@company.com --admin-name "Your Name"
```

For a public demo, use `ledger exec app python manage.py seed_demo --password ...` in place of
the last line. Whoever has that password can change everything in the demo.

- **Look for errors:** `ledger logs app`. Set `LOG_LEVEL` to `DEBUG` or `WARNING` for more or less.
- **Update:** get the new code and run `ledger up -d --build --wait`. It updates the database too.
- **Back up:** `ledger exec -T db pg_dump -U ledger -Fc ledger > ledger.dump`
- **Restore:** `ledger exec -T db pg_restore -U ledger -d ledger --clean --if-exists < ledger.dump`

The `Dockerfile` makes one image that serves both the API and the client, so it also runs on
hosts that take a container and handle HTTPS themselves. It needs `DATABASE_URL`,
`DJANGO_SECRET_KEY`, `DJANGO_ALLOWED_HOSTS` and `PROXIES=1`, and listens on `PORT` (8000).
