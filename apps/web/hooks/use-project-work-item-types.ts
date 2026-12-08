/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { useParams } from "next/navigation";
import useSWR from "swr";
// hooks
import { useWorkItemType } from "@/hooks/store/use-work-item-type";

export const getWorkItemTypesSWRKey = (workspaceSlug: string, projectId: string) =>
  `PROJECT_WORK_ITEM_TYPES_${workspaceSlug}_${projectId}`;

/**
 * Makes sure the work item types of a project are loaded (one shared request per project)
 * and returns them. Pass `includeArchived` to also get archived types.
 */
export const useProjectWorkItemTypes = (projectId: string | null | undefined, includeArchived = false) => {
  const { workspaceSlug } = useParams();
  const { fetchProjectWorkItemTypes, getProjectWorkItemTypes, isProjectWorkItemTypesFetched } = useWorkItemType();
  const slug = workspaceSlug?.toString();

  const { isLoading } = useSWR(
    slug && projectId ? getWorkItemTypesSWRKey(slug, projectId) : null,
    slug && projectId ? () => fetchProjectWorkItemTypes(slug, projectId) : null,
    { revalidateOnFocus: false, revalidateIfStale: false }
  );

  return {
    workItemTypes: getProjectWorkItemTypes(projectId, includeArchived),
    isLoading: isLoading && !isProjectWorkItemTypesFetched(projectId),
  };
};
