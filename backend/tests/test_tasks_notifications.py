from uuid import uuid4

import pytest
from sqlalchemy import event, func, select, text
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.models import Membership, Notification, ProjectTask
from app.modules.collaboration import service as collaboration
from app.modules.tasks import service as task_service
from app.modules.tasks.schemas import TaskCreate, TaskUpdate
from tests.test_applications_teams import apply, decision, parallel, project_path
from tests.test_applications_teams import race as race
from tests.test_auth import signing_key as signing_key
from tests.test_auth import verifier as verifier
from tests.test_profiles import profiles as profiles
from tests.test_projects import demo as demo

pytestmark = pytest.mark.integration


def test_all_task_and_notification_routes_require_auth(demo):
    client = demo.profiles.client
    routes = [
        ("get", project_path(demo) + "/tasks", None),
        ("post", project_path(demo) + "/tasks", {"title": "Test"}),
        ("patch", "/tasks/" + str(uuid4()), {"status": "completed"}),
        ("delete", "/tasks/" + str(uuid4()), None),
        ("get", "/me/notifications", None),
        ("post", "/me/notifications/read", {}),
        ("patch", "/notifications/" + str(uuid4()) + "/read", {}),
    ]
    for method, path, body in routes:
        kwargs = {"json": body} if body is not None else {}
        assert getattr(client, method)(path, **kwargs).status_code == 401


def test_failed_notification_rolls_back_assignment(demo):
    def fail(connection, cursor, statement, parameters, context, many):
        if "INSERT INTO notifications" in statement:
            raise IntegrityError("notification failed", {}, Exception("test failure"))

    event.listen(demo.profiles.connection, "before_cursor_execute", fail)
    try:
        with pytest.raises(IntegrityError):
            create(demo, assignee_id=str(demo.identities["maya"]))
    finally:
        event.remove(demo.profiles.connection, "before_cursor_execute", fail)
    assert tasks(demo).json()["items"] == []
    assert inbox(demo, "maya")["items"] == []


def test_assignment_and_member_departure_are_serialized(race):
    engine, project, (owner, member, _), apps = race
    with Session(engine) as session:
        collaboration.decide(session, owner, apps[0].id, "accepted")

    def assign():
        with Session(engine) as session:
            return task_service.create(
                session,
                owner,
                project.id,
                TaskCreate(title="Concurrent assignment", assignee_id=member),
            )

    def leave():
        with Session(engine) as session:
            return collaboration.remove_member(session, member, project.id, member)

    assigned, removed = parallel([assign, leave])
    assert removed.removed
    assert not isinstance(assigned, Exception) or assigned.status == 422
    with Session(engine) as session:
        assert (
            session.scalar(
                select(Membership).where(
                    Membership.project_id == project.id, Membership.user_id == member
                )
            )
            is None
        )
        assert all(
            row.assignee_id is None
            for row in session.scalars(
                select(ProjectTask).where(ProjectTask.project_id == project.id)
            )
        )


def test_owner_edit_and_assignee_status_do_not_deadlock(race):
    engine, project, (owner, member, _), apps = race
    with Session(engine) as session:
        collaboration.decide(session, owner, apps[0].id, "accepted")
        task = task_service.create(
            session, owner, project.id, TaskCreate(title="Concurrent status", assignee_id=member)
        )

    def update(actor, changes):
        with Session(engine) as session:
            return task_service.change(session, actor, task.id, TaskUpdate(**changes))

    edited, progress = parallel(
        [
            lambda: update(owner, {"assignee_id": None}),
            lambda: update(member, {"status": "completed"}),
        ]
    )
    assert not isinstance(edited, Exception)
    assert not isinstance(progress, Exception) or progress.status == 403
    with Session(engine) as session:
        assert session.get(ProjectTask, task.id).assignee_id is None


def join(demo, slug="leo"):
    value = apply(demo, slug).json()
    assert decision(demo, value).status_code == 200
    return value


def tasks(demo, slug="maya", **params):
    return demo.profiles.client.get(
        project_path(demo) + "/tasks", headers=demo.headers(slug), params=params
    )


def create(demo, slug="maya", **body):
    return demo.profiles.client.post(
        project_path(demo) + "/tasks",
        headers=demo.headers(slug),
        json={"title": "Build the signup screen", **body},
    )


def inbox(demo, slug="leo", **params):
    result = demo.profiles.client.get(
        "/me/notifications", headers=demo.headers(slug), params=params
    )
    assert result.status_code == 200, result.text
    return result.json()


def test_application_notifications_and_polite_private_decision_note(demo):
    client = demo.profiles.client
    value = apply(demo).json()
    assert inbox(demo, "maya")["unread_count"] == 1
    assert inbox(demo, "noah")["items"] == []
    result = client.patch(
        "/applications/" + value["id"] + "/decision",
        headers=demo.headers(),
        json={"status": "rejected", "note": "  We have filled the remaining design role.  "},
    )
    assert result.status_code == 200
    assert result.json()["decision_note"] == "We have filled the remaining design role."
    assert inbox(demo)["items"][0]["kind"] == "application_rejected"
    assert inbox(demo)["items"][0]["link"] == "/my-applications"
    assert "filled" not in inbox(demo)["items"][0]["message"]
    assert decision(demo, value, "rejected").json() == result.json()
    assert inbox(demo)["unread_count"] == 1
    assert (
        client.get("/me/applications", headers=demo.headers("leo")).json()["items"][0]
        == result.json()
    )
    assert (
        client.get(project_path(demo) + "/applications", headers=demo.headers("noah")).status_code
        == 403
    )
    assert apply(demo).status_code == 409


def test_owner_assignment_assignee_status_and_atomic_notifications(demo):
    join(demo)
    result = create(demo, assignee_id=str(demo.identities["leo"]), due_date="2028-02-29")
    assert result.status_code == 201, result.text
    task = result.json()
    assert task["assignee"]["id"] == str(demo.identities["leo"])
    notices = inbox(demo)
    assert notices["unread_count"] == 2
    assert notices["items"][0]["kind"] == "task_assigned"
    assert notices["items"][0]["link"] == project_path(demo) + "/tasks"
    assert tasks(demo, "leo").json()["items"] == [task]
    path = "/tasks/" + task["id"]
    result = demo.profiles.client.patch(
        path, headers=demo.headers("leo"), json={"status": "completed"}
    )
    assert result.status_code == 200, result.text
    assert tasks(demo).json()["progress"]["completed"] == 1
    assert inbox(demo, "maya")["items"][0]["kind"] == "task_status"
    count = inbox(demo, "maya")["unread_count"]
    assert (
        demo.profiles.client.patch(
            path, headers=demo.headers("leo"), json={"status": "completed"}
        ).status_code
        == 200
    )
    assert inbox(demo, "maya")["unread_count"] == count
    assert (
        demo.profiles.client.patch(
            path,
            headers=demo.headers(),
            json={"description": None, "due_date": None, "assignee_id": None},
        ).status_code
        == 200
    )
    assert tasks(demo).json()["items"][0]["assignee"] is None
    assert (
        demo.profiles.client.patch(
            path, headers=demo.headers("leo"), json={"status": "todo"}
        ).status_code
        == 403
    )


@pytest.mark.parametrize(
    "changes",
    [
        {"title": "Changed"},
        {"assignee_id": None},
        {"description": "Changed"},
        {"status": "completed", "due_date": None},
    ],
)
def test_assignees_cannot_edit_assignment_or_task_details(demo, changes):
    join(demo)
    task = create(demo, assignee_id=str(demo.identities["leo"])).json()
    result = demo.profiles.client.patch(
        "/tasks/" + task["id"], headers=demo.headers("leo"), json=changes
    )
    assert result.status_code == 403
    assert tasks(demo).json()["items"] == [task]
    assert create(demo, "leo").status_code == 403
    assert (
        demo.profiles.client.delete("/tasks/" + task["id"], headers=demo.headers("leo")).status_code
        == 403
    )


@pytest.mark.parametrize("slug", ["noah", "reid", "okafor"])
def test_unrelated_accounts_have_no_task_or_notification_access(demo, slug):
    join(demo)
    task = create(demo, assignee_id=str(demo.identities["leo"])).json()
    client, headers = demo.profiles.client, demo.headers(slug)
    assert tasks(demo, slug).status_code == 404
    assert create(demo, slug).status_code == 404
    assert (
        client.patch(
            "/tasks/" + task["id"], headers=headers, json={"status": "completed"}
        ).status_code
        == 404
    )
    assert client.delete("/tasks/" + task["id"], headers=headers).status_code == 404
    assert inbox(demo, slug)["items"] == []
    notice = inbox(demo)["items"][0]
    assert (
        client.patch(
            "/notifications/" + notice["id"] + "/read", headers=headers, json={}
        ).status_code
        == 404
    )
    assert (
        client.get(
            "/me/notifications", headers=headers, params={"cursor": notice["id"]}
        ).status_code
        == 404
    )


def test_invalid_assignment_is_atomic_and_never_notifies_an_outsider(demo):
    assert create(demo, assignee_id=str(demo.identities["noah"])).status_code == 422
    assert create(demo, assignee_id=str(uuid4())).status_code == 422
    assert tasks(demo).json()["items"] == []
    assert inbox(demo, "noah")["items"] == []
    assert demo.profiles.connection.scalar(select(func.count()).select_from(Notification)) == 0


@pytest.mark.parametrize("remover", ["maya", "leo"])
def test_removal_unassigns_tasks_revokes_access_and_old_notification_links(demo, remover):
    join(demo)
    task = create(demo, assignee_id=str(demo.identities["leo"])).json()
    assert (
        demo.profiles.client.delete(
            project_path(demo) + "/members/" + str(demo.identities["leo"]),
            headers=demo.headers(remover),
        ).status_code
        == 200
    )
    assert tasks(demo).json()["items"][0]["assignee"] is None
    assert tasks(demo, "leo").status_code == 404
    assert (
        demo.profiles.client.patch(
            "/tasks/" + task["id"], headers=demo.headers("leo"), json={"status": "completed"}
        ).status_code
        == 404
    )
    assert next(n for n in inbox(demo)["items"] if n["kind"] == "task_assigned")["link"] is None
    assert create(demo, assignee_id=str(demo.identities["leo"])).status_code == 422


@pytest.mark.parametrize("status", ["completed", "archived"])
def test_closed_project_tasks_are_read_only(demo, status):
    task = create(demo).json()
    demo.profiles.connection.execute(
        text("UPDATE projects SET status=:status WHERE id=:id"),
        {"status": status, "id": task["project_id"]},
    )
    assert tasks(demo).status_code == 200
    assert create(demo).status_code == 409
    assert (
        demo.profiles.client.patch(
            "/tasks/" + task["id"], headers=demo.headers(), json={"title": "No"}
        ).status_code
        == 409
    )
    assert (
        demo.profiles.client.delete("/tasks/" + task["id"], headers=demo.headers()).status_code
        == 409
    )


def test_task_filters_paging_progress_and_notification_reads(demo):
    join(demo)
    assigned = create(demo, assignee_id=str(demo.identities["leo"])).json()
    create(demo, status="completed")
    assert tasks(demo, "leo", assigned_to_me=True).json()["items"] == [assigned]
    page = tasks(demo, limit=1).json()
    assert page["next_cursor"]
    tail = tasks(demo, limit=1, cursor=page["next_cursor"]).json()
    assert tail["next_cursor"] is None and tail["items"][0]["id"] != page["items"][0]["id"]
    assert tasks(demo, status="completed").json()["progress"] == {
        "total": 2,
        "todo": 1,
        "in_progress": 0,
        "completed": 1,
    }
    first = inbox(demo, limit=1)
    second = inbox(demo, limit=1, cursor=first["next_cursor"])
    assert first["items"][0]["id"] != second["items"][0]["id"] and second["next_cursor"] is None
    path = "/notifications/" + first["items"][0]["id"] + "/read"
    assert demo.profiles.client.patch(path, headers=demo.headers("leo"), json={}).status_code == 200
    assert demo.profiles.client.patch(path, headers=demo.headers("leo"), json={}).status_code == 200
    assert inbox(demo, unread_only=True)["unread_count"] == 1
    assert (
        demo.profiles.client.post(
            "/me/notifications/read", headers=demo.headers("leo"), json={}
        ).status_code
        == 200
    )
    assert inbox(demo, unread_only=True)["items"] == []
    assert inbox(demo, "maya")["unread_count"] == 1
    assert (
        demo.profiles.client.delete("/tasks/" + assigned["id"], headers=demo.headers()).status_code
        == 204
    )
    assert tasks(demo).json()["progress"]["total"] == 1
    assert next(n for n in inbox(demo)["items"] if n["kind"] == "task_assigned")["link"] is None


@pytest.mark.parametrize(
    "body",
    [
        {"title": "  "},
        {"title": "x" * 201},
        {"due_date": "2026-02-29"},
        {"assignee_id": "bad"},
        {"status": "done"},
        {"owner_id": str(uuid4())},
    ],
)
def test_task_request_validation(demo, body):
    assert create(demo, **body).status_code == 422
    assert tasks(demo).json()["items"] == []


def test_new_tables_revoke_default_client_grants(demo):
    for table in ["project_tasks", "notifications"]:
        assert demo.profiles.connection.scalar(
            text("SELECT relrowsecurity FROM pg_class WHERE oid=cast(:table AS regclass)"),
            {"table": "public." + table},
        )
        assert not demo.profiles.connection.scalar(
            text(
                "SELECT count(*) FROM pg_class c, "
                "LATERAL aclexplode(coalesce(c.relacl, acldefault('r', c.relowner))) a "
                "WHERE c.oid=cast(:table AS regclass) AND a.grantee=0"
            ),
            {"table": "public." + table},
        )
