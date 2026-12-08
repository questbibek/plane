/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { useEffect, useRef, useState } from "react";
import { observer } from "mobx-react";
// plane imports
import { Icon } from "@makeplane/propel/components/icon";
import { IconButton } from "@makeplane/propel/components/icon-button";
import { TextButton } from "@makeplane/propel/components/text-button";
import { RestoreOutline, TickCircleOutline } from "@makeplane/propel/icons";
import { useTranslation } from "@plane/i18n";
import type { TPageCommentThread } from "@plane/types";
import { cn } from "@plane/utils";
// hooks
import { useUser } from "@/hooks/store/user";
// local imports
import { PageCommentItem } from "./comment-item";
import { PageCommentComposer } from "./composer";

export type TPageCommentThreadOperations = {
  reply: (threadId: string, commentHTML: string) => Promise<void>;
  update: (commentId: string, commentHTML: string) => Promise<void>;
  remove: (comment: { id: string; anchorId?: string | null }) => Promise<void>;
  resolve: (threadId: string) => Promise<void>;
  reopen: (threadId: string) => Promise<void>;
  focus: (thread: TPageCommentThread) => void;
};

type Props = {
  thread: TPageCommentThread;
  isActive: boolean;
  workspaceSlug: string;
  projectId: string;
  operations: TPageCommentThreadOperations;
};

export const PageCommentThreadCard = observer(function PageCommentThreadCard(props: Props) {
  const { thread, isActive, workspaceSlug, projectId, operations } = props;
  // states
  const [isReplying, setIsReplying] = useState(false);
  const [isTogglingResolved, setIsTogglingResolved] = useState(false);
  // refs
  const containerRef = useRef<HTMLDivElement>(null);
  // hooks
  const { t } = useTranslation();
  const { data: currentUser } = useUser();
  // derived values
  const isResolved = !!thread.resolved_at;
  const resolvedByName = thread.resolved_by_detail?.display_name;

  useEffect(() => {
    if (isActive) containerRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
  }, [isActive]);

  const handleToggleResolved = async () => {
    setIsTogglingResolved(true);
    try {
      if (isResolved) await operations.reopen(thread.id);
      else await operations.resolve(thread.id);
    } finally {
      setIsTogglingResolved(false);
    }
  };

  const resolveAction = (
    <IconButton
      variant="ghost"
      size="sm"
      icon={<Icon icon={isResolved ? RestoreOutline : TickCircleOutline} />}
      aria-label={isResolved ? t("page_comments.reopen") : t("page_comments.resolve")}
      showTooltip
      loading={isTogglingResolved}
      onClick={(e) => {
        e.stopPropagation();
        void handleToggleResolved();
      }}
    />
  );

  return (
    // the card is a focus target for its highlight; keyboard users reach the controls inside it
    // oxlint-disable-next-line jsx-a11y/no-static-element-interactions, jsx-a11y/click-events-have-key-events
    <div
      ref={containerRef}
      className={cn(
        "flex flex-col gap-3 rounded-lg border border-subtle bg-layer-1 p-3 transition-colors",
        isActive && "border-accent-strong",
        isResolved && "opacity-80"
      )}
      onClick={() => operations.focus(thread)}
    >
      {thread.anchor_text && (
        <blockquote className="line-clamp-3 border-l-2 border-warning-strong pl-2 text-caption-md-regular text-secondary">
          {thread.anchor_text}
        </blockquote>
      )}
      <PageCommentItem
        comment={thread}
        workspaceSlug={workspaceSlug}
        projectId={projectId}
        canModify={!!currentUser?.id && thread.actor === currentUser.id}
        actions={resolveAction}
        onUpdate={operations.update}
        onDelete={() => operations.remove({ id: thread.id, anchorId: thread.anchor_id })}
      />
      {thread.replies.map((reply) => (
        <div key={reply.id} className="border-l border-subtle pl-3">
          <PageCommentItem
            comment={reply}
            workspaceSlug={workspaceSlug}
            projectId={projectId}
            canModify={!!currentUser?.id && reply.actor === currentUser.id}
            onUpdate={operations.update}
            onDelete={() => operations.remove({ id: reply.id })}
          />
        </div>
      ))}
      {isResolved && resolvedByName && (
        <p className="text-caption-sm-regular text-tertiary">
          {t("page_comments.resolved_by", { name: resolvedByName })}
        </p>
      )}
      {!isResolved &&
        (isReplying ? (
          <PageCommentComposer
            id={`reply_page_comment_${thread.id}`}
            workspaceSlug={workspaceSlug}
            projectId={projectId}
            placeholder={t("page_comments.reply_placeholder")}
            submitLabel={t("page_comments.reply")}
            cancelLabel={t("page_comments.cancel")}
            focusOnMount
            onSubmit={async (commentHTML) => {
              await operations.reply(thread.id, commentHTML);
              setIsReplying(false);
            }}
            onCancel={() => setIsReplying(false)}
          />
        ) : (
          <div>
            <TextButton
              variant="secondary"
              size="md"
              label={t("page_comments.reply")}
              onClick={(e) => {
                e.stopPropagation();
                setIsReplying(true);
              }}
            />
          </div>
        ))}
    </div>
  );
});
