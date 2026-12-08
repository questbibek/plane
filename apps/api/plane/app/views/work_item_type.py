# Copyright (c) 2023-present Plane Software, Inc. and contributors
# SPDX-License-Identifier: AGPL-3.0-only
# See the LICENSE file for details.

# Django imports
from django.db import transaction
from django.db.models import Max

# Third party imports
from rest_framework import status
from rest_framework.response import Response

# Module imports
from .base import BaseViewSet
from plane.app.permissions import ROLE, allow_permission
from plane.app.serializers import WorkItemTypeSerializer
from plane.db.models import IssueType, Project, ProjectIssueType
from plane.utils.work_item_types import (
    project_work_item_types,
    seed_default_work_item_types,
)


def _parse_bool(value):
    if isinstance(value, bool):
        return value
    if isinstance(value, str):
        return value.strip().lower() in ("true", "1", "yes")
    return bool(value)


class WorkItemTypeViewSet(BaseViewSet):
    """List / create / update / archive the work item types of a project."""

    serializer_class = WorkItemTypeSerializer
    model = IssueType

    def get_queryset(self):
        return (
            project_work_item_types(self.kwargs.get("project_id"))
            .filter(workspace__slug=self.kwargs.get("slug"))
            .distinct()
            .order_by("level", "created_at")
        )

    def _context(self, project_id):
        return {"project_id": project_id}

    @allow_permission([ROLE.ADMIN, ROLE.MEMBER, ROLE.GUEST])
    def list(self, request, slug, project_id):
        if not ProjectIssueType.objects.filter(project_id=project_id).exists():
            project = Project.objects.filter(pk=project_id, workspace__slug=slug).first()
            if project is not None:
                seed_default_work_item_types(project, created_by_id=request.user.id)
        serializer = WorkItemTypeSerializer(self.get_queryset(), many=True, context=self._context(project_id))
        return Response(serializer.data, status=status.HTTP_200_OK)

    @allow_permission([ROLE.ADMIN, ROLE.MEMBER, ROLE.GUEST])
    def retrieve(self, request, slug, project_id, pk):
        issue_type = self.get_queryset().get(pk=pk)
        serializer = WorkItemTypeSerializer(issue_type, context=self._context(project_id))
        return Response(serializer.data, status=status.HTTP_200_OK)

    @allow_permission([ROLE.ADMIN])
    def create(self, request, slug, project_id):
        project = Project.objects.get(pk=project_id, workspace__slug=slug)
        # make sure the defaults exist before adding a custom type
        seed_default_work_item_types(project, created_by_id=request.user.id)

        serializer = WorkItemTypeSerializer(data=request.data, context=self._context(project_id))
        if not serializer.is_valid():
            return Response(serializer.errors, status=status.HTTP_400_BAD_REQUEST)

        max_level = project_work_item_types(project_id).aggregate(max_level=Max("level"))["max_level"]
        level = serializer.validated_data.get("level")
        if level is None:
            level = (max_level + 1) if max_level is not None else 0

        with transaction.atomic():
            issue_type = serializer.save(workspace_id=project.workspace_id, level=level)
            ProjectIssueType.objects.create(
                project_id=project.id,
                issue_type=issue_type,
                level=int(level),
                is_default=False,
            )
        return Response(
            WorkItemTypeSerializer(issue_type, context=self._context(project_id)).data,
            status=status.HTTP_201_CREATED,
        )

    @allow_permission([ROLE.ADMIN])
    def partial_update(self, request, slug, project_id, pk):
        issue_type = self.get_queryset().get(pk=pk)

        is_active = request.data.get("is_active", None)
        is_default = request.data.get("is_default", None)
        is_active = None if is_active is None else _parse_bool(is_active)
        is_default = None if is_default is None else _parse_bool(is_default)

        if is_default is False and issue_type.is_default:
            return Response(
                {"error": "Set another work item type as default instead."},
                status=status.HTTP_400_BAD_REQUEST,
            )
        if is_active is False and issue_type.is_default:
            return Response(
                {"error": "The default work item type cannot be archived."},
                status=status.HTTP_400_BAD_REQUEST,
            )
        will_be_active = issue_type.is_active if is_active is None else is_active
        if is_default is True and not will_be_active:
            return Response(
                {"error": "An archived work item type cannot be the default."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        serializer = WorkItemTypeSerializer(
            issue_type, data=request.data, partial=True, context=self._context(project_id)
        )
        if not serializer.is_valid():
            return Response(serializer.errors, status=status.HTTP_400_BAD_REQUEST)

        with transaction.atomic():
            extra = {}
            if is_active is not None:
                extra["is_active"] = is_active
            issue_type = serializer.save(**extra)

            if "level" in serializer.validated_data:
                ProjectIssueType.objects.filter(project_id=project_id, issue_type=issue_type).update(
                    level=int(issue_type.level)
                )

            if is_default is True and not issue_type.is_default:
                type_ids = project_work_item_types(project_id).values_list("id", flat=True)
                IssueType.objects.filter(id__in=list(type_ids)).exclude(pk=issue_type.pk).update(is_default=False)
                ProjectIssueType.objects.filter(project_id=project_id).exclude(issue_type=issue_type).update(
                    is_default=False
                )
                IssueType.objects.filter(pk=issue_type.pk).update(is_default=True)
                ProjectIssueType.objects.filter(project_id=project_id, issue_type=issue_type).update(is_default=True)
                issue_type.is_default = True

        return Response(
            WorkItemTypeSerializer(issue_type, context=self._context(project_id)).data,
            status=status.HTTP_200_OK,
        )

    @allow_permission([ROLE.ADMIN])
    def destroy(self, request, slug, project_id, pk):
        """Archive (soft-disable) a type; existing work items keep it."""
        issue_type = self.get_queryset().get(pk=pk)
        if issue_type.is_default:
            return Response(
                {"error": "The default work item type cannot be archived."},
                status=status.HTTP_400_BAD_REQUEST,
            )
        issue_type.is_active = False
        issue_type.save(update_fields=["is_active", "updated_at", "updated_by"])
        return Response(status=status.HTTP_204_NO_CONTENT)
