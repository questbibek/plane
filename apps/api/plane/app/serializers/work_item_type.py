# Copyright (c) 2023-present Plane Software, Inc. and contributors
# SPDX-License-Identifier: AGPL-3.0-only
# See the LICENSE file for details.

# Third party imports
from rest_framework import serializers

# Module imports
from .base import BaseSerializer
from plane.db.models import IssueType
from plane.utils.work_item_types import project_work_item_types


class WorkItemTypeSerializer(BaseSerializer):
    """Project-scoped work item type. ``project_id`` comes from the serializer context."""

    project_id = serializers.SerializerMethodField()
    workspace_id = serializers.UUIDField(read_only=True)

    class Meta:
        model = IssueType
        fields = [
            "id",
            "name",
            "description",
            "logo_props",
            "is_default",
            "is_active",
            "level",
            "project_id",
            "workspace_id",
            "created_at",
            "updated_at",
        ]
        # is_default / is_active are handled explicitly by the view (set default, archive)
        read_only_fields = ["id", "is_default", "is_active", "workspace_id", "created_at", "updated_at"]

    def get_project_id(self, obj):
        project_id = self.context.get("project_id")
        return str(project_id) if project_id else None

    def validate_name(self, value):
        name = (value or "").strip()
        if not name:
            raise serializers.ValidationError("Name is required.")
        project_id = self.context.get("project_id")
        if project_id:
            duplicates = project_work_item_types(project_id).filter(name__iexact=name)
            if self.instance is not None:
                duplicates = duplicates.exclude(pk=self.instance.pk)
            if duplicates.exists():
                raise serializers.ValidationError("A work item type with this name already exists in the project.")
        return name

    def validate_logo_props(self, value):
        if value is None:
            return {}
        if not isinstance(value, dict):
            raise serializers.ValidationError("logo_props must be an object.")
        return value
