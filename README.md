# Ledger

A general ledger web app: Django REST API and React client.

**Built so far:** sign-in, organizations, users, departments, roles with read / write /
delete / post access per module, an audit log of every change, the chart of accounts and
voucher types.

## Run it locally

Needs Python 3.12+ and Node 22.12+. Commands are for PowerShell.

Terminal 1, the API:

```powershell
cd backend
python -m venv .venv
.venv\Scripts\python -m pip install -r requirements-dev.txt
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

### PostgreSQL

Without `DATABASE_URL` the API uses a local SQLite file. To use PostgreSQL:

```powershell
docker compose up -d
$env:DATABASE_URL = "postgres://ledger:ledger@127.0.0.1:5433/ledger"
```

## Tests

```powershell
cd backend;  .venv\Scripts\python -m pytest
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

## Keyboard

| Key | Action |
|---|---|
| Alt+1 to Alt+5 | Switch screen, in menu order |
| Up / Down, Enter | Move through a list, open a row |
| Right / Left | Open or close a group of accounts |
| PgUp / PgDn | Previous or next page |
| Ctrl+S or Ctrl+Enter | Save a form |
| Esc | Close a form |
| Arrows, Space | Move in the access grid, tick a box |

## Production settings

`manage.py` turns debug on for development. `config.wsgi` leaves it off and needs
`DJANGO_SECRET_KEY`, `DJANGO_ALLOWED_HOSTS`, `DATABASE_URL`, HTTPS and, if the client is on
another origin, `DJANGO_CSRF_TRUSTED_ORIGINS`. The sign-in limit counts per server process
until a shared cache is configured.
