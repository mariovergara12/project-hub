from uuid import UUID

from sqlalchemy import func, select
from sqlalchemy.orm import Session, joinedload

from app.models import Project, ProjectTask, User
from app.models.enums import MilestoneStatus
from app.modules.collaboration.repository import lock_users, membership
from app.modules.collaboration.schemas import ProjectSummary
from app.modules.collaboration.service import CollaborationError, public_user, transaction
from app.modules.milestones.schemas import MilestoneProgress, MilestoneResponse
from app.modules.milestones.service import require_team
from app.modules.notifications.events import notify
from app.modules.tasks.schemas import TaskCreate, TaskPage, TaskResponse, TaskUpdate
from app.modules.users.repository import get_or_create_user


def response(value: ProjectTask) -> TaskResponse:
    return TaskResponse(
        **MilestoneResponse.model_validate(value).model_dump(),
        assignee=public_user(value.assignee) if value.assignee else None,
    )


def listing(
    session: Session,
    user_id: UUID,
    project_id: UUID,
    *,
    limit: int,
    cursor: UUID | None,
    status: MilestoneStatus | None,
    assigned_to_me: bool,
) -> TaskPage:
    with transaction(session):
        project = require_team(session, user_id, project_id, write=False, resource="tasks")
        query = (
            select(ProjectTask)
            .where(ProjectTask.project_id == project_id)
            .options(joinedload(ProjectTask.assignee).joinedload(User.profile))
        )
        if cursor:
            query = query.where(ProjectTask.id > cursor)
        if status:
            query = query.where(ProjectTask.status == status)
        if assigned_to_me:
            query = query.where(ProjectTask.assignee_id == user_id)
        rows = list(session.scalars(query.order_by(ProjectTask.id).limit(limit + 1)))
        counts = dict(
            session.execute(
                select(ProjectTask.status, func.count())
                .where(ProjectTask.project_id == project_id)
                .group_by(ProjectTask.status)
            ).all()
        )
        return TaskPage(
            project=ProjectSummary.model_validate(project),
            items=[response(row) for row in rows[:limit]],
            next_cursor=rows[limit - 1].id if len(rows) > limit else None,
            progress=MilestoneProgress(
                total=sum(counts.values()),
                todo=counts.get(MilestoneStatus.TODO, 0),
                in_progress=counts.get(MilestoneStatus.IN_PROGRESS, 0),
                completed=counts.get(MilestoneStatus.COMPLETED, 0),
            ),
        )


def lock_team(session, user_id, project_id, changes):
    owner_id = session.scalar(select(Project.owner_id).where(Project.id == project_id))
    ids = {user_id, owner_id} - {None}
    if changes and changes.assignee_id:
        ids.add(changes.assignee_id)
    # All user FK recipients precede the project lock, matching application decisions.
    lock_users(session, ids)
    get_or_create_user(session, user_id)
    return require_team(session, user_id, project_id, write=True, resource="tasks")


def assignee(session, project, user_id):
    if user_id is None:
        return None
    if user_id != project.owner_id and membership(session, project.id, user_id) is None:
        raise CollaborationError(422, "Assign tasks only to current project team members")
    return session.scalar(select(User).where(User.id == user_id).options(joinedload(User.profile)))


def assignment_notice(session, project, value):
    if value.assignee_id:
        notify(
            session,
            value.assignee_id,
            project.id,
            kind="task_assigned",
            task_id=value.id,
            title="You have a new task",
            message=f"“{value.title}” was assigned to you in {project.title}.",
        )


def create(session: Session, user_id: UUID, project_id: UUID, changes: TaskCreate) -> TaskResponse:
    with transaction(session):
        project = lock_team(session, user_id, project_id, changes)
        if project.owner_id != user_id:
            raise CollaborationError(403, "Only the project owner can create and assign tasks")
        value = ProjectTask(
            project_id=project_id,
            **changes.model_dump(exclude={"assignee_id"}),
            assignee=assignee(session, project, changes.assignee_id),
        )
        session.add(value)
        session.flush()
        assignment_notice(session, project, value)
        return response(value)


def change(
    session: Session, user_id: UUID, task_id: UUID, changes: TaskUpdate | None = None
) -> TaskResponse | None:
    with transaction(session):
        project_id = session.scalar(select(ProjectTask.project_id).where(ProjectTask.id == task_id))
        if project_id is None:
            raise CollaborationError(404, "Task not found")
        project = lock_team(session, user_id, project_id, changes)
        value = session.scalar(
            select(ProjectTask).where(ProjectTask.id == task_id).with_for_update()
        )
        if value is None:
            raise CollaborationError(404, "Task not found")
        if project.owner_id != user_id and not (
            changes is not None
            and value.assignee_id == user_id
            and changes.model_fields_set == {"status"}
        ):
            raise CollaborationError(
                403, "Only the owner can edit tasks; assignees can update their task status"
            )
        if changes is None:
            session.delete(value)
            return None
        previous_assignee, previous_status = value.assignee_id, value.status
        for field, content in changes.model_dump(
            exclude_unset=True, exclude={"assignee_id"}
        ).items():
            setattr(value, field, content)
        if "assignee_id" in changes.model_fields_set:
            value.assignee = assignee(session, project, changes.assignee_id)
        session.flush()
        if value.assignee_id != previous_assignee:
            assignment_notice(session, project, value)
        if value.status != previous_status and user_id != project.owner_id:
            notify(
                session,
                project.owner_id,
                project.id,
                kind="task_status",
                task_id=value.id,
                title="Task progress updated",
                message=f"“{value.title}” is now {value.status.value.replace('_', ' ')}.",
            )
        return response(value)
