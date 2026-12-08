/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { observer } from "mobx-react";
// plane imports
import { Badge } from "@makeplane/propel/components/badge";
import { Button as ButtonElement } from "@makeplane/propel/elements/button";
import { FilterOutline, SelectedFilterOutline } from "@makeplane/propel/icons";
import { useTranslation } from "@plane/i18n";
import { cn } from "@plane/utils";
import type { IFilterInstance } from "@plane/shared-state";
import type { TExternalFilter, TFilterProperty } from "@plane/types";
// components
import { AddFilterButton } from "@/components/rich-filters/add-filters/button";

type TFiltersToggleProps<P extends TFilterProperty, E extends TExternalFilter> = {
  filter: IFilterInstance<P, E> | undefined;
};

export const FiltersToggle = observer(function FiltersToggle<P extends TFilterProperty, E extends TExternalFilter>(
  props: TFiltersToggleProps<P, E>
) {
  const { filter } = props;
  // plane hooks
  const { t } = useTranslation();
  // derived values
  const activeConditionsCount = filter?.allConditionsForDisplay.length ?? 0;
  const hasAnyConditions = activeConditionsCount > 0;
  const isFilterRowVisible = filter?.isVisible ?? false;
  const hasUpdates = filter?.canUpdateView === true && filter?.hasChanges === true;
  const showFilterRowChangesPill = hasUpdates || hasAnyConditions;
  const showAddFilterButton = !hasAnyConditions && !isFilterRowVisible && !hasUpdates;
  const label = t("common.filters");

  const handleToggleFilter = () => {
    if (!filter) {
      console.error("Filters toggle error - filter instance not available");
      return;
    }
    filter.toggleVisibility();
  };

  // Show the add filter button when there are no active conditions, the filter row is hidden, and no unsaved changes exist
  if (filter && showAddFilterButton) {
    return (
      <AddFilterButton
        filter={filter}
        buttonConfig={{
          variant: "secondary",
          size: "md",
          label,
        }}
        onFilterSelect={() => filter?.toggleVisibility(true)}
      />
    );
  }

  const FilterIcon = showFilterRowChangesPill ? SelectedFilterOutline : FilterOutline;

  return (
    <ButtonElement
      variant="secondary"
      size="md"
      stretch="auto"
      onClick={handleToggleFilter}
      aria-pressed={isFilterRowVisible}
      // The badge is decorative; the count is part of the accessible name instead.
      aria-label={hasAnyConditions ? `${label} (${activeConditionsCount})` : undefined}
      // Accent chrome while the filter row is open or any filter is applied (Propel has no tinted variant).
      render={(buttonProps) => (
        <button
          type="button"
          {...buttonProps}
          className={cn(buttonProps.className, {
            "border-accent-strong bg-accent-subtle text-accent-primary hover:bg-accent-subtle-hover active:bg-accent-subtle-active":
              isFilterRowVisible || showFilterRowChangesPill,
          })}
        />
      )}
    >
      <FilterIcon
        className={cn("size-4 shrink-0", {
          "text-accent-primary [&_path]:fill-current": showFilterRowChangesPill,
        })}
      />
      {label}
      {hasAnyConditions && (
        <span aria-hidden className="flex">
          <Badge variant="brand" size="xs" label={String(activeConditionsCount)} />
        </span>
      )}
    </ButtonElement>
  );
});
