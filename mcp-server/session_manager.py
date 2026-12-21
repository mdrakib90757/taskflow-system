import base64
import json
import os
import time
from contextvars import ContextVar
from pathlib import Path
from typing import Any, Dict, Optional

import httpx
from dotenv import load_dotenv

load_dotenv()

BACKEND_URL: str = os.getenv("BACKEND_URL", "http://localhost:8000").rstrip("/")
SESSION_FILE: Path = Path(os.getenv("MCP_SESSION_FILE", str(Path(__file__).parent / ".session.json")))
request_bearer_token: ContextVar[Optional[str]] = ContextVar("request_bearer_token", default=None)


def load_session() -> Optional[Dict[str, Any]]:
    """Load saved session tokens and user info from disk."""
    if not SESSION_FILE.exists():
        return None
    try:
        data = json.loads(SESSION_FILE.read_text(encoding="utf-8"))
        if isinstance(data, dict) and data.get("access_token") and data.get("refresh_token"):
            return data
    except (json.JSONDecodeError, OSError):
        return None
    return None


def save_session(token_response: Dict[str, Any]) -> None:
    """Persist access_token, refresh_token, and user metadata to disk."""
    SESSION_FILE.parent.mkdir(parents=True, exist_ok=True)
    SESSION_FILE.write_text(json.dumps(token_response, indent=2), encoding="utf-8")


def clear_session() -> None:
    """Remove local session file."""
    if SESSION_FILE.exists():
        SESSION_FILE.unlink()


def is_jwt_expired(token: str, buffer_seconds: int = 30) -> bool:
    """Check if a JWT access token is expired or within buffer_seconds of expiring."""
    try:
        parts = token.split(".")
        if len(parts) != 3:
            return True
        payload_b64 = parts[1] + "=" * (-len(parts[1]) % 4)
        payload = json.loads(base64.urlsafe_b64decode(payload_b64).decode("utf-8"))
        exp = payload.get("exp")
        if not isinstance(exp, (int, float)):
            return True
        return time.time() >= (exp - buffer_seconds)
    except Exception:
        return True


async def ensure_valid_access_token() -> str:
    """
    Return a valid access token from the request Bearer header (stateless cloud)
    or from the local session (stdio), refreshing if expired.
    """
    bearer = request_bearer_token.get()
    if bearer:
        return bearer

    session = load_session()
    if not session:
        raise RuntimeError("Not authenticated. Please call login_with_email or login_with_google first.")

    access_token: str = session["access_token"]
    if not is_jwt_expired(access_token):
        return access_token

    refresh_token: str = session["refresh_token"]
    async with httpx.AsyncClient(base_url=BACKEND_URL, timeout=15.0) as client:
        response = await client.post("/auth/refresh", json={"refresh_token": refresh_token})
        if response.status_code != 200:
            clear_session()
            raise RuntimeError("Session expired and refresh failed. Please log in again.")
        new_session = response.json()
        save_session(new_session)
        return str(new_session["access_token"])
