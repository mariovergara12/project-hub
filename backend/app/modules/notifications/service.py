from uuid import UUID

from sqlalchemy import func, select, tuple_, update
from sqlalchemy.orm import Session

from app.models import Membership, Notification, Project
from app.modules.collaboration.service import CollaborationError, transaction
from app.modules.notifications.schemas import NotificationPage, NotificationResponse
from app.modules.users.repository import get_or_create_user


def inbox(
    session: Session, user_id: UUID, *, limit: int, cursor: UUID | None, unread_only: bool
) -> NotificationPage:
    # The recipient restriction applies to both the page and cursor lookup.
    base = select(Notification).where(Notification.recipient_id == user_id)
    query = base
    if cursor:
        anchor = session.scalar(base.where(Notification.id == cursor))
        if anchor is None:
            raise CollaborationError(404, "Notification cursor not found")
        query = query.where(
            tuple_(Notification.created_at, Notification.id) < tuple_(anchor.created_at, anchor.id)
        )
    if unread_only:
        query = query.where(Notification.read_at.is_(None))
    rows = list(
        session.scalars(
            query.order_by(Notification.created_at.desc(), Notification.id.desc()).limit(limit + 1)
        )
    )
    # Fetch current team access once; old notifications never restore membership.
    project_ids = {row.project_id for row in rows[:limit]}
    accessible = (
        set(
            session.scalars(
                select(Project.id).where(
                    Project.id.in_(project_ids),
                    (Project.owner_id == user_id)
                    | Project.memberships.any(Membership.user_id == user_id),
                )
            )
        )
        if project_ids
        else set()
    )

    def response(row):
        if row.kind == "application_received":
            link = f"/projects/{row.project_id}/applications"
        elif row.kind.startswith("application_"):
            link = "/my-applications"
        else:
            link = (
                f"/projects/{row.project_id}/tasks"
                if row.project_id in accessible and row.task_id
                else None
            )
        return NotificationResponse(
            id=row.id,
            kind=row.kind,
            title=row.title,
            message=row.message,
            link=link,
            created_at=row.created_at,
            read_at=row.read_at,
        )

    return NotificationPage(
        items=[response(row) for row in rows[:limit]],
        next_cursor=rows[limit - 1].id if len(rows) > limit else None,
        unread_count=session.scalar(
            select(func.count())
            .select_from(Notification)
            .where(Notification.recipient_id == user_id, Notification.read_at.is_(None))
        )
        or 0,
    )


def mark_read(session: Session, user_id: UUID, notification_id: UUID | None = None):
    with transaction(session):
        get_or_create_user(session, user_id)
        query = select(Notification).where(Notification.recipient_id == user_id)
        if notification_id is not None:
            value = session.scalar(
                query.where(Notification.id == notification_id).with_for_update()
            )
            if value is None:
                raise CollaborationError(404, "Notification not found")
            if value.read_at is None:
                value.read_at = session.scalar(select(func.clock_timestamp()))
        else:
            session.execute(
                update(Notification)
                .where(Notification.recipient_id == user_id, Notification.read_at.is_(None))
                .values(read_at=func.clock_timestamp())
            )
    return {"read": True}
