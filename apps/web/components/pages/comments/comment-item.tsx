/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { useState } from "react";
import { observer } from "mobx-react";
// plane imports
import { Avatar } from "@makeplane/propel/components/avatar";
import { Icon } from "@makeplane/propel/components/icon";
import { IconButton } from "@makeplane/propel/components/icon-button";
import { DeleteOutline, EditOutline } from "@makeplane/propel/icons";
import { useTranslation } from "@plane/i18n";
import type { TPageComment } from "@plane/types";
import { calculateTimeAgo, getFileURL } from "@plane/utils";
// components
import { LiteTextEditor } from "@/components/editor/lite-text";
// hooks
import { useWorkspace } from "@/hooks/store/use-workspace";
// local imports
import { PageCommentComposer } from "./composer";

type Props = {
  comment: TPageComment;
  workspaceSlug: string;
  projectId: string;
  canModify: boolean;
  /** extra controls shown next to edit/delete (e.g. resolve on the thread root) */
  actions?: React.ReactNode;
  onUpdate: (commentId: string, commentHTML: string) => Promise<void>;
  onDelete: (commentId: string) => Promise<void>;
};

export const PageCommentItem = observer(function PageCommentItem(props: Props) {
  const { comment, workspaceSlug, projectId, canModify, actions, onUpdate, onDelete } = props;
  // states
  const [isEditing, setIsEditing] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  // hooks
  const { t } = useTranslation();
  const { getWorkspaceBySlug } = useWorkspace();
  // derived values
  const workspaceId = getWorkspaceBySlug(workspaceSlug)?.id ?? "";
  const actor = comment.actor_detail;
  const actorName = actor?.display_name || actor?.first_name || "";

  const handleDelete = async () => {
    setIsDeleting(true);
    try {
      await onDelete(comment.id);
    } finally {
      setIsDeleting(false);
    }
  };

  return (
    <div className="group/comment flex flex-col gap-1.5" id={`page-comment-${comment.id}`}>
      <div className="flex items-center gap-2">
        <Avatar
          alt={actorName}
          fallback={actorName?.[0]?.toUpperCase()}
          src={getFileURL(actor?.avatar_url ?? "")}
          size="sm"
        />
        <div className="flex min-w-0 flex-1 items-baseline gap-1.5">
          <span className="truncate text-body-xs-medium text-primary">{actorName}</span>
          <span className="flex-shrink-0 text-caption-sm-regular text-tertiary">
            {calculateTimeAgo(comment.created_at)}
            {comment.edited_at && ` ${t("page_comments.edited")}`}
          </span>
        </div>
        <div className="flex flex-shrink-0 items-center gap-0.5">
          {actions}
          {canModify && !isEditing && (
            <>
              <IconButton
                variant="ghost"
                size="sm"
                icon={<Icon icon={EditOutline} />}
                aria-label={t("page_comments.edit")}
                onClick={(e) => {
                  e.stopPropagation();
                  setIsEditing(true);
                }}
              />
              <IconButton
                variant="ghost"
                size="sm"
                icon={<Icon icon={DeleteOutline} />}
                aria-label={t("page_comments.delete")}
                loading={isDeleting}
                onClick={(e) => {
                  e.stopPropagation();
                  void handleDelete();
                }}
              />
            </>
          )}
        </div>
      </div>
      {isEditing ? (
        <PageCommentComposer
          id={`edit_page_comment_${comment.id}`}
          workspaceSlug={workspaceSlug}
          projectId={projectId}
          initialValue={comment.comment_html}
          placeholder={t("page_comments.placeholder")}
          submitLabel={t("page_comments.save")}
          cancelLabel={t("page_comments.cancel")}
          focusOnMount
          onSubmit={async (commentHTML) => {
            await onUpdate(comment.id, commentHTML);
            setIsEditing(false);
          }}
          onCancel={() => setIsEditing(false)}
        />
      ) : (
        <LiteTextEditor
          key={comment.updated_at}
          editable={false}
          id={`page_comment_${comment.id}`}
          initialValue={comment.comment_html ?? ""}
          workspaceId={workspaceId}
          workspaceSlug={workspaceSlug}
          projectId={projectId}
          containerClassName="p-0!"
          displayConfig={{ fontSize: "small-font" }}
          parentClassName="border-none"
        />
      )}
    </div>
  );
});
