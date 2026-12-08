# Copyright (c) 2023-present Plane Software, Inc. and contributors
# SPDX-License-Identifier: AGPL-3.0-only
# See the LICENSE file for details.

"""Backfill work item types.

* every project without linked types gets Task (default), Bug, Improvement, New Feature
* work items without a type get their project's default type
* work items carrying a label named "Bug" (case-insensitive) become type Bug (label kept)

Data only, no schema changes. The defaults are inlined (not imported from
plane.utils.work_item_types) so the migration stays stable if that list changes.
"""

import uuid

from django.db import migrations
from django.utils import timezone

BATCH_SIZE = 500

DEFAULT_WORK_ITEM_TYPES = [
    {"name": "Task", "icon": "task", "color": "#3F76FF", "is_default": True, "level": 0},
    {"name": "Bug", "icon": "bug", "color": "#E5484D", "is_default": False, "level": 1},
    {"name": "Improvement", "icon": "improvement", "color": "#26B5CE", "is_default": False, "level": 2},
    {"name": "New Feature", "icon": "feature", "color": "#8E4EC6", "is_default": False, "level": 3},
]


def backfill_work_item_types(apps, schema_editor):
    Project = apps.get_model("db", "Project")
    IssueType = apps.get_model("db", "IssueType")
    ProjectIssueType = apps.get_model("db", "ProjectIssueType")
    Issue = apps.get_model("db", "Issue")
    IssueLabel = apps.get_model("db", "IssueLabel")

    now = timezone.now()

    # 1. Seed defaults for projects that have no linked type yet
    linked_project_ids = set(
        ProjectIssueType._default_manager.filter(deleted_at__isnull=True).values_list("project_id", flat=True)
    )
    projects = Project._default_manager.filter(deleted_at__isnull=True).values_list("id", "workspace_id")

    issue_types = []
    project_links = []
    for project_id, workspace_id in projects.iterator():
        if project_id in linked_project_ids:
            continue
        for item in DEFAULT_WORK_ITEM_TYPES:
            issue_type_id = uuid.uuid4()
            issue_types.append(
                IssueType(
                    id=issue_type_id,
                    workspace_id=workspace_id,
                    name=item["name"],
                    logo_props={"in_use": "icon", "icon": {"name": item["icon"], "color": item["color"]}},
                    is_default=item["is_default"],
                    is_active=True,
                    level=item["level"],
                    created_at=now,
                    updated_at=now,
                )
            )
            project_links.append(
                ProjectIssueType(
                    id=uuid.uuid4(),
                    project_id=project_id,
                    workspace_id=workspace_id,
                    issue_type_id=issue_type_id,
                    level=item["level"],
                    is_default=item["is_default"],
                    created_at=now,
                    updated_at=now,
                )
            )

    IssueType._default_manager.bulk_create(issue_types, batch_size=BATCH_SIZE)
    ProjectIssueType._default_manager.bulk_create(project_links, batch_size=BATCH_SIZE)

    Project._default_manager.filter(deleted_at__isnull=True, is_issue_type_enabled=False).update(is_issue_type_enabled=True)

    # 2. Map each project to its default and its "Bug" type
    default_type_by_project = {}
    bug_type_by_project = {}
    links = ProjectIssueType._default_manager.filter(
        deleted_at__isnull=True,
        issue_type__deleted_at__isnull=True,
    ).values_list("project_id", "issue_type_id", "issue_type__name", "issue_type__is_default")
    for project_id, issue_type_id, name, is_default in links.iterator():
        if is_default:
            default_type_by_project.setdefault(project_id, issue_type_id)
        if (name or "").strip().lower() == "bug":
            bug_type_by_project.setdefault(project_id, issue_type_id)

    # 3. Work items without a type -> project default (includes archived / draft / triage)
    for project_id, type_id in default_type_by_project.items():
        Issue._default_manager.filter(project_id=project_id, type__isnull=True).update(type_id=type_id)

    # 4. Work items labelled "Bug" -> type Bug (the label is kept)
    for project_id, type_id in bug_type_by_project.items():
        bug_issue_ids = IssueLabel._default_manager.filter(
            project_id=project_id,
            deleted_at__isnull=True,
            label__deleted_at__isnull=True,
            label__name__iexact="bug",
        ).values("issue_id")
        Issue._default_manager.filter(project_id=project_id, id__in=bug_issue_ids).update(type_id=type_id)


class Migration(migrations.Migration):
    dependencies = [
        ("db", "0129_page_comments"),
    ]

    operations = [
        migrations.RunPython(backfill_work_item_types, migrations.RunPython.noop),
    ]
