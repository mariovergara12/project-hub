"""Import all models here so Alembic and SQLAlchemy see the complete schema."""

from app.models.administration import FacultyRoleChange
from app.models.base import Base
from app.models.catalog import (
    Interest,
    ProjectInterest,
    ProjectSkill,
    Skill,
    UserInterest,
    UserSkill,
)
from app.models.collaboration import Application, Membership, Milestone
from app.models.projects import Project
from app.models.tasks import Notification, ProjectTask
from app.models.users import Profile, User

__all__ = [
    "Application",
    "Base",
    "FacultyRoleChange",
    "Interest",
    "Membership",
    "Milestone",
    "Notification",
    "Profile",
    "Project",
    "ProjectInterest",
    "ProjectSkill",
    "ProjectTask",
    "Skill",
    "User",
    "UserInterest",
    "UserSkill",
]
