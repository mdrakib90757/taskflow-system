import argparse
import http.server
import json
import os
import secrets
import threading
import urllib.parse
import webbrowser
from typing import Any, Dict, Optional

import httpx
from dotenv import load_dotenv
from mcp.server.mcpserver import MCPServer

from session_manager import (
    BACKEND_URL,
    clear_session,
    ensure_valid_access_token,
    load_session,
    save_session,
)

load_dotenv()

mcp = MCPServer("TaskManager")

FRONTEND_URL: str = os.getenv("FRONTEND_URL", "http://localhost:5173").rstrip("/")
GOOGLE_CLIENT_ID: str = os.getenv("GOOGLE_CLIENT_ID", "")
GOOGLE_CLIENT_SECRET: str = os.getenv("GOOGLE_CLIENT_SECRET", "")


def _run_local_google_oauth_flow() -> str:
    """
    Start a temporary local HTTP server to receive Google's OAuth2 authorization code,
    open the user's browser, and exchange the code for a Google ID token.
    """
    if not GOOGLE_CLIENT_ID or not GOOGLE_CLIENT_SECRET:
        raise RuntimeError(
            "GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET must be set in mcp-server/.env "
            "to use browser-based Google login, or pass id_token directly."
        )

    state = secrets.token_urlsafe(24)
    result: Dict[str, Optional[str]] = {"code": None, "error": None}
    done_event = threading.Event()

    class CallbackHandler(http.server.BaseHTTPRequestHandler):
        def do_GET(self) -> None:
            parsed = urllib.parse.urlparse(self.path)
            params = urllib.parse.parse_qs(parsed.query)
            if params.get("state", [None])[0] != state:
                result["error"] = "Invalid OAuth state"
            elif "error" in params:
                result["error"] = params["error"][0]
            elif "code" in params:
                result["code"] = params["code"][0]
            else:
                result["error"] = "Missing authorization code"

            self.send_response(200)
            self.send_header("Content-Type", "text/html; charset=utf-8")
            self.end_headers()
            body = (
                "<h2>Authentication complete</h2><p>You can close this tab and return to your AI client.</p>"
                if result["code"]
                else f"<h2>Authentication failed</h2><p>{result['error']}</p>"
            )
            self.wfile.write(body.encode("utf-8"))
            done_event.set()

        def log_message(self, format: str, *args: Any) -> None:
            return

    callback_port = int(os.getenv("OAUTH_CALLBACK_PORT", "8002"))
    server = http.server.HTTPServer(("127.0.0.1", callback_port), CallbackHandler)
    port = server.server_address[1]
    redirect_uri = f"http://127.0.0.1:{port}/callback"

    thread = threading.Thread(target=server.serve_forever, daemon=True)
    thread.start()

    auth_params = urllib.parse.urlencode(
        {
            "client_id": GOOGLE_CLIENT_ID,
            "redirect_uri": redirect_uri,
            "response_type": "code",
            "scope": "openid email profile",
            "state": state,
            "access_type": "offline",
            "prompt": "consent",
        }
    )
    auth_url = f"https://accounts.google.com/o/oauth2/v2/auth?{auth_params}"
    webbrowser.open(auth_url)

    completed = done_event.wait(timeout=120)
    server.shutdown()
    server.server_close()

    if not completed:
        raise RuntimeError("Google login timed out after 120 seconds.")
    if result["error"] or not result["code"]:
        raise RuntimeError(f"Google OAuth failed: {result['error']}")

    token_res = httpx.post(
        "https://oauth2.googleapis.com/token",
        data={
            "code": result["code"],
            "client_id": GOOGLE_CLIENT_ID,
            "client_secret": GOOGLE_CLIENT_SECRET,
            "redirect_uri": redirect_uri,
            "grant_type": "authorization_code",
        },
        timeout=15.0,
    )
    if token_res.status_code != 200:
        raise RuntimeError(f"Failed to exchange Google code: {token_res.text}")

    id_token = token_res.json().get("id_token")
    if not id_token:
        raise RuntimeError("Google token response did not include an id_token.")
    return str(id_token)


@mcp.tool()
async def login_with_browser() -> Dict[str, Any]:
    """
    Open the TaskFlow Frontend in the user's browser so the user can sign in
    via Email/Password or Google SSO without sharing credentials with the AI agent.
    Saves the resulting session tokens locally in .session.json.
    """
    result: Dict[str, Any] = {"session": None, "error": None}
    done_event = threading.Event()

    class FrontendCallbackHandler(http.server.BaseHTTPRequestHandler):
        def do_OPTIONS(self) -> None:
            self.send_response(204)
            self.send_header("Access-Control-Allow-Origin", "*")
            self.send_header("Access-Control-Allow-Methods", "POST, OPTIONS")
            self.send_header("Access-Control-Allow-Headers", "Content-Type")
            self.end_headers()

        def do_POST(self) -> None:
            length = int(self.headers.get("Content-Length", "0"))
            raw = self.rfile.read(length)
            try:
                data = json.loads(raw.decode("utf-8"))
                if data.get("access_token") and data.get("refresh_token"):
                    result["session"] = data
                else:
                    result["error"] = "Missing tokens in callback payload"
            except Exception as exc:
                result["error"] = str(exc)

            self.send_response(200)
            self.send_header("Access-Control-Allow-Origin", "*")
            self.send_header("Content-Type", "application/json")
            self.end_headers()
            self.wfile.write(b'{"ok":true}')
            done_event.set()

        def log_message(self, format: str, *args: Any) -> None:
            return

    server = http.server.HTTPServer(("127.0.0.1", 0), FrontendCallbackHandler)
    port = server.server_address[1]
    callback_url = f"http://127.0.0.1:{port}/callback"
    thread = threading.Thread(target=server.serve_forever, daemon=True)
    thread.start()

    login_url = f"{FRONTEND_URL}/?mcp_callback={urllib.parse.quote(callback_url, safe='')}"
    webbrowser.open(login_url)

    completed = done_event.wait(timeout=180)
    server.shutdown()
    server.server_close()

    if not completed:
        return {"success": False, "error": "Browser login timed out after 180 seconds."}
    if result["error"] or not result["session"]:
        return {"success": False, "error": result["error"] or "Login failed"}

    save_session(result["session"])
    return {"success": True, "user": result["session"].get("user")}


@mcp.tool()
async def login_with_email(email: str, password: str) -> Dict[str, Any]:
    """Authenticate with email and password against the backend and persist session tokens locally."""
    async with httpx.AsyncClient(base_url=BACKEND_URL, timeout=15.0) as client:
        response = await client.post("/auth/login", json={"email": email, "password": password})
        if response.status_code != 200:
            return {"success": False, "error": response.json().get("detail", response.text)}
        data = response.json()
        save_session(data)
        return {"success": True, "user": data.get("user")}


@mcp.tool()
async def login_with_google(id_token: Optional[str] = None) -> Dict[str, Any]:
    """
    Authenticate with Google SSO against the backend and persist session tokens locally.
    If id_token is omitted, opens a local browser-based Google OAuth2 flow.
    """
    try:
        token_to_verify = id_token or _run_local_google_oauth_flow()
    except Exception as exc:
        return {"success": False, "error": str(exc)}

    async with httpx.AsyncClient(base_url=BACKEND_URL, timeout=15.0) as client:
        response = await client.post("/auth/google", json={"id_token": token_to_verify})
        if response.status_code != 200:
            return {"success": False, "error": response.json().get("detail", response.text)}
        data = response.json()
        save_session(data)
        return {"success": True, "user": data.get("user")}


@mcp.tool()
async def logout() -> Dict[str, Any]:
    """Revoke the refresh token on the backend and delete local session tokens."""
    session = load_session()
    if session and session.get("refresh_token"):
        async with httpx.AsyncClient(base_url=BACKEND_URL, timeout=15.0) as client:
            await client.post("/auth/logout", json={"refresh_token": session["refresh_token"]})
    clear_session()
    return {"success": True, "message": "Logged out and local session cleared."}


@mcp.tool()
async def auth_status() -> Dict[str, Any]:
    """Check if a user is currently logged in and return their profile info."""
    try:
        access_token = await ensure_valid_access_token()
    except RuntimeError as exc:
        return {"authenticated": False, "message": str(exc)}

    async with httpx.AsyncClient(base_url=BACKEND_URL, timeout=15.0) as client:
        response = await client.get("/auth/me", headers={"Authorization": f"Bearer {access_token}"})
        if response.status_code != 200:
            return {"authenticated": False, "message": "Token rejected by backend."}
        return {"authenticated": True, "user": response.json()}


@mcp.tool()
async def create_task(
    title: str,
    description: Optional[str] = None,
    priority: str = "medium",
    due_date: Optional[str] = None,
) -> Dict[str, Any]:
    """Create a new task for the authenticated user."""
    access_token = await ensure_valid_access_token()
    payload: Dict[str, Any] = {"title": title, "priority": priority}
    if description is not None:
        payload["description"] = description
    if due_date is not None:
        payload["due_date"] = due_date

    async with httpx.AsyncClient(base_url=BACKEND_URL, timeout=15.0) as client:
        response = await client.post(
            "/tasks",
            json=payload,
            headers={"Authorization": f"Bearer {access_token}"},
        )
        if response.status_code != 201:
            return {"success": False, "error": response.json().get("detail", response.text)}
        return {"success": True, "task": response.json()}


@mcp.tool()
async def list_tasks(status: Optional[str] = None) -> Dict[str, Any]:
    """List tasks belonging to the authenticated user, optionally filtered by status (todo, in_progress, completed)."""
    access_token = await ensure_valid_access_token()
    params: Dict[str, str] = {}
    if status is not None:
        params["status"] = status

    async with httpx.AsyncClient(base_url=BACKEND_URL, timeout=15.0) as client:
        response = await client.get(
            "/tasks",
            params=params,
            headers={"Authorization": f"Bearer {access_token}"},
        )
        if response.status_code != 200:
            return {"success": False, "error": response.json().get("detail", response.text)}
        return {"success": True, "tasks": response.json()}


@mcp.tool()
async def update_task_status(task_id: int, status: str) -> Dict[str, Any]:
    """Update a task's status (todo, in_progress, or completed)."""
    access_token = await ensure_valid_access_token()
    async with httpx.AsyncClient(base_url=BACKEND_URL, timeout=15.0) as client:
        response = await client.patch(
            f"/tasks/{task_id}",
            json={"status": status},
            headers={"Authorization": f"Bearer {access_token}"},
        )
        if response.status_code != 200:
            return {"success": False, "error": response.json().get("detail", response.text)}
        return {"success": True, "task": response.json()}


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="TaskManager MCP Server")
    parser.add_argument("--http", action="store_true", help="Run over Streamable HTTP on port 8001")
    args = parser.parse_args()
    if args.http:
        import uvicorn
        from starlette.middleware.cors import CORSMiddleware
        from starlette.requests import Request
        from starlette.responses import JSONResponse
        from starlette.routing import Route

        async def get_mcp_session(_: Request) -> JSONResponse:
            session = load_session()
            if not session:
                return JSONResponse({"connected": False, "user": None})
            return JSONResponse({"connected": True, "user": session.get("user")})

        async def set_mcp_session(request: Request) -> JSONResponse:
            data = await request.json()
            if not data.get("access_token") or not data.get("refresh_token"):
                return JSONResponse({"error": "Missing tokens"}, status_code=400)
            save_session(data)
            return JSONResponse({"connected": True, "user": data.get("user")})

        async def delete_mcp_session(_: Request) -> JSONResponse:
            session = load_session()
            if session and session.get("refresh_token"):
                async with httpx.AsyncClient(base_url=BACKEND_URL, timeout=15.0) as client:
                    await client.post("/auth/logout", json={"refresh_token": session["refresh_token"]})
            clear_session()
            return JSONResponse({"connected": False, "user": None})

        app = mcp.streamable_http_app()
        app.router.routes.insert(0, Route("/session", get_mcp_session, methods=["GET"]))
        app.router.routes.insert(0, Route("/session", set_mcp_session, methods=["POST"]))
        app.router.routes.insert(0, Route("/session", delete_mcp_session, methods=["DELETE"]))
        app.add_middleware(
            CORSMiddleware,
            allow_origins=["*"],
            allow_methods=["*"],
            allow_headers=["*"],
        )
        uvicorn.run(app, host="127.0.0.1", port=8001)
    else:
        mcp.run()
