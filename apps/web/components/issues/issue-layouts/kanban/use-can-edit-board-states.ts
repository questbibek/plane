/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { useParams } from "next/navigation";
// plane imports
import { EUserPermissionsLevel } from "@plane/constants";
import type { TIssueGroupByOptions } from "@plane/types";
import { EUserProjectRoles } from "@plane/types";
// hooks
import { useUserPermissions } from "@/hooks/store/user";
import { useIssueStoreType } from "@/hooks/use-issue-layout-store";
// local imports
import { isWorkspaceLevel } from "../utils";

/**
 * Whether the board's columns are project states the current user may add or rename. Only a project-level board
 * grouped by `state` qualifies, and only for users who can edit states in project settings (project admins — the
 * same check `ProjectStateRoot` uses).
 */
export const useCanEditBoardStates = (groupBy: TIssueGroupByOptions | undefined): boolean => {
  const { workspaceSlug, projectId } = useParams();
  const storeType = useIssueStoreType();
  const { allowPermissions } = useUserPermissions();

  if (groupBy !== "state" || !workspaceSlug || !projectId || isWorkspaceLevel(storeType)) return false;

  return allowPermissions(
    [EUserProjectRoles.ADMIN],
    EUserPermissionsLevel.PROJECT,
    workspaceSlug.toString(),
    projectId.toString()
  );
};
