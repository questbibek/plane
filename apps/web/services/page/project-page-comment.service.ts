/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { API_BASE_URL } from "@plane/constants";
import type {
  TPageComment,
  TPageCommentCreatePayload,
  TPageCommentThread,
  TPageCommentUpdatePayload,
} from "@plane/types";
// services
import { APIService } from "@/services/api.service";

export class ProjectPageCommentService extends APIService {
  constructor() {
    super(API_BASE_URL);
  }

  private basePath(workspaceSlug: string, projectId: string, pageId: string) {
    return `/api/workspaces/${workspaceSlug}/projects/${projectId}/pages/${pageId}/comments/`;
  }

  async fetchThreads(workspaceSlug: string, projectId: string, pageId: string): Promise<TPageCommentThread[]> {
    return this.get(this.basePath(workspaceSlug, projectId, pageId))
      .then((response) => response?.data)
      .catch((error) => {
        throw error?.response?.data;
      });
  }

  async create(
    workspaceSlug: string,
    projectId: string,
    pageId: string,
    data: TPageCommentCreatePayload
  ): Promise<TPageComment> {
    return this.post(this.basePath(workspaceSlug, projectId, pageId), data)
      .then((response) => response?.data)
      .catch((error) => {
        throw error?.response?.data;
      });
  }

  async update(
    workspaceSlug: string,
    projectId: string,
    pageId: string,
    commentId: string,
    data: TPageCommentUpdatePayload
  ): Promise<TPageComment> {
    return this.patch(`${this.basePath(workspaceSlug, projectId, pageId)}${commentId}/`, data)
      .then((response) => response?.data)
      .catch((error) => {
        throw error?.response?.data;
      });
  }

  async destroy(workspaceSlug: string, projectId: string, pageId: string, commentId: string): Promise<void> {
    return this.delete(`${this.basePath(workspaceSlug, projectId, pageId)}${commentId}/`)
      .then(() => undefined)
      .catch((error) => {
        throw error?.response?.data;
      });
  }

  async resolve(
    workspaceSlug: string,
    projectId: string,
    pageId: string,
    commentId: string
  ): Promise<TPageCommentThread> {
    return this.post(`${this.basePath(workspaceSlug, projectId, pageId)}${commentId}/resolve/`)
      .then((response) => response?.data)
      .catch((error) => {
        throw error?.response?.data;
      });
  }

  async reopen(
    workspaceSlug: string,
    projectId: string,
    pageId: string,
    commentId: string
  ): Promise<TPageCommentThread> {
    return this.delete(`${this.basePath(workspaceSlug, projectId, pageId)}${commentId}/resolve/`)
      .then((response) => response?.data)
      .catch((error) => {
        throw error?.response?.data;
      });
  }
}
