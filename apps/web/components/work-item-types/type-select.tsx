/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { observer } from "mobx-react";
// plane imports
import { Select } from "@plane/blocks/select";
import type { SelectTooltip, SelectVariant } from "@plane/blocks/select";
import { useTranslation } from "@plane/i18n";
import type { IWorkItemType } from "@plane/types";
// hooks
import { useWorkItemType } from "@/hooks/store/use-work-item-type";
import { useProjectWorkItemTypes } from "@/hooks/use-project-work-item-types";
// local imports
import { WorkItemTypeIcon } from "./type-icon";

type TWorkItemTypeSelectProps = {
  /** Project whose (active) types are offered. */
  projectId: string | null | undefined;
  /** Current type id (`null` / `undefined` when none). */
  value: string | null | undefined;
  onChange: (typeId: string) => void;
  variant: SelectVariant;
  disabled?: boolean;
  placeholder?: string;
  onClose?: () => void;
  className?: string;
  tooltip?: SelectTooltip;
  /** Hide the type name on the trigger and show only its icon. */
  hideLabel?: boolean;
  testId?: string;
  tabIndex?: number;
};

/**
 * Single-select picker for a work item's type. Archived types are never offered, but a work
 * item that still carries one keeps showing it on the trigger.
 */
export const WorkItemTypeSelect = observer(function WorkItemTypeSelect(props: TWorkItemTypeSelectProps) {
  const {
    projectId,
    value,
    onChange,
    variant,
    disabled = false,
    placeholder,
    onClose,
    className,
    tooltip,
    hideLabel = false,
    testId,
    tabIndex,
  } = props;
  // translation
  const { t } = useTranslation();
  // store hooks
  const { workItemTypes } = useProjectWorkItemTypes(projectId);
  const { getWorkItemTypeById } = useWorkItemType();
  // derived values
  const selected = getWorkItemTypeById(value) ?? null;
  const placeholderText = placeholder ?? t("work_item_types.type");

  return (
    <Select<IWorkItemType>
      getValues={() => workItemTypes ?? []}
      value={selected}
      onChange={(typeId) => {
        if (typeId) onChange(typeId);
      }}
      disabled={disabled}
      placeholder={placeholderText}
      showSearch={(workItemTypes?.length ?? 0) > 7}
      onClose={onClose}
      pinSelected={false}
      getOptionValue={(option) => option.id}
      getOptionLabel={(option) => option.name}
      getOptionIcon={(option) => <WorkItemTypeIcon type={option} size="sm" />}
    >
      <Select.Trigger<IWorkItemType>
        disabled={disabled}
        variant={variant}
        tabIndex={tabIndex}
        className={className}
        data-testid={testId}
        prependIcon={(types) => <WorkItemTypeIcon type={types[0]} size="sm" />}
        label={(types) => types[0]?.name ?? placeholderText}
        tooltip={tooltip}
      >
        {(types) => {
          if (hideLabel) return null;
          const label = types[0]?.name ?? placeholderText;
          return <span className="min-w-0 grow truncate text-left">{label}</span>;
        }}
      </Select.Trigger>
    </Select>
  );
});
