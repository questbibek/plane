/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { action, makeObservable, observable, runInAction } from "mobx";
import type { TPageShare, TPageShareRole } from "@plane/types";
// services
import { ProjectPageShareService } from "@/services/page";
import type { TPageShareTargetKind } from "@/services/page";

export interface IPageShareStore {
  // observables
  sharesByTarget: Record<string, TPageShare[]>; // `${kind}:${targetId}` => shares
  // helpers
  getShares: (kind: TPageShareTargetKind, targetId: string) => TPageShare[] | undefined;
  // actions
  fetchShares: (
    workspaceSlug: string,
    projectId: string,
    kind: TPageShareTargetKind,
    targetId: string
  ) => Promise<TPageShare[]>;
  addShare: (
    workspaceSlug: string,
    projectId: string,
    kind: TPageShareTargetKind,
    targetId: string,
    data: { member: string; role: TPageShareRole }
  ) => Promise<TPageShare>;
  updateShareRole: (
    workspaceSlug: string,
    projectId: string,
    kind: TPageShareTargetKind,
    targetId: string,
    shareId: string,
    role: TPageShareRole
  ) => Promise<TPageShare>;
  removeShare: (
    workspaceSlug: string,
    projectId: string,
    kind: TPageShareTargetKind,
    targetId: string,
    shareId: string
  ) => Promise<void>;
}

const targetKey = (kind: TPageShareTargetKind, targetId: string) => `${kind}:${targetId}`;

export class PageShareStore implements IPageShareStore {
  sharesByTarget: Record<string, TPageShare[]> = {};
  service: ProjectPageShareService;

  constructor() {
    makeObservable(this, {
      sharesByTarget: observable,
      fetchShares: action,
      addShare: action,
      updateShareRole: action,
      removeShare: action,
    });
    this.service = new ProjectPageShareService();
  }

  getShares = (kind: TPageShareTargetKind, targetId: string) => this.sharesByTarget[targetKey(kind, targetId)];

  fetchShares = async (workspaceSlug: string, projectId: string, kind: TPageShareTargetKind, targetId: string) => {
    const shares = await this.service.list(workspaceSlug, projectId, kind, targetId);
    runInAction(() => {
      this.sharesByTarget[targetKey(kind, targetId)] = shares ?? [];
    });
    return shares;
  };

  addShare = async (
    workspaceSlug: string,
    projectId: string,
    kind: TPageShareTargetKind,
    targetId: string,
    data: { member: string; role: TPageShareRole }
  ) => {
    const share = await this.service.add(workspaceSlug, projectId, kind, targetId, data);
    runInAction(() => {
      const key = targetKey(kind, targetId);
      // adding someone who already has access only changes their role
      const others = (this.sharesByTarget[key] ?? []).filter((item) => item.id !== share.id);
      this.sharesByTarget[key] = [...others, share];
    });
    return share;
  };

  updateShareRole = async (
    workspaceSlug: string,
    projectId: string,
    kind: TPageShareTargetKind,
    targetId: string,
    shareId: string,
    role: TPageShareRole
  ) => {
    const share = await this.service.updateRole(workspaceSlug, projectId, kind, targetId, shareId, role);
    runInAction(() => {
      const key = targetKey(kind, targetId);
      this.sharesByTarget[key] = (this.sharesByTarget[key] ?? []).map((item) => (item.id === shareId ? share : item));
    });
    return share;
  };

  removeShare = async (
    workspaceSlug: string,
    projectId: string,
    kind: TPageShareTargetKind,
    targetId: string,
    shareId: string
  ) => {
    await this.service.remove(workspaceSlug, projectId, kind, targetId, shareId);
    runInAction(() => {
      const key = targetKey(kind, targetId);
      this.sharesByTarget[key] = (this.sharesByTarget[key] ?? []).filter((item) => item.id !== shareId);
    });
  };
}
