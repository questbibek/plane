# Copyright (c) 2023-present Plane Software, Inc. and contributors
# SPDX-License-Identifier: AGPL-3.0-only
# See the LICENSE file for details.

# Third party imports
from rest_framework import status
from rest_framework.response import Response

# Module imports
from plane.app.views.base import BaseAPIView
from plane.db.models import Page, ProjectPage
from plane.utils.page_access import ROLE_VIEWER, get_page_share_role, resolve_page_role


class PageLiveAccessEndpoint(BaseAPIView):
    """Tell the live server whether the session user may open a page's collaboration socket.

    Hocuspocus loads a document once and hands it to every later connection without fetching
    it again, so the live server asks here on every connection with the user's own cookie.
    The rules mirror ProjectPagePermission: an active project member, only the owner or people
    it is shared with (directly or via a folder) for a private page, and guests only reach their
    own or shared pages unless the project enables guest_view_all_features. Share viewers are
    read-only. A denial is always a 404 so it never confirms the page exists.

    `?action=view` answers {project_id, read_only}; `?action=edit` answers {project_id} only for a
    user who may change the page. Lock and archive are left to the editor: a read-only flag
    would outlast an unlock. It reads the primary (BaseAPIView.use_read_replica is False), so a
    revoked membership is never granted from a lagging replica.
    """

    def get(self, request, slug, page_id):
        action = request.query_params.get("action")
        if action not in ("view", "edit"):
            return Response({"error": "action must be view or edit"}, status=status.HTTP_400_BAD_REQUEST)

        page = (
            Page.objects.filter(pk=page_id, workspace__slug=slug)
            .only("id", "owned_by_id", "access", "folder_id")
            .first()
        )
        if page is None:
            return Response({"error": "Page not found"}, status=status.HTTP_404_NOT_FOUND)

        links = ProjectPage.objects.filter(
            page_id=page_id,
            workspace__slug=slug,
            deleted_at__isnull=True,
            project__deleted_at__isnull=True,
            project__project_projectmember__member=request.user,
            project__project_projectmember__is_active=True,
            project__project_projectmember__deleted_at__isnull=True,
        ).values_list("project_id", "project__project_projectmember__role", "project__guest_view_all_features")

        # shares belong to the page (or its folders), not to one project link
        share_role = get_page_share_role(page, request.user) if links else None

        read_only_link = None
        for project_id, role, guest_view_all_features in links:
            page_role = resolve_page_role(page, request.user.id, role, guest_view_all_features, share_role)
            if page_role is None:
                continue
            # Viewers (and guests on pages they do not own) may only read
            read_only = page_role == ROLE_VIEWER
            if action == "edit":
                if read_only:
                    continue
                return Response({"project_id": str(project_id)})
            if read_only:
                # a page linked to several projects: keep looking for a link that allows editing
                read_only_link = read_only_link or project_id
                continue
            return Response({"project_id": str(project_id), "read_only": False})

        if read_only_link:
            return Response({"project_id": str(read_only_link), "read_only": True})
        return Response({"error": "Page not found"}, status=status.HTTP_404_NOT_FOUND)
