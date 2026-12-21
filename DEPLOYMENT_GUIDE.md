# TaskFlow System — Deployment & Architecture Guide

## 1. Live Production URLs

| Service | Platform | Live URL |
| :--- | :--- | :--- |
| **Frontend (React + Vite)** | Vercel | https://frontend-lake-xi-90.vercel.app |
| **Backend (FastAPI)** | Vercel | https://backend-chi-ebon-21.vercel.app |
| **Backend API Docs (Swagger)** | Vercel | https://backend-chi-ebon-21.vercel.app/docs |
| **Cloud MCP Server (Streamable HTTP)** | Vercel | https://mcp-server-eta-three.vercel.app/mcp |
| **Database (PostgreSQL)** | Neon | `ep-young-meadow-bisggb6a-pooler.c-5.ap-southeast-1.aws.neon.tech` |

### Dashboards
- **Vercel Frontend:** https://vercel.com/mdrakibsordar130-2416s-projects/frontend
- **Vercel Backend:** https://vercel.com/mdrakibsordar130-2416s-projects/backend
- **Vercel MCP Server:** https://vercel.com/mdrakibsordar130-2416s-projects/mcp-server
- **Neon Console:** https://console.neon.tech

---

## 2. System Architecture & Flow

```mermaid
flowchart LR
    User["User (Browser)"] -->|"HTTPS"| FE["Frontend (Vercel)<br/>frontend-lake-xi-90.vercel.app"]
    FE -->|"REST API + JWT"| BE["Backend FastAPI (Vercel)<br/>backend-chi-ebon-21.vercel.app"]
    BE -->|"SQLAlchemy + psycopg"| DB[("Neon PostgreSQL<br/>(Singapore)")]

    Agent["AI Agent<br/>(Antigravity / OpenCode / VS Code)"] -->|"Streamable HTTP + OAuth 2.1<br/>or stdio"| MCP["MCP Server<br/>mcp-server-eta-three.vercel.app/mcp"]
    MCP -->|"REST API + Bearer JWT"| BE
```

### Authentication & Token Flow
1. **Login (Google SSO or Email/Password):**
   - Frontend calls `POST /auth/google` or `POST /auth/login` on the Backend.
   - Backend verifies credentials, creates/fetches the user in **Neon PostgreSQL**, and returns:
     - `access_token` (expires in **15 minutes**)
     - `refresh_token` (expires in **7 days**)
2. **Automatic Token Refresh:**
   - **Frontend (`frontend/src/api/client.ts`):** When any API call receives `401 Unauthorized`, `refreshAccessToken()` automatically calls `POST /auth/refresh` and retries the request.
   - **MCP Server (`mcp-server/session_manager.py`):** `ensure_valid_access_token()` checks JWT expiry and refreshes via `POST /auth/refresh` automatically.

---

## 3. How Each Component Works

### A. Backend (`/backend`)
- **Framework:** FastAPI + SQLAlchemy + `psycopg[binary]`
- **Entrypoint:** `backend/app/main.py` (configured for Vercel via `backend/vercel.json`)
- **CORS:** Configured in `backend/app/main.py` to allow `https://frontend-lake-xi-90.vercel.app` and `http://localhost:5173`.
- **Environment Variables (Vercel):**
  - `DATABASE_URL`: Neon PostgreSQL connection string

### B. Frontend (`/frontend`)
- **Framework:** React + TypeScript + Vite + Tailwind CSS
- **Config:** `frontend/.env.production` sets `VITE_API_URL=https://backend-chi-ebon-21.vercel.app` and `VITE_GOOGLE_CLIENT_ID`.
- **Pages:**
  - **Tasks (`TaskDashboard.tsx`):** Create, filter (`All`, `Todo`, `In Progress`, `Completed`), update, and delete tasks.
  - **AI Agents & MCP (`McpSetupPage.tsx`):** Copy-pasteable URLs and config snippets for OpenCode, VS Code, and Claude/Cursor/Antigravity.

### C. MCP Server (`/mcp-server`)
- **Cloud Mode (`mcp-server/cloud_app.py` via Vercel):**
  - Runs as a **Stateless Streamable HTTP** server at `https://mcp-server-eta-three.vercel.app/mcp`.
  - Implements **OAuth 2.1 Discovery & Endpoints**:
    - `/.well-known/oauth-protected-resource`
    - `/.well-known/oauth-authorization-server`
    - `/register`, `/authorize`, `/token`
  - Extracts `Authorization: Bearer <token>` per request using `ContextVar` (`request_bearer_token`).
- **Local `stdio` Mode (`mcp-server/server.py`):**
  - Used by desktop clients (Antigravity / Claude Desktop) via `stdin`/`stdout`.
  - Saves session locally in `mcp-server/.session.json` and talks to the cloud Backend (`BACKEND_URL` in `mcp-server/.env`).

---

## 4. AI Agent Configurations

### OpenCode (`opencode.json`)
```json
{
  "$schema": "https://opencode.ai/config.json",
  "mcp": {
    "task-manager": {
      "type": "remote",
      "url": "https://mcp-server-eta-three.vercel.app/mcp",
      "enabled": true
    }
  }
}
```

### VS Code / GitHub Copilot (`.vscode/mcp.json`)
```json
{
  "servers": {
    "task-manager": {
      "type": "http",
      "url": "https://mcp-server-eta-three.vercel.app/mcp"
    }
  }
}
```

### Antigravity / Cursor / Claude Desktop (`mcp_config.json` - `stdio`)
```json
{
  "mcpServers": {
    "task-manager": {
      "command": "d:\\taskflow-system\\venv\\Scripts\\python.exe",
      "args": ["d:\\taskflow-system\\mcp-server\\server.py"]
    }
  }
}
```

---

## 5. Redeploy Commands (Vercel CLI)

```powershell
# Redeploy Backend
Set-Location d:\taskflow-system\backend; npx vercel --prod --yes

# Redeploy Frontend
Set-Location d:\taskflow-system\frontend; npx vercel --prod --yes

# Redeploy Cloud MCP Server
Set-Location d:\taskflow-system\mcp-server; npx vercel --prod --yes
```
