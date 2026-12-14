# Deploying Fobbage on free tiers

Three pieces, all free, no credit card needed on the usual plans:

| Piece | Where | Free-tier notes |
|---|---|---|
| Database | Supabase (Postgres) | 500 MB; project pauses after 7 days idle (resume from the dashboard) |
| API | Render, Koyeb or Fly (Docker) | Render free sleeps after 15 min idle; first request takes ~30 s. The web shows "waking the server" |
| Web | Cloudflare Pages, Netlify or Vercel | static, unlimited |

Order matters: database, API, then web (the API needs the web URL for CORS and the QR link).

## 1. Database (Supabase)
1. Create a project. Note the database password.
2. Run `supabase/migrations/0001_init.sql` in the SQL editor, or with the CLI: `supabase login` and `supabase link --project-ref <ref>` in a normal terminal (they need a TTY), then `supabase db push --remote=<ref>` (CLI 3.x: a bare `--remote` may not find the linked ref). It also enables RLS on every table with no policies, so the public Supabase API cannot read anything; only the FastAPI service does.
3. Project Settings > Database > Connection string > **Session pooler**. Copy it. It looks like `postgresql://postgres.<ref>:<password>@aws-0-<region>.pooler.supabase.com:5432/postgres`. The API rewrites the scheme to `postgresql+psycopg://` itself.

Shortcut: leave `AUTO_CREATE_TABLES=true` for the first boot and the API creates the tables itself. Set it to `false` afterwards.

If you change `api/app/models.py`, regenerate the SQL: `cd api && uv run python scripts_gen_sql.py > ../supabase/migrations/0001_init.sql` (or add a new numbered migration by hand for an existing database).

## 2. API
Environment variables (see `api/.env.example`):

| Variable | Value |
|---|---|
| `DATABASE_URL` | the Supabase session pooler string |
| `WEB_ORIGIN` | your web URL, e.g. `https://fobbage.pages.dev` (comma separate several) |
| `PUBLIC_WEB_URL` | same web URL; the QR code encodes `<PUBLIC_WEB_URL>/j/<CODE>` |
| `TOKEN_PEPPER` | a long random string; changing it logs everyone out |
| `AUTO_CREATE_TABLES` | `true` on first boot only |

**Render:** New > Blueprint, pick this repo (`render.yaml` is included), fill the three `sync: false` variables. Health check is `/healthz`.
**Koyeb / Fly / anything with Docker:** build `api/Dockerfile` (context `api/`). It listens on `$PORT` (default 8000).
**No Docker (e.g. a plain Python PaaS):** `pip install .` in `api/`, start `uvicorn app.main:app --host 0.0.0.0 --port $PORT`.

Check: open `https://<api>/healthz` (`{"ok":true}`) and `https://<api>/docs`.

Optional: point a free uptime pinger (UptimeRobot, cron-job.org) at `/healthz` every 10 minutes to keep a sleeping host warm for the party.

## 3. Web
Build settings for Cloudflare Pages / Netlify / Vercel: root `web`, build `npm run build`, output `dist`, env `VITE_API_URL=https://<api host>` (no `/api/v1`, no trailing slash).
`web/public/_redirects` makes deep links like `/j/ABCD` (what the QR opens) fall back to `index.html` on Cloudflare Pages and Netlify. On Vercel add a rewrite of `/(.*)` to `/index.html`.

## 4. Play
1. Open the web URL, "Host a game", pick the sample quiz. Put the host screen on the TV.
2. Players scan the QR. Phone shows a nickname box, two taps later they are in the lobby.
3. A player who closes the tab scans again or reopens the link and is the same player (token in `localStorage`). On a new phone, "Already playing? Find your name" reclaims the name.

## Local development
```
cd api && uv sync && uv run uvicorn app.main:app --reload      # SQLite file, sample quiz seeded
cd web && npm install && npm run dev                           # http://localhost:5173, API at :8000
cd api && uv run pytest                                        # tests (SQLite, no Postgres needed)
```
Test on a real phone by opening the host page via your LAN address and setting `PUBLIC_WEB_URL=http://<lan-ip>:5173`, `WEB_ORIGIN=http://<lan-ip>:5173`, `VITE_API_URL=http://<lan-ip>:8000`.
