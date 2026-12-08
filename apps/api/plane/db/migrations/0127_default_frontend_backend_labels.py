# Copyright (c) 2023-present Plane Software, Inc. and contributors
# SPDX-License-Identifier: AGPL-3.0-only
# See the LICENSE file for details.

from django.db import migrations


def add_default_labels(apps, schema_editor):
    from plane.utils.default_labels import create_default_labels

    Project = apps.get_model("db", "Project")
    Label = apps.get_model("db", "Label")
    for project in Project.objects.filter(deleted_at__isnull=True).only("id", "workspace_id").iterator():
        create_default_labels(project, label_model=Label)


class Migration(migrations.Migration):
    dependencies = [
        ("db", "0126_merge_20261123_1719"),
    ]

    operations = [
        migrations.RunPython(add_default_labels, migrations.RunPython.noop),
    ]
