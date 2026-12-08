# Copyright (c) 2023-present Plane Software, Inc. and contributors
# SPDX-License-Identifier: AGPL-3.0-only
# See the LICENSE file for details.

# Python imports
import uuid

# Django imports
from django.db import transaction

# Third party imports
from rest_framework import status
from rest_framework.response import Response

# Module imports
from plane.app.permissions import ROLE
from plane.app.serializers import PageShareSerializer
from plane.app.views.base import BaseAPIView
from plane.db.models import Notification, Page, PageFolder, PageShare, PageShareLog, ProjectMember
from plane.utils.page_access import can_manage_page_shares, get_page_role

VALID_ROLES = {PageShare.ROLE_VIEWER, PageShare.ROLE_EDITOR}


class _ShareEndpointBase(BaseAPIView):
    """
    People a private page or a folder is shared with. GET lists the shares; POST
    {"member", "role"} adds (or re-roles) one; PATCH {"role"} changes a role; DELETE revokes.
    Only the owner (the folder's creator for folders) and project admins change shares, and
    only active project members can be added. Every change is written to PageShareLog.
    """

    # "page" or "folder": the PageShare / PageShareLog field the target is stored in
    target_field = None

    def get_target(self, slug, project_id, target_id):
        raise NotImplementedError

    def get_owner_id(self, target):
        raise NotImplementedError

    def can_view(self, request, project_id, target):
        raise NotImplementedError

    def get_target_name(self, target):
        return target.name

    # helpers
    def _member_role(self, project_id, user_id):
        return (
            ProjectMember.objects.filter(project_id=project_id, member_id=user_id, is_active=True)
            .values_list("role", flat=True)
            .first()
        )

    def _resolve(self, request, slug, project_id, target_id):
        """(target, error response) for the share target, 404 unless the user may see it."""
        if self._member_role(project_id, request.user.id) is None:
            return None, Response({"error": "Not found"}, status=status.HTTP_404_NOT_FOUND)
        target = self.get_target(slug, project_id, target_id)
        if target is None or not (
            self.can_view(request, project_id, target)
            or can_manage_page_shares(request.user, project_id, self.get_owner_id(target))
        ):
            return None, Response({"error": "Not found"}, status=status.HTTP_404_NOT_FOUND)
        return target, None

    def _forbid_unless_manager(self, request, project_id, target):
        if can_manage_page_shares(request.user, project_id, self.get_owner_id(target)):
            return None
        return Response(
            {"error": "Only the owner or a project admin can manage who has access"},
            status=status.HTTP_403_FORBIDDEN,
        )

    def _validate_role(self, role, member_role):
        if role not in VALID_ROLES:
            return "role must be viewer or editor"
        if role == PageShare.ROLE_EDITOR and member_role is not None and member_role < ROLE.MEMBER.value:
            return "Guests can only be given view access"
        return None

    def _log(self, target, share, action, old_role=None, new_role=None):
        PageShareLog.objects.create(
            workspace_id=share.workspace_id,
            project_id=share.project_id,
            user_id=share.user_id,
            action=action,
            old_role=old_role,
            new_role=new_role,
            **{self.target_field: target},
        )

    def _notify(self, request, target, share):
        page_id = target.id if self.target_field == "page" else None
        name = self.get_target_name(target) or "Untitled"
        kind = "page" if self.target_field == "page" else "folder"
        Notification.objects.create(
            workspace_id=share.workspace_id,
            project_id=share.project_id,
            receiver_id=share.user_id,
            triggered_by=request.user,
            sender=f"in_app:page_shares:{kind}_shared",
            entity_name="page" if kind == "page" else "page_folder",
            entity_identifier=target.id,
            title=f"{request.user.display_name} shared the {kind} {name} with you",
            data={
                # `page` is the shape the inbox card reads for page notifications
                **(
                    {"page": {"id": str(page_id), "name": name, "project_id": str(share.project_id)}}
                    if page_id
                    else {}
                ),
                "page_share": {
                    "kind": kind,
                    "page_id": str(page_id) if page_id else None,
                    "folder_id": str(target.id) if kind == "folder" else None,
                    "name": name,
                    "role": share.role,
                    "project_id": str(share.project_id),
                    "actor": str(request.user.id),
                }
            },
        )

    def _shares(self, target):
        return PageShare.objects.filter(**{self.target_field: target}).order_by("created_at")

    # handlers
    def _list(self, request, slug, project_id, target_id):
        target, error = self._resolve(request, slug, project_id, target_id)
        if error:
            return error
        return Response(PageShareSerializer(self._shares(target), many=True).data, status=status.HTTP_200_OK)

    def _create(self, request, slug, project_id, target_id):
        target, error = self._resolve(request, slug, project_id, target_id)
        if error:
            return error
        error = self._forbid_unless_manager(request, project_id, target)
        if error:
            return error

        try:
            member_id = uuid.UUID(str(request.data.get("member")))
        except ValueError:
            member_id = None
        role = request.data.get("role", PageShare.ROLE_VIEWER)
        member_role = self._member_role(project_id, member_id) if member_id else None
        if member_role is None:
            return Response(
                {"error": "Pages can only be shared with members of this project"},
                status=status.HTTP_400_BAD_REQUEST,
            )
        if str(member_id) == str(self.get_owner_id(target)):
            return Response({"error": "The owner already has full access"}, status=status.HTTP_400_BAD_REQUEST)
        role_error = self._validate_role(role, member_role)
        if role_error:
            return Response({"error": role_error}, status=status.HTTP_400_BAD_REQUEST)

        with transaction.atomic():
            share = self._shares(target).filter(user_id=member_id).select_for_update().first()
            if share is not None:
                # already shared: adding again just changes the role
                if share.role != role:
                    old_role, share.role = share.role, role
                    share.save(update_fields=["role", "updated_at", "updated_by"])
                    self._log(target, share, PageShareLog.ACTION_ROLE_CHANGED, old_role, role)
                return Response(PageShareSerializer(share).data, status=status.HTTP_200_OK)

            share = PageShare.objects.create(
                workspace_id=target.workspace_id,
                project_id=project_id,
                user_id=member_id,
                role=role,
                **{self.target_field: target},
            )
            self._log(target, share, PageShareLog.ACTION_GRANTED, None, role)
            self._notify(request, target, share)
        return Response(PageShareSerializer(share).data, status=status.HTTP_201_CREATED)

    def _update(self, request, slug, project_id, target_id, pk):
        target, error = self._resolve(request, slug, project_id, target_id)
        if error:
            return error
        error = self._forbid_unless_manager(request, project_id, target)
        if error:
            return error
        share = self._shares(target).filter(pk=pk).first()
        if share is None:
            return Response({"error": "Share not found"}, status=status.HTTP_404_NOT_FOUND)

        role = request.data.get("role")
        role_error = self._validate_role(role, self._member_role(project_id, share.user_id))
        if role_error:
            return Response({"error": role_error}, status=status.HTTP_400_BAD_REQUEST)
        if share.role != role:
            old_role, share.role = share.role, role
            share.save(update_fields=["role", "updated_at", "updated_by"])
            self._log(target, share, PageShareLog.ACTION_ROLE_CHANGED, old_role, role)
        return Response(PageShareSerializer(share).data, status=status.HTTP_200_OK)

    def _destroy(self, request, slug, project_id, target_id, pk):
        target, error = self._resolve(request, slug, project_id, target_id)
        if error:
            return error
        share = self._shares(target).filter(pk=pk).first()
        if share is None:
            return Response({"error": "Share not found"}, status=status.HTTP_404_NOT_FOUND)
        # people may remove themselves; everyone else needs to be a manager
        if share.user_id != request.user.id:
            error = self._forbid_unless_manager(request, project_id, target)
            if error:
                return error
        with transaction.atomic():
            self._log(target, share, PageShareLog.ACTION_REVOKED, share.role, None)
            share.delete(soft=False)
        return Response(status=status.HTTP_204_NO_CONTENT)


class PageShareEndpoint(_ShareEndpointBase):
    target_field = "page"

    def get_target(self, slug, project_id, target_id):
        return Page.objects.filter(
            pk=target_id,
            workspace__slug=slug,
            project_pages__project_id=project_id,
            project_pages__deleted_at__isnull=True,
        ).first()

    def get_owner_id(self, target):
        return target.owned_by_id

    def can_view(self, request, project_id, target):
        return get_page_role(target, request.user, project_id) is not None

    def get(self, request, slug, project_id, page_id):
        return self._list(request, slug, project_id, page_id)

    def post(self, request, slug, project_id, page_id):
        return self._create(request, slug, project_id, page_id)

    def patch(self, request, slug, project_id, page_id, pk):
        return self._update(request, slug, project_id, page_id, pk)

    def delete(self, request, slug, project_id, page_id, pk):
        return self._destroy(request, slug, project_id, page_id, pk)


class PageFolderShareEndpoint(_ShareEndpointBase):
    target_field = "folder"

    def get_target(self, slug, project_id, target_id):
        return PageFolder.objects.filter(
            pk=target_id, workspace__slug=slug, project_id=project_id, project__archived_at__isnull=True
        ).first()

    def get_owner_id(self, target):
        return target.created_by_id

    def can_view(self, request, project_id, target):
        # folders themselves are visible to every project member
        return True

    def get(self, request, slug, project_id, folder_id):
        return self._list(request, slug, project_id, folder_id)

    def post(self, request, slug, project_id, folder_id):
        return self._create(request, slug, project_id, folder_id)

    def patch(self, request, slug, project_id, folder_id, pk):
        return self._update(request, slug, project_id, folder_id, pk)

    def delete(self, request, slug, project_id, folder_id, pk):
        return self._destroy(request, slug, project_id, folder_id, pk)
