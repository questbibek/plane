/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { useCallback, useMemo, useState } from "react";
import { observer } from "mobx-react";
import { useParams } from "next/navigation";
// plane imports
import { Icon } from "@makeplane/propel/components/icon";
import { ChevronDownOutline, ChevronRightOutline } from "@makeplane/propel/icons";
import { setToast } from "@plane/blocks/toast";
import { useTranslation } from "@plane/i18n";
import type { TPageCommentThread } from "@plane/types";
// components
import type { INavigationPaneExtensionProps } from "@/components/pages/navigation-pane";
// hooks
import { usePageComments } from "@/hooks/store/use-page-comments";
// local imports
import { PageCommentComposer } from "./composer";
import { PageCommentThreadCard } from "./thread";
import type { TPageCommentThreadOperations } from "./thread";

export const PageCommentsPanel = observer(function PageCommentsPanel(props: INavigationPaneExtensionProps) {
  const { page } = props;
  // router
  const { workspaceSlug: routeWorkspaceSlug, projectId: routeProjectId } = useParams();
  const workspaceSlug = routeWorkspaceSlug?.toString() ?? "";
  const projectId = routeProjectId?.toString() ?? "";
  // states
  const [isResolvedExpanded, setIsResolvedExpanded] = useState(false);
  // hooks
  const { t } = useTranslation();
  const {
    activeThreadId,
    pendingAnchor,
    getThreads,
    getOpenThreads,
    getResolvedThreads,
    setActiveThreadId,
    setPendingAnchor,
    createThread,
    createReply,
    updateComment,
    deleteComment,
    resolveThread,
    reopenThread,
  } = usePageComments();
  // derived values
  const pageId = page.id ?? "";
  const editorRef = page.editor.editorRef;
  const scope = useMemo(() => ({ workspaceSlug, projectId, pageId }), [workspaceSlug, projectId, pageId]);
  const isLoaded = !!getThreads(pageId);
  const openThreads = getOpenThreads(pageId);
  const resolvedThreads = getResolvedThreads(pageId);
  const pending = pendingAnchor?.pageId === pageId ? pendingAnchor : undefined;
  // a resolved thread opened from a notification shows without expanding the section by hand
  const showResolved = isResolvedExpanded || resolvedThreads.some((thread) => thread.id === activeThreadId);

  const showError = useCallback(
    () =>
      setToast({
        type: "error",
        title: t("page_comments.toasts.error.title"),
        message: t("page_comments.toasts.error.message"),
      }),
    [t]
  );

  /** run a mutation, toast on failure and rethrow so composers keep their draft */
  const withErrorToast = useCallback(
    async <T,>(operation: () => Promise<T>): Promise<T> => {
      try {
        return await operation();
      } catch (error) {
        showError();
        throw error;
      }
    },
    [showError]
  );

  const operations: TPageCommentThreadOperations = useMemo(
    () => ({
      reply: async (threadId, commentHTML) => {
        await withErrorToast(() => createReply(scope, threadId, commentHTML));
      },
      update: async (commentId, commentHTML) => {
        await withErrorToast(() => updateComment(scope, commentId, commentHTML));
      },
      remove: async ({ id, anchorId }) => {
        await withErrorToast(() => deleteComment(scope, id));
        // a deleted thread no longer needs its anchor in the document
        if (anchorId && page.isContentEditable) editorRef?.removeCommentMark(anchorId);
      },
      resolve: async (threadId) => {
        await withErrorToast(() => resolveThread(scope, threadId));
        if (activeThreadId === threadId) setActiveThreadId(undefined);
      },
      reopen: async (threadId) => {
        await withErrorToast(() => reopenThread(scope, threadId));
      },
      focus: (thread: TPageCommentThread) => {
        if (activeThreadId !== thread.id) setActiveThreadId(thread.id);
        if (thread.anchor_id && !thread.resolved_at) editorRef?.scrollToCommentMark(thread.anchor_id);
      },
    }),
    [
      activeThreadId,
      createReply,
      deleteComment,
      editorRef,
      page.isContentEditable,
      reopenThread,
      resolveThread,
      scope,
      setActiveThreadId,
      updateComment,
      withErrorToast,
    ]
  );

  const handleCreateThread = async (commentHTML: string) => {
    const thread = await withErrorToast(() =>
      createThread(scope, {
        comment_html: commentHTML,
        ...(pending && { anchor_id: pending.anchorId, anchor_text: pending.anchorText }),
      })
    );
    if (pending) setPendingAnchor(undefined);
    setActiveThreadId(thread.id);
  };

  const handleCancelPending = () => {
    if (!pending) return;
    editorRef?.removeCommentMark(pending.anchorId);
    setPendingAnchor(undefined);
  };

  const renderThread = (thread: TPageCommentThread) => (
    <PageCommentThreadCard
      key={thread.id}
      thread={thread}
      isActive={thread.id === activeThreadId}
      workspaceSlug={workspaceSlug}
      projectId={projectId}
      operations={operations}
    />
  );

  return (
    <div className="flex h-full flex-col overflow-hidden">
      <div className="flex items-center justify-between px-3.5 pb-3">
        <h3 className="text-body-sm-semibold text-primary">{t("page_comments.title")}</h3>
        {openThreads.length > 0 && (
          <span className="text-caption-md-regular text-tertiary">
            {t("page_comments.open_count", { count: openThreads.length })}
          </span>
        )}
      </div>
      <div className="vertical-scrollbar scrollbar-sm flex flex-1 flex-col gap-3 overflow-y-auto px-3.5 pb-3">
        {pending && (
          <div className="flex flex-col gap-2 rounded-lg border border-accent-strong bg-layer-1 p-3">
            <blockquote className="line-clamp-3 border-l-2 border-warning-strong pl-2 text-caption-md-regular text-secondary">
              {pending.anchorText}
            </blockquote>
            <PageCommentComposer
              key={pending.anchorId}
              id={`new_page_comment_${pending.anchorId}`}
              workspaceSlug={workspaceSlug}
              projectId={projectId}
              placeholder={t("page_comments.placeholder")}
              submitLabel={t("page_comments.submit")}
              cancelLabel={t("page_comments.cancel")}
              focusOnMount
              onSubmit={handleCreateThread}
              onCancel={handleCancelPending}
            />
          </div>
        )}
        {isLoaded && openThreads.length === 0 && !pending && (
          <div className="flex flex-col items-center gap-1 px-4 py-8 text-center">
            <p className="text-body-xs-medium text-primary">{t("page_comments.empty_state.title")}</p>
            <p className="text-caption-md-regular text-tertiary">{t("page_comments.empty_state.description")}</p>
          </div>
        )}
        {openThreads.map(renderThread)}
        {resolvedThreads.length > 0 && (
          <div className="flex flex-col gap-3">
            <button
              type="button"
              className="flex items-center gap-1 text-caption-md-medium text-secondary hover:text-primary"
              onClick={() => {
                if (showResolved && resolvedThreads.some((thread) => thread.id === activeThreadId))
                  setActiveThreadId(undefined);
                setIsResolvedExpanded(!showResolved);
              }}
              aria-expanded={showResolved}
            >
              <Icon icon={showResolved ? ChevronDownOutline : ChevronRightOutline} />
              {t("page_comments.resolved_section", { count: resolvedThreads.length })}
            </button>
            {showResolved && resolvedThreads.map(renderThread)}
          </div>
        )}
      </div>
      {!pending && (
        <div className="border-t border-subtle px-3.5 py-3">
          <PageCommentComposer
            id={`new_page_comment_${pageId}`}
            workspaceSlug={workspaceSlug}
            projectId={projectId}
            placeholder={t("page_comments.placeholder")}
            submitLabel={t("page_comments.submit")}
            onSubmit={handleCreateThread}
          />
        </div>
      )}
    </div>
  );
});
