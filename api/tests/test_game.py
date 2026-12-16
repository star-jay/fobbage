QUIZ = {
    "title": "Test quiz",
    "questions": [
        {"round": 1, "text": "Q1?", "correct_answer": "Unicorn"},
        {"round": 1, "text": "Q2?", "correct_answer": "Saturn"},
        {"round": 2, "text": "Q3?", "correct_answer": "Gold"},
    ],
}
API = "/api/v1"


def auth(token):
    return {"Authorization": f"Bearer {token}"}


class Game:
    def __init__(self, client):
        self.c = client
        quiz = client.post(f"{API}/quizzes", json=QUIZ).json()["quiz"]
        self.quiz_id = quiz["id"]
        g = client.post(f"{API}/games", json={"quiz_id": quiz["id"]}).json()
        self.code, self.host = g["code"], g["host_token"]
        self.players: dict[str, dict] = {}

    def join(self, nick):
        r = self.c.post(f"{API}/games/{self.code}/players", json={"nickname": nick})
        assert r.status_code == 201, r.text
        body = r.json()
        self.players[nick] = {"id": body["player"]["id"], "token": body["player_token"]}
        return body

    def host_do(self, action, expect=200):
        step = self.state()["step"]
        r = self.c.post(f"{API}/games/{self.code}/{action}", json={"expected_step": step}, headers=auth(self.host))
        assert r.status_code == expect, r.text
        return r.json()

    def state(self):
        return self.c.get(f"{API}/games/{self.code}/host", headers=auth(self.host)).json()

    def me(self, nick):
        return self.c.get(f"{API}/games/{self.code}/me", headers=auth(self.players[nick]["token"])).json()

    def bluff(self, nick, text, expect=200):
        r = self.c.put(f"{API}/games/{self.code}/bluff", json={"text": text}, headers=auth(self.players[nick]["token"]))
        assert r.status_code == expect, r.text
        return r

    def answer_id(self, nick, text):
        # Phones get letters only, so look the text up on the host view.
        return next(a["id"] for a in self.state()["answers"] if a["text"].lower() == text.lower())

    def like(self, nick, text):
        r = self.c.put(
            f"{API}/games/{self.code}/likes/{self.answer_id(nick, text)}", headers=auth(self.players[nick]["token"])
        )
        assert r.status_code == 200, r.text

    def guess(self, nick, text):
        r = self.c.put(
            f"{API}/games/{self.code}/guess",
            json={"answer_id": self.answer_id(nick, text)},
            headers=auth(self.players[nick]["token"]),
        )
        assert r.status_code == 200, r.text


def test_full_game_scores(client):
    g = Game(client)
    for n in ("Ann", "Ben", "Cy"):
        g.join(n)
    assert g.state()["status"] == "lobby"
    g.host_do("start")

    # Round 1, Q1 bluffing
    assert g.me("Ann")["question"]["text"] == "Q1?"
    g.bluff("Ann", "Cow")
    g.bluff("Ben", "Deer")
    g.bluff("Cy", "  cow ")
    assert g.state()["bluffed_count"] == 3
    g.host_do("next")  # Q2 bluffing
    for n in ("Ann", "Ben", "Cy"):
        g.bluff(n, f"{n} idea")
    g.host_do("next")  # guessing Q1

    st = g.state()
    assert st["status"] == "guessing"
    texts = sorted(a["text"].lower() for a in st["answers"])
    assert texts == ["cow", "deer", "unicorn"]  # "cow" deduped, real answer mixed in
    assert all("is_correct" not in a for a in st["answers"])  # no leak while guessing

    g.guess("Ann", "unicorn")
    g.guess("Ben", "cow")
    g.guess("Cy", "cow")  # Cy picks his own bluff
    g.host_do("reveal")
    st = g.state()
    assert st["status"] == "reveal"
    # Ann: +1000 correct, +500 (two guessers on Cow, shared by 2 owners, but Cy voided his own)
    assert st["turn_points"][g.players["Ann"]["id"]] == 1500
    assert st["turn_points"][g.players["Ben"]["id"]] == 0
    assert st["turn_points"][g.players["Cy"]["id"]] == 0
    me = g.me("Ann")
    assert "turn_result" not in me and me["answers"] is None  # phones never show right/wrong

    g.host_do("next")  # guessing Q2
    for n in ("Ann", "Ben", "Cy"):
        g.guess(n, "saturn")
    g.host_do("reveal")
    g.host_do("next")  # scoreboard end of round 1
    st = g.state()
    assert st["status"] == "scoreboard" and st["has_next_round"]
    assert st["scoreboard"][0]["nickname"] == "Ann" and st["scoreboard"][0]["score"] == 2500

    g.host_do("next")  # round 2, multiplier 2
    assert g.state()["multiplier"] == 2
    for n in ("Ann", "Ben", "Cy"):
        g.bluff(n, f"{n} gold")
    g.host_do("next")  # guessing
    g.guess("Ben", "gold")
    g.guess("Ann", "Ben gold")
    g.guess("Cy", "Ben gold")
    g.host_do("reveal")
    st = g.state()
    assert st["turn_points"][g.players["Ben"]["id"]] == 4000  # 2000 for the real answer + 2000 for fooling Ann and Cy (x2 round)
    g.host_do("next")
    assert g.state()["status"] == "scoreboard"
    g.host_do("next")
    assert g.state()["status"] == "finished"
    board = client.get(f"{API}/games/{g.code}/scoreboard").json()["scoreboard"]
    assert [r["rank"] for r in board] == [1, 2, 3]


def test_rejoin_with_token_and_reclaim(client):
    g = Game(client)
    g.join("Ann")
    g.join("Ben")
    # same token keeps working (the "same user" on refresh)
    assert g.me("Ann")["me"]["nickname"] == "Ann"
    # nickname taken -> 409
    r = client.post(f"{API}/games/{g.code}/players", json={"nickname": "ann"})
    assert r.status_code == 409 and r.json()["error"]["code"] == "nickname_taken"
    # lost token: roster + reclaim
    roster = client.get(f"{API}/games/{g.code}/roster").json()["players"]
    ann = next(p for p in roster if p["nickname"] == "Ann")
    old = g.players["Ann"]["token"]
    r = client.post(f"{API}/games/{g.code}/players/{ann['id']}/reclaim")
    new = r.json()["player_token"]
    assert client.get(f"{API}/games/{g.code}/me", headers=auth(new)).status_code == 200
    assert client.get(f"{API}/games/{g.code}/me", headers=auth(old)).status_code == 401
    assert g.state()["players"][0]["reclaim_count"] == 1


def test_rules_guard_rails(client):
    g = Game(client)
    g.join("Ann")
    g.host_do("start", expect=409)  # not enough players
    g.join("Ben")
    g.host_do("start")
    g.bluff("Ann", "x" * 400)
    g.bluff("Ann", "x" * 401, expect=422)
    # stale host click
    r = client.post(f"{API}/games/{g.code}/next", json={"expected_step": 0}, headers=auth(g.host))
    assert r.status_code == 409 and r.json()["error"]["code"] == "stale_version"
    # players cannot drive the game, strangers cannot play
    r = client.post(f"{API}/games/{g.code}/next", json={}, headers=auth(g.players["Ann"]["token"]))
    assert r.status_code == 401
    assert client.get(f"{API}/games/{g.code}/me").status_code == 401
    # can't guess while bluffing
    r = client.put(f"{API}/games/{g.code}/guess", json={"answer_id": g.players["Ann"]["id"]}, headers=auth(g.players["Ann"]["token"]))
    assert r.status_code == 409
    # since= short-circuit
    v = g.me("Ann")["version"]
    r = client.get(f"{API}/games/{g.code}/me?since={v}", headers=auth(g.players["Ann"]["token"]))
    assert r.status_code == 304


def test_kick_and_quiz_ownership(client):
    g = Game(client)
    g.join("Ann")
    pid = g.players["Ann"]["id"]
    assert client.delete(f"{API}/games/{g.code}/players/{pid}", headers=auth(g.host)).status_code == 204
    assert client.get(f"{API}/games/{g.code}/me", headers=auth(g.players["Ann"]["token"])).status_code == 403

    made = client.post(f"{API}/quizzes", json=QUIZ).json()
    qid, tok = made["quiz"]["id"], made["edit_token"]
    assert client.put(f"{API}/quizzes/{qid}", json=QUIZ, headers=auth("nope")).status_code == 401
    assert client.put(f"{API}/quizzes/{qid}", json={**QUIZ, "title": "New"}, headers=auth(tok)).json()["title"] == "New"
    assert client.delete(f"{API}/quizzes/{qid}", headers=auth(tok)).status_code == 204
    assert client.get(f"{API}/quizzes/{qid}").status_code == 404


def test_new_quiz_is_hidden_until_made_public(client):
    listed = lambda: [q["id"] for q in client.get(f"{API}/quizzes").json()]  # noqa: E731
    made = client.post(f"{API}/quizzes", json=QUIZ).json()
    qid, tok = made["quiz"]["id"], made["edit_token"]
    assert made["quiz"]["is_public"] is False
    assert qid not in listed()
    # Hidden only means unlisted: the id still opens and hosts it.
    assert client.get(f"{API}/quizzes/{qid}").status_code == 200
    assert client.post(f"{API}/games", json={"quiz_id": qid}).status_code == 201

    assert client.put(f"{API}/quizzes/{qid}", json={**QUIZ, "is_public": True}, headers=auth(tok)).json()["is_public"] is True
    assert qid in listed()
    client.put(f"{API}/quizzes/{qid}", json=QUIZ, headers=auth(tok))
    assert qid not in listed()


def count_queries(fn):
    from sqlalchemy import event

    from app import db as dbmod

    seen = []
    listen = lambda *a, **k: seen.append(1)  # noqa: E731
    event.listen(dbmod.get_engine(), "before_cursor_execute", listen)
    try:
        fn()
    finally:
        event.remove(dbmod.get_engine(), "before_cursor_execute", listen)
    return len(seen)


def test_gift_goes_to_most_liked_bluff_once_per_player(client):
    from app.config import get_settings

    plain = Game(client)
    plain.join("Ann"), plain.join("Ben")
    plain.host_do("start")
    assert plain.state()["gift"] is None

    g = Game(client)
    s = get_settings()
    old, s.gift_quiz_ids = s.gift_quiz_ids, g.quiz_id
    try:
        for n in ("Ann", "Ben", "Cy"):
            g.join(n)
        g.host_do("start")
        g.bluff("Ann", "Cow"), g.bluff("Ben", "Deer"), g.bluff("Cy", "Elk")
        g.host_do("next")
        for n in ("Ann", "Ben", "Cy"):
            g.bluff(n, f"{n} two")
        g.host_do("next")  # guessing Q1
        ben, cy = g.players["Ben"]["id"], g.players["Cy"]["id"]

        # Q1: Ann's "Cow" fools the most people, but Ben's "Deer" gets the most likes, so Ben gets the gift.
        g.guess("Ben", "Cow"), g.guess("Cy", "Cow"), g.guess("Ann", "Deer")
        g.like("Ann", "Deer"), g.like("Cy", "Deer"), g.like("Ben", "Cow")
        g.like("Ann", "Cow")  # liking your own bluff does not count
        assert g.state()["gift"] is None  # nothing before the reveal
        g.host_do("reveal")
        st = g.state()
        assert st["gift"]["player_id"] == ben and st["gift"]["answer_id"] == g.answer_id("Ben", "Deer")
        assert "gifted" not in st
        queries_after_one = count_queries(g.state)

        # Q2: Ben's bluff is liked most again, but he already has a gift, so it goes to Cy.
        g.host_do("next")
        g.guess("Ann", "Ben two"), g.guess("Ben", "Cy two"), g.guess("Cy", "Ben two")
        g.like("Ann", "Ben two"), g.like("Cy", "Ben two"), g.like("Ben", "Cy two")
        g.host_do("reveal")
        assert g.state()["gift"]["player_id"] == cy
        # More revealed questions must not mean more queries (no lazy load per question).
        assert count_queries(g.state) == queries_after_one

        # Round 2, Q3: no likes, no gift.
        g.host_do("next")  # round scoreboard
        assert g.state()["gift"] is None
        g.host_do("next")  # round 2 bluffing
        for n in ("Ann", "Ben", "Cy"):
            g.bluff(n, f"{n} three")
        g.host_do("next")  # guessing Q3
        g.guess("Ann", "Ben three"), g.guess("Ben", "Ann three"), g.guess("Cy", "Ann three")
        g.host_do("reveal")
        assert g.state()["gift"] is None
    finally:
        s.gift_quiz_ids = old


def test_sample_quiz_seeded_and_healthz(client):
    assert client.get("/healthz").json() == {"ok": True}
    assert client.get("/healthz/db").json() == {"ok": True}
    assert client.head("/healthz").status_code == 200
    assert client.head("/healthz/db").status_code == 200
    titles = [q["title"] for q in client.get(f"{API}/quizzes").json()]
    assert "Pub Night Classics" in titles


def test_cors_preflight(client):
    r = client.options(
        f"{API}/quizzes",
        headers={"Origin": "http://localhost:5173", "Access-Control-Request-Method": "GET", "Access-Control-Request-Headers": "authorization"},
    )
    assert r.status_code == 200
    assert r.headers["access-control-allow-origin"] == "http://localhost:5173"


def test_bluffing_the_real_answer_scores_zero_for_the_turn(client):
    g = Game(client)
    for n in ("Ann", "Ben", "Cy"):
        g.join(n)
    g.host_do("start")
    g.bluff("Ann", " UNICORN ")  # accepted: no bluff_is_answer any more
    g.bluff("Ben", "Horse")
    g.bluff("Cy", "Pony")
    g.host_do("next")
    for n in ("Ann", "Ben", "Cy"):
        g.bluff(n, f"{n} idea")
    g.host_do("next")  # guessing Q1
    st = g.state()
    assert sorted(a["text"].lower() for a in st["answers"]) == ["horse", "pony", "unicorn"]  # merged into the real one
    g.guess("Ann", "unicorn")
    g.guess("Ben", "unicorn")
    g.guess("Cy", "horse")
    g.host_do("reveal")
    pts = g.state()["turn_points"]
    assert pts[g.players["Ann"]["id"]] == 0  # correct vote, but she typed the real answer as her bluff
    assert pts[g.players["Ben"]["id"]] == 1500


def test_own_likes_never_count(client):
    g = Game(client)
    for n in ("Ann", "Ben"):
        g.join(n)
    g.host_do("start")
    g.bluff("Ann", "Cow")
    g.bluff("Ben", "Deer")
    g.host_do("next")
    for n in ("Ann", "Ben"):
        g.bluff(n, f"{n} idea")
    g.host_do("next")
    g.like("Ann", "cow")  # her own
    g.like("Ben", "cow")
    g.like("Ann", "unicorn")  # the real answer belongs to nobody
    g.host_do("reveal")
    rows = {a["text"].lower(): a for a in g.state()["answers"]}
    assert rows["cow"]["likes"] == 1
    board = {r["nickname"]: r for r in client.get(f"{API}/games/{g.code}/scoreboard").json()["scoreboard"]}
    assert board["Ann"]["likes"] == 1 and board["Ben"]["likes"] == 0


def test_phone_gets_letters_not_text_and_host_poll_short_circuits(client):
    g = Game(client)
    for n in ("Ann", "Ben"):
        g.join(n)
    g.host_do("start")
    g.bluff("Ann", "y" * 400)
    g.bluff("Ben", "Deer")
    g.host_do("next")
    for n in ("Ann", "Ben"):
        g.bluff(n, f"{n} idea")
    g.host_do("next")
    answers = g.me("Ann")["answers"]
    assert [a["position"] for a in answers] == [0, 1, 2] and all("text" not in a for a in answers)
    v = g.state()["version"]
    r = client.get(f"{API}/games/{g.code}/host?since={v}", headers=auth(g.host))
    assert r.status_code == 304


def test_question_and_reveal_images(client):
    quiz = {
        "title": "Pictures",
        "questions": [
            {
                "text": "Q1?",
                "correct_answer": "Unicorn",
                "image_url": " https://example.com/q.jpg ",
                "reveal_image_url": "https://example.com/a.jpg",
            },
            {"text": "Q2?", "correct_answer": "Saturn", "image_url": "", "reveal_image_url": None},
        ],
    }
    r = client.post(f"{API}/quizzes", json=quiz)
    assert r.status_code == 201, r.text
    qs = r.json()["quiz"]["questions"]
    assert (qs[0]["image_url"], qs[0]["reveal_image_url"]) == ("https://example.com/q.jpg", "https://example.com/a.jpg")
    assert (qs[1]["image_url"], qs[1]["reveal_image_url"]) == (None, None)  # blank means none

    bad = {"title": "Bad", "questions": [{"text": "Q?", "correct_answer": "A", "reveal_image_url": "http://example.com/a.jpg"}]}
    assert client.post(f"{API}/quizzes", json=bad).status_code == 422  # https only

    c = client.post(f"{API}/games", json={"quiz_id": r.json()["quiz"]["id"]}).json()
    g = Game.__new__(Game)
    g.c, g.code, g.host, g.players = client, c["code"], c["host_token"], {}
    for n in ("Ann", "Ben"):
        g.join(n)
    g.host_do("start")
    st = g.state()
    assert st["question"]["image_url"] == "https://example.com/q.jpg"
    assert "reveal_image_url" not in st  # not before the reveal
    for n in ("Ann", "Ben"):
        g.bluff(n, f"{n} idea")
    g.host_do("next")
    for n in ("Ann", "Ben"):
        g.bluff(n, f"{n} other")
    g.host_do("next")  # guessing Q1
    g.guess("Ann", "unicorn")
    g.host_do("reveal")
    assert g.state()["reveal_image_url"] == "https://example.com/a.jpg"
