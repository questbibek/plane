/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { set, sortBy } from "lodash-es";
import { action, makeObservable, observable, runInAction } from "mobx";
import { computedFn } from "mobx-utils";
// types
import type { IWorkItemType, TWorkItemTypePayload } from "@plane/types";
// services
import { WorkItemTypeService } from "@/services/work-item-type.service";
// store
import type { CoreRootStore } from "./root.store";

export interface IWorkItemTypeStore {
  // observables
  typeMap: Record<string, IWorkItemType>;
  fetchedMap: Record<string, boolean>;
  // computed actions
  /** All types of a project ordered by level (archived ones included only when asked). */
  getProjectWorkItemTypes: (
    projectId: string | undefined | null,
    includeArchived?: boolean
  ) => IWorkItemType[] | undefined;
  getProjectDefaultWorkItemType: (projectId: string | undefined | null) => IWorkItemType | undefined;
  getWorkItemTypeById: (typeId: string | undefined | null) => IWorkItemType | undefined;
  isProjectWorkItemTypesFetched: (projectId: string | undefined | null) => boolean;
  // actions
  fetchProjectWorkItemTypes: (workspaceSlug: string, projectId: string) => Promise<IWorkItemType[]>;
  createWorkItemType: (workspaceSlug: string, projectId: string, data: TWorkItemTypePayload) => Promise<IWorkItemType>;
  updateWorkItemType: (
    workspaceSlug: string,
    projectId: string,
    typeId: string,
    data: TWorkItemTypePayload
  ) => Promise<IWorkItemType>;
  setDefaultWorkItemType: (workspaceSlug: string, projectId: string, typeId: string) => Promise<IWorkItemType>;
  archiveWorkItemType: (workspaceSlug: string, projectId: string, typeId: string) => Promise<void>;
  restoreWorkItemType: (workspaceSlug: string, projectId: string, typeId: string) => Promise<IWorkItemType>;
}

export class WorkItemTypeStore implements IWorkItemTypeStore {
  // observables
  typeMap: Record<string, IWorkItemType> = {};
  fetchedMap: Record<string, boolean> = {};
  // in-flight fetches, so many list rows asking for the same project share one request
  private pendingFetches: Record<string, Promise<IWorkItemType[]> | undefined> = {};
  // root store
  rootStore;
  // services
  workItemTypeService;

  constructor(_rootStore: CoreRootStore) {
    makeObservable(this, {
      typeMap: observable,
      fetchedMap: observable,
      fetchProjectWorkItemTypes: action,
      createWorkItemType: action,
      updateWorkItemType: action,
      setDefaultWorkItemType: action,
      archiveWorkItemType: action,
      restoreWorkItemType: action,
    });
    this.rootStore = _rootStore;
    this.workItemTypeService = new WorkItemTypeService();
  }

  // computedFn memoizes by argument count, so every call must pass the same number of arguments;
  // the public getter below normalizes the optional flag before calling it
  private projectWorkItemTypes = computedFn((projectId: string | undefined | null, includeArchived: boolean) => {
    if (!projectId || !this.fetchedMap[projectId]) return undefined;
    const types = Object.values(this.typeMap).filter(
      (type) => type.project_id === projectId && (includeArchived || type.is_active)
    );
    return sortBy(types, ["level", "created_at"]);
  });

  getProjectWorkItemTypes = (projectId: string | undefined | null, includeArchived = false) =>
    this.projectWorkItemTypes(projectId, includeArchived);

  getProjectDefaultWorkItemType = computedFn((projectId: string | undefined | null) => {
    const types = this.getProjectWorkItemTypes(projectId);
    return types?.find((type) => type.is_default) ?? types?.[0];
  });

  getWorkItemTypeById = computedFn((typeId: string | undefined | null) =>
    typeId ? (this.typeMap[typeId] ?? undefined) : undefined
  );

  isProjectWorkItemTypesFetched = computedFn((projectId: string | undefined | null) =>
    projectId ? !!this.fetchedMap[projectId] : false
  );

  fetchProjectWorkItemTypes = async (workspaceSlug: string, projectId: string) => {
    const pending = this.pendingFetches[projectId];
    if (pending) return pending;
    const request = this.workItemTypeService
      .list(workspaceSlug, projectId)
      .then((response) => {
        runInAction(() => {
          // drop stale entries of this project (e.g. types removed elsewhere) before re-populating
          Object.values(this.typeMap).forEach((type) => {
            if (type.project_id === projectId) delete this.typeMap[type.id];
          });
          response.forEach((type) => set(this.typeMap, [type.id], type));
          set(this.fetchedMap, [projectId], true);
        });
        return response;
      })
      .finally(() => {
        this.pendingFetches[projectId] = undefined;
      });
    this.pendingFetches[projectId] = request;
    return request;
  };

  createWorkItemType = async (workspaceSlug: string, projectId: string, data: TWorkItemTypePayload) => {
    const response = await this.workItemTypeService.create(workspaceSlug, projectId, data);
    runInAction(() => set(this.typeMap, [response.id], response));
    return response;
  };

  updateWorkItemType = async (workspaceSlug: string, projectId: string, typeId: string, data: TWorkItemTypePayload) => {
    const original = this.typeMap[typeId];
    // optimistic update with rollback
    if (original) runInAction(() => set(this.typeMap, [typeId], { ...original, ...data }));
    try {
      const response = await this.workItemTypeService.update(workspaceSlug, projectId, typeId, data);
      runInAction(() => set(this.typeMap, [typeId], response));
      return response;
    } catch (error) {
      if (original) runInAction(() => set(this.typeMap, [typeId], original));
      throw error;
    }
  };

  setDefaultWorkItemType = async (workspaceSlug: string, projectId: string, typeId: string) => {
    const response = await this.workItemTypeService.update(workspaceSlug, projectId, typeId, { is_default: true });
    runInAction(() => {
      // only one default per project
      Object.values(this.typeMap).forEach((type) => {
        if (type.project_id === projectId && type.id !== typeId && type.is_default)
          set(this.typeMap, [type.id, "is_default"], false);
      });
      set(this.typeMap, [typeId], response);
    });
    return response;
  };

  archiveWorkItemType = async (workspaceSlug: string, projectId: string, typeId: string) => {
    await this.workItemTypeService.archive(workspaceSlug, projectId, typeId);
    runInAction(() => {
      if (this.typeMap[typeId]) set(this.typeMap, [typeId, "is_active"], false);
    });
  };

  restoreWorkItemType = async (workspaceSlug: string, projectId: string, typeId: string) =>
    this.updateWorkItemType(workspaceSlug, projectId, typeId, { is_active: true });
}
