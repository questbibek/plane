/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { observer } from "mobx-react";
import { useParams } from "next/navigation";
import { FolderInput } from "lucide-react";
import { GlobeOutline, LockOutline, MembersOutline } from "@makeplane/propel/icons";
// plane imports
import { Avatar } from "@makeplane/propel/components/avatar";
import { Icon } from "@makeplane/propel/components/icon";
import { Tooltip } from "@makeplane/propel/components/tooltip";
import { FavoriteStar } from "@plane/blocks/common";
import { useTranslation } from "@plane/i18n";
import { renderFormattedDate, renderFormattedTime, getFileURL } from "@plane/utils";
// hooks
import { useMember } from "@/hooks/store/use-member";
import { usePageOperations } from "@/hooks/use-page-operations";
// plane web hooks
import type { EPageStoreType } from "@/hooks/store";
// store
import type { TPageInstance } from "@/store/pages/base-page";
// local imports
import { PageActions } from "../dropdowns";
import { PageTags } from "../tags/page-tags";
import type { TPageActions } from "../dropdowns";

export const PAGE_LIST_ACTIONS_ORDER: TPageActions[] = [
  "open-in-new-tab",
  "copy-link",
  "make-a-copy",
  "move-to-folder",
  "toggle-lock",
  "toggle-access",
  "share",
  "archive-restore",
  "delete",
];

type Props = {
  page: TPageInstance;
  parentRef: React.RefObject<HTMLElement | null>;
  storeType: EPageStoreType;
  onMoveToFolder?: () => void;
};

export const BlockItemAction = observer(function BlockItemAction(props: Props) {
  const { page, parentRef, storeType, onMoveToFolder } = props;
  // router
  const { projectId } = useParams();
  // store hooks
  const { getUserDetails } = useMember();
  const { t } = useTranslation();
  // page operations
  const { pageOperations } = usePageOperations({
    page,
  });
  // derived values
  const {
    access,
    created_at,
    updated_at,
    updated_by,
    is_favorite,
    is_shared,
    owned_by,
    canCurrentUserFavoritePage,
    canCurrentUserEditPage,
    isSharedWithCurrentUser,
  } = page;
  const ownerDetails = owned_by ? getUserDetails(owned_by) : undefined;
  const updatedByDetails = updated_by ? getUserDetails(updated_by) : undefined;
  const formatDateTime = (date: string | Date | undefined | null) =>
    date ? `${renderFormattedDate(date)} ${renderFormattedTime(date, "12-hour")}` : "";

  return (
    <>
      {/* tags */}
      <PageTags page={page} projectId={projectId?.toString() ?? ""} storeType={storeType} />
      {/* sharing: pages shared with the current user, or that the owner shared with others */}
      {(isSharedWithCurrentUser || (access !== 0 && is_shared)) && (
        <div className="grid size-(--control-height-sm) cursor-default place-items-center text-icon-secondary [--node-size:var(--control-glyph-sm)]">
          <Tooltip label={isSharedWithCurrentUser ? t("page_share.shared_with_you") : t("page_share.shared")}>
            <Icon icon={MembersOutline} />
          </Tooltip>
        </div>
      )}
      {/* page access */}
      <div className="grid size-(--control-height-sm) cursor-default place-items-center text-icon-secondary [--node-size:var(--control-glyph-sm)]">
        <Tooltip label={access === 0 ? "Public" : "Private"}>
          <Icon icon={access === 0 ? GlobeOutline : LockOutline} />
        </Tooltip>
      </div>
      {/* page details */}
      <div className="grid size-6 cursor-default place-items-center">
        <Tooltip label={`Owned by: ${ownerDetails?.display_name ?? ""}`} layout="stacked">
          <Avatar
            alt={ownerDetails?.display_name}
            fallback={ownerDetails?.display_name?.[0]?.toUpperCase()}
            src={getFileURL(ownerDetails?.avatar_url ?? "")}
            size="2xs"
          />
        </Tooltip>
      </div>
      {/* created at / last modified columns (fixed width so they line up row to row) */}
      <Tooltip label={`Created ${formatDateTime(created_at)} by ${ownerDetails?.display_name ?? ""}`} layout="stacked">
        <span className="hidden w-36 shrink-0 cursor-default truncate text-caption-sm-regular text-tertiary md:block">
          <span className="text-placeholder">Created </span>
          {created_at ? renderFormattedDate(created_at) : "--"}
        </span>
      </Tooltip>
      <Tooltip
        label={`Last modified ${formatDateTime(updated_at)}${updatedByDetails ? ` by ${updatedByDetails.display_name}` : ""}`}
        layout="stacked"
      >
        <span className="hidden w-36 shrink-0 cursor-default truncate text-caption-sm-regular text-tertiary md:block">
          <span className="text-placeholder">Modified </span>
          {updated_at ? renderFormattedDate(updated_at) : "--"}
        </span>
      </Tooltip>

      {/* favorite/unfavorite */}
      {canCurrentUserFavoritePage && (
        <FavoriteStar
          onClick={(e) => {
            e.preventDefault();
            e.stopPropagation();
            pageOperations.toggleFavorite();
          }}
          selected={is_favorite}
        />
      )}

      {/* quick actions dropdown */}
      <PageActions
        optionsOrder={PAGE_LIST_ACTIONS_ORDER}
        extraOptions={
          onMoveToFolder
            ? [
                {
                  key: "move-to-folder",
                  action: onMoveToFolder,
                  title: "Move to folder",
                  icon: FolderInput,
                  shouldRender: canCurrentUserEditPage,
                },
              ]
            : undefined
        }
        page={page}
        parentRef={parentRef}
        storeType={storeType}
      />
    </>
  );
});
