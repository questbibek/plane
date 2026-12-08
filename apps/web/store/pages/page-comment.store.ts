/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { action, makeObservable, observable, runInAction } from "mobx";
import { computedFn } from "mobx-utils";
// plane imports
import type { TPageComment, TPageCommentCreatePayload, TPageCommentThread } from "@plane/types";
// services
import { ProjectPageCommentService } from "@/services/page/project-page-comment.service";

/** A thread being written for a fresh inline anchor; the mark is already in the document. */
export type TPendingPageCommentAnchor = {
  pageId: string;
  anchorId: string;
  anchorText: string;
};

type TPageScope = {
  workspaceSlug: string;
  projectId: string;
  pageId: string;
};

export interface IPageCommentStore {
  // observables
  threadsByPageId: Record<string, TPageCommentThread[]>;
  pendingAnchor: TPendingPageCommentAnchor | undefined;
  activeThreadId: string | undefined;
  // helpers
  getThreads: (pageId: string) => TPageCommentThread[] | undefined;
  getOpenThreads: (pageId: string) => TPageCommentThread[];
  getResolvedThreads: (pageId: string) => TPageCommentThread[];
  getThreadByAnchorId: (pageId: string, anchorId: string) => TPageCommentThread | undefined;
  getThreadIdForComment: (pageId: string, commentId: string) => string | undefined;
  // actions
  setPendingAnchor: (anchor: TPendingPageCommentAnchor | undefined) => void;
  setActiveThreadId: (threadId: string | undefined) => void;
  fetchThreads: (scope: TPageScope) => Promise<TPageCommentThread[]>;
  createThread: (scope: TPageScope, payload: TPageCommentCreatePayload) => Promise<TPageComment>;
  createReply: (scope: TPageScope, threadId: string, commentHTML: string) => Promise<TPageComment>;
  updateComment: (scope: TPageScope, commentId: string, commentHTML: string) => Promise<TPageComment>;
  deleteComment: (scope: TPageScope, commentId: string) => Promise<void>;
  resolveThread: (scope: TPageScope, threadId: string) => Promise<TPageCommentThread>;
  reopenThread: (scope: TPageScope, threadId: string) => Promise<TPageCommentThread>;
}

export class PageCommentStore implements IPageCommentStore {
  // observables
  threadsByPageId: Record<string, TPageCommentThread[]> = {};
  pendingAnchor: TPendingPageCommentAnchor | undefined = undefined;
  activeThreadId: string | undefined = undefined;
  // services
  service: ProjectPageCommentService;

  constructor() {
    makeObservable(this, {
      threadsByPageId: observable,
      pendingAnchor: observable.ref,
      activeThreadId: observable.ref,
      setPendingAnchor: action,
      setActiveThreadId: action,
      fetchThreads: action,
      createThread: action,
      createReply: action,
      updateComment: action,
      deleteComment: action,
      resolveThread: action,
      reopenThread: action,
    });
    this.service = new ProjectPageCommentService();
  }

  // helpers
  getThreads = computedFn((pageId: string) => this.threadsByPageId[pageId]);

  getOpenThreads = computedFn((pageId: string) => (this.threadsByPageId[pageId] ?? []).filter((t) => !t.resolved_at));

  getResolvedThreads = computedFn((pageId: string) =>
    (this.threadsByPageId[pageId] ?? []).filter((t) => !!t.resolved_at)
  );

  getThreadByAnchorId = computedFn((pageId: string, anchorId: string) =>
    (this.threadsByPageId[pageId] ?? []).find((t) => t.anchor_id === anchorId)
  );

  getThreadIdForComment = computedFn((pageId: string, commentId: string) => {
    const thread = (this.threadsByPageId[pageId] ?? []).find(
      (t) => t.id === commentId || t.replies.some((reply) => reply.id === commentId)
    );
    return thread?.id;
  });

  private setThreads = (pageId: string, threads: TPageCommentThread[]) => {
    runInAction(() => {
      this.threadsByPageId[pageId] = threads;
    });
  };

  private replaceThread = (pageId: string, thread: TPageCommentThread) => {
    const threads = this.threadsByPageId[pageId] ?? [];
    this.setThreads(
      pageId,
      threads.map((t) => (t.id === thread.id ? thread : t))
    );
  };

  // actions
  setPendingAnchor = (anchor: TPendingPageCommentAnchor | undefined) => {
    this.pendingAnchor = anchor;
  };

  setActiveThreadId = (threadId: string | undefined) => {
    this.activeThreadId = threadId;
  };

  fetchThreads = async ({ workspaceSlug, projectId, pageId }: TPageScope) => {
    const threads = await this.service.fetchThreads(workspaceSlug, projectId, pageId);
    this.setThreads(pageId, threads ?? []);
    return threads;
  };

  createThread = async ({ workspaceSlug, projectId, pageId }: TPageScope, payload: TPageCommentCreatePayload) => {
    const comment = await this.service.create(workspaceSlug, projectId, pageId, payload);
    const threads = this.threadsByPageId[pageId] ?? [];
    this.setThreads(pageId, [...threads, { ...comment, replies: [] }]);
    return comment;
  };

  createReply = async ({ workspaceSlug, projectId, pageId }: TPageScope, threadId: string, commentHTML: string) => {
    const reply = await this.service.create(workspaceSlug, projectId, pageId, {
      comment_html: commentHTML,
      parent: threadId,
    });
    runInAction(() => {
      const thread = (this.threadsByPageId[pageId] ?? []).find((t) => t.id === threadId);
      thread?.replies.push(reply);
    });
    return reply;
  };

  updateComment = async ({ workspaceSlug, projectId, pageId }: TPageScope, commentId: string, commentHTML: string) => {
    const updated = await this.service.update(workspaceSlug, projectId, pageId, commentId, {
      comment_html: commentHTML,
    });
    runInAction(() => {
      for (const thread of this.threadsByPageId[pageId] ?? []) {
        if (thread.id === commentId) {
          Object.assign(thread, updated);
          return;
        }
        const index = thread.replies.findIndex((reply) => reply.id === commentId);
        if (index !== -1) {
          thread.replies[index] = updated;
          return;
        }
      }
    });
    return updated;
  };

  deleteComment = async ({ workspaceSlug, projectId, pageId }: TPageScope, commentId: string) => {
    await this.service.destroy(workspaceSlug, projectId, pageId, commentId);
    runInAction(() => {
      const threads = (this.threadsByPageId[pageId] ?? []).filter((t) => t.id !== commentId);
      threads.forEach((thread) => {
        const index = thread.replies.findIndex((reply) => reply.id === commentId);
        if (index !== -1) thread.replies.splice(index, 1);
      });
      this.threadsByPageId[pageId] = threads;
    });
    if (this.activeThreadId === commentId) this.setActiveThreadId(undefined);
  };

  resolveThread = async ({ workspaceSlug, projectId, pageId }: TPageScope, threadId: string) => {
    const thread = await this.service.resolve(workspaceSlug, projectId, pageId, threadId);
    this.replaceThread(pageId, thread);
    return thread;
  };

  reopenThread = async ({ workspaceSlug, projectId, pageId }: TPageScope, threadId: string) => {
    const thread = await this.service.reopen(workspaceSlug, projectId, pageId, threadId);
    this.replaceThread(pageId, thread);
    return thread;
  };
}
