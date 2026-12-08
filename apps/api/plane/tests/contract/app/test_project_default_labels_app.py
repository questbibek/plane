# Copyright (c) 2023-present Plane Software, Inc. and contributors
# SPDX-License-Identifier: AGPL-3.0-only
# See the LICENSE file for details.

import pytest
from rest_framework import status

from plane.db.models import Label, Project
from plane.utils.default_labels import create_default_labels


@pytest.fixture
def project(db, workspace):
    return Project.objects.create(name="Existing", identifier="EXI", workspace=workspace)


@pytest.mark.contract
class TestProjectDefaultLabels:
    @pytest.mark.django_db
    def test_new_project_gets_frontend_and_backend_labels(self, session_client, workspace):
        response = session_client.post(
            f"/api/workspaces/{workspace.slug}/projects/",
            {"name": "Label Defaults", "identifier": "LBD"},
            format="json",
        )
        assert response.status_code == status.HTTP_201_CREATED

        project = Project.objects.get(name="Label Defaults")
        names = set(Label.objects.filter(project=project).values_list("name", flat=True))
        assert {"Frontend", "Backend"} <= names

    @pytest.mark.django_db
    def test_backfill_skips_labels_the_project_already_has(self, workspace, project):
        # an existing label with different casing must not be duplicated
        Label.objects.create(name="frontend", project=project, workspace=workspace)

        create_default_labels(project)
        create_default_labels(project)  # idempotent

        names = list(Label.objects.filter(project=project).values_list("name", flat=True))
        assert sorted(n.lower() for n in names) == ["backend", "frontend"]
