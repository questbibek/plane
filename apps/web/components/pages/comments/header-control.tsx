/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { useCallback } from "react";
import { observer } from "mobx-react";
import { useSearchParams } from "next/navigation";
// plane imports
import { Button } from "@makeplane/propel/components/button";
import { Icon } from "@makeplane/propel/components/icon";
import { Tooltip } from "@makeplane/propel/components/tooltip";
import { ChatOutline } from "@makeplane/propel/icons";
import { useTranslation } from "@plane/i18n";
// components
import {
  PAGE_NAVIGATION_PANE_TABS_QUERY_PARAM,
  PAGE_NAVIGATION_PANE_VERSION_QUERY_PARAM,
} from "@/components/pages/navigation-pane";
// hooks
import { usePageComments } from "@/hooks/store/use-page-comments";
import { useAppRouter } from "@/hooks/use-app-router";
import { useQueryParams } from "@/hooks/use-query-params";
// store
import type { TPageInstance } from "@/store/pages/base-page";
// local imports
import { PAGE_COMMENTS_PANE_TAB } from "./constants";

type Props = {
  page: TPageInstance;
};

/** Header toggle for the comments panel, labelled with the number of open threads. */
export const PageCommentsControl = observer(function PageCommentsControl({ page }: Props) {
  // router
  const router = useAppRouter();
  const searchParams = useSearchParams();
  const { updateQueryParams } = useQueryParams();
  // hooks
  const { t } = useTranslation();
  const { getOpenThreads } = usePageComments();
  // derived values
  const openCount = page.id ? getOpenThreads(page.id).length : 0;
  const isOpen = searchParams.get(PAGE_NAVIGATION_PANE_TABS_QUERY_PARAM) === PAGE_COMMENTS_PANE_TAB;

  const handleToggle = useCallback(() => {
    router.push(
      isOpen
        ? updateQueryParams({
            paramsToRemove: [PAGE_NAVIGATION_PANE_TABS_QUERY_PARAM, PAGE_NAVIGATION_PANE_VERSION_QUERY_PARAM],
          })
        : updateQueryParams({
            paramsToAdd: { [PAGE_NAVIGATION_PANE_TABS_QUERY_PARAM]: PAGE_COMMENTS_PANE_TAB },
            paramsToRemove: [PAGE_NAVIGATION_PANE_VERSION_QUERY_PARAM],
          })
    );
  }, [isOpen, router, updateQueryParams]);

  return (
    <Tooltip label={t("page_comments.toggle_tooltip")} side="bottom">
      <Button
        variant={isOpen ? "secondary" : "ghost"}
        size="md"
        stretch="auto"
        icon={<Icon icon={ChatOutline} />}
        label={openCount > 0 ? String(openCount) : t("page_comments.title")}
        aria-label={t("page_comments.toggle_aria_label", { count: openCount })}
        aria-pressed={isOpen}
        onClick={handleToggle}
      />
    </Tooltip>
  );
});
