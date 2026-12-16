# Fobbage v2 — Spec

Fobbage is a party quiz game. Players make up fake answers (**bluffs**) to trivia questions, then try to
spot the real answer among everyone's bluffs. One screen (the **host screen**, on a TV) runs the game;
everyone else plays on their phone.

This spec replaces the Django/React v1 (kept in `legacy/`). Game rules are unchanged from v1 except for
the join flow (section 3) and the small clarifications listed in section 9.

## 1. Goals and non-goals

Goals
- Rebuild from scratch: FastAPI backend, new web app designed from a design artifact.
- Runs on free tiers with no credit card: Supabase (Postgres), Render/Koyeb/Fly (API), Cloudflare Pages/Netlify/Vercel (web).
- Players join by scanning a **QR code**. No accounts, no sign-up. Same phone rejoins as the same player.
- Cheap to run: no websockets, no Redis, no background workers. Clients poll.

Non-goals (v1 of the rebuild)
- Accounts, passwords, email. Payments. Moderation tooling. Native apps. Data migration from v1.

## 2. Vocabulary

| Term | Meaning |
|---|---|
| Quiz | A reusable set of questions, grouped in rounds. |
| Question | Text + correct answer (+ optional question picture and reveal picture, each an https link), belongs to a round. |
| Game | One play of a quiz, with a join code, players and scores. (v1: Session) |
| Turn | One question inside a game. (v1: Fobbit) |
| Bluff | A player's made-up answer for a turn. |
| Answer | An option shown during guessing: the real answer or a (deduplicated) bluff. |
| Guess | A player's pick of one answer. |
| Like | A player's "this is funny" on an answer. Worth no points. |
| Host | The person running the game on the big screen. |
| Player | Someone on a phone. |

## 3. Roles and identity

No accounts. Identity is a secret token held by the browser.

**Host.** Creating a game returns a `host_token`. The host screen stores it in `localStorage` and sends it as
`Authorization: Bearer <host_token>`. Quizzes are created by an anonymous host the same way: creating a quiz
returns an `edit_token` kept in the browser; only that token can edit or delete the quiz. The Maker shows an
**edit link** `/make/<id>#t=<edit_token>`: opening it stores the token in that browser too (the token is after the
`#`, so it never reaches a server), which is how a quiz moves to another device without accounts.
A new quiz is **hidden** (`is_public` false): it is not in the public list, only under "My quizzes" in browsers that
hold its edit token. The maker ticks "Show in the public list" to list it. The seeded sample quiz is public.
Hidden only means unlisted: quizzes are readable by id (anyone with the id can host it or read its answers).

**Player join by QR.**
1. The lobby on the host screen shows a QR code encoding `https://<web>/j/<JOIN_CODE>` plus the code in text (fallback: type it at `/`).
2. A phone opens the link. If the browser already holds a `player_token` for this game, it is resumed silently and goes straight to the game.
3. Otherwise the phone shows one field: **nickname** (and a picked avatar colour/emoji). That is all. Submitting calls `POST /games/{code}/players` and returns `{player, player_token}`; stored in `localStorage` keyed by game code.
4. **Rejoin.** Closing the tab, refreshing, or the phone locking never loses the player: the token is the identity. If the token is lost (new browser, cleared storage) the join page lists existing players ("Are you already playing? Tap your name") and reclaiming one issues a new token and invalidates the old. The host sees reclaim events and can kick a player. Rejoin is allowed in every game state; new players can join at any time until the game is finished; a late joiner has no bluff for earlier turns.
5. Nicknames are unique per game (case-insensitive). Joining with a taken nickname offers the reclaim path instead.

Join codes: 4 letters from an unambiguous alphabet (no I, O, 0, 1), unique among non-finished games. A game expires 24 h after creation.

## 4. Game rules

A quiz has 1..N rounds; each question has a `round` (1-based). Round `r` has multiplier `r`.

Per round:
1. **Bluff pass.** For each question in order, players see the question and type a bluff (max 400 chars; the box just stops there, no counter). A bluff equal to the real answer is accepted. When all connected players have bluffed, or the host forces it, the host moves to the next question.
2. After the last question of the round, host starts the **guess pass**, which restarts at the round's first question.
3. **Guess pass.** For each question the answer list is built: the real answer + every distinct bluff (case/whitespace-insensitive dedupe), shuffled once and stable, and lettered A, B, C… The answer text is shown only on the host screen; phones show the letters. Players vote for one letter (they can change it until the reveal) and may like any answers. When all players have guessed (or host forces it), the host reveals.
4. **Reveal.** The host screen shows the answers in steps that the host clicks through (Next / Back; the step lives on the host screen only, the server state stays `reveal`): first, together, every bluff that nobody picked or liked; then each other bluff on its own screen, fewest picks first, ties broken by fewest likes; the real answer last. Each shows who bluffed it, who picked it, its likes and the points it earned. The last step shows the turn's points and the host's "next".
5. After the round's last reveal: round scoreboard. Then the next round or the final scoreboard.

Scoring per turn (all multiplied by the round multiplier `m`):
- Guess the real answer: `+1000·m`.
- For each other player who picks your bluff: `+500·m`, divided by the number of players who submitted the same bluff text.
- Picking your own bluff: you get 0 from that bluff, even if others picked it too (as in v1); it counts as a wrong guess. Phones do not mark or block your own bluff.
- Your bluff equals the real answer (it merges into it): 0 for the whole turn, even if you vote for the real answer (as in v1).
- No bluff or no guess: 0.

Tie-break on the scoreboard: more likes received, then earlier join. Liking your own answer is allowed but never counts, neither for the tie-break nor in the like count on the reveal. Likes on the real answer count for nobody.

## 5. State machine

`game.status`: `lobby` → `bluffing` → `guessing` → `reveal` → `scoreboard` → (`bluffing` of next round | `finished`).
`game.turn_index`: position within the current pass. `game.round`: current round.
Every change (player submissions included) increments `game.version`; host transitions also increment `game.step`.

```
lobby --start--> bluffing(r, q1)
bluffing(r, qk) --next--> bluffing(r, qk+1)            (k < last)
bluffing(r, qlast) --next--> guessing(r, q1)           (builds answers for q1)
guessing(r, qk) --reveal--> reveal(r, qk)              (scores for the turn are computed and stored)
reveal(r, qk) --next--> guessing(r, qk+1)              (k < last)
reveal(r, qlast) --next--> scoreboard(r)
scoreboard(r) --next--> bluffing(r+1, q1) | finished
any --end--> finished                                  (host)
```
Host actions carry `expected_step` (`game.step` bumps only on host transitions, so player submissions never make a host click stale); a stale one returns 409 `stale_version`.

## 6. Data model (Postgres)

All ids are UUIDs. All tables have `created_at`. Row Level Security is enabled on everything with **no
policies**: the browser never talks to Supabase directly, only the API does (with the DB owner/service
connection). This keeps tokens server-side.

```
quizzes(id, title, edit_token_hash, is_public)
questions(id, quiz_id→quizzes, round int, position int, text, correct_answer, image_url null, reveal_image_url null)

games(id, code unique, quiz_id→quizzes, host_token_hash, status, round int, turn_index int,
      version int, expires_at)
players(id, game_id→games, nickname, nickname_key, avatar, token_hash, joined_at, last_seen_at,
        is_kicked bool, unique(game_id, nickname_key))
turns(id, game_id, question_id, round, position, answers_built bool, revealed bool,
      unique(game_id, question_id))
bluffs(id, turn_id, player_id, text, text_key, unique(turn_id, player_id))
answers(id, turn_id, text, text_key, is_correct, position)        -- built when guessing starts
guesses(id, turn_id, player_id, answer_id, unique(turn_id, player_id))
likes(id, turn_id, player_id, answer_id, unique(player_id, answer_id))
turn_scores(turn_id, player_id, points, from_guess, from_bluffs, primary key(turn_id, player_id))
```
Tokens are 32 random bytes (url-safe), stored only as SHA-256 hashes.

## 7. API (FastAPI, JSON, `/api/v1`)

Auth: `Authorization: Bearer <host_token | player_token | edit_token>` — which one is determined by the route.

Quizzes
- `GET /quizzes` public quizzes · `GET /quizzes/{id}` with questions
- `POST /quizzes {title, questions, is_public=false}` → `{quiz, edit_token}` · `PUT /quizzes/{id}` (edit token, replaces title + questions + `is_public`) · `DELETE /quizzes/{id}`. A question's `image_url` and `reveal_image_url` are optional; blank means none, anything else must start with `https://` (422 otherwise).

Games
- `POST /games {quiz_id}` → `{code, host_token}`
- `GET /games/{code}/host` (host) — full host view: players, status, who has bluffed/guessed, answers, reveal data (with `reveal_image_url`, only at the reveal), join URL. Also `?since=` (304 when the version is unchanged); connection dots change without a version bump, so the host client skips `since` every 4th poll.
- `GET /games/{code}/me` (player) — what a phone needs right now: status, the question, my bluff/guess/likes, my score, rank. While guessing, `answers` holds `{id, position}` only (no text: phones show letters). At the reveal it holds no answers and no turn result: phones never show right/wrong or the real answer, players watch the TV. Also `?since=`. Touches `last_seen_at` (at most every 5 s).
- `POST /games/{code}/players {nickname, avatar}` → `{player, player_token}`
- `GET /games/{code}/roster` (public) → nicknames + avatars, used by the reclaim list
- `POST /games/{code}/players/{id}/reclaim` → `{player, player_token}`
- `DELETE /games/{code}/players/{id}` (host) kick

Host actions (host token, body `{expected_step}`)
- `POST /games/{code}/start` · `/next` · `/reveal` · `/end`   (`next` advances from bluffing, reveal and scoreboard)

Player actions (player token)
- `PUT /games/{code}/bluff {text}` (replace allowed until the pass moves on)
- `PUT /games/{code}/guess {answer_id}`
- `PUT /games/{code}/likes/{answer_id}` · `DELETE …`

Scoreboard: `GET /games/{code}/scoreboard` (public, by code).
Health: `GET /healthz` (touches nothing; the host's health check). `GET /healthz/db` (reads one table; for an uptime pinger, so the pings keep both the API host and a free Supabase project awake).

Errors: `{error: {code, message}}`. Codes: `not_found`, `unauthorized`, `forbidden`, `stale_version`, `wrong_phase`, `nickname_taken`, `validation`.

**Polling.** Phones poll `/me` every `poll_ms` (default 3 s, set with `POLL_MS` on the API; 2 s until the first answer; 2.5× slower, at least 5 s, while hidden; paused when finished); host polls `/host` every 1.5 s. A poll with `since=version` costs two indexed reads (game, player) and returns 304; it also writes `last_seen_at` at most every 5 s per player. Raise `POLL_MS` under load: the API runs on 0.1 CPU.

**Client rules (slow connections).**
- One poll in flight at a time per screen. A response with a lower `version` than the data on screen is dropped, so a late poll never puts the screen back a step (this was the "jumping" in the first playtest).
- Player taps (lock in bluff, vote, like) show as done at once. Network trouble or a 5xx: retried quietly every 2 s for up to 20 s, then undone with "Didn't get through, tap again". A 4xx (e.g. `wrong_phase`, the host moved on): undone at once with the server's message. Per action only the last tap counts.
- Host buttons look pressed at once and cannot be clicked twice; the screen changes when the server answers (the next screen needs server data).

## 8. Architecture and hosting

```
web/         Vite + React + TypeScript SPA (static)        → Cloudflare Pages / Netlify / Vercel
api/         FastAPI + SQLAlchemy 2 + psycopg    → Render / Koyeb / Fly (Dockerfile; also `uvicorn` on any PaaS)
supabase/    SQL migrations (generated from the models by api/scripts_gen_sql.py) → Supabase free project (Postgres only)
docs/        SPEC.md, DEPLOY.md, design/
legacy/      v1 Django + React, untouched
```
- Config is env-only: `DATABASE_URL` (Supabase *session pooler* string; any Postgres works), `WEB_ORIGIN` (CORS), `TOKEN_PEPPER`, `PUBLIC_WEB_URL` (used to build the QR URL). Frontend: `VITE_API_URL`.
- Tests and local dev run on SQLite; production runs Postgres. Models use portable types only.
- The API is stateless; it may be cold-started (free hosts sleep). The web shows a "waking the server…" state and retries; `healthz` can be pinged by a free uptime monitor.
- Load: built for 10–20 players, more should work. 20 phones every 3 s + the host ≈ 7 req/s while active, most of them 304s, on 0.1 CPU. Not load-tested yet.
- QR rendered client-side (`qrcode` lib), no external service.

## 9. Deliberate differences and clarifications vs v1
1. Join by QR + nickname only; token-based rejoin (the requested change).
2. A bluff equal to the real answer is accepted silently and zeroes that player's turn, as in v1.
6. Phones show letters, not answer text, while guessing; the host screen is where answers are read.
7. Bluffs and correct answers allow 400 characters (v1: 80/120).
3. Anonymous host/edit tokens instead of Django users and token login.
4. No admin site, no Redis, no websockets (v1 also had none). Poll with version short-circuit.
5. Round multiplier is the round number (v1 stored arbitrary multipliers in session JSON).

**Temporary: gifts (Whale Xmas quiz, Dec 2026; remove after).** For quiz ids in `GIFT_QUIZ_IDS` only, each
revealed question gives one gift: to the player whose bluff got the most likes on it (own likes do not count), among
players without a gift yet (ties: more bluff points, then the earlier bluff; no likes, no gift). Nothing stored.
`GET /games/{code}/host` adds, at the reveal only, `gift {player_id, nickname, answer_id}` (else null).
The TV shows only a 🎁 icon on that bluff's reveal step; no other screen shows gifts.

## 10. Screens (drives the design artifact)

Host (landscape, TV): Home/pick quiz ("My quizzes", hidden ones included, above everyone's public quizzes) · Lobby (big QR + code + player chips) · Question (bluffing, with live "who's in" ticks) · Guessing (lettered answer cards) · Reveal (who picked what, who fooled whom, points; in steps: the bluffs nobody picked or liked together, then one bluff per screen from fewest to most picks and likes, the real answer last) · Round scoreboard · Final podium.
Outside the lobby the host screen is exactly one screen high: when answers, reveal rows or scores do not fit, that area scrolls by hand (with a "More below" hint) and the buttons and counts stay pinned. Answer cards use 2–3 columns and a smaller font for long text, never below 24 px.
Player (portrait, phone): Join (nickname + avatar) · Waiting/lobby · Bluff input (grows with the text) · Vote list (one row per letter: letter · Vote · ♥; no answer text) · Reveal ("Look at the big screen": no right/wrong, no points, score hidden) · Scoreboard · Reconnecting · Kicked.
Maker (any): quiz list · quiz editor (rounds and questions; per question two optional picture links with a small preview; "Show in the public list" checkbox, off by default; the edit link with a Copy button once the quiz exists).
Pictures show on the TV only: the question picture beside the question while bluffing (large) and guessing (small), the reveal picture in the real-answer card at the last reveal step. A link that fails to load shows nothing. Phones never show pictures.

## 11. Acceptance criteria
- A new phone scans the QR, types a nickname, and is in the lobby in two taps.
- Reloading the phone mid-game returns it to the same state as the same player; with cleared storage it can reclaim its name.
- Full game of 3 players × 2 rounds plays through with correct scores (covered by API tests).
- API starts from `DATABASE_URL` alone; `docs/DEPLOY.md` gets a stranger from zero to hosted on free tiers.
- Stale host clicks never double-advance (409).
- 20 players with 400-character bluffs: the host screen stays usable (scrolls, buttons visible), and on a slow connection the screens never step back.
