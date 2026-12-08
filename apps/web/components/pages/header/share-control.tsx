/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { useState } from "react";
import { observer } from "mobx-react";
import { ShareOutline } from "@makeplane/propel/icons";
// plane imports
import { Button } from "@makeplane/propel/components/button";
import { Icon } from "@makeplane/propel/components/icon";
import { useTranslation } from "@plane/i18n";
// plane web hooks
import type { EPageStoreType } from "@/hooks/store";
// store
import type { TPageInstance } from "@/store/pages/base-page";
// local imports
import { PageShareModal } from "../share/share-modal";

type Props = {
  page: TPageInstance;
  storeType: EPageStoreType;
};

export const PageShareControl = observer(function PageShareControl({ page, storeType }: Props) {
  const [isOpen, setIsOpen] = useState(false);
  const { t } = useTranslation();
  const projectId = page.project_ids?.[0];

  if (!projectId || !page.canCurrentUserAccessPage) return null;

  return (
    <>
      <Button
        variant="secondary"
        size="sm"
        stretch="auto"
        icon={<Icon icon={ShareOutline} />}
        label={t("page_share.share")}
        onClick={() => setIsOpen(true)}
      />
      <PageShareModal
        kind="page"
        page={page}
        isOpen={isOpen}
        onClose={() => setIsOpen(false)}
        projectId={projectId}
        storeType={storeType}
      />
    </>
  );
});
