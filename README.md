# TaskFlow — Local Task Management System

A full-stack monorepo with a **FastAPI + SQLite** backend, a **Python MCP Server** (`FastMCP`), and a **React + TypeScript + Tailwind CSS** web frontend sharing the same authentication and task database.

## Project Structure

```
.
├── backend/        # FastAPI REST API + SQLite (SQLAlchemy)
├── mcp-server/     # Python MCP Server with local session persistence & auto-refresh
├── frontend/       # React + TypeScript + Vite + Tailwind CSS web app
└── README.md
```

---

## 1. Backend Setup (`/backend`)

1. Create `.env` from `.env.example`:
   ```powershell
   Copy-Item backend\.env.example backend\.env
   ```
   Update `JWT_SECRET_KEY` and (optionally) `GOOGLE_CLIENT_ID` in `backend\.env`.

2. Install dependencies (using the root `venv` or a dedicated one):
   ```powershell
   .\venv\Scripts\python.exe -m pip install -r backend\requirements.txt
   ```

3. Run the FastAPI server:
   ```powershell
   Set-Location backend
   ..\venv\Scripts\python.exe -m uvicorn app.main:app --reload --port 8000
   ```
   API docs will be available at `http://localhost:8000/docs`.

4. Run backend tests:
   ```powershell
   Set-Location backend
   ..\venv\Scripts\python.exe -m pytest
   ```

---

## 2. MCP Server Setup (`/mcp-server`)

1. Create `.env` from `.env.example`:
   ```powershell
   Copy-Item mcp-server\.env.example mcp-server\.env
   ```
   Set `BACKEND_URL=http://localhost:8000`. If using browser-based Google SSO via MCP, also set `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET`.

2. Install dependencies:
   ```powershell
   .\venv\Scripts\python.exe -m pip install -r mcp-server\requirements.txt
   ```

3. Connect to your AI client (e.g., Claude Desktop / Antigravity / Cursor MCP config):
   ```json
   {
     "mcpServers": {
       "task-manager": {
         "command": "d:\\taskflow-system\\venv\\Scripts\\python.exe",
         "args": ["d:\\fastapi-learning\\mcp-server\\server.py"]
       }
     }
   }
   ```

### Available MCP Tools
- `login_with_email(email, password)` — Authenticates and saves tokens to `.session.json`.
- `login_with_google(id_token?)` — Opens browser Google OAuth2 flow (or verifies a provided `id_token`) and saves tokens.
- `logout()` — Revokes refresh token on the backend and deletes `.session.json`.
- `auth_status()` — Checks current login state and returns user profile.
- `create_task(title, description?, priority?, due_date?)` — Creates a task (auto-refreshes expired access tokens).
- `list_tasks(status?)` — Lists tasks (`todo`, `in_progress`, `completed`).
- `update_task_status(task_id, status)` — Updates a task's status.

---

## 3. Frontend Setup (`/frontend`)

1. Create `.env` from `.env.example`:
   ```powershell
   Copy-Item frontend\.env.example frontend\.env
   ```
   Set `VITE_API_URL=http://localhost:8000` and (optionally) `VITE_GOOGLE_CLIENT_ID`.

2. Install dependencies and start the dev server:
   ```powershell
   Set-Location frontend
   npm install
   npm run dev
   ```
   Open `http://localhost:5173` in your browser.
