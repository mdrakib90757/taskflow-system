import base64
import os
from typing import List, Literal, Optional
from urllib.parse import urlencode

from dotenv import load_dotenv
import httpx

load_dotenv()
from fastapi import APIRouter, Depends, HTTPException, Query, status
from fastapi.responses import RedirectResponse
from pydantic import BaseModel
from sqlalchemy.orm import Session

from app.database import get_db
from app.models import Task, TaskIntegration, User
from app.security import get_current_user

router = APIRouter(prefix="/integrations", tags=["Task Integrations"])

ProviderType = Literal["trello", "asana", "jira", "monday", "clickup"]


class IntegrationUpsertRequest(BaseModel):
    provider: ProviderType
    api_key: Optional[str] = None
    access_token: Optional[str] = None
    workspace_id: Optional[str] = None
    board_id: Optional[str] = None


class IntegrationResponse(BaseModel):
    id: int
    provider: str
    has_api_key: bool
    has_access_token: bool
    workspace_id: Optional[str] = None
    board_id: Optional[str] = None
    is_active: bool

    class Config:
        from_attributes = True


class SyncTaskRequest(BaseModel):
    task_id: Optional[int] = None
    task_ids: Optional[List[int]] = None
    title: Optional[str] = None
    description: Optional[str] = None


def _to_response(item: TaskIntegration) -> IntegrationResponse:
    return IntegrationResponse(
        id=item.id,
        provider=item.provider,
        has_api_key=bool(item.api_key),
        has_access_token=bool(item.access_token),
        workspace_id=item.workspace_id,
        board_id=item.board_id,
        is_active=item.is_active,
    )


@router.get("", response_model=List[IntegrationResponse])
def list_integrations(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> List[IntegrationResponse]:
    rows = (
        db.query(TaskIntegration)
        .filter(TaskIntegration.user_id == current_user.id)
        .order_by(TaskIntegration.provider.asc())
        .all()
    )
    return [_to_response(r) for r in rows]


@router.post("", response_model=IntegrationResponse, status_code=status.HTTP_200_OK)
def upsert_integration(
    payload: IntegrationUpsertRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> IntegrationResponse:
    existing = (
        db.query(TaskIntegration)
        .filter(
            TaskIntegration.user_id == current_user.id,
            TaskIntegration.provider == payload.provider,
        )
        .first()
    )
    if existing:
        if payload.api_key is not None:
            existing.api_key = payload.api_key.strip() or None
        if payload.access_token is not None:
            existing.access_token = payload.access_token.strip() or None
        if payload.workspace_id is not None:
            existing.workspace_id = payload.workspace_id.strip() or None
        if payload.board_id is not None:
            existing.board_id = payload.board_id.strip() or None
        existing.is_active = True
        db.commit()
        db.refresh(existing)
        return _to_response(existing)

    item = TaskIntegration(
        provider=payload.provider,
        api_key=payload.api_key.strip() if payload.api_key else None,
        access_token=payload.access_token.strip() if payload.access_token else None,
        workspace_id=payload.workspace_id.strip() if payload.workspace_id else None,
        board_id=payload.board_id.strip() if payload.board_id else None,
        user_id=current_user.id,
        is_active=True,
    )
    db.add(item)
    db.commit()
    db.refresh(item)
    return _to_response(item)


@router.delete("/{provider}", status_code=status.HTTP_204_NO_CONTENT)
def delete_integration(
    provider: ProviderType,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> None:
    item = (
        db.query(TaskIntegration)
        .filter(
            TaskIntegration.user_id == current_user.id,
            TaskIntegration.provider == provider,
        )
        .first()
    )
    if not item:
        raise HTTPException(status_code=404, detail="Integration not found")
    db.delete(item)
    db.commit()


@router.post("/{provider}/sync")
async def sync_task_to_provider(
    provider: ProviderType,
    payload: SyncTaskRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> dict:
    integration = (
        db.query(TaskIntegration)
        .filter(
            TaskIntegration.user_id == current_user.id,
            TaskIntegration.provider == provider,
            TaskIntegration.is_active.is_(True),
        )
        .first()
    )
    if not integration:
        raise HTTPException(status_code=400, detail=f"{provider} is not connected")

    tasks_to_sync: list[tuple[str, str]] = []
    if payload.task_ids:
        rows = (
            db.query(Task)
            .filter(Task.id.in_(payload.task_ids), Task.user_id == current_user.id)
            .all()
        )
        tasks_to_sync = [(t.title, t.description or "") for t in rows]
    elif payload.task_id is not None:
        task = (
            db.query(Task)
            .filter(Task.id == payload.task_id, Task.user_id == current_user.id)
            .first()
        )
        if not task:
            raise HTTPException(status_code=404, detail="Task not found")
        tasks_to_sync = [(task.title, task.description or "")]
    elif payload.title:
        tasks_to_sync = [(payload.title, payload.description or "")]

    if not tasks_to_sync:
        raise HTTPException(status_code=400, detail="Select at least one task to sync")

    results = []
    async with httpx.AsyncClient(timeout=20.0) as client:
      for title, description in tasks_to_sync:
        if provider == "trello":
            api_key = integration.api_key or os.getenv("TRELLO_API_KEY", "")
            if not (api_key and integration.access_token):
                raise HTTPException(status_code=400, detail="Trello requires API Key and Token")
            list_id = integration.board_id
            if not list_id:
                boards_resp = await client.get(
                    "https://api.trello.com/1/members/me/boards",
                    params={"key": api_key, "token": integration.access_token, "fields": "id,name"},
                )
                if boards_resp.status_code < 400 and boards_resp.json():
                    first_board_id = boards_resp.json()[0]["id"]
                    lists_resp = await client.get(
                        f"https://api.trello.com/1/boards/{first_board_id}/lists",
                        params={"key": api_key, "token": integration.access_token, "fields": "id,name"},
                    )
                    if lists_resp.status_code < 400 and lists_resp.json():
                        list_id = lists_resp.json()[0]["id"]
            if not list_id:
                raise HTTPException(status_code=400, detail="No Trello list found. Please create a board/list in Trello or set List ID.")
            resp = await client.post(
                "https://api.trello.com/1/cards",
                params={
                    "key": api_key,
                    "token": integration.access_token,
                    "idList": list_id,
                    "name": title,
                    "desc": description,
                },
            )
        elif provider == "asana":
            if not integration.access_token:
                raise HTTPException(status_code=400, detail="Asana is not connected")
            project_gid = integration.board_id
            if not project_gid:
                proj_resp = await client.get(
                    "https://app.asana.com/api/1.0/projects?limit=1",
                    headers={"Authorization": f"Bearer {integration.access_token}"},
                )
                if proj_resp.status_code < 400 and proj_resp.json().get("data"):
                    project_gid = proj_resp.json()["data"][0]["gid"]
                else:
                    ws_resp = await client.get(
                        "https://app.asana.com/api/1.0/workspaces?limit=1",
                        headers={"Authorization": f"Bearer {integration.access_token}"},
                    )
                    if ws_resp.status_code < 400 and ws_resp.json().get("data"):
                        ws_gid = ws_resp.json()["data"][0]["gid"]
                        ws_proj_resp = await client.get(
                            f"https://app.asana.com/api/1.0/workspaces/{ws_gid}/projects?limit=1",
                            headers={"Authorization": f"Bearer {integration.access_token}"},
                        )
                        if ws_proj_resp.status_code < 400 and ws_proj_resp.json().get("data"):
                            project_gid = ws_proj_resp.json()["data"][0]["gid"]
            if not project_gid:
                raise HTTPException(status_code=400, detail="No Asana project found. Please create a project in Asana or set Project GID.")
            resp = await client.post(
                "https://app.asana.com/api/1.0/tasks",
                headers={"Authorization": f"Bearer {integration.access_token}"},
                json={"data": {"name": title, "notes": description, "projects": [project_gid]}},
            )
        elif provider == "jira":
            if integration.api_key and integration.workspace_id and integration.board_id:
                auth_str = base64.b64encode(f"{integration.api_key}:{integration.access_token}".encode()).decode()
                domain = integration.workspace_id.rstrip("/")
                if not domain.startswith("http"):
                    domain = f"https://{domain}"
                resp = await client.post(
                    f"{domain}/rest/api/3/issue",
                    headers={"Authorization": f"Basic {auth_str}", "Content-Type": "application/json"},
                    json={
                        "fields": {
                            "project": {"key": integration.board_id},
                            "summary": title,
                            "issuetype": {"name": "Task"},
                        }
                    },
                )
            else:
                if not integration.access_token:
                    raise HTTPException(status_code=400, detail="Jira is not connected")
                headers = {"Authorization": f"Bearer {integration.access_token}", "Content-Type": "application/json"}
                res_resp = await client.get("https://api.atlassian.com/oauth/token/accessible-resources", headers=headers)
                if res_resp.status_code >= 400 or not res_resp.json():
                    raise HTTPException(status_code=400, detail="No Jira site found for this account")
                cloud_id = res_resp.json()[0]["id"]
                project_key = integration.board_id
                if not project_key:
                    proj_resp = await client.get(
                        f"https://api.atlassian.com/ex/jira/{cloud_id}/rest/api/3/project",
                        headers=headers,
                    )
                    if proj_resp.status_code < 400 and proj_resp.json():
                        project_key = proj_resp.json()[0]["key"]
                if not project_key:
                    raise HTTPException(status_code=400, detail="No Jira project found. Please create a project in Jira.")
                resp = await client.post(
                    f"https://api.atlassian.com/ex/jira/{cloud_id}/rest/api/3/issue",
                    headers=headers,
                    json={
                        "fields": {
                            "project": {"key": project_key},
                            "summary": title,
                            "issuetype": {"name": "Task"},
                        }
                    },
                )
        elif provider == "monday":
            if not (integration.access_token and integration.board_id):
                raise HTTPException(status_code=400, detail="Monday.com requires API Token and Board ID")
            query = f'mutation {{ create_item (board_id: {integration.board_id}, item_name: "{title.replace(chr(34), "")}") {{ id }} }}'
            resp = await client.post(
                "https://api.monday.com/v2",
                headers={"Authorization": integration.access_token, "Content-Type": "application/json"},
                json={"query": query},
            )
        elif provider == "clickup":
            if not (integration.access_token and integration.board_id):
                raise HTTPException(status_code=400, detail="ClickUp requires API Token and List ID")
            resp = await client.post(
                f"https://api.clickup.com/api/v2/list/{integration.board_id}/task",
                headers={"Authorization": integration.access_token, "Content-Type": "application/json"},
                json={"name": title, "description": description},
            )
        else:
            raise HTTPException(status_code=400, detail="Unsupported provider")

        if resp.status_code >= 400:
            raise HTTPException(status_code=502, detail=f"{provider} API error ({resp.status_code}): {resp.text[:300]}")
        results.append(resp.json())

    return {"status": "synced", "provider": provider, "synced_count": len(results), "external": results}


FRONTEND_URL = os.getenv("FRONTEND_URL", "http://localhost:5173").rstrip("/")
BACKEND_URL = os.getenv("BACKEND_URL", "http://127.0.0.1:8000").rstrip("/")


@router.get("/{provider}/oauth/start")
def oauth_start(
    provider: ProviderType,
    current_user: User = Depends(get_current_user),
) -> dict[str, str]:
    callback_url = f"{BACKEND_URL}/integrations/{provider}/oauth/callback"
    state = str(current_user.id)

    if provider == "asana":
        client_id = os.getenv("ASANA_CLIENT_ID", "")
        if not client_id:
            raise HTTPException(status_code=400, detail="ASANA_CLIENT_ID is not configured on server")
        params = urlencode({
            "client_id": client_id,
            "redirect_uri": callback_url,
            "response_type": "code",
            "state": state,
        })
        return {"url": f"https://app.asana.com/-/oauth_authorize?{params}"}

    if provider == "jira":
        client_id = os.getenv("JIRA_CLIENT_ID", "")
        if not client_id:
            raise HTTPException(status_code=400, detail="JIRA_CLIENT_ID is not configured on server")
        params = urlencode({
            "audience": "api.atlassian.com",
            "client_id": client_id,
            "scope": "read:jira-work write:jira-work offline_access",
            "redirect_uri": callback_url,
            "state": state,
            "response_type": "code",
            "prompt": "consent",
        })
        return {"url": f"https://auth.atlassian.com/authorize?{params}"}

    if provider == "monday":
        client_id = os.getenv("MONDAY_CLIENT_ID", "")
        if not client_id:
            raise HTTPException(status_code=400, detail="MONDAY_CLIENT_ID is not configured on server")
        params = urlencode({
            "client_id": client_id,
            "redirect_uri": callback_url,
            "state": state,
        })
        return {"url": f"https://auth.monday.com/oauth2/authorize?{params}"}

    if provider == "clickup":
        client_id = os.getenv("CLICKUP_CLIENT_ID", "")
        if not client_id:
            raise HTTPException(status_code=400, detail="CLICKUP_CLIENT_ID is not configured on server")
        params = urlencode({
            "client_id": client_id,
            "redirect_uri": callback_url,
            "state": state,
        })
        return {"url": f"https://app.clickup.com/api?{params}"}

    if provider == "trello":
        api_key = os.getenv("TRELLO_API_KEY", "")
        if not api_key:
            raise HTTPException(status_code=400, detail="TRELLO_API_KEY is not configured on server")
        params = urlencode({
            "expiration": "never",
            "name": "TaskFlow",
            "scope": "read,write",
            "response_type": "token",
            "key": api_key,
            "return_url": f"{FRONTEND_URL}?trello_callback=1",
        })
        return {"url": f"https://trello.com/1/authorize?{params}"}

    raise HTTPException(status_code=400, detail="Unsupported provider")


@router.get("/{provider}/oauth/callback")
async def oauth_callback(
    provider: ProviderType,
    code: str = Query(...),
    state: str = Query(...),
    db: Session = Depends(get_db),
) -> RedirectResponse:
    user_id = int(state)
    callback_url = f"{BACKEND_URL}/integrations/{provider}/oauth/callback"
    access_token: Optional[str] = None

    async with httpx.AsyncClient(timeout=15.0) as client:
        if provider == "asana":
            resp = await client.post(
                "https://app.asana.com/-/oauth_token",
                data={
                    "grant_type": "authorization_code",
                    "client_id": os.getenv("ASANA_CLIENT_ID", ""),
                    "client_secret": os.getenv("ASANA_CLIENT_SECRET", ""),
                    "redirect_uri": callback_url,
                    "code": code,
                },
            )
            if resp.status_code < 400:
                access_token = resp.json().get("access_token")
        elif provider == "jira":
            resp = await client.post(
                "https://auth.atlassian.com/oauth/token",
                json={
                    "grant_type": "authorization_code",
                    "client_id": os.getenv("JIRA_CLIENT_ID", ""),
                    "client_secret": os.getenv("JIRA_CLIENT_SECRET", ""),
                    "code": code,
                    "redirect_uri": callback_url,
                },
            )
            if resp.status_code < 400:
                access_token = resp.json().get("access_token")
        elif provider == "monday":
            resp = await client.post(
                "https://auth.monday.com/oauth2/token",
                data={
                    "client_id": os.getenv("MONDAY_CLIENT_ID", ""),
                    "client_secret": os.getenv("MONDAY_CLIENT_SECRET", ""),
                    "redirect_uri": callback_url,
                    "code": code,
                },
            )
            if resp.status_code < 400:
                access_token = resp.json().get("access_token")
        elif provider == "clickup":
            resp = await client.post(
                "https://api.clickup.com/api/v2/oauth/token",
                data={
                    "client_id": os.getenv("CLICKUP_CLIENT_ID", ""),
                    "client_secret": os.getenv("CLICKUP_CLIENT_SECRET", ""),
                    "code": code,
                },
            )
            if resp.status_code < 400:
                access_token = resp.json().get("access_token")

    if not access_token:
        return RedirectResponse(url=f"{FRONTEND_URL}?integration_error={provider}")

    existing = (
        db.query(TaskIntegration)
        .filter(TaskIntegration.user_id == user_id, TaskIntegration.provider == provider)
        .first()
    )
    if existing:
        existing.access_token = access_token
        existing.is_active = True
    else:
        db.add(TaskIntegration(provider=provider, access_token=access_token, user_id=user_id, is_active=True))
    db.commit()

    return RedirectResponse(url=f"{FRONTEND_URL}?integration_connected={provider}")
