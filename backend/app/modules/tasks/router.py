from uuid import UUID

from fastapi import APIRouter, Response

from app.core.security import CurrentUserId
from app.models.enums import MilestoneStatus
from app.modules.collaboration.router import ERRORS, perform
from app.modules.projects.router import DatabaseSession, DiscoveryUser, PageCursor, PageLimit
from app.modules.tasks import service
from app.modules.tasks.schemas import TaskCreate, TaskPage, TaskResponse, TaskUpdate

router = APIRouter(tags=["project tasks"], responses=ERRORS)


@router.get("/projects/{project_id}/tasks", response_model=TaskPage)
def listing(
    project_id: UUID,
    user_id: DiscoveryUser,
    session: DatabaseSession,
    limit: PageLimit = 20,
    cursor: PageCursor = None,
    status: MilestoneStatus | None = None,
    assigned_to_me: bool = False,
):
    return perform(
        service.listing,
        session,
        user_id,
        project_id,
        limit=limit,
        cursor=cursor,
        status=status,
        assigned_to_me=assigned_to_me,
    )


@router.post("/projects/{project_id}/tasks", response_model=TaskResponse, status_code=201)
def create(project_id: UUID, changes: TaskCreate, user_id: CurrentUserId, session: DatabaseSession):
    return perform(service.create, session, user_id, project_id, changes)


@router.patch("/tasks/{task_id}", response_model=TaskResponse)
def change(task_id: UUID, changes: TaskUpdate, user_id: CurrentUserId, session: DatabaseSession):
    return perform(service.change, session, user_id, task_id, changes)


@router.delete("/tasks/{task_id}", status_code=204)
def delete(task_id: UUID, user_id: CurrentUserId, session: DatabaseSession):
    perform(service.change, session, user_id, task_id)
    return Response(status_code=204)
