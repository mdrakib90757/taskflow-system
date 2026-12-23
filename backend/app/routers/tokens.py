import secrets
from typing import List
from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel
from sqlalchemy.orm import Session

from app.database import get_db
from app.models import ApiToken, User
from app.security import get_current_user, hash_token

router = APIRouter(prefix="/tokens", tags=["API Tokens"])


class TokenCreateRequest(BaseModel):
    name: str = "MCP Personal Token"


class TokenResponse(BaseModel):
    id: int
    name: str
    token_prefix: str
    created_at: str


class TokenCreateResponse(TokenResponse):
    token: str


@router.get("", response_model=List[TokenResponse])
def list_tokens(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    tokens = (
        db.query(ApiToken)
        .filter(ApiToken.user_id == current_user.id, ApiToken.revoked.is_(False))
        .order_by(ApiToken.created_at.desc())
        .all()
    )
    return [
        TokenResponse(
            id=t.id,
            name=t.name,
            token_prefix=t.token_prefix,
            created_at=t.created_at.isoformat(),
        )
        for t in tokens
    ]


@router.post("", response_model=TokenCreateResponse, status_code=status.HTTP_201_CREATED)
def create_token(
    body: TokenCreateRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    raw_token = f"tf_{secrets.token_urlsafe(32)}"
    api_token = ApiToken(
        name=body.name.strip() or "MCP Personal Token",
        token_hash=hash_token(raw_token),
        token_prefix=raw_token[:10] + "...",
        user_id=current_user.id,
    )
    db.add(api_token)
    db.commit()
    db.refresh(api_token)
    return TokenCreateResponse(
        id=api_token.id,
        name=api_token.name,
        token_prefix=api_token.token_prefix,
        created_at=api_token.created_at.isoformat(),
        token=raw_token,
    )


@router.delete("/{token_id}", status_code=status.HTTP_204_NO_CONTENT)
def revoke_token(
    token_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    api_token = (
        db.query(ApiToken)
        .filter(ApiToken.id == token_id, ApiToken.user_id == current_user.id, ApiToken.revoked.is_(False))
        .first()
    )
    if api_token is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Token not found")
    api_token.revoked = True
    db.commit()
