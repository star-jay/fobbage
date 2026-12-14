-- Generated from api/app/models.py by scripts_gen_sql.py. Do not edit by hand.

CREATE TABLE quizzes (
	id UUID NOT NULL, 
	title VARCHAR(120) NOT NULL, 
	edit_token_hash VARCHAR(64), 
	is_public BOOLEAN NOT NULL, 
	created_at TIMESTAMP WITH TIME ZONE NOT NULL, 
	PRIMARY KEY (id)
);


CREATE TABLE games (
	id UUID NOT NULL, 
	code VARCHAR(8) NOT NULL, 
	quiz_id UUID NOT NULL, 
	host_token_hash VARCHAR(64) NOT NULL, 
	status VARCHAR(16) NOT NULL, 
	round INTEGER NOT NULL, 
	turn_index INTEGER NOT NULL, 
	version INTEGER NOT NULL, 
	step INTEGER NOT NULL, 
	expires_at TIMESTAMP WITH TIME ZONE NOT NULL, 
	created_at TIMESTAMP WITH TIME ZONE NOT NULL, 
	PRIMARY KEY (id), 
	FOREIGN KEY(quiz_id) REFERENCES quizzes (id) ON DELETE CASCADE
);

CREATE INDEX ix_games_code ON games (code);
CREATE INDEX ix_games_quiz_id ON games (quiz_id);

CREATE TABLE questions (
	id UUID NOT NULL, 
	quiz_id UUID NOT NULL, 
	round INTEGER NOT NULL, 
	position INTEGER NOT NULL, 
	text VARCHAR(300) NOT NULL, 
	correct_answer VARCHAR(120) NOT NULL, 
	image_url VARCHAR(500), 
	created_at TIMESTAMP WITH TIME ZONE NOT NULL, 
	PRIMARY KEY (id), 
	FOREIGN KEY(quiz_id) REFERENCES quizzes (id) ON DELETE CASCADE
);

CREATE INDEX ix_questions_quiz_id ON questions (quiz_id);

CREATE TABLE players (
	id UUID NOT NULL, 
	game_id UUID NOT NULL, 
	nickname VARCHAR(32) NOT NULL, 
	nickname_key VARCHAR(32) NOT NULL, 
	avatar VARCHAR(16) NOT NULL, 
	token_hash VARCHAR(64) NOT NULL, 
	joined_at TIMESTAMP WITH TIME ZONE NOT NULL, 
	last_seen_at TIMESTAMP WITH TIME ZONE NOT NULL, 
	reclaim_count INTEGER NOT NULL, 
	is_kicked BOOLEAN NOT NULL, 
	PRIMARY KEY (id), 
	UNIQUE (game_id, nickname_key), 
	FOREIGN KEY(game_id) REFERENCES games (id) ON DELETE CASCADE
);

CREATE INDEX ix_players_game_id ON players (game_id);
CREATE INDEX ix_players_token_hash ON players (token_hash);

CREATE TABLE turns (
	id UUID NOT NULL, 
	game_id UUID NOT NULL, 
	question_id UUID NOT NULL, 
	round INTEGER NOT NULL, 
	position INTEGER NOT NULL, 
	answers_built BOOLEAN NOT NULL, 
	revealed BOOLEAN NOT NULL, 
	created_at TIMESTAMP WITH TIME ZONE NOT NULL, 
	PRIMARY KEY (id), 
	UNIQUE (game_id, question_id), 
	FOREIGN KEY(game_id) REFERENCES games (id) ON DELETE CASCADE, 
	FOREIGN KEY(question_id) REFERENCES questions (id) ON DELETE CASCADE
);

CREATE INDEX ix_turns_game_id ON turns (game_id);

CREATE TABLE answers (
	id UUID NOT NULL, 
	turn_id UUID NOT NULL, 
	text TEXT NOT NULL, 
	text_key VARCHAR(120) NOT NULL, 
	is_correct BOOLEAN NOT NULL, 
	position INTEGER NOT NULL, 
	PRIMARY KEY (id), 
	FOREIGN KEY(turn_id) REFERENCES turns (id) ON DELETE CASCADE
);

CREATE INDEX ix_answers_turn_id ON answers (turn_id);

CREATE TABLE bluffs (
	id UUID NOT NULL, 
	turn_id UUID NOT NULL, 
	player_id UUID NOT NULL, 
	text TEXT NOT NULL, 
	text_key VARCHAR(120) NOT NULL, 
	created_at TIMESTAMP WITH TIME ZONE NOT NULL, 
	PRIMARY KEY (id), 
	UNIQUE (turn_id, player_id), 
	FOREIGN KEY(turn_id) REFERENCES turns (id) ON DELETE CASCADE, 
	FOREIGN KEY(player_id) REFERENCES players (id) ON DELETE CASCADE
);

CREATE INDEX ix_bluffs_turn_id ON bluffs (turn_id);

CREATE TABLE turn_scores (
	turn_id UUID NOT NULL, 
	player_id UUID NOT NULL, 
	points INTEGER NOT NULL, 
	from_guess INTEGER NOT NULL, 
	from_bluffs INTEGER NOT NULL, 
	PRIMARY KEY (turn_id, player_id), 
	FOREIGN KEY(turn_id) REFERENCES turns (id) ON DELETE CASCADE, 
	FOREIGN KEY(player_id) REFERENCES players (id) ON DELETE CASCADE
);


CREATE TABLE guesses (
	id UUID NOT NULL, 
	turn_id UUID NOT NULL, 
	player_id UUID NOT NULL, 
	answer_id UUID NOT NULL, 
	created_at TIMESTAMP WITH TIME ZONE NOT NULL, 
	PRIMARY KEY (id), 
	UNIQUE (turn_id, player_id), 
	FOREIGN KEY(turn_id) REFERENCES turns (id) ON DELETE CASCADE, 
	FOREIGN KEY(player_id) REFERENCES players (id) ON DELETE CASCADE, 
	FOREIGN KEY(answer_id) REFERENCES answers (id) ON DELETE CASCADE
);

CREATE INDEX ix_guesses_turn_id ON guesses (turn_id);

CREATE TABLE likes (
	id UUID NOT NULL, 
	turn_id UUID NOT NULL, 
	player_id UUID NOT NULL, 
	answer_id UUID NOT NULL, 
	created_at TIMESTAMP WITH TIME ZONE NOT NULL, 
	PRIMARY KEY (id), 
	UNIQUE (player_id, answer_id), 
	FOREIGN KEY(turn_id) REFERENCES turns (id) ON DELETE CASCADE, 
	FOREIGN KEY(player_id) REFERENCES players (id) ON DELETE CASCADE, 
	FOREIGN KEY(answer_id) REFERENCES answers (id) ON DELETE CASCADE
);

CREATE INDEX ix_likes_turn_id ON likes (turn_id);

-- The browser never talks to Postgres directly; only the API does.
-- RLS on with no policies denies the anon/authenticated roles everything.
ALTER TABLE public.quizzes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.games ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.questions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.players ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.turns ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.answers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.bluffs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.turn_scores ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.guesses ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.likes ENABLE ROW LEVEL SECURITY;
