/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { useCallback, useEffect, useRef } from "react";
import { useSearchParams } from "next/navigation";
import useSWR from "swr";
// plane imports
import { COMMENT_MARK_EVENTS } from "@plane/editor";
import type { TCommentMarkClickEventDetail, TCommentMarkCreateEventDetail } from "@plane/editor";
// components
import {
  PAGE_COMMENT_ANCHOR_TEXT_MAX_LENGTH,
  PAGE_COMMENT_QUERY_PARAM,
  PAGE_COMMENTS_PANE_TAB,
  getPageCommentsSWRKey,
} from "@/components/pages/comments/constants";
import {
  PAGE_NAVIGATION_PANE_TABS_QUERY_PARAM,
  PAGE_NAVIGATION_PANE_VERSION_QUERY_PARAM,
} from "@/components/pages/navigation-pane";
// hooks
import { usePageComments } from "@/hooks/store/use-page-comments";
import { useAppRouter } from "@/hooks/use-app-router";
import { useQueryParams } from "@/hooks/use-query-params";
// store
import type { TPageInstance } from "@/store/pages/base-page";

type TArgs = {
  page: TPageInstance;
  workspaceSlug: string | undefined;
  projectId: string | undefined;
};

/**
 * Keeps the page editor and the comments panel in step, whether or not the panel is open:
 * loads the threads, highlights the anchors of open threads, opens the panel when text is
 * commented on or a highlight is clicked, and focuses the comment named in `?comment=`.
 */
export const usePageCommentsSync = ({ page, workspaceSlug, projectId }: TArgs) => {
  const router = useAppRouter();
  const searchParams = useSearchParams();
  const { updateQueryParams } = useQueryParams();
  const pageComments = usePageComments();
  const { fetchThreads, getOpenThreads, getThreads, getThreadIdForComment, setActiveThreadId, setPendingAnchor } =
    pageComments;
  // derived values
  const pageId = page.id;
  const editorRef = page.editor.editorRef;
  const isPaneOpen = searchParams.get(PAGE_NAVIGATION_PANE_TABS_QUERY_PARAM) === PAGE_COMMENTS_PANE_TAB;
  const commentParam = searchParams.get(PAGE_COMMENT_QUERY_PARAM);

  useSWR(
    pageId && workspaceSlug && projectId ? getPageCommentsSWRKey(pageId) : null,
    pageId && workspaceSlug && projectId ? () => fetchThreads({ workspaceSlug, projectId, pageId }) : null,
    { revalidateOnFocus: true }
  );

  const openPane = useCallback(() => {
    if (isPaneOpen) return;
    router.push(
      updateQueryParams({
        paramsToAdd: { [PAGE_NAVIGATION_PANE_TABS_QUERY_PARAM]: PAGE_COMMENTS_PANE_TAB },
        paramsToRemove: [PAGE_NAVIGATION_PANE_VERSION_QUERY_PARAM],
      })
    );
  }, [isPaneOpen, router, updateQueryParams]);

  // editor events: a new inline anchor, or a click on an open highlight
  useEffect(() => {
    if (!pageId) return;
    const handleCreate = (event: Event) => {
      const { commentId, text } = (event as CustomEvent<TCommentMarkCreateEventDetail>).detail;
      // an unsent draft for another anchor is abandoned, so drop its mark
      const previous = pageComments.pendingAnchor;
      if (previous && previous.anchorId !== commentId) page.editor.editorRef?.removeCommentMark(previous.anchorId);
      setPendingAnchor({
        pageId,
        anchorId: commentId,
        anchorText: text.slice(0, PAGE_COMMENT_ANCHOR_TEXT_MAX_LENGTH),
      });
      setActiveThreadId(undefined);
      openPane();
    };
    const handleClick = (event: Event) => {
      const { commentId } = (event as CustomEvent<TCommentMarkClickEventDetail>).detail;
      const thread = pageComments.getThreadByAnchorId(pageId, commentId);
      if (!thread) return;
      setActiveThreadId(thread.id);
      openPane();
    };
    window.addEventListener(COMMENT_MARK_EVENTS.CREATE, handleCreate);
    window.addEventListener(COMMENT_MARK_EVENTS.CLICK, handleClick);
    return () => {
      window.removeEventListener(COMMENT_MARK_EVENTS.CREATE, handleCreate);
      window.removeEventListener(COMMENT_MARK_EVENTS.CLICK, handleClick);
    };
  }, [openPane, page.editor, pageComments, pageId, setActiveThreadId, setPendingAnchor]);

  // highlight the anchors of open threads (and of the draft being written)
  const pendingAnchorId =
    pageComments.pendingAnchor?.pageId === pageId ? pageComments.pendingAnchor?.anchorId : undefined;
  const openAnchorIds = (pageId ? getOpenThreads(pageId) : [])
    .map((thread) => thread.anchor_id)
    .filter((anchorId): anchorId is string => !!anchorId);
  if (pendingAnchorId) openAnchorIds.push(pendingAnchorId);
  const openAnchorIdsKey = openAnchorIds.join(",");
  const activeThread = (pageId ? (getThreads(pageId) ?? []) : []).find(
    (thread) => thread.id === pageComments.activeThreadId
  );
  const activeAnchorId = pendingAnchorId ?? activeThread?.anchor_id ?? undefined;

  useEffect(() => {
    editorRef?.setCommentMarkState({
      openIds: openAnchorIdsKey ? openAnchorIdsKey.split(",") : [],
      activeId: activeAnchorId,
    });
  }, [editorRef, openAnchorIdsKey, activeAnchorId]);

  // ?comment=<id> (from a notification): focus its thread in the panel
  const threadsLoaded = !!(pageId && getThreads(pageId));
  const handledCommentParam = useRef<string | null>(null);
  useEffect(() => {
    if (!pageId || !commentParam || !threadsLoaded || handledCommentParam.current === commentParam) return;
    handledCommentParam.current = commentParam;
    const threadId = getThreadIdForComment(pageId, commentParam);
    if (threadId) setActiveThreadId(threadId);
    router.push(
      updateQueryParams({
        paramsToAdd: { [PAGE_NAVIGATION_PANE_TABS_QUERY_PARAM]: PAGE_COMMENTS_PANE_TAB },
        paramsToRemove: [PAGE_COMMENT_QUERY_PARAM, PAGE_NAVIGATION_PANE_VERSION_QUERY_PARAM],
      })
    );
  }, [commentParam, getThreadIdForComment, pageId, router, setActiveThreadId, threadsLoaded, updateQueryParams]);

  // leaving the page abandons an unsent inline draft
  useEffect(
    () => () => {
      const pending = pageComments.pendingAnchor;
      if (pending && pending.pageId === pageId) {
        page.editor.editorRef?.removeCommentMark(pending.anchorId);
        setPendingAnchor(undefined);
      }
      setActiveThreadId(undefined);
    },
    [page.editor, pageComments, pageId, setActiveThreadId, setPendingAnchor]
  );
};
