# Copyright (c) 2023-present Plane Software, Inc. and contributors
# SPDX-License-Identifier: AGPL-3.0-only
# See the LICENSE file for details.

import uuid

from django.conf import settings
from django.utils import timezone

# Django imports
from django.contrib.postgres.fields import ArrayField
from django.db import models

# Module imports
from plane.utils.html_processor import strip_tags

from .base import BaseModel
from .project import ProjectBaseModel


def get_view_props():
    return {"full_width": False}


class Page(BaseModel):
    PRIVATE_ACCESS = 1
    PUBLIC_ACCESS = 0
    DEFAULT_SORT_ORDER = 65535

    ACCESS_CHOICES = ((PRIVATE_ACCESS, "Private"), (PUBLIC_ACCESS, "Public"))

    workspace = models.ForeignKey("db.Workspace", on_delete=models.CASCADE, related_name="pages")
    name = models.TextField(blank=True)
    description_json = models.JSONField(default=dict, blank=True)
    description_binary = models.BinaryField(null=True)
    description_html = models.TextField(blank=True, default="<p></p>")
    description_stripped = models.TextField(blank=True, null=True)
    owned_by = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="pages")
    access = models.PositiveSmallIntegerField(choices=((0, "Public"), (1, "Private")), default=0)
    color = models.CharField(max_length=255, blank=True)
    labels = models.ManyToManyField("db.Label", blank=True, related_name="pages", through="db.PageLabel")
    parent = models.ForeignKey(
        "self",
        on_delete=models.CASCADE,
        null=True,
        blank=True,
        related_name="child_page",
    )
    archived_at = models.DateField(null=True)
    is_locked = models.BooleanField(default=False)
    view_props = models.JSONField(default=get_view_props)
    logo_props = models.JSONField(default=dict)
    is_global = models.BooleanField(default=False)
    projects = models.ManyToManyField("db.Project", related_name="pages", through="db.ProjectPage")
    moved_to_page = models.UUIDField(null=True, blank=True)
    moved_to_project = models.UUIDField(null=True, blank=True)
    sort_order = models.FloatField(default=DEFAULT_SORT_ORDER)
    # Directory-style grouping; null means the page sits at the project root
    folder = models.ForeignKey(
        "db.PageFolder",
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="pages",
    )
    # Free-form strings for grouping and finding pages; normalised by normalize_page_tags
    tags = ArrayField(models.CharField(max_length=50), default=list, blank=True)

    external_id = models.CharField(max_length=255, null=True, blank=True)
    external_source = models.CharField(max_length=255, null=True, blank=True)

    class Meta:
        verbose_name = "Page"
        verbose_name_plural = "Pages"
        db_table = "pages"
        ordering = ("-created_at",)

    def __str__(self):
        """Return owner email and page name"""
        return f"{self.owned_by.email} <{self.name}>"

    def save(self, *args, **kwargs):
        # Strip the html tags using html parser
        self.description_stripped = (
            None
            if (self.description_html == "" or self.description_html is None)
            else strip_tags(self.description_html)
        )
        super(Page, self).save(*args, **kwargs)


MAX_PAGE_TAGS = 20
MAX_PAGE_TAG_LENGTH = 50


def normalize_page_tags(tags):
    """Trim, drop empties and de-duplicate case-insensitively, keeping first spelling and order."""
    seen = set()
    result = []
    for tag in tags or []:
        value = " ".join(str(tag).split())
        if value and value.lower() not in seen:
            seen.add(value.lower())
            result.append(value)
    return result


class PageLog(BaseModel):
    TYPE_CHOICES = (
        ("to_do", "To Do"),
        ("issue", "issue"),
        ("image", "Image"),
        ("video", "Video"),
        ("file", "File"),
        ("link", "Link"),
        ("cycle", "Cycle"),
        ("module", "Module"),
        ("back_link", "Back Link"),
        ("forward_link", "Forward Link"),
        ("page_mention", "Page Mention"),
        ("user_mention", "User Mention"),
    )
    transaction = models.UUIDField(default=uuid.uuid4)
    page = models.ForeignKey(Page, related_name="page_log", on_delete=models.CASCADE)
    entity_identifier = models.UUIDField(null=True, blank=True)
    entity_name = models.CharField(max_length=30, verbose_name="Transaction Type")
    entity_type = models.CharField(max_length=30, verbose_name="Entity Type", null=True, blank=True)
    workspace = models.ForeignKey("db.Workspace", on_delete=models.CASCADE, related_name="workspace_page_log")

    class Meta:
        unique_together = ["page", "transaction"]
        verbose_name = "Page Log"
        verbose_name_plural = "Page Logs"
        db_table = "page_logs"
        ordering = ("-created_at",)
        indexes = [
            models.Index(fields=["entity_type"], name="pagelog_entity_type_idx"),
            models.Index(fields=["entity_identifier"], name="pagelog_entity_id_idx"),
            models.Index(fields=["entity_name"], name="pagelog_entity_name_idx"),
            models.Index(fields=["entity_type", "entity_identifier"], name="pagelog_type_id_idx"),
            models.Index(fields=["entity_name", "entity_identifier"], name="pagelog_name_id_idx"),
        ]

    def __str__(self):
        return f"{self.page.name} {self.entity_name}"


class PageLabel(BaseModel):
    label = models.ForeignKey("db.Label", on_delete=models.CASCADE, related_name="page_labels")
    page = models.ForeignKey("db.Page", on_delete=models.CASCADE, related_name="page_labels")
    workspace = models.ForeignKey("db.Workspace", on_delete=models.CASCADE, related_name="workspace_page_label")

    class Meta:
        verbose_name = "Page Label"
        verbose_name_plural = "Page Labels"
        db_table = "page_labels"
        ordering = ("-created_at",)

    def __str__(self):
        return f"{self.page.name} {self.label.name}"


class PageFolder(BaseModel):
    """A project-scoped folder for pages; folders nest via parent."""

    DEFAULT_SORT_ORDER = 65535

    workspace = models.ForeignKey("db.Workspace", on_delete=models.CASCADE, related_name="page_folders")
    project = models.ForeignKey("db.Project", on_delete=models.CASCADE, related_name="page_folders")
    name = models.CharField(max_length=255)
    parent = models.ForeignKey(
        "self",
        on_delete=models.CASCADE,
        null=True,
        blank=True,
        related_name="child_folders",
    )
    logo_props = models.JSONField(default=dict, blank=True)
    sort_order = models.FloatField(default=DEFAULT_SORT_ORDER)

    class Meta:
        verbose_name = "Page Folder"
        verbose_name_plural = "Page Folders"
        db_table = "page_folders"
        ordering = ("name",)

    def __str__(self):
        return f"{self.project_id} <{self.name}>"

    def descendant_ids(self):
        """Ids of this folder and every folder nested under it."""
        ids = [self.id]
        frontier = [self.id]
        while frontier:
            frontier = list(
                PageFolder.objects.filter(parent_id__in=frontier, project_id=self.project_id).values_list(
                    "id", flat=True
                )
            )
            ids.extend(frontier)
        return ids


class PageShare(BaseModel):
    """
    Grants one project member access to a private page, or to every page inside a folder
    and its sub folders. Exactly one of `page` / `folder` is set.
    """

    ROLE_VIEWER = "viewer"
    ROLE_EDITOR = "editor"
    ROLE_CHOICES = ((ROLE_VIEWER, "Viewer"), (ROLE_EDITOR, "Editor"))

    workspace = models.ForeignKey("db.Workspace", on_delete=models.CASCADE, related_name="page_shares")
    project = models.ForeignKey("db.Project", on_delete=models.CASCADE, related_name="page_shares")
    page = models.ForeignKey("db.Page", on_delete=models.CASCADE, null=True, blank=True, related_name="shares")
    folder = models.ForeignKey("db.PageFolder", on_delete=models.CASCADE, null=True, blank=True, related_name="shares")
    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="page_shares")
    role = models.CharField(max_length=20, choices=ROLE_CHOICES, default=ROLE_VIEWER)

    class Meta:
        verbose_name = "Page Share"
        verbose_name_plural = "Page Shares"
        db_table = "page_shares"
        ordering = ("created_at",)
        constraints = [
            models.CheckConstraint(
                condition=(
                    models.Q(page__isnull=False, folder__isnull=True)
                    | models.Q(page__isnull=True, folder__isnull=False)
                ),
                name="page_share_page_xor_folder",
            ),
            models.UniqueConstraint(
                fields=["page", "user"],
                condition=models.Q(page__isnull=False, deleted_at__isnull=True),
                name="page_share_unique_page_user_when_deleted_at_null",
            ),
            models.UniqueConstraint(
                fields=["folder", "user"],
                condition=models.Q(folder__isnull=False, deleted_at__isnull=True),
                name="page_share_unique_folder_user_when_deleted_at_null",
            ),
        ]
        indexes = [models.Index(fields=["user", "page"], name="page_share_user_page_idx")]

    def __str__(self):
        return f"{self.user_id} {self.role} <{self.page_id or self.folder_id}>"


class PageShareLog(BaseModel):
    """Audit trail of share changes: who (created_by) granted, changed or revoked whose access, and when."""

    ACTION_GRANTED = "granted"
    ACTION_ROLE_CHANGED = "role_changed"
    ACTION_REVOKED = "revoked"
    ACTION_CHOICES = (
        (ACTION_GRANTED, "Granted"),
        (ACTION_ROLE_CHANGED, "Role changed"),
        (ACTION_REVOKED, "Revoked"),
    )

    workspace = models.ForeignKey("db.Workspace", on_delete=models.CASCADE, related_name="page_share_logs")
    project = models.ForeignKey("db.Project", on_delete=models.CASCADE, related_name="page_share_logs")
    page = models.ForeignKey("db.Page", on_delete=models.CASCADE, null=True, blank=True, related_name="share_logs")
    folder = models.ForeignKey(
        "db.PageFolder", on_delete=models.CASCADE, null=True, blank=True, related_name="share_logs"
    )
    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="page_share_logs")
    action = models.CharField(max_length=20, choices=ACTION_CHOICES)
    old_role = models.CharField(max_length=20, null=True, blank=True)
    new_role = models.CharField(max_length=20, null=True, blank=True)

    class Meta:
        verbose_name = "Page Share Log"
        verbose_name_plural = "Page Share Logs"
        db_table = "page_share_logs"
        ordering = ("-created_at",)

    def __str__(self):
        return f"{self.action} {self.user_id} <{self.page_id or self.folder_id}>"


class ProjectPage(BaseModel):
    project = models.ForeignKey("db.Project", on_delete=models.CASCADE, related_name="project_pages")
    page = models.ForeignKey("db.Page", on_delete=models.CASCADE, related_name="project_pages")
    workspace = models.ForeignKey("db.Workspace", on_delete=models.CASCADE, related_name="project_pages")

    class Meta:
        unique_together = ["project", "page", "deleted_at"]
        constraints = [
            models.UniqueConstraint(
                fields=["project", "page"],
                condition=models.Q(deleted_at__isnull=True),
                name="project_page_unique_project_page_when_deleted_at_null",
            )
        ]
        verbose_name = "Project Page"
        verbose_name_plural = "Project Pages"
        db_table = "project_pages"
        ordering = ("-created_at",)

    def __str__(self):
        return f"{self.project.name} {self.page.name}"


class PageVersion(BaseModel):
    workspace = models.ForeignKey("db.Workspace", on_delete=models.CASCADE, related_name="page_versions")
    page = models.ForeignKey("db.Page", on_delete=models.CASCADE, related_name="page_versions")
    last_saved_at = models.DateTimeField(default=timezone.now)
    owned_by = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="page_versions")
    description_binary = models.BinaryField(null=True)
    description_html = models.TextField(blank=True, default="<p></p>")
    description_stripped = models.TextField(blank=True, null=True)
    description_json = models.JSONField(default=dict, blank=True)
    sub_pages_data = models.JSONField(default=dict, blank=True)

    class Meta:
        verbose_name = "Page Version"
        verbose_name_plural = "Page Versions"
        db_table = "page_versions"
        ordering = ("-created_at",)

    def save(self, *args, **kwargs):
        # Strip the html tags using html parser
        self.description_stripped = (
            None
            if (self.description_html == "" or self.description_html is None)
            else strip_tags(self.description_html)
        )
        super(PageVersion, self).save(*args, **kwargs)


class PageComment(ProjectBaseModel):
    """A comment on a page. Root comments (parent is null) start a thread; replies point at the root.

    A thread may be anchored to a range of the page: `anchor_id` is the id carried by the comment
    mark in the collaborative document and `anchor_text` is a snapshot of the text it covered.
    Resolution lives on the thread root.
    """

    page = models.ForeignKey(Page, on_delete=models.CASCADE, related_name="page_comments")
    parent = models.ForeignKey(
        "self",
        on_delete=models.CASCADE,
        null=True,
        blank=True,
        related_name="replies",
    )
    comment_html = models.TextField(blank=True, default="<p></p>")
    comment_json = models.JSONField(blank=True, default=dict)
    comment_stripped = models.TextField(blank=True, default="")
    actor = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="page_comments",
        null=True,
    )
    edited_at = models.DateTimeField(null=True, blank=True)
    resolved_at = models.DateTimeField(null=True, blank=True)
    resolved_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        related_name="resolved_page_comments",
        null=True,
        blank=True,
    )
    anchor_id = models.CharField(max_length=64, null=True, blank=True)
    anchor_text = models.TextField(null=True, blank=True)

    class Meta:
        verbose_name = "Page Comment"
        verbose_name_plural = "Page Comments"
        db_table = "page_comments"
        ordering = ("created_at",)
        indexes = [
            models.Index(fields=["page", "parent"], name="page_comment_page_parent_idx"),
        ]

    def __str__(self):
        return f"{self.page_id} <{self.id}>"

    def save(self, *args, **kwargs):
        self.comment_stripped = strip_tags(self.comment_html) if self.comment_html else ""
        super(PageComment, self).save(*args, **kwargs)
