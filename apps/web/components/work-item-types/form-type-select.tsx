/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { useEffect } from "react";
import { observer } from "mobx-react";
// hooks
import { useWorkItemType } from "@/hooks/store/use-work-item-type";
import { useProjectWorkItemTypes } from "@/hooks/use-project-work-item-types";
// local imports
import { WorkItemTypeSelect } from "./type-select";

type TWorkItemTypeFormSelectProps = {
  projectId: string | null;
  value: string | null | undefined;
  onChange: (typeId: string) => void;
  /** When true (creating a work item), an empty value is filled with the project's default type. */
  applyDefault: boolean;
  tabIndex?: number;
};

/** Type chip for the create / edit work item modal. */
export const WorkItemTypeFormSelect = observer(function WorkItemTypeFormSelect(props: TWorkItemTypeFormSelectProps) {
  const { projectId, value, onChange, applyDefault, tabIndex } = props;
  // store hooks
  const { workItemTypes } = useProjectWorkItemTypes(projectId);
  const { getProjectDefaultWorkItemType, getWorkItemTypeById } = useWorkItemType();
  // derived values
  const defaultTypeId = getProjectDefaultWorkItemType(projectId)?.id;
  const currentType = getWorkItemTypeById(value);
  // a type from another project (left over after switching projects) is not valid here
  const isForeignValue = !!value && !!workItemTypes && !!currentType && currentType.project_id !== projectId;

  useEffect(() => {
    if (!applyDefault || !defaultTypeId) return;
    if (!value || isForeignValue) onChange(defaultTypeId);
    // oxlint-disable-next-line eslint-plugin-react-hooks/exhaustive-deps
  }, [applyDefault, defaultTypeId, value, isForeignValue]);

  if (workItemTypes && workItemTypes.length === 0) return null;

  return (
    <WorkItemTypeSelect
      testId="create-work-item-type-select"
      projectId={projectId}
      value={isForeignValue ? defaultTypeId : value}
      onChange={onChange}
      variant="pill-md"
      tabIndex={tabIndex}
    />
  );
});
