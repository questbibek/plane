# Copyright (c) 2023-present Plane Software, Inc. and contributors
# SPDX-License-Identifier: AGPL-3.0-only
# See the LICENSE file for details.

"""Contract tests for project work item types (Task / Bug / Improvement / New Feature)."""

from unittest import mock
from uuid import uuid4

import pytest
from rest_framework import status
from rest_framework.test import APIClient

from plane.db.models import (
    Issue,
    IssueType,
    Project,
    ProjectIssueType,
    ProjectMember,
    State,
    Workspace,
    WorkspaceMember,
)
from plane.tests.factories import UserFactory
from plane.utils.work_item_types import (
    get_project_default_type_id,
    project_work_item_types,
    seed_default_work_item_types,
)

DEFAULT_NAMES = ["Task", "Bug", "Improvement", "New Feature"]


@pytest.fixture
def project(db, workspace, create_user):
    project = Project.objects.create(name="Types", identifier="TYP", workspace=workspace, created_by=create_user)
    ProjectMember.objects.create(project=project, member=create_user, role=20, is_active=True)
    State.objects.create(name="Todo", project=project, workspace=workspace, group="backlog", default=True)
    return project


@pytest.fixture
def member_client(db, workspace, project):
    member = UserFactory()
    WorkspaceMember.objects.create(workspace=workspace, member=member, role=15)
    ProjectMember.objects.create(project=project, member=member, role=15, is_active=True)
    client = APIClient()
    client.force_authenticate(user=member)
    return client


def types_url(slug, project_id, pk=None):
    base = f"/api/workspaces/{slug}/projects/{project_id}/work-item-types/"
    return f"{base}{pk}/" if pk else base


@pytest.mark.unit
@pytest.mark.django_db
def test_seed_default_work_item_types_is_idempotent(project):
    seed_default_work_item_types(project)
    seed_default_work_item_types(project)

    types = list(project_work_item_types(project.id).order_by("level"))
    assert [t.name for t in types] == DEFAULT_NAMES
    assert ProjectIssueType.objects.filter(project=project).count() == 4
    assert [t.name for t in types if t.is_default] == ["Task"]
    assert types[1].logo_props["icon"]["name"] == "bug"
    project.refresh_from_db()
    assert project.is_issue_type_enabled is True
    assert get_project_default_type_id(project.id) == types[0].id


@pytest.mark.contract
class TestWorkItemTypeEndpoints:
    @pytest.mark.django_db
    def test_list_seeds_defaults(self, session_client, workspace, project):
        response = session_client.get(types_url(workspace.slug, project.id))

        assert response.status_code == status.HTTP_200_OK, response.data
        assert [t["name"] for t in response.data] == DEFAULT_NAMES
        task = response.data[0]
        assert task["is_default"] is True
        assert task["is_active"] is True
        assert task["project_id"] == str(project.id)
        assert task["logo_props"]["in_use"] == "icon"

    @pytest.mark.django_db
    def test_member_can_list_but_not_manage(self, member_client, workspace, project):
        seed_default_work_item_types(project)
        bug = project_work_item_types(project.id).get(name="Bug")

        assert member_client.get(types_url(workspace.slug, project.id)).status_code == status.HTTP_200_OK
        assert (
            member_client.post(types_url(workspace.slug, project.id), {"name": "Epic"}, format="json").status_code
            == status.HTTP_403_FORBIDDEN
        )
        assert (
            member_client.patch(
                types_url(workspace.slug, project.id, bug.id), {"name": "Defect"}, format="json"
            ).status_code
            == status.HTTP_403_FORBIDDEN
        )
        assert (
            member_client.delete(types_url(workspace.slug, project.id, bug.id)).status_code
            == status.HTTP_403_FORBIDDEN
        )

    @pytest.mark.django_db
    def test_admin_create_rename_recolour(self, session_client, workspace, project):
        response = session_client.post(
            types_url(workspace.slug, project.id),
            {"name": "Spike", "logo_props": {"in_use": "icon", "icon": {"name": "spike", "color": "#000000"}}},
            format="json",
        )
        assert response.status_code == status.HTTP_201_CREATED, response.data
        spike_id = response.data["id"]
        assert response.data["is_default"] is False
        assert response.data["level"] == 4  # after the 4 seeded defaults
        assert ProjectIssueType.objects.filter(project=project, issue_type_id=spike_id).exists()

        response = session_client.patch(
            types_url(workspace.slug, project.id, spike_id),
            {"name": "Research", "logo_props": {"in_use": "icon", "icon": {"name": "spike", "color": "#FF0000"}}},
            format="json",
        )
        assert response.status_code == status.HTTP_200_OK, response.data
        assert response.data["name"] == "Research"
        assert response.data["logo_props"]["icon"]["color"] == "#FF0000"

    @pytest.mark.django_db
    def test_duplicate_name_rejected(self, session_client, workspace, project):
        seed_default_work_item_types(project)
        response = session_client.post(types_url(workspace.slug, project.id), {"name": "bug"}, format="json")
        assert response.status_code == status.HTTP_400_BAD_REQUEST

    @pytest.mark.django_db
    def test_set_default_and_archive(self, session_client, workspace, project):
        seed_default_work_item_types(project)
        task = project_work_item_types(project.id).get(name="Task")
        bug = project_work_item_types(project.id).get(name="Bug")

        # the default type cannot be archived
        response = session_client.delete(types_url(workspace.slug, project.id, task.id))
        assert response.status_code == status.HTTP_400_BAD_REQUEST

        # make Bug the default
        response = session_client.patch(
            types_url(workspace.slug, project.id, bug.id), {"is_default": True}, format="json"
        )
        assert response.status_code == status.HTTP_200_OK, response.data
        assert response.data["is_default"] is True
        task.refresh_from_db()
        assert task.is_default is False
        assert ProjectIssueType.objects.get(project=project, issue_type=bug).is_default is True
        assert ProjectIssueType.objects.get(project=project, issue_type=task).is_default is False

        # now Task can be archived, and is still listed (inactive)
        response = session_client.delete(types_url(workspace.slug, project.id, task.id))
        assert response.status_code == status.HTTP_204_NO_CONTENT
        task.refresh_from_db()
        assert task.is_active is False
        listed = {t["name"]: t for t in session_client.get(types_url(workspace.slug, project.id)).data}
        assert listed["Task"]["is_active"] is False

        # archived types cannot become the default
        response = session_client.patch(
            types_url(workspace.slug, project.id, task.id), {"is_default": True}, format="json"
        )
        assert response.status_code == status.HTTP_400_BAD_REQUEST

        # unarchive
        response = session_client.patch(
            types_url(workspace.slug, project.id, task.id), {"is_active": True}, format="json"
        )
        assert response.status_code == status.HTTP_200_OK, response.data
        assert response.data["is_active"] is True


@pytest.mark.contract
class TestWorkItemTypeOnIssues:
    def issues_url(self, slug, project_id):
        return f"/api/workspaces/{slug}/projects/{project_id}/issues/"

    @pytest.mark.django_db
    def test_create_defaults_to_project_default_type(self, session_client, workspace, project):
        seed_default_work_item_types(project)
        with (
            mock.patch("plane.app.views.issue.base.issue_activity"),
            mock.patch("plane.app.views.issue.base.model_activity"),
            mock.patch("plane.app.views.issue.base.issue_description_version_task"),
        ):
            response = session_client.post(self.issues_url(workspace.slug, project.id), {"name": "x"}, format="json")

        assert response.status_code == status.HTTP_201_CREATED, response.data
        task_id = get_project_default_type_id(project.id)
        assert str(response.data["type_id"]) == str(task_id)
        assert Issue.all_objects.get(pk=response.data["id"]).type_id == task_id

    @pytest.mark.django_db
    def test_create_with_explicit_type(self, session_client, workspace, project):
        seed_default_work_item_types(project)
        bug = project_work_item_types(project.id).get(name="Bug")
        with (
            mock.patch("plane.app.views.issue.base.issue_activity"),
            mock.patch("plane.app.views.issue.base.model_activity"),
            mock.patch("plane.app.views.issue.base.issue_description_version_task"),
        ):
            response = session_client.post(
                self.issues_url(workspace.slug, project.id), {"name": "x", "type_id": str(bug.id)}, format="json"
            )
        assert response.status_code == status.HTTP_201_CREATED, response.data
        assert str(response.data["type_id"]) == str(bug.id)

    @pytest.mark.django_db
    def test_type_from_another_project_rejected(self, session_client, workspace, project, create_user):
        other_ws = Workspace.objects.create(name="Other", owner=create_user, slug=f"other-{uuid4().hex[:8]}")
        other = Project.objects.create(name="Other", identifier="OTH", workspace=other_ws, created_by=create_user)
        seed_default_work_item_types(project)
        seed_default_work_item_types(other)
        foreign_bug = project_work_item_types(other.id).get(name="Bug")

        with (
            mock.patch("plane.app.views.issue.base.issue_activity"),
            mock.patch("plane.app.views.issue.base.model_activity"),
            mock.patch("plane.app.views.issue.base.issue_description_version_task"),
        ):
            response = session_client.post(
                self.issues_url(workspace.slug, project.id),
                {"name": "x", "type_id": str(foreign_bug.id)},
                format="json",
            )
        assert response.status_code == status.HTTP_400_BAD_REQUEST

    @pytest.mark.django_db
    def test_filter_and_group_by_type(self, session_client, workspace, project, create_user):
        seed_default_work_item_types(project)
        bug = project_work_item_types(project.id).get(name="Bug")
        task = project_work_item_types(project.id).get(name="Task")
        bug_issue = Issue(name="bug", workspace=workspace, project=project, type=bug)
        bug_issue.save(created_by_id=create_user.id)
        task_issue = Issue(name="task", workspace=workspace, project=project)
        task_issue.save(created_by_id=create_user.id)
        assert task_issue.type_id == task.id  # model-level default

        with mock.patch("plane.app.views.issue.base.recent_visited_task"):
            response = session_client.get(
                self.issues_url(workspace.slug, project.id), {"issue_type": str(bug.id)}
            )
            assert response.status_code == status.HTTP_200_OK, response.data
            ids = [row["id"] for row in response.data["results"]]
            assert str(bug_issue.id) in [str(i) for i in ids]
            assert str(task_issue.id) not in [str(i) for i in ids]

            response = session_client.get(self.issues_url(workspace.slug, project.id), {"group_by": "type_id"})
            assert response.status_code == status.HTTP_200_OK, response.data
            groups = response.data["results"]
            assert str(bug.id) in groups and str(task.id) in groups
            assert groups[str(bug.id)]["total_results"] == 1


@pytest.mark.contract
@pytest.mark.django_db
def test_project_create_seeds_default_types(session_client, workspace):
    with mock.patch("plane.app.views.project.base.model_activity"):
        response = session_client.post(
            f"/api/workspaces/{workspace.slug}/projects/",
            {"name": "Seeded", "identifier": "SEED"},
            format="json",
        )
    assert response.status_code == status.HTTP_201_CREATED, response.data
    names = list(project_work_item_types(response.data["id"]).order_by("level").values_list("name", flat=True))
    assert names == DEFAULT_NAMES
    assert IssueType.objects.filter(workspace=workspace, is_default=True).count() == 1
