# Copyright (c) 2023-present Plane Software, Inc. and contributors
# SPDX-License-Identifier: AGPL-3.0-only
# See the LICENSE file for details.

from django.urls import path


from plane.app.views import (
    PageViewSet,
    PageFavoriteViewSet,
    PagesDescriptionViewSet,
    PageVersionEndpoint,
    PageDuplicateEndpoint,
    PageFolderViewSet,
    PageTagEndpoint,
    PageLiveAccessEndpoint,
    PageShareEndpoint,
    PageFolderShareEndpoint,
    PageCommentEndpoint,
    PageCommentDetailEndpoint,
    PageCommentResolveEndpoint,
    PageMentionEndpoint,
)

urlpatterns = [
    path(
        "workspaces/<str:slug>/projects/<uuid:project_id>/page-tags/",
        PageTagEndpoint.as_view(),
        name="project-page-tags",
    ),
    path(
        "workspaces/<str:slug>/projects/<uuid:project_id>/page-folders/",
        PageFolderViewSet.as_view({"get": "list", "post": "create"}),
        name="project-page-folders",
    ),
    path(
        "workspaces/<str:slug>/projects/<uuid:project_id>/page-folders/<uuid:pk>/",
        PageFolderViewSet.as_view({"get": "retrieve", "patch": "partial_update", "delete": "destroy"}),
        name="project-page-folders",
    ),
    path(
        "workspaces/<str:slug>/projects/<uuid:project_id>/pages-summary/",
        PageViewSet.as_view({"get": "summary"}),
        name="project-pages-summary",
    ),
    path(
        "workspaces/<str:slug>/projects/<uuid:project_id>/pages/",
        PageViewSet.as_view({"get": "list", "post": "create"}),
        name="project-pages",
    ),
    path(
        "workspaces/<str:slug>/projects/<uuid:project_id>/pages/<uuid:page_id>/",
        PageViewSet.as_view({"get": "retrieve", "patch": "partial_update", "delete": "destroy"}),
        name="project-pages",
    ),
    # favorite pages
    path(
        "workspaces/<str:slug>/projects/<uuid:project_id>/favorite-pages/<uuid:page_id>/",
        PageFavoriteViewSet.as_view({"post": "create", "delete": "destroy"}),
        name="user-favorite-pages",
    ),
    # archived pages
    path(
        "workspaces/<str:slug>/projects/<uuid:project_id>/pages/<uuid:page_id>/archive/",
        PageViewSet.as_view({"post": "archive", "delete": "unarchive"}),
        name="project-page-archive-unarchive",
    ),
    # lock and unlock
    path(
        "workspaces/<str:slug>/projects/<uuid:project_id>/pages/<uuid:page_id>/lock/",
        PageViewSet.as_view({"post": "lock", "delete": "unlock"}),
        name="project-pages-lock-unlock",
    ),
    # private and public page
    path(
        "workspaces/<str:slug>/projects/<uuid:project_id>/pages/<uuid:page_id>/access/",
        PageViewSet.as_view({"post": "access"}),
        name="project-pages-access",
    ),
    path(
        "workspaces/<str:slug>/projects/<uuid:project_id>/pages/<uuid:page_id>/description/",
        PagesDescriptionViewSet.as_view({"get": "retrieve", "patch": "partial_update"}),
        name="page-description",
    ),
    path(
        "workspaces/<str:slug>/projects/<uuid:project_id>/pages/<uuid:page_id>/versions/",
        PageVersionEndpoint.as_view(),
        name="page-versions",
    ),
    path(
        "workspaces/<str:slug>/projects/<uuid:project_id>/pages/<uuid:page_id>/versions/<uuid:pk>/",
        PageVersionEndpoint.as_view(),
        name="page-versions",
    ),
    path(
        "workspaces/<str:slug>/projects/<uuid:project_id>/pages/<uuid:page_id>/duplicate/",
        PageDuplicateEndpoint.as_view(),
        name="page-duplicate",
    ),
    # page comments
    path(
        "workspaces/<str:slug>/projects/<uuid:project_id>/pages/<uuid:page_id>/comments/",
        PageCommentEndpoint.as_view(),
        name="page-comments",
    ),
    path(
        "workspaces/<str:slug>/projects/<uuid:project_id>/pages/<uuid:page_id>/comments/<uuid:comment_id>/",
        PageCommentDetailEndpoint.as_view(),
        name="page-comment-detail",
    ),
    path(
        "workspaces/<str:slug>/projects/<uuid:project_id>/pages/<uuid:page_id>/comments/<uuid:comment_id>/resolve/",
        PageCommentResolveEndpoint.as_view(),
        name="page-comment-resolve",
    ),
    # users mentioned in the page (used by the live server)
    path(
        "workspaces/<str:slug>/projects/<uuid:project_id>/pages/<uuid:page_id>/mentions/",
        PageMentionEndpoint.as_view(),
        name="page-mentions",
    ),
    # live server per-connection access check
    path(
        "workspaces/<str:slug>/pages/<uuid:page_id>/live-access/",
        PageLiveAccessEndpoint.as_view(),
        name="page-live-access",
    ),
    # sharing private pages and folders with project members
    path(
        "workspaces/<str:slug>/projects/<uuid:project_id>/pages/<uuid:page_id>/shares/",
        PageShareEndpoint.as_view(),
        name="page-shares",
    ),
    path(
        "workspaces/<str:slug>/projects/<uuid:project_id>/pages/<uuid:page_id>/shares/<uuid:pk>/",
        PageShareEndpoint.as_view(),
        name="page-shares",
    ),
    path(
        "workspaces/<str:slug>/projects/<uuid:project_id>/page-folders/<uuid:folder_id>/shares/",
        PageFolderShareEndpoint.as_view(),
        name="page-folder-shares",
    ),
    path(
        "workspaces/<str:slug>/projects/<uuid:project_id>/page-folders/<uuid:folder_id>/shares/<uuid:pk>/",
        PageFolderShareEndpoint.as_view(),
        name="page-folder-shares",
    ),
]
