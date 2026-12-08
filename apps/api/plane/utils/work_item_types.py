# Copyright (c) 2023-present Plane Software, Inc. and contributors
# SPDX-License-Identifier: AGPL-3.0-only
# See the LICENSE file for details.

"""Helpers for project-scoped work item types (Task, Bug, Improvement, ...).

Each project owns its own ``IssueType`` rows (workspace FK), each linked to the
project by exactly one ``ProjectIssueType`` row. That keeps renames/recolours
project-local without a schema change.
"""

# Python imports
from typing import Optional

# Django imports
from django.db import transaction

# Module imports
from plane.db.models import IssueType, Project, ProjectIssueType


DEFAULT_WORK_ITEM_TYPES = [
    {"name": "Task", "icon": "task", "color": "#3F76FF", "is_default": True, "level": 0},
    {"name": "Bug", "icon": "bug", "color": "#E5484D", "is_default": False, "level": 1},
    {"name": "Improvement", "icon": "improvement", "color": "#26B5CE", "is_default": False, "level": 2},
    {"name": "New Feature", "icon": "feature", "color": "#8E4EC6", "is_default": False, "level": 3},
]


def build_logo_props(icon: str, color: str) -> dict:
    return {"in_use": "icon", "icon": {"name": icon, "color": color}}


def project_work_item_types(project_id):
    """All (non-deleted) types linked to a project, archived ones included."""
    return IssueType.objects.filter(
        project_issue_types__project_id=project_id,
        project_issue_types__deleted_at__isnull=True,
    )


def seed_default_work_item_types(project: Project, created_by_id=None) -> None:
    """Create the default types for ``project``. No-op if it already has any."""
    if ProjectIssueType.objects.filter(project_id=project.id).exists():
        return

    with transaction.atomic():
        issue_types = IssueType.objects.bulk_create(
            [
                IssueType(
                    workspace_id=project.workspace_id,
                    name=item["name"],
                    logo_props=build_logo_props(item["icon"], item["color"]),
                    is_default=item["is_default"],
                    level=item["level"],
                    created_by_id=created_by_id,
                )
                for item in DEFAULT_WORK_ITEM_TYPES
            ]
        )
        ProjectIssueType.objects.bulk_create(
            [
                ProjectIssueType(
                    project_id=project.id,
                    workspace_id=project.workspace_id,
                    issue_type=issue_type,
                    level=int(issue_type.level),
                    is_default=issue_type.is_default,
                    created_by_id=created_by_id,
                )
                for issue_type in issue_types
            ]
        )
        if not project.is_issue_type_enabled:
            Project.objects.filter(pk=project.id).update(is_issue_type_enabled=True)
            project.is_issue_type_enabled = True


def get_project_default_type_id(project_id) -> Optional[str]:
    return (
        project_work_item_types(project_id)
        .filter(is_default=True, is_active=True)
        .values_list("id", flat=True)
        .first()
    )


def is_valid_project_type(project_id, type_id) -> bool:
    return project_work_item_types(project_id).filter(pk=type_id, is_active=True).exists()
