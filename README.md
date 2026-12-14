# Fobbage

Party quiz: make up fake answers, then spot the real one. One screen on the TV, everyone else on their phone.
Players join by scanning a QR code. No accounts; the same phone rejoins as the same player.

- `docs/SPEC.md` the spec (rules, API, data model)
- `docs/DEPLOY.md` free-tier hosting: Supabase + Render/Koyeb + Cloudflare
- `docs/infra.md` what runs where now: https://fobbage.reinjan-e.workers.dev (web), https://fobbage-api.onrender.com (API), Supabase (DB)
- `api/` FastAPI + SQLAlchemy (tests: `cd api && uv run pytest`)
- `web/` Vite + React, built from the design artifact (pink / turquoise on dark ink)
- `supabase/migrations/` SQL for the database
- `legacy/` the v1 Django + React code, kept for reference

Quick start: see "Local development" in `docs/DEPLOY.md`.
