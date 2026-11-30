from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Query
from pydantic import BaseModel

from app.core.security import CurrentUserId
from app.modules.collaboration.router import ERRORS, perform
from app.modules.notifications import service
from app.modules.notifications.schemas import NotificationPage
from app.modules.projects.router import DatabaseSession, DiscoveryUser, PageLimit

router = APIRouter(tags=["notifications"], responses=ERRORS)
NotificationCursor = Annotated[
    UUID | None,
    Query(description="Previous next_cursor. Newest first by creation time, then UUID."),
]


class ReadResponse(BaseModel):
    read: bool


@router.get("/me/notifications", response_model=NotificationPage)
def inbox(
    user_id: DiscoveryUser,
    session: DatabaseSession,
    limit: PageLimit = 20,
    cursor: NotificationCursor = None,
    unread_only: bool = False,
):
    return perform(
        service.inbox, session, user_id, limit=limit, cursor=cursor, unread_only=unread_only
    )


@router.post("/me/notifications/read", response_model=ReadResponse)
def read_all(user_id: CurrentUserId, session: DatabaseSession):
    return perform(service.mark_read, session, user_id)


@router.patch("/notifications/{notification_id}/read", response_model=ReadResponse)
def read_one(notification_id: UUID, user_id: CurrentUserId, session: DatabaseSession):
    return perform(service.mark_read, session, user_id, notification_id)
