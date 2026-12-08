# Copyright (c) 2023-present Plane Software, Inc. and contributors
# SPDX-License-Identifier: AGPL-3.0-only
# See the LICENSE file for details.

"""Labels every project starts with, so the affected part of the stack is tagged the same way everywhere."""

# Default labels for new projects (and backfilled onto existing ones by migration)
DEFAULT_LABELS = [
    {"name": "Frontend", "color": "#3B82F6", "sort_order": 10000},
    {"name": "Backend", "color": "#8B5CF6", "sort_order": 20000},
]


def create_default_labels(project, created_by=None, label_model=None):
    """Create the default labels on a project, skipping any it already has (name match is case-insensitive).

    ``label_model`` lets a data migration pass its historical model; views use the real one.
    """
    if label_model is None:
        from plane.db.models import Label

        label_model = Label

    existing = {
        name.lower()
        for name in label_model.objects.filter(project_id=project.id, deleted_at__isnull=True).values_list(
            "name", flat=True
        )
    }
    label_model.objects.bulk_create(
        [
            label_model(
                name=label["name"],
                color=label["color"],
                sort_order=label["sort_order"],
                project_id=project.id,
                workspace_id=project.workspace_id,
                created_by=created_by,
                updated_by=created_by,
            )
            for label in DEFAULT_LABELS
            if label["name"].lower() not in existing
        ],
        ignore_conflicts=True,
    )
