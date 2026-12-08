# Copyright (c) 2023-present Plane Software, Inc. and contributors
# SPDX-License-Identifier: AGPL-3.0-only
# See the LICENSE file for details.

"""Run the 0130 data migration against real rows with the historical (migration-time) models.

The suite runs with --nomigrations, so migrations never execute in tests. 0130 shipped calling
``Issue.objects`` (absent on the historical model) and failed on the first production database
that had projects; this test exercises those code paths.
"""

import importlib

import pytest
from django.db import connection
from django.db.migrations.loader import MigrationLoader
from django.utils import timezone

from plane.db.models import Issue, IssueLabel, IssueType, Label, Project, ProjectIssueType, State

migration_0130 = importlib.import_module("plane.db.migrations.0130_work_item_types")


def historical_apps(settings):
    # the suite runs with --nomigrations, which hides the migration modules from the loader
    settings.MIGRATION_MODULES = {}
    loader = MigrationLoader(connection)
    return loader.project_state(("db", "0129_page_comments")).apps


@pytest.mark.unit
@pytest.mark.django_db
def test_backfill_types_existing_work_items(workspace, settings):
    project = Project.objects.create(name="Legacy", identifier="LEG", workspace=workspace)
    state = State.objects.create(name="Todo", project=project, workspace=workspace, group="unstarted")
    bug_label = Label.objects.create(name="bug", project=project, workspace=workspace)

    plain = Issue.objects.create(name="Plain", project=project, workspace=workspace, state=state)
    bug = Issue.objects.create(name="Crash", project=project, workspace=workspace, state=state)
    archived = Issue.objects.create(name="Old", project=project, workspace=workspace, state=state)
    IssueLabel.objects.create(issue=bug, label=bug_label, project=project, workspace=workspace)
    # archived items are hidden by Issue.issue_objects; the backfill must still type them
    Issue.all_objects.filter(pk=archived.pk).update(archived_at=timezone.now())
    # start from the pre-0130 state: no types anywhere
    Issue.all_objects.filter(project=project).update(type=None)
    ProjectIssueType.all_objects.filter(project=project).delete()

    migration_0130.backfill_work_item_types(historical_apps(settings), None)

    types = {
        link.issue_type.name: link.issue_type_id
        for link in ProjectIssueType.objects.filter(project=project).select_related("issue_type")
    }
    assert set(types) == {"Task", "Bug", "Improvement", "New Feature"}
    assert IssueType.objects.get(pk=types["Task"]).is_default

    typed = dict(Issue.all_objects.filter(project=project).values_list("id", "type_id"))
    assert typed[plain.id] == types["Task"]
    assert typed[archived.id] == types["Task"]
    assert typed[bug.id] == types["Bug"]
    # the Bug label is kept
    assert IssueLabel.objects.filter(issue=bug, label=bug_label).exists()

    # running it again changes nothing and adds no duplicate types
    migration_0130.backfill_work_item_types(historical_apps(settings), None)
    assert ProjectIssueType.objects.filter(project=project).count() == 4
