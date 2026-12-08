# Copyright (c) 2023-present Plane Software, Inc. and contributors
# SPDX-License-Identifier: AGPL-3.0-only
# See the LICENSE file for details.

"""Sharing private pages and folders with specific project members."""

import uuid

import pytest
from rest_framework import status
from rest_framework.test import APIClient

from plane.db.models import (
    Notification,
    Page,
    PageFolder,
    PageShare,
    PageShareLog,
    Project,
    ProjectMember,
    ProjectPage,
    User,
    WorkspaceMember,
)

ADMIN, MEMBER, GUEST = 20, 15, 5


def _user():
    return User.objects.create(email=f"s-{uuid.uuid4().hex[:8]}@plane.so", username=uuid.uuid4().hex[:8])


def _client(user):
    client = APIClient()
    client.force_authenticate(user=user)
    return client


def _join(workspace, project, user, role):
    WorkspaceMember.objects.get_or_create(workspace=workspace, member=user, defaults={"role": role})
    ProjectMember.objects.create(workspace=workspace, project=project, member=user, role=role)


def _page(workspace, project, owner, access=Page.PRIVATE_ACCESS, folder=None):
    page = Page.objects.create(workspace=workspace, owned_by=owner, access=access, name="Secret", folder=folder)
    ProjectPage.objects.create(workspace=workspace, project=project, page=page)
    return page


@pytest.fixture
def setup(workspace, create_user):
    """Project with the session user as owner/member, plus another member and an admin."""
    project = Project.objects.create(name="Share", identifier=f"SH{uuid.uuid4().hex[:4]}", workspace=workspace)
    ProjectMember.objects.create(workspace=workspace, project=project, member=create_user, role=MEMBER)
    other = _user()
    _join(workspace, project, other, MEMBER)
    admin = _user()
    _join(workspace, project, admin, ADMIN)
    return {"project": project, "owner": create_user, "other": other, "admin": admin}


def _base(workspace, project):
    return f"/api/workspaces/{workspace.slug}/projects/{project.id}"


def _list_ids(client, workspace, project):
    response = client.get(f"{_base(workspace, project)}/pages/")
    assert response.status_code == status.HTTP_200_OK
    return {item["id"]: item for item in response.json()}


def _live(client, workspace, page, action="view"):
    return client.get(f"/api/workspaces/{workspace.slug}/pages/{page.id}/live-access/?action={action}")


def _share_page(owner_client, workspace, project, page, member, role):
    return owner_client.post(
        f"{_base(workspace, project)}/pages/{page.id}/shares/", {"member": str(member.id), "role": role}, format="json"
    )


@pytest.mark.contract
@pytest.mark.django_db
class TestPageShareVisibility:
    def test_non_shared_member_cannot_list_or_retrieve(self, session_client, workspace, setup):
        project, other = setup["project"], setup["other"]
        page = _page(workspace, project, setup["owner"])
        client = _client(other)

        assert str(page.id) not in _list_ids(client, workspace, project)
        assert client.get(f"{_base(workspace, project)}/pages/{page.id}/").status_code in (403, 404)
        assert client.get(f"{_base(workspace, project)}/pages/{page.id}/description/").status_code in (403, 404)
        assert _live(client, workspace, page).status_code == status.HTTP_404_NOT_FOUND

    def test_viewer_can_read_but_not_write(self, session_client, workspace, setup):
        project, other = setup["project"], setup["other"]
        page = _page(workspace, project, setup["owner"])
        assert _share_page(session_client, workspace, project, page, other, "viewer").status_code == 201
        client = _client(other)

        listed = _list_ids(client, workspace, project)
        assert listed[str(page.id)]["current_user_role"] == "viewer"
        detail = client.get(f"{_base(workspace, project)}/pages/{page.id}/")
        assert detail.status_code == status.HTTP_200_OK
        assert detail.json()["current_user_role"] == "viewer"
        assert client.get(f"{_base(workspace, project)}/pages/{page.id}/description/").status_code == 200

        patch = client.patch(f"{_base(workspace, project)}/pages/{page.id}/", {"name": "Hacked"}, format="json")
        assert patch.status_code == status.HTTP_403_FORBIDDEN
        description = client.patch(
            f"{_base(workspace, project)}/pages/{page.id}/description/",
            {"description_html": "<p>x</p>"},
            format="json",
        )
        assert description.status_code == status.HTTP_403_FORBIDDEN
        page.refresh_from_db()
        assert page.name == "Secret"

        assert _live(client, workspace, page).json() == {"project_id": str(project.id), "read_only": True}
        assert _live(client, workspace, page, "edit").status_code == status.HTTP_404_NOT_FOUND

    def test_editor_can_edit(self, session_client, workspace, setup):
        project, other = setup["project"], setup["other"]
        page = _page(workspace, project, setup["owner"])
        _share_page(session_client, workspace, project, page, other, "editor")
        client = _client(other)

        patch = client.patch(f"{_base(workspace, project)}/pages/{page.id}/", {"name": "Edited"}, format="json")
        assert patch.status_code == status.HTTP_200_OK
        assert _live(client, workspace, page).json() == {"project_id": str(project.id), "read_only": False}
        assert _live(client, workspace, page, "edit").status_code == status.HTTP_200_OK
        # editors still cannot change who can see the page
        access = client.post(f"{_base(workspace, project)}/pages/{page.id}/access/", {"access": 0}, format="json")
        assert access.status_code == status.HTTP_400_BAD_REQUEST

    def test_folder_share_is_inherited_by_sub_folders(self, session_client, workspace, setup):
        project, other = setup["project"], setup["other"]
        parent = PageFolder.objects.create(workspace=workspace, project=project, name="Parent")
        child = PageFolder.objects.create(workspace=workspace, project=project, name="Child", parent=parent)
        page = _page(workspace, project, setup["owner"], folder=child)
        outside = _page(workspace, project, setup["owner"])
        # folders are managed by their creator or an admin
        admin_client = _client(setup["admin"])
        response = admin_client.post(
            f"{_base(workspace, project)}/page-folders/{parent.id}/shares/",
            {"member": str(other.id), "role": "viewer"},
            format="json",
        )
        assert response.status_code == status.HTTP_201_CREATED
        client = _client(other)

        listed = _list_ids(client, workspace, project)
        assert listed[str(page.id)]["current_user_role"] == "viewer"
        assert str(outside.id) not in listed
        assert client.get(f"{_base(workspace, project)}/pages/{page.id}/").status_code == 200
        assert _live(client, workspace, page).json()["read_only"] is True

    def test_revoke_removes_access(self, session_client, workspace, setup):
        project, other = setup["project"], setup["other"]
        page = _page(workspace, project, setup["owner"])
        share_id = _share_page(session_client, workspace, project, page, other, "editor").json()["id"]
        client = _client(other)
        assert str(page.id) in _list_ids(client, workspace, project)

        response = session_client.delete(f"{_base(workspace, project)}/pages/{page.id}/shares/{share_id}/")

        assert response.status_code == status.HTTP_204_NO_CONTENT
        assert str(page.id) not in _list_ids(client, workspace, project)
        assert client.get(f"{_base(workspace, project)}/pages/{page.id}/").status_code in (403, 404)
        assert _live(client, workspace, page).status_code == status.HTTP_404_NOT_FOUND
        actions = list(PageShareLog.objects.filter(page=page).values_list("action", flat=True))
        assert sorted(actions) == ["granted", "revoked"]

    def test_role_change_is_logged(self, session_client, workspace, setup):
        project, other = setup["project"], setup["other"]
        page = _page(workspace, project, setup["owner"])
        share_id = _share_page(session_client, workspace, project, page, other, "viewer").json()["id"]

        response = session_client.patch(
            f"{_base(workspace, project)}/pages/{page.id}/shares/{share_id}/", {"role": "editor"}, format="json"
        )

        assert response.status_code == status.HTTP_200_OK
        assert PageShare.objects.get(pk=share_id).role == "editor"
        log = PageShareLog.objects.get(page=page, action="role_changed")
        assert (log.old_role, log.new_role, log.created_by_id) == ("viewer", "editor", setup["owner"].id)


@pytest.mark.contract
@pytest.mark.django_db
class TestPageShareManagement:
    def test_shared_user_is_notified(self, session_client, workspace, setup):
        project, other = setup["project"], setup["other"]
        page = _page(workspace, project, setup["owner"])
        _share_page(session_client, workspace, project, page, other, "viewer")

        notification = Notification.objects.get(receiver=other, entity_identifier=page.id)
        assert notification.entity_name == "page"
        assert notification.triggered_by_id == setup["owner"].id

    def test_non_owner_member_cannot_share(self, session_client, workspace, setup):
        project = setup["project"]
        page = _page(workspace, project, setup["owner"], access=Page.PUBLIC_ACCESS)
        third = _user()
        _join(workspace, project, third, MEMBER)

        response = _share_page(_client(setup["other"]), workspace, project, page, third, "viewer")

        assert response.status_code == status.HTTP_403_FORBIDDEN
        assert not PageShare.objects.filter(page=page).exists()

    def test_admin_can_share_a_private_page(self, session_client, workspace, setup):
        project = setup["project"]
        page = _page(workspace, project, setup["owner"])

        response = _share_page(_client(setup["admin"]), workspace, project, page, setup["other"], "viewer")

        assert response.status_code == status.HTTP_201_CREATED

    def test_cannot_share_with_someone_outside_the_project(self, session_client, workspace, setup):
        project = setup["project"]
        page = _page(workspace, project, setup["owner"])

        response = _share_page(session_client, workspace, project, page, _user(), "viewer")

        assert response.status_code == status.HTTP_400_BAD_REQUEST

    def test_guest_cannot_be_an_editor(self, session_client, workspace, setup):
        project = setup["project"]
        page = _page(workspace, project, setup["owner"])
        guest = _user()
        _join(workspace, project, guest, GUEST)

        assert _share_page(session_client, workspace, project, page, guest, "editor").status_code == 400
        assert _share_page(session_client, workspace, project, page, guest, "viewer").status_code == 201
        # a share reaches a guest even without guest_view_all_features
        assert str(page.id) in _list_ids(_client(guest), workspace, project)

    def test_shares_listing_hidden_from_non_shared_member(self, session_client, workspace, setup):
        project = setup["project"]
        page = _page(workspace, project, setup["owner"])

        response = _client(setup["other"]).get(f"{_base(workspace, project)}/pages/{page.id}/shares/")

        assert response.status_code == status.HTTP_404_NOT_FOUND

    def test_public_api_hides_unshared_private_pages(self, workspace, setup):
        from plane.db.models.api import APIToken

        project, other = setup["project"], setup["other"]
        page = _page(workspace, project, setup["owner"])
        token = APIToken.objects.create(user=other, label="t", token=f"plane_api_{uuid.uuid4().hex}")
        client = APIClient()
        client.credentials(HTTP_X_API_KEY=token.token)
        url = f"/api/v1/workspaces/{workspace.slug}/projects/{project.id}/pages/{page.id}/"

        assert client.get(url).status_code in (403, 404)
        PageShare.objects.create(workspace=workspace, project=project, page=page, user=other, role="viewer")
        assert client.get(url).status_code == status.HTTP_200_OK
