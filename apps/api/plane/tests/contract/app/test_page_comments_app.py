# Copyright (c) 2023-present Plane Software, Inc. and contributors
# SPDX-License-Identifier: AGPL-3.0-only
# See the LICENSE file for details.

"""Contract tests for page comments (threads, replies, edit/delete, resolve) and the
in-app notifications sent for @mentions in page descriptions and page comments."""

import pytest
from rest_framework import status
from rest_framework.test import APIClient

from plane.bgtasks.page_notification_task import (
    PAGE_COMMENT_MENTION_SENDER,
    PAGE_MENTION_SENDER,
    notify_page_description_mentions,
    page_comment_mention_notifications,
)
from plane.db.models import Notification, Page, PageComment, ProjectPage
from plane.tests.factories import ProjectFactory, ProjectMemberFactory, UserFactory, WorkspaceMemberFactory

ADMIN, MEMBER, GUEST = 20, 15, 5


def _mention(user):
    return f'<mention-component entity_name="user_mention" entity_identifier="{user.id}"></mention-component>'


def _client(user):
    client = APIClient()
    client.force_authenticate(user=user)
    return client


def _member(workspace, project, role):
    user = UserFactory()
    WorkspaceMemberFactory(workspace=workspace, member=user, role=role)
    ProjectMemberFactory(project=project, member=user, role=role)
    return user


def _page(workspace, project, owner, access=Page.PUBLIC_ACCESS, html="<p></p>"):
    page = Page.objects.create(workspace=workspace, owned_by=owner, access=access, name="Spec", description_html=html)
    ProjectPage.objects.create(workspace=workspace, project=project, page=page)
    return page


def _url(workspace, project, page, suffix=""):
    return f"/api/workspaces/{workspace.slug}/projects/{project.id}/pages/{page.id}/comments/{suffix}"


@pytest.fixture
def project(db, workspace, create_user):
    project = ProjectFactory(workspace=workspace, identifier="PC")
    ProjectMemberFactory(project=project, member=create_user, role=ADMIN)
    return project


@pytest.fixture
def page(workspace, project, create_user):
    return _page(workspace, project, create_user)


@pytest.mark.contract
class TestPageCommentCrud:
    @pytest.mark.django_db
    def test_create_thread_and_list_with_replies(self, session_client, workspace, project, page, mock_celery):
        response = session_client.post(
            _url(workspace, project, page),
            {"comment_html": "<p>First</p>", "anchor_id": "anchor-1", "anchor_text": "some text"},
            format="json",
        )
        assert response.status_code == status.HTTP_201_CREATED
        thread_id = response.data["id"]
        assert response.data["anchor_id"] == "anchor-1"
        assert response.data["comment_stripped"] == "First"

        reply = session_client.post(
            _url(workspace, project, page), {"comment_html": "<p>Reply</p>", "parent": thread_id}, format="json"
        )
        assert reply.status_code == status.HTTP_201_CREATED
        # a reply to a reply hangs off the thread root, and replies carry no anchor
        nested = session_client.post(
            _url(workspace, project, page),
            {"comment_html": "<p>Nested</p>", "parent": reply.data["id"], "anchor_id": "ignored"},
            format="json",
        )
        assert nested.data["parent"] == thread_id
        assert nested.data["anchor_id"] is None

        listed = session_client.get(_url(workspace, project, page))
        assert listed.status_code == status.HTTP_200_OK
        assert len(listed.data) == 1
        assert listed.data[0]["id"] == thread_id
        assert [r["comment_stripped"] for r in listed.data[0]["replies"]] == ["Reply", "Nested"]

    @pytest.mark.django_db
    def test_empty_comment_rejected(self, session_client, workspace, project, page, mock_celery):
        response = session_client.post(_url(workspace, project, page), {"comment_html": ""}, format="json")
        assert response.status_code == status.HTTP_400_BAD_REQUEST

    @pytest.mark.django_db
    def test_parent_from_another_page_rejected(self, session_client, workspace, project, page, create_user):
        other_page = _page(workspace, project, create_user)
        foreign = PageComment.objects.create(
            page=other_page, project=project, actor=create_user, comment_html="<p>x</p>"
        )
        response = session_client.post(
            _url(workspace, project, page), {"comment_html": "<p>r</p>", "parent": str(foreign.id)}, format="json"
        )
        assert response.status_code == status.HTTP_400_BAD_REQUEST

    @pytest.mark.django_db
    def test_edit_own_comment_only(self, session_client, workspace, project, page, create_user, mock_celery):
        mine = PageComment.objects.create(page=page, project=project, actor=create_user, comment_html="<p>a</p>")
        other = _member(workspace, project, MEMBER)
        theirs = PageComment.objects.create(page=page, project=project, actor=other, comment_html="<p>b</p>")

        response = session_client.patch(
            _url(workspace, project, page, f"{mine.id}/"), {"comment_html": "<p>edited</p>"}, format="json"
        )
        assert response.status_code == status.HTTP_200_OK
        assert response.data["comment_stripped"] == "edited"
        assert response.data["edited_at"] is not None

        response = session_client.patch(
            _url(workspace, project, page, f"{theirs.id}/"), {"comment_html": "<p>hijack</p>"}, format="json"
        )
        assert response.status_code == status.HTTP_403_FORBIDDEN

    @pytest.mark.django_db
    def test_delete_rules(self, workspace, project, page, create_user, mock_celery):
        member = _member(workspace, project, MEMBER)
        admins_comment = PageComment.objects.create(
            page=page, project=project, actor=create_user, comment_html="<p>a</p>"
        )
        members_comment = PageComment.objects.create(page=page, project=project, actor=member, comment_html="<p>m</p>")

        # members cannot delete other people's comments
        response = _client(member).delete(_url(workspace, project, page, f"{admins_comment.id}/"))
        assert response.status_code == status.HTTP_403_FORBIDDEN

        # but can delete their own
        response = _client(member).delete(_url(workspace, project, page, f"{members_comment.id}/"))
        assert response.status_code == status.HTTP_204_NO_CONTENT

    @pytest.mark.django_db
    def test_admin_deletes_thread_with_replies(self, session_client, workspace, project, page, mock_celery):
        member = _member(workspace, project, MEMBER)
        root = PageComment.objects.create(page=page, project=project, actor=member, comment_html="<p>root</p>")
        reply = PageComment.objects.create(
            page=page, project=project, actor=member, parent=root, comment_html="<p>r</p>"
        )

        response = session_client.delete(_url(workspace, project, page, f"{root.id}/"))
        assert response.status_code == status.HTTP_204_NO_CONTENT
        assert not PageComment.objects.filter(pk__in=[root.id, reply.id]).exists()
        assert session_client.get(_url(workspace, project, page)).data == []

    @pytest.mark.django_db
    def test_resolve_and_reopen_thread(self, session_client, workspace, project, page, create_user):
        root = PageComment.objects.create(page=page, project=project, actor=create_user, comment_html="<p>root</p>")
        reply = PageComment.objects.create(
            page=page, project=project, actor=create_user, parent=root, comment_html="<p>r</p>"
        )

        response = session_client.post(_url(workspace, project, page, f"{root.id}/resolve/"))
        assert response.status_code == status.HTTP_200_OK
        assert response.data["resolved_at"] is not None
        assert str(response.data["resolved_by"]) == str(create_user.id)
        assert len(response.data["replies"]) == 1

        # only thread roots can be resolved
        response = session_client.post(_url(workspace, project, page, f"{reply.id}/resolve/"))
        assert response.status_code == status.HTTP_404_NOT_FOUND

        response = session_client.delete(_url(workspace, project, page, f"{root.id}/resolve/"))
        assert response.status_code == status.HTTP_200_OK
        assert response.data["resolved_at"] is None
        assert response.data["resolved_by"] is None


@pytest.mark.contract
class TestPageCommentPermissions:
    @pytest.mark.django_db
    def test_private_page_of_another_user_is_hidden(self, workspace, project, create_user):
        page = _page(workspace, project, create_user, access=Page.PRIVATE_ACCESS)
        member = _member(workspace, project, MEMBER)
        client = _client(member)
        assert client.get(_url(workspace, project, page)).status_code == status.HTTP_403_FORBIDDEN
        response = client.post(_url(workspace, project, page), {"comment_html": "<p>hi</p>"}, format="json")
        assert response.status_code == status.HTTP_403_FORBIDDEN

    @pytest.mark.django_db
    def test_non_project_member_denied(self, workspace, project, page):
        outsider = UserFactory()
        WorkspaceMemberFactory(workspace=workspace, member=outsider, role=MEMBER)
        assert _client(outsider).get(_url(workspace, project, page)).status_code == status.HTTP_403_FORBIDDEN

    @pytest.mark.django_db
    def test_page_from_another_project_denied(self, session_client, workspace, project, create_user):
        other_project = ProjectFactory(workspace=workspace, identifier="OT")
        ProjectMemberFactory(project=other_project, member=create_user, role=ADMIN)
        page = _page(workspace, other_project, create_user)
        assert session_client.get(_url(workspace, project, page)).status_code == status.HTTP_403_FORBIDDEN

    @pytest.mark.django_db
    def test_guest_needs_guest_view_all_features(self, workspace, project, page, mock_celery):
        guest = _member(workspace, project, GUEST)
        client = _client(guest)
        assert client.get(_url(workspace, project, page)).status_code == status.HTTP_403_FORBIDDEN

        project.guest_view_all_features = True
        project.save()
        # anyone who can view the page may comment, guests included
        response = client.post(_url(workspace, project, page), {"comment_html": "<p>guest</p>"}, format="json")
        assert response.status_code == status.HTTP_201_CREATED


@pytest.mark.contract
class TestPageMentionNotifications:
    @pytest.mark.django_db
    def test_description_mentions_notify_new_visible_users_only(self, workspace, project, create_user):
        already = _member(workspace, project, MEMBER)
        added = _member(workspace, project, MEMBER)
        outsider = UserFactory()
        WorkspaceMemberFactory(workspace=workspace, member=outsider, role=MEMBER)
        page = _page(workspace, project, create_user)

        old_html = f"<p>{_mention(already)}</p>"
        new_html = f"<p>{_mention(already)} {_mention(added)} {_mention(create_user)} {_mention(outsider)}</p>"
        notify_page_description_mentions(page.id, new_html, old_html, create_user.id)

        notifications = Notification.objects.filter(entity_name="page", entity_identifier=page.id)
        # only the newly mentioned project member; not the actor, not an already-mentioned user,
        # not someone outside the project
        assert [n.receiver_id for n in notifications] == [added.id]
        notification = notifications.first()
        assert notification.sender == PAGE_MENTION_SENDER
        assert notification.project_id == project.id
        assert notification.triggered_by_id == create_user.id
        assert notification.data["page"] == {"id": str(page.id), "name": "Spec", "project_id": str(project.id)}

    @pytest.mark.django_db
    def test_private_page_mentions_skip_users_who_cannot_see_it(self, workspace, project, create_user):
        member = _member(workspace, project, MEMBER)
        page = _page(workspace, project, create_user, access=Page.PRIVATE_ACCESS)
        notify_page_description_mentions(page.id, f"<p>{_mention(member)}</p>", None, create_user.id)
        assert not Notification.objects.filter(entity_name="page").exists()

    @pytest.mark.django_db
    def test_comment_mentions_notify_with_comment_reference(self, workspace, project, page, create_user):
        member = _member(workspace, project, MEMBER)
        root = PageComment.objects.create(page=page, project=project, actor=create_user, comment_html="<p>root</p>")
        reply = PageComment.objects.create(
            page=page, project=project, actor=create_user, parent=root, comment_html=f"<p>{_mention(member)} look</p>"
        )

        page_comment_mention_notifications(str(reply.id), reply.comment_html, None, str(create_user.id))
        # editing without adding a new mention does not notify again
        page_comment_mention_notifications(
            str(reply.id), reply.comment_html + "<p>more</p>", reply.comment_html, str(create_user.id)
        )

        notifications = Notification.objects.filter(entity_name="page", receiver=member)
        assert notifications.count() == 1
        notification = notifications.first()
        assert notification.sender == PAGE_COMMENT_MENTION_SENDER
        assert notification.data["page_comment"]["id"] == str(reply.id)
        assert notification.data["page_comment"]["thread_id"] == str(root.id)

    @pytest.mark.django_db
    def test_comment_create_queues_mention_task(self, session_client, workspace, project, page, mock_celery):
        member = _member(workspace, project, MEMBER)
        response = session_client.post(
            _url(workspace, project, page), {"comment_html": f"<p>{_mention(member)}</p>"}, format="json"
        )
        assert response.status_code == status.HTTP_201_CREATED
        assert any(call.kwargs.get("comment_id") == str(response.data["id"]) for call in mock_celery.call_args_list)

    @pytest.mark.django_db
    def test_notification_list_includes_page_mentions(self, session_client, workspace, project, page):
        author = _member(workspace, project, MEMBER)
        notify_page_description_mentions(page.id, f"<p>{_mention(page.owned_by)}</p>", None, author.id)

        response = session_client.get(f"/api/workspaces/{workspace.slug}/users/notifications/?mentioned=true")
        assert response.status_code == status.HTTP_200_OK
        assert [n["entity_name"] for n in response.data] == ["page"]
        assert response.data[0]["data"]["page"]["id"] == str(page.id)


@pytest.mark.contract
class TestPageMentionsEndpoint:
    @pytest.mark.django_db
    def test_lists_mentioned_users(self, session_client, workspace, project, page):
        from plane.db.models import PageLog

        member = _member(workspace, project, MEMBER)
        PageLog.objects.create(page=page, workspace=workspace, entity_name="user_mention", entity_identifier=member.id)
        response = session_client.get(
            f"/api/workspaces/{workspace.slug}/projects/{project.id}/pages/{page.id}/mentions/?mention_type=user_mention"
        )
        assert response.status_code == status.HTTP_200_OK
        assert [u["id"] for u in response.data] == [str(member.id)]
