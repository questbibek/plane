/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

// plane imports
import { Tab, Tabs, TabsList } from "@makeplane/propel/components/tabs";
import { Tooltip } from "@makeplane/propel/components/tooltip";
import { ISSUE_LAYOUTS } from "@plane/constants";
import { useTranslation } from "@plane/i18n";
import type { EIssueLayoutTypes } from "@plane/types";
// components
import { IssueLayoutIcon } from "@/components/issues/issue-layouts/layout-icon";
// hooks
import { usePlatformOS } from "@/hooks/use-platform-os";

type Props = {
  layouts: EIssueLayoutTypes[];
  onChange: (layout: EIssueLayoutTypes) => void;
  selectedLayout: EIssueLayoutTypes | undefined;
};

type TLayoutTabsProps = Props & {
  showLabels: boolean;
};

function LayoutTabs(props: TLayoutTabsProps) {
  const { layouts, onChange, selectedLayout, showLabels } = props;
  const { isMobile } = usePlatformOS();
  const { t } = useTranslation();
  const handleOnChange = (layoutKey: EIssueLayoutTypes | null) => {
    if (layoutKey !== null && layouts.includes(layoutKey) && selectedLayout !== layoutKey) {
      onChange(layoutKey);
    }
  };

  return (
    <Tabs variant="contained" value={selectedLayout ?? null} onValueChange={handleOnChange}>
      <TabsList aria-label={t("common.layout")}>
        {ISSUE_LAYOUTS.map((layout) => {
          if (!layouts.includes(layout.key)) return null;
          const icon = <IssueLayoutIcon layout={layout.key} size={16} />;
          const label = t(layout.i18n_label);
          if (showLabels) return <Tab key={layout.key} value={layout.key} icon={icon} label={label} />;
          return (
            <Tooltip key={layout.key} label={label} disabled={isMobile}>
              <Tab value={layout.key} icon={icon} label="" aria-label={label} />
            </Tooltip>
          );
        })}
      </TabsList>
    </Tabs>
  );
}

/**
 * Segmented layout switcher. Wide headers (the header's `@6xl` container breakpoint) show icon + text tabs;
 * narrower ones fall back to icon-only tabs with tooltips so the rest of the toolbar keeps its room.
 */
export function LayoutSelection(props: Props) {
  return (
    <>
      <div className="hidden @6xl:flex">
        <LayoutTabs {...props} showLabels />
      </div>
      <div className="flex @6xl:hidden">
        <LayoutTabs {...props} showLabels={false} />
      </div>
    </>
  );
}
