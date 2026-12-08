/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { API_BASE_URL } from "@plane/constants";
import type { TPageShare, TPageShareRole } from "@plane/types";
// services
import { APIService } from "@/services/api.service";

/** What a share is attached to: a single page, or a folder (inherited by every page inside it). */
export type TPageShareTargetKind = "page" | "folder";

export class ProjectPageShareService extends APIService {
  constructor() {
    super(API_BASE_URL);
  }

  private basePath(workspaceSlug: string, projectId: string, kind: TPageShareTargetKind, targetId: string) {
    const collection = kind === "page" ? "pages" : "page-folders";
    return `/api/workspaces/${workspaceSlug}/projects/${projectId}/${collection}/${targetId}/shares/`;
  }

  async list(
    workspaceSlug: string,
    projectId: string,
    kind: TPageShareTargetKind,
    targetId: string
  ): Promise<TPageShare[]> {
    return this.get(this.basePath(workspaceSlug, projectId, kind, targetId))
      .then((response) => response?.data)
      .catch((error) => {
        throw error?.response?.data;
      });
  }

  async add(
    workspaceSlug: string,
    projectId: string,
    kind: TPageShareTargetKind,
    targetId: string,
    data: { member: string; role: TPageShareRole }
  ): Promise<TPageShare> {
    return this.post(this.basePath(workspaceSlug, projectId, kind, targetId), data)
      .then((response) => response?.data)
      .catch((error) => {
        throw error?.response?.data;
      });
  }

  async updateRole(
    workspaceSlug: string,
    projectId: string,
    kind: TPageShareTargetKind,
    targetId: string,
    shareId: string,
    role: TPageShareRole
  ): Promise<TPageShare> {
    return this.patch(`${this.basePath(workspaceSlug, projectId, kind, targetId)}${shareId}/`, { role })
      .then((response) => response?.data)
      .catch((error) => {
        throw error?.response?.data;
      });
  }

  async remove(
    workspaceSlug: string,
    projectId: string,
    kind: TPageShareTargetKind,
    targetId: string,
    shareId: string
  ): Promise<void> {
    return this.delete(`${this.basePath(workspaceSlug, projectId, kind, targetId)}${shareId}/`)
      .then((response) => response?.data)
      .catch((error) => {
        throw error?.response?.data;
      });
  }
}
