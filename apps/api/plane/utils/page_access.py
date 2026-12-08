# Copyright (c) 2023-present Plane Software, Inc. and contributors
# SPDX-License-Identifier: AGPL-3.0-only
# See the LICENSE file for details.

"""
Who may see and edit a page.

A page is visible to a project member when they own it, when it is public (guests also need
the project's guest_view_all_features), or when it is shared with them directly or through a
share on its folder or any ancestor folder. The effective role is the strongest of those
grants; guests never edit pages they do not own.
"""

# Django imports
from django.db.models import Q
from django.db.models.expressions import RawSQL

# Module imports
from plane.db.models import Page, PageFolder, PageShare, Project, ProjectMember

ROLE_VIEWER = PageShare.ROLE_VIEWER
ROLE_EDITOR = PageShare.ROLE_EDITOR
ROLE_OWNER = "owner"

# Project member roles (plane.app.permissions.ROLE); not imported so the permission classes can use this module
ADMIN = 20
MEMBER = 15
GUEST = 5

_ROLE_RANK = {None: 0, ROLE_VIEWER: 1, ROLE_EDITOR: 2, ROLE_OWNER: 3}

# Pages shared with a user directly, plus every page in a shared folder or one of its sub folders
_SHARED_PAGE_IDS_SQL = """
SELECT ps.page_id FROM page_shares ps
WHERE ps.user_id = %s AND ps.page_id IS NOT NULL AND ps.deleted_at IS NULL
UNION
SELECT p.id FROM pages p
WHERE p.deleted_at IS NULL AND p.folder_id IN (
    WITH RECURSIVE shared_folders AS (
        SELECT fs.folder_id AS id FROM page_shares fs
        WHERE fs.user_id = %s AND fs.folder_id IS NOT NULL AND fs.deleted_at IS NULL
        UNION
        SELECT f.id FROM page_folders f JOIN shared_folders sf ON f.parent_id = sf.id
        WHERE f.deleted_at IS NULL
    )
    SELECT id FROM shared_folders
)
"""


def strongest_role(*roles):
    """The highest ranked of the given roles (None when there are none)."""
    best = None
    for role in roles:
        if _ROLE_RANK.get(role, 0) > _ROLE_RANK.get(best, 0):
            best = role
    return best


def shared_page_ids(user_id):
    """Subquery of the ids of pages shared with the user, for `id__in`."""
    return RawSQL(_SHARED_PAGE_IDS_SQL, [str(user_id), str(user_id)])


def visible_pages_q(user, restricted_guest=False):
    """
    Q for the pages `user` may see. `restricted_guest` is a guest of a project without
    guest_view_all_features: they lose public pages but keep their own and shared ones.
    """
    q = Q(owned_by=user) | Q(id__in=shared_page_ids(user.id))
    if not restricted_guest:
        q |= Q(access=Page.PUBLIC_ACCESS)
    return q


def is_restricted_guest(user, project_id):
    """True for a guest of a project that does not enable guest_view_all_features."""
    return (
        ProjectMember.objects.filter(project_id=project_id, member=user, role=GUEST, is_active=True).exists()
        and not Project.objects.filter(pk=project_id, guest_view_all_features=True).exists()
    )


def folder_ancestor_ids(folder_id):
    """Ids of the folder and every folder above it."""
    ids = []
    seen = set()
    while folder_id and folder_id not in seen:
        seen.add(folder_id)
        ids.append(folder_id)
        folder_id = PageFolder.objects.filter(pk=folder_id).values_list("parent_id", flat=True).first()
    return ids


def get_page_share_role(page, user):
    """The user's strongest share role on `page`, from direct and inherited folder shares."""
    folder_ids = folder_ancestor_ids(page.folder_id) if page.folder_id else []
    roles = PageShare.objects.filter(user=user).filter(Q(page_id=page.id) | Q(folder_id__in=folder_ids))
    return strongest_role(*roles.values_list("role", flat=True))


def get_page_share_roles(user, pages):
    """{page_id: role} for the pages in `pages` that are shared with the user (one pass for a list)."""
    page_ids = [page.id for page in pages]
    roles = {}
    for page_id, role in PageShare.objects.filter(user=user, page_id__in=page_ids).values_list("page_id", "role"):
        roles[page_id] = strongest_role(roles.get(page_id), role)

    folder_shares = list(
        PageShare.objects.filter(user=user, folder__isnull=False).values_list("folder_id", "folder__project_id", "role")
    )
    if folder_shares:
        # propagate each folder share down its subtree
        folder_roles = {}
        for project_id in {project_id for _, project_id, _ in folder_shares}:
            children = {}
            for folder_id, parent_id in PageFolder.objects.filter(project_id=project_id).values_list("id", "parent_id"):
                children.setdefault(parent_id, []).append(folder_id)
            for root_id, share_project_id, role in folder_shares:
                if share_project_id != project_id:
                    continue
                frontier = [root_id]
                while frontier:
                    folder_id = frontier.pop()
                    folder_roles[folder_id] = strongest_role(folder_roles.get(folder_id), role)
                    frontier.extend(children.get(folder_id, []))
        for page in pages:
            if page.folder_id in folder_roles:
                roles[page.id] = strongest_role(roles.get(page.id), folder_roles[page.folder_id])
    return roles


def resolve_page_role(page, user_id, member_role, guest_view_all_features, share_role):
    """Combine ownership, public access and shares into the user's effective role on a page."""
    if page.owned_by_id == user_id:
        return ROLE_OWNER
    public_role = None
    if page.access == Page.PUBLIC_ACCESS and member_role is not None:
        if member_role >= MEMBER:
            public_role = ROLE_EDITOR
        elif guest_view_all_features:
            public_role = ROLE_VIEWER
    role = strongest_role(public_role, share_role)
    # guests never edit pages they do not own
    if role == ROLE_EDITOR and (member_role is None or member_role < MEMBER):
        role = ROLE_VIEWER
    return role


def _project_context(user, project_id):
    member_role = (
        ProjectMember.objects.filter(project_id=project_id, member=user, is_active=True)
        .values_list("role", flat=True)
        .first()
    )
    guest_view_all = Project.objects.filter(pk=project_id, guest_view_all_features=True).exists()
    return member_role, guest_view_all


def get_page_role(page, user, project_id):
    """The user's effective role on one page in a project: owner, editor, viewer or None."""
    member_role, guest_view_all = _project_context(user, project_id)
    if member_role is None:
        return None
    return resolve_page_role(page, user.id, member_role, guest_view_all, get_page_share_role(page, user))


def get_page_roles(user, project_id, pages):
    """{page_id: effective role} for a list of pages in a project."""
    member_role, guest_view_all = _project_context(user, project_id)
    if member_role is None:
        return {page.id: None for page in pages}
    share_roles = get_page_share_roles(user, pages)
    return {
        page.id: resolve_page_role(page, user.id, member_role, guest_view_all, share_roles.get(page.id))
        for page in pages
    }


def can_manage_page_shares(user, project_id, owner_id):
    """The owner of the page (or the folder's creator) and project admins manage shares."""
    if owner_id and owner_id == user.id:
        return True
    return ProjectMember.objects.filter(project_id=project_id, member=user, role=ADMIN, is_active=True).exists()


def user_can_view_page(page, user_id, project_id) -> bool:
    """Whether a user (by id) can see a page in a project: owner, public to members, or shared.

    Comment permissions and page mention notifications go through here, so they follow the same
    rule as the page views, including folder-inherited shares.
    """
    if not user_id or not project_id:
        return False
    if Project.objects.filter(pk=project_id, archived_at__isnull=False).exists():
        return False
    from plane.db.models import User

    user = User.objects.filter(pk=user_id).first()
    if user is None:
        return False
    return get_page_role(page, user, project_id) is not None
