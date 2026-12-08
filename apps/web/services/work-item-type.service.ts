/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

// constants
import { API_BASE_URL } from "@plane/constants";
// types
import type { IWorkItemType, TWorkItemTypePayload } from "@plane/types";
// services
import { APIService } from "@/services/api.service";

/** Project-scoped work item types (Task, Bug, Improvement, New Feature, ...). */
export class WorkItemTypeService extends APIService {
  constructor() {
    super(API_BASE_URL);
  }

  private baseUrl(workspaceSlug: string, projectId: string) {
    return `/api/workspaces/${workspaceSlug}/projects/${projectId}/work-item-types/`;
  }

  async list(workspaceSlug: string, projectId: string): Promise<IWorkItemType[]> {
    return this.get(this.baseUrl(workspaceSlug, projectId))
      .then((response) => response?.data)
      .catch((error) => {
        throw error?.response?.data;
      });
  }

  async create(workspaceSlug: string, projectId: string, data: TWorkItemTypePayload): Promise<IWorkItemType> {
    return this.post(this.baseUrl(workspaceSlug, projectId), data)
      .then((response) => response?.data)
      .catch((error) => {
        throw error?.response?.data;
      });
  }

  async update(
    workspaceSlug: string,
    projectId: string,
    typeId: string,
    data: TWorkItemTypePayload
  ): Promise<IWorkItemType> {
    return this.patch(`${this.baseUrl(workspaceSlug, projectId)}${typeId}/`, data)
      .then((response) => response?.data)
      .catch((error) => {
        throw error?.response?.data;
      });
  }

  /** Archives the type (the API never hard-deletes types; existing work items keep it). */
  async archive(workspaceSlug: string, projectId: string, typeId: string): Promise<void> {
    return this.delete(`${this.baseUrl(workspaceSlug, projectId)}${typeId}/`)
      .then((response) => response?.data)
      .catch((error) => {
        throw error?.response?.data;
      });
  }
}
