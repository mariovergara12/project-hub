from uuid import UUID

from app.modules.milestones.schemas import (
    MilestoneCreate,
    MilestonePage,
    MilestoneResponse,
    MilestoneUpdate,
)
from app.modules.projects.schemas import ProjectOwner


class TaskCreate(MilestoneCreate):
    assignee_id: UUID | None = None


class TaskUpdate(MilestoneUpdate):
    assignee_id: UUID | None = None


class TaskResponse(MilestoneResponse):
    assignee: ProjectOwner | None


class TaskPage(MilestonePage):
    items: list[TaskResponse]
