# Ledger

A general ledger web app: Django REST API and React client.

**Built so far:** sign-in, organizations, users, departments, roles with read / write /
delete / post access per module, an audit log of every change, the chart of accounts,
voucher types, fiscal periods, vouchers with posting and reversal, year-end
closing, and reports on screen and as PDF: trial balance, general ledger, income statement,
balance sheet and chart of accounts.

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
`accountant@`, `entry@` and `viewer@example.com` use the same password.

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
| Alt+1 to Alt+9 | Switch screen, in menu order |
| Up / Down, Enter | Move through a list, open a row |
| Right / Left | Open or close a group of accounts |
| PgUp / PgDn | Previous or next page |
| Ctrl+S or Ctrl+Enter | Save a form |
| Esc | Close a form or a voucher |
| Enter, Up / Down | In a voucher: next cell, line above or below |
| F2, F4, F8 | In a voucher: find an account, add a line, remove a line |
| Ctrl+S, Ctrl+Enter | In a voucher: save the draft, post |
| Arrows, Space | Move in the access grid, tick a box |

## Production settings

`manage.py` turns debug on for development. `config.wsgi` leaves it off and needs
`DJANGO_SECRET_KEY`, `DJANGO_ALLOWED_HOSTS`, `DATABASE_URL`, HTTPS and, if the client is on
another origin, `DJANGO_CSRF_TRUSTED_ORIGINS`. The sign-in limit counts per server process
until a shared cache is configured.
