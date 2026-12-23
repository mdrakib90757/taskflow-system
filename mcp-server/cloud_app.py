import base64
import json
import os
import urllib.parse
from typing import Any

import httpx
from starlette.middleware.cors import CORSMiddleware
from starlette.requests import Request
from starlette.responses import JSONResponse, RedirectResponse
from starlette.routing import Route

from mcp.server.transport_security import TransportSecuritySettings
from server import BACKEND_URL, FRONTEND_URL, mcp
from session_manager import request_bearer_token


def _base_url(request: Request) -> str:
    scheme = request.headers.get("x-forwarded-proto", request.url.scheme)
    host = request.headers.get("x-forwarded-host", request.url.netloc)
    return f"{scheme}://{host}"


async def oauth_protected_resource(request: Request) -> JSONResponse:
    base = _base_url(request)
    return JSONResponse(
        {
            "resource": f"{base}/mcp",
            "authorization_servers": [base],
            "bearer_methods_supported": ["header"],
        }
    )


async def oauth_authorization_server(request: Request) -> JSONResponse:
    base = _base_url(request)
    return JSONResponse(
        {
            "issuer": base,
            "authorization_endpoint": f"{base}/authorize",
            "token_endpoint": f"{base}/token",
            "registration_endpoint": f"{base}/register",
            "response_types_supported": ["code"],
            "grant_types_supported": ["authorization_code", "refresh_token"],
            "code_challenge_methods_supported": ["S256"],
            "token_endpoint_auth_methods_supported": ["none"],
        }
    )


async def register_client(request: Request) -> JSONResponse:
    body = await request.json()
    return JSONResponse(
        {
            "client_id": "taskflow-mcp-client",
            "client_name": body.get("client_name", "MCP Client"),
            "redirect_uris": body.get("redirect_uris", []),
            "grant_types": ["authorization_code", "refresh_token"],
            "response_types": ["code"],
            "token_endpoint_auth_method": "none",
        },
        status_code=201,
    )


async def authorize(request: Request) -> RedirectResponse:
    params = dict(request.query_params)
    redirect_uri = params.get("redirect_uri", "")
    state = params.get("state", "")
    frontend_url = FRONTEND_URL.rstrip("/")
    query = urllib.parse.urlencode(
        {
            "oauth_redirect": redirect_uri,
            "oauth_state": state,
        }
    )
    return RedirectResponse(url=f"{frontend_url}/?{query}", status_code=302)


async def token_endpoint(request: Request) -> JSONResponse:
    content_type = request.headers.get("content-type", "")
    if "application/json" in content_type:
        data = await request.json()
    else:
        form = await request.form()
        data = dict(form)

    grant_type = data.get("grant_type")
    if grant_type == "authorization_code":
        code = str(data.get("code", ""))
        try:
            padded = code + "=" * (-len(code) % 4)
            decoded = json.loads(base64.urlsafe_b64decode(padded).decode("utf-8"))
            return JSONResponse(
                {
                    "access_token": decoded["access_token"],
                    "refresh_token": decoded.get("refresh_token", ""),
                    "token_type": "Bearer",
                    "expires_in": 3600,
                }
            )
        except Exception:
            return JSONResponse({"error": "invalid_grant"}, status_code=400)

    if grant_type == "refresh_token":
        refresh_token = str(data.get("refresh_token", ""))
        async with httpx.AsyncClient(base_url=BACKEND_URL, timeout=15.0) as client:
            resp = await client.post("/auth/refresh", json={"refresh_token": refresh_token})
            if resp.status_code != 200:
                return JSONResponse({"error": "invalid_grant"}, status_code=400)
            tokens = resp.json()
            return JSONResponse(
                {
                    "access_token": tokens["access_token"],
                    "refresh_token": tokens.get("refresh_token", refresh_token),
                    "token_type": "Bearer",
                    "expires_in": 3600,
                }
            )

    return JSONResponse({"error": "unsupported_grant_type"}, status_code=400)


class BearerAuthMiddleware:
    def __init__(self, app: Any) -> None:
        self.app = app

    async def __call__(self, scope: Any, receive: Any, send: Any) -> None:
        if scope["type"] != "http":
            await self.app(scope, receive, send)
            return

        path = scope.get("path", "")
        if path.startswith("/mcp"):
            headers = dict(scope.get("headers", []))
            auth_val = headers.get(b"authorization", b"").decode("utf-8")
            if not auth_val.lower().startswith("bearer "):
                scheme = headers.get(b"x-forwarded-proto", b"https").decode("utf-8")
                host = headers.get(b"x-forwarded-host", headers.get(b"host", b"localhost")).decode("utf-8")
                base = f"{scheme}://{host}"
                resp = JSONResponse(
                    {"error": "unauthorized", "message": "Bearer token required"},
                    status_code=401,
                    headers={
                        "WWW-Authenticate": f'Bearer resource_metadata="{base}/.well-known/oauth-protected-resource"'
                    },
                )
                await resp(scope, receive, send)
                return

            token = auth_val.split(" ", 1)[1].strip()
            ctx_token = request_bearer_token.set(token)
            try:
                await self.app(scope, receive, send)
            finally:
                request_bearer_token.reset(ctx_token)
            return

        await self.app(scope, receive, send)


app = mcp.streamable_http_app(
    transport_security=TransportSecuritySettings(
        enable_dns_rebinding_protection=True,
        allowed_hosts=[
            "mcp-server-eta-three.vercel.app",
            "127.0.0.1:*",
            "localhost:*",
            "[::1]:*",
        ],
        allowed_origins=[
            "https://mcp-server-eta-three.vercel.app",
            "https://frontend-lake-xi-90.vercel.app",
            "http://127.0.0.1:*",
            "http://localhost:*",
            "http://[::1]:*",
        ],
    )
)
app.router.routes.insert(0, Route("/.well-known/oauth-protected-resource", oauth_protected_resource, methods=["GET"]))
app.router.routes.insert(0, Route("/.well-known/oauth-authorization-server", oauth_authorization_server, methods=["GET"]))
app.router.routes.insert(0, Route("/register", register_client, methods=["POST"]))
app.router.routes.insert(0, Route("/authorize", authorize, methods=["GET"]))
app.router.routes.insert(0, Route("/token", token_endpoint, methods=["POST"]))
app.add_middleware(BearerAuthMiddleware)
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)
