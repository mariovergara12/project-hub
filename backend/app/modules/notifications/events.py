from uuid import UUID

from sqlalchemy.orm import Session

from app.models import Notification


def notify(
    session: Session,
    recipient_id: UUID,
    project_id: UUID,
    *,
    kind: str,
    title: str,
    message: str,
    task_id: UUID | None = None,
) -> None:
    # Call within the business transaction: a failed change cannot leave a notice.
    session.add(
        Notification(
            recipient_id=recipient_id,
            project_id=project_id,
            task_id=task_id,
            kind=kind,
            title=title,
            message=message,
        )
    )
