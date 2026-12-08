# Copyright (c) 2023-present Plane Software, Inc. and contributors
# SPDX-License-Identifier: AGPL-3.0-only
# See the LICENSE file for details.

# Django imports
from django.db.models import Prefetch
from django.utils import timezone

# Third party imports
from rest_framework import status
from rest_framework.permissions import BasePermission
from rest_framework.response import Response

# Module imports
from plane.app.permissions import ProjectPagePermission
from plane.app.serializers import PageCommentSerializer
from plane.bgtasks.page_notification_task import page_comment_mention_notifications
from plane.db.models import Page, PageComment, PageLog, ProjectMember, User
from plane.utils.page_access import user_can_view_page

from ..base import BaseAPIView

ADMIN = 20


def _get_page(slug, project_id, page_id):
    return Page.objects.filter(
        pk=page_id,
        workspace__slug=slug,
        project_pages__project_id=project_id,
        project_pages__deleted_at__isnull=True,
    ).first()


class PageCommentPermission(BasePermission):
    """Anyone who can view the page may read and write comments on it."""

    def has_permission(self, request, view):
        if request.user.is_anonymous:
            return False
        page = _get_page(view.kwargs.get("slug"), view.kwargs.get("project_id"), view.kwargs.get("page_id"))
        if page is None:
            return False
        if not user_can_view_page(page, request.user.id, view.kwargs.get("project_id")):
            return False
        view.page = page
        return True


def _serialize_threads(roots):
    threads = []
    for root in roots:
        data = PageCommentSerializer(root).data
        data["replies"] = PageCommentSerializer(root.active_replies, many=True).data
        threads.append(data)
    return threads


def _thread_queryset(page_id):
    return (
        PageComment.objects.filter(page_id=page_id, parent__isnull=True)
        .select_related("actor", "resolved_by")
        .prefetch_related(
            Prefetch(
                "replies",
                queryset=PageComment.objects.filter(deleted_at__isnull=True)
                .select_related("actor")
                .order_by("created_at"),
                to_attr="active_replies",
            )
        )
        .order_by("created_at")
    )


class PageCommentEndpoint(BaseAPIView):
    permission_classes = [PageCommentPermission]

    def get(self, request, slug, project_id, page_id):
        """List comment threads on the page, oldest first, each with its replies."""
        return Response(_serialize_threads(_thread_queryset(page_id)), status=status.HTTP_200_OK)

    def post(self, request, slug, project_id, page_id):
        """Start a thread, or reply to one when `parent` is given."""
        parent_id = request.data.get("parent")
        parent = None
        if parent_id:
            parent = PageComment.objects.filter(pk=parent_id, page_id=page_id).first()
            if parent is None:
                return Response({"error": "Parent comment not found"}, status=status.HTTP_400_BAD_REQUEST)
            # Replies always hang off the thread root
            if parent.parent_id:
                parent = parent.parent

        serializer = PageCommentSerializer(data=request.data)
        if not serializer.is_valid():
            return Response(serializer.errors, status=status.HTTP_400_BAD_REQUEST)
        if not (serializer.validated_data.get("comment_html") or "").strip():
            return Response({"error": "Comment cannot be empty"}, status=status.HTTP_400_BAD_REQUEST)

        extra = {}
        if parent is not None:
            # Anchors belong to the thread root only
            extra = {"anchor_id": None, "anchor_text": None}
        comment = serializer.save(
            page_id=page_id,
            project_id=project_id,
            actor=request.user,
            parent=parent,
            **extra,
        )

        page_comment_mention_notifications.delay(
            comment_id=str(comment.id),
            new_html=comment.comment_html,
            old_html=None,
            actor_id=str(request.user.id),
        )
        return Response(PageCommentSerializer(comment).data, status=status.HTTP_201_CREATED)


class PageCommentDetailEndpoint(BaseAPIView):
    permission_classes = [PageCommentPermission]

    def _get_comment(self, page_id, comment_id):
        return PageComment.objects.filter(pk=comment_id, page_id=page_id).select_related("actor").first()

    def patch(self, request, slug, project_id, page_id, comment_id):
        """Edit the text of your own comment."""
        comment = self._get_comment(page_id, comment_id)
        if comment is None:
            return Response({"error": "Comment not found"}, status=status.HTTP_404_NOT_FOUND)
        if comment.actor_id != request.user.id:
            return Response({"error": "You can only edit your own comments"}, status=status.HTTP_403_FORBIDDEN)

        old_html = comment.comment_html
        data = {key: request.data[key] for key in ("comment_html", "comment_json") if key in request.data}
        serializer = PageCommentSerializer(comment, data=data, partial=True)
        if not serializer.is_valid():
            return Response(serializer.errors, status=status.HTTP_400_BAD_REQUEST)
        comment = serializer.save(edited_at=timezone.now())

        page_comment_mention_notifications.delay(
            comment_id=str(comment.id),
            new_html=comment.comment_html,
            old_html=old_html,
            actor_id=str(request.user.id),
        )
        return Response(PageCommentSerializer(comment).data, status=status.HTTP_200_OK)

    def delete(self, request, slug, project_id, page_id, comment_id):
        """Delete your own comment (project admins may delete any). Deleting a thread root removes its replies."""
        comment = self._get_comment(page_id, comment_id)
        if comment is None:
            return Response({"error": "Comment not found"}, status=status.HTTP_404_NOT_FOUND)
        if comment.actor_id != request.user.id:
            is_admin = ProjectMember.objects.filter(
                project_id=project_id, member=request.user, is_active=True, role=ADMIN
            ).exists()
            if not is_admin:
                return Response({"error": "You can only delete your own comments"}, status=status.HTTP_403_FORBIDDEN)

        if comment.parent_id is None:
            PageComment.objects.filter(parent_id=comment.id).update(deleted_at=timezone.now())
        comment.delete()
        return Response(status=status.HTTP_204_NO_CONTENT)


class PageCommentResolveEndpoint(BaseAPIView):
    permission_classes = [PageCommentPermission]

    def _get_root(self, page_id, comment_id):
        return PageComment.objects.filter(pk=comment_id, page_id=page_id, parent__isnull=True).first()

    def post(self, request, slug, project_id, page_id, comment_id):
        """Resolve a thread."""
        root = self._get_root(page_id, comment_id)
        if root is None:
            return Response({"error": "Thread not found"}, status=status.HTTP_404_NOT_FOUND)
        root.resolved_at = timezone.now()
        root.resolved_by = request.user
        root.save(update_fields=["resolved_at", "resolved_by", "updated_at", "updated_by"])
        return Response(_serialize_threads(_thread_queryset(page_id).filter(pk=root.pk))[0], status=status.HTTP_200_OK)

    def delete(self, request, slug, project_id, page_id, comment_id):
        """Reopen a resolved thread."""
        root = self._get_root(page_id, comment_id)
        if root is None:
            return Response({"error": "Thread not found"}, status=status.HTTP_404_NOT_FOUND)
        root.resolved_at = None
        root.resolved_by = None
        root.save(update_fields=["resolved_at", "resolved_by", "updated_at", "updated_by"])
        return Response(_serialize_threads(_thread_queryset(page_id).filter(pk=root.pk))[0], status=status.HTTP_200_OK)


class PageMentionEndpoint(BaseAPIView):
    """Users mentioned in the page description (used by the live server, e.g. for PDF export)."""

    permission_classes = [ProjectPagePermission]

    def get(self, request, slug, project_id, page_id):
        mention_type = request.query_params.get("mention_type", "user_mention")
        if mention_type != "user_mention":
            return Response([], status=status.HTTP_200_OK)
        user_ids = PageLog.objects.filter(page_id=page_id, entity_name="user_mention").values_list(
            "entity_identifier", flat=True
        )
        users = User.objects.filter(
            pk__in=user_ids,
            member_workspace__workspace__slug=slug,
            member_workspace__is_active=True,
        ).distinct()
        return Response(
            [{"id": str(user.id), "display_name": user.display_name, "avatar_url": user.avatar_url} for user in users],
            status=status.HTTP_200_OK,
        )
