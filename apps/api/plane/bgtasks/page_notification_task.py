# Copyright (c) 2023-present Plane Software, Inc. and contributors
# SPDX-License-Identifier: AGPL-3.0-only
# See the LICENSE file for details.

"""In-app notifications for @mentions on pages and in page comments."""

# Third party imports
from celery import shared_task

# Module imports
from plane.bgtasks.notification_task import extract_comment_mentions
from plane.db.models import Notification, Page, PageComment, ProjectPage, User
from plane.utils.exception_logger import log_exception
from plane.utils.page_access import user_can_view_page

PAGE_MENTION_SENDER = "in_app:page:mentioned"
PAGE_COMMENT_MENTION_SENDER = "in_app:page_comment:mentioned"


def get_new_user_mentions(new_html, old_html):
    """User ids mentioned in new_html that were not mentioned in old_html."""
    newer = extract_comment_mentions(new_html or "")
    older = set(extract_comment_mentions(old_html)) if old_html else set()
    return [mention for mention in newer if mention not in older]


def _project_for_receiver(page, project_ids, receiver_id):
    """First project of the page in which the receiver can see it, or None."""
    for project_id in project_ids:
        if user_can_view_page(page, receiver_id, project_id):
            return project_id
    return None


def _page_data(page, project_id):
    return {"id": str(page.id), "name": page.name or "", "project_id": str(project_id)}


def create_page_mention_notifications(page, new_html, old_html, actor_id, comment=None):
    """Notify users newly mentioned in a page description or comment.

    Skips the actor, unknown users and anyone who cannot see the page. Returns the notifications created.
    """
    mentions = [m for m in get_new_user_mentions(new_html, old_html) if str(m) != str(actor_id)]
    if not mentions:
        return []

    valid_ids = {str(uid) for uid in User.objects.filter(pk__in=mentions, is_active=True).values_list("id", flat=True)}
    if comment is not None:
        project_ids = [comment.project_id]
    else:
        project_ids = list(
            ProjectPage.objects.filter(page_id=page.id, deleted_at__isnull=True).values_list("project_id", flat=True)
        )

    notifications = []
    for receiver_id in mentions:
        if receiver_id not in valid_ids:
            continue
        project_id = _project_for_receiver(page, project_ids, receiver_id)
        if project_id is None:
            continue

        data = {"page": _page_data(page, project_id)}
        if comment is not None:
            thread_id = comment.parent_id or comment.id
            data["page_comment"] = {
                "id": str(comment.id),
                "thread_id": str(thread_id),
                "comment_stripped": (comment.comment_stripped or "")[:200],
            }
            title = "mentioned you in a comment on a page"
            sender = PAGE_COMMENT_MENTION_SENDER
        else:
            title = "mentioned you on a page"
            sender = PAGE_MENTION_SENDER

        notifications.append(
            Notification(
                workspace_id=page.workspace_id,
                project_id=project_id,
                sender=sender,
                triggered_by_id=actor_id,
                receiver_id=receiver_id,
                entity_identifier=page.id,
                entity_name="page",
                title=title,
                data=data,
            )
        )

    if notifications:
        Notification.objects.bulk_create(notifications, batch_size=100)
    return notifications


@shared_task
def page_comment_mention_notifications(comment_id, new_html, old_html, actor_id):
    try:
        comment = PageComment.objects.select_related("page").get(pk=comment_id)
        create_page_mention_notifications(comment.page, new_html, old_html, actor_id, comment=comment)
    except PageComment.DoesNotExist:
        return
    except Exception as e:
        log_exception(e)


def notify_page_description_mentions(page_id, new_html, old_html, actor_id):
    try:
        page = Page.objects.get(pk=page_id)
        create_page_mention_notifications(page, new_html, old_html, actor_id)
    except Page.DoesNotExist:
        return
    except Exception as e:
        log_exception(e)
