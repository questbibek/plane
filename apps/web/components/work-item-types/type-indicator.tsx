/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { observer } from "mobx-react";
// plane imports
import { Tooltip } from "@makeplane/propel/components/tooltip";
// hooks
import { useWorkItemType } from "@/hooks/store/use-work-item-type";
import { useProjectWorkItemTypes } from "@/hooks/use-project-work-item-types";
import { usePlatformOS } from "@/hooks/use-platform-os";
// local imports
import { WorkItemTypeIcon } from "./type-icon";

type TWorkItemTypeIndicatorProps = {
  projectId: string | null | undefined;
  typeId: string | null | undefined;
  size?: "xs" | "sm" | "md";
};

/** Read-only coloured type icon with the type name as tooltip (list rows, board cards, ...). */
export const WorkItemTypeIndicator = observer(function WorkItemTypeIndicator(props: TWorkItemTypeIndicatorProps) {
  const { projectId, typeId, size = "sm" } = props;
  // store hooks
  useProjectWorkItemTypes(projectId);
  const { getWorkItemTypeById } = useWorkItemType();
  const { isMobile } = usePlatformOS();
  // derived values
  const type = getWorkItemTypeById(typeId);

  if (!type) return null;

  return (
    <Tooltip label={type.name} disabled={isMobile}>
      <span className="inline-flex flex-shrink-0" aria-label={type.name}>
        <WorkItemTypeIcon type={type} size={size} />
      </span>
    </Tooltip>
  );
});
