import json
import logging
from typing import Optional

from fastapi import APIRouter, Depends, Request
from fastapi.responses import StreamingResponse
from pydantic import BaseModel
from sqlalchemy.ext.asyncio import AsyncSession

from app.database import get_db
from app.models.user import User
from app.services.auth_service import get_employer_user
from app.services.employer_chat_service import employer_chat_stream
from app.utils.rate_limit import limiter

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/employer/chat", tags=["employer-chat"])


class EmployerChatRequest(BaseModel):
    message: str
    history: list[dict] = []
    candidate_id: Optional[str] = None


@router.post("/stream")
@limiter.limit("20/minute")
async def employer_chat_stream_endpoint(
    request: Request,
    req: EmployerChatRequest,
    user: User = Depends(get_employer_user),
    db: AsyncSession = Depends(get_db),
):
    async def event_generator():
        async for token in employer_chat_stream(
            message=req.message,
            history=req.history,
            employer=user,
            db=db,
            candidate_id=req.candidate_id,
        ):
            yield f"data: {json.dumps(token)}\n\n"
        yield "data: [DONE]\n\n"

    return StreamingResponse(
        event_generator(),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache",
            "X-Accel-Buffering": "no",
        },
    )
