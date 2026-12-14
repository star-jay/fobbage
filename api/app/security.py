import hashlib
import hmac
import secrets

from app.config import get_settings

# No I, O, 0, 1: easy to read off a TV.
CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ"


def new_token() -> str:
    return secrets.token_urlsafe(32)


def hash_token(token: str) -> str:
    pepper = get_settings().token_pepper
    return hashlib.sha256(f"{pepper}:{token}".encode()).hexdigest()


def token_matches(token: str, token_hash: str | None) -> bool:
    return token_hash is not None and hmac.compare_digest(hash_token(token), token_hash)


def new_code() -> str:
    return "".join(secrets.choice(CODE_ALPHABET) for _ in range(4))
