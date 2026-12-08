# Copyright (c) 2023-present Plane Software, Inc. and contributors
# SPDX-License-Identifier: AGPL-3.0-only
# See the LICENSE file for details.

"""Single place that answers "can this user see this page?".

Mirrors the rule the page views and ProjectPagePermission apply: the user must be an active
member of the project, guests only see pages they own unless the project enables
guest_view_all_features, and private pages are visible to their owner only. Comment
permissions and mention notifications go through here so page sharing can extend the rule
in one spot.
"""

from plane.db.models import Page, Project, ProjectMember

GUEST = 5


def user_can_view_page(page, user_id, project_id) -> bool:
    if not user_id or not project_id:
        return False

    role = (
        ProjectMember.objects.filter(
            project_id=project_id,
            member_id=user_id,
            is_active=True,
            project__archived_at__isnull=True,
        )
        .values_list("role", flat=True)
        .first()
    )
    if not role:
        return False

    if str(page.owned_by_id) == str(user_id):
        return True

    if role == GUEST and not Project.objects.filter(pk=project_id, guest_view_all_features=True).exists():
        return False

    return page.access == Page.PUBLIC_ACCESS
