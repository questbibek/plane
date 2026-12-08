# Hand-written for the page sharing feature; the integrator renumbers it and regenerates the lockfile.

from django.conf import settings
from django.db import migrations, models
import django.db.models.deletion
import uuid


def _audit_fields():
    return [
        ("created_at", models.DateTimeField(auto_now_add=True, verbose_name="Created At")),
        ("updated_at", models.DateTimeField(auto_now=True, verbose_name="Last Modified At")),
        ("deleted_at", models.DateTimeField(blank=True, null=True, verbose_name="Deleted At")),
        (
            "id",
            models.UUIDField(
                db_index=True, default=uuid.uuid4, editable=False, primary_key=True, serialize=False, unique=True
            ),
        ),
        (
            "created_by",
            models.ForeignKey(
                null=True,
                on_delete=django.db.models.deletion.SET_NULL,
                related_name="%(class)s_created_by",
                to=settings.AUTH_USER_MODEL,
                verbose_name="Created By",
            ),
        ),
        (
            "updated_by",
            models.ForeignKey(
                null=True,
                on_delete=django.db.models.deletion.SET_NULL,
                related_name="%(class)s_updated_by",
                to=settings.AUTH_USER_MODEL,
                verbose_name="Last Modified By",
            ),
        ),
    ]


class Migration(migrations.Migration):
    dependencies = [
        ("db", "0127_default_frontend_backend_labels"),
    ]

    operations = [
        migrations.CreateModel(
            name="PageShare",
            fields=[
                *_audit_fields(),
                (
                    "role",
                    models.CharField(
                        choices=[("viewer", "Viewer"), ("editor", "Editor")], default="viewer", max_length=20
                    ),
                ),
                (
                    "folder",
                    models.ForeignKey(
                        blank=True,
                        null=True,
                        on_delete=django.db.models.deletion.CASCADE,
                        related_name="shares",
                        to="db.pagefolder",
                    ),
                ),
                (
                    "page",
                    models.ForeignKey(
                        blank=True,
                        null=True,
                        on_delete=django.db.models.deletion.CASCADE,
                        related_name="shares",
                        to="db.page",
                    ),
                ),
                (
                    "project",
                    models.ForeignKey(
                        on_delete=django.db.models.deletion.CASCADE, related_name="page_shares", to="db.project"
                    ),
                ),
                (
                    "user",
                    models.ForeignKey(
                        on_delete=django.db.models.deletion.CASCADE,
                        related_name="page_shares",
                        to=settings.AUTH_USER_MODEL,
                    ),
                ),
                (
                    "workspace",
                    models.ForeignKey(
                        on_delete=django.db.models.deletion.CASCADE, related_name="page_shares", to="db.workspace"
                    ),
                ),
            ],
            options={
                "verbose_name": "Page Share",
                "verbose_name_plural": "Page Shares",
                "db_table": "page_shares",
                "ordering": ("created_at",),
            },
        ),
        migrations.CreateModel(
            name="PageShareLog",
            fields=[
                *_audit_fields(),
                (
                    "action",
                    models.CharField(
                        choices=[("granted", "Granted"), ("role_changed", "Role changed"), ("revoked", "Revoked")],
                        max_length=20,
                    ),
                ),
                ("old_role", models.CharField(blank=True, max_length=20, null=True)),
                ("new_role", models.CharField(blank=True, max_length=20, null=True)),
                (
                    "folder",
                    models.ForeignKey(
                        blank=True,
                        null=True,
                        on_delete=django.db.models.deletion.CASCADE,
                        related_name="share_logs",
                        to="db.pagefolder",
                    ),
                ),
                (
                    "page",
                    models.ForeignKey(
                        blank=True,
                        null=True,
                        on_delete=django.db.models.deletion.CASCADE,
                        related_name="share_logs",
                        to="db.page",
                    ),
                ),
                (
                    "project",
                    models.ForeignKey(
                        on_delete=django.db.models.deletion.CASCADE, related_name="page_share_logs", to="db.project"
                    ),
                ),
                (
                    "user",
                    models.ForeignKey(
                        on_delete=django.db.models.deletion.CASCADE,
                        related_name="page_share_logs",
                        to=settings.AUTH_USER_MODEL,
                    ),
                ),
                (
                    "workspace",
                    models.ForeignKey(
                        on_delete=django.db.models.deletion.CASCADE,
                        related_name="page_share_logs",
                        to="db.workspace",
                    ),
                ),
            ],
            options={
                "verbose_name": "Page Share Log",
                "verbose_name_plural": "Page Share Logs",
                "db_table": "page_share_logs",
                "ordering": ("-created_at",),
            },
        ),
        migrations.AddConstraint(
            model_name="pageshare",
            constraint=models.CheckConstraint(
                condition=models.Q(
                    models.Q(("folder__isnull", True), ("page__isnull", False)),
                    models.Q(("folder__isnull", False), ("page__isnull", True)),
                    _connector="OR",
                ),
                name="page_share_page_xor_folder",
            ),
        ),
        migrations.AddConstraint(
            model_name="pageshare",
            constraint=models.UniqueConstraint(
                condition=models.Q(("deleted_at__isnull", True), ("page__isnull", False)),
                fields=("page", "user"),
                name="page_share_unique_page_user_when_deleted_at_null",
            ),
        ),
        migrations.AddConstraint(
            model_name="pageshare",
            constraint=models.UniqueConstraint(
                condition=models.Q(("deleted_at__isnull", True), ("folder__isnull", False)),
                fields=("folder", "user"),
                name="page_share_unique_folder_user_when_deleted_at_null",
            ),
        ),
        migrations.AddIndex(
            model_name="pageshare",
            index=models.Index(fields=["user", "page"], name="page_share_user_page_idx"),
        ),
    ]
