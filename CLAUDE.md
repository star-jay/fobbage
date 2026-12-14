# Fobbage: rules for agents

This is a **personal hobby project**. It is NOT a Whale project.

## Accounts and hosting
- Host and deploy on the owner's **personal** accounts only: personal Supabase, Render/Koyeb/Fly, Cloudflare Pages/Netlify/Vercel, and the personal GitHub (`star-jay/fobbage`).
- **Never** use Whale company resources for this: not the Whale Supabase org or its projects (`whale_sales_coach`, `Whale Growth`, or any new project in that org), not Whale's Vercel/Slack/Jira/GitLab/other MCP connectors, not Whale credentials.
- The Supabase and other claude.ai MCP connectors in this setup are logged in to Whale. Do not use them for Fobbage. Use the Supabase CLI / `wrangler` / provider dashboards that the owner has logged into personally (the owner runs the login, e.g. `! supabase login`).
- Do not create accounts, projects or paid resources, push, or deploy without the owner saying so in chat. It is live: web on Cloudflare Workers, API on Render, DB on Supabase, all deploying from `develop`. See `docs/infra.md`.
- Never put tokens, DB passwords or API keys in the repo, in chat, or in tool calls. Secrets live in the hosts' env var settings.

## Whale-specific skills do not apply
The Whale skill tree, Jira rules and "run on a dev sandbox" rules are for Whale code. Here a local Postgres/SQLite, local uvicorn and local Docker are fine.

## Layout
- `docs/SPEC.md` the spec (source of truth for rules and API); `docs/DEPLOY.md` hosting steps; `docs/infra.md` what runs where now (URLs, env vars, limits)
- `api/` FastAPI + SQLAlchemy (`uv run pytest`); `web/` Vite + React; `supabase/migrations/` SQL
- `legacy/` v1 Django + React, reference only
- Design source: the "Fobbage Design" artifact (https://claude.ai/artifact/MfqsZ51bt1WiUhRoUDDJuD). Palette: pink #FF4F9A main, turquoise #00D1B2, amber #FFB000, ink #17142B.

## Rules of the game code
- No accounts: players join by QR and keep a token in `localStorage`; hosts and quiz editors use anonymous tokens.
- Poll, no websockets. Free-tier friendly: no Redis, no workers.
- After changing `api/app/models.py`, regenerate `supabase/migrations/` (see `docs/DEPLOY.md`).
- Keep `docs/SPEC.md` in step with the code.
