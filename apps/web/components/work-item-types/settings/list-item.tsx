/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { observer } from "mobx-react";
import { Archive, ArchiveRestore, Pencil, Star } from "lucide-react";
// plane imports
import { Tooltip } from "@makeplane/propel/components/tooltip";
import { useTranslation } from "@plane/i18n";
import type { IWorkItemType } from "@plane/types";
import { cn } from "@plane/utils";
// local imports
import { WorkItemTypeIcon } from "../type-icon";

type TWorkItemTypeListItemProps = {
  type: IWorkItemType;
  canManage: boolean;
  onEdit: () => void;
  onSetDefault: () => void;
  onArchive: () => void;
  onRestore: () => void;
};

const ACTION_BUTTON_CLASSNAME =
  "grid size-7 place-items-center rounded-md text-tertiary hover:bg-layer-1-hover hover:text-primary disabled:cursor-not-allowed disabled:opacity-40";

export const WorkItemTypeListItem = observer(function WorkItemTypeListItem(props: TWorkItemTypeListItemProps) {
  const { type, canManage, onEdit, onSetDefault, onArchive, onRestore } = props;
  const { t } = useTranslation();

  return (
    <div
      className={cn("flex items-center justify-between gap-3 rounded-lg border border-subtle bg-layer-1 px-3 py-2.5", {
        "opacity-70": !type.is_active,
      })}
      data-testid="work-item-type-row"
    >
      <div className="flex min-w-0 items-center gap-3">
        <WorkItemTypeIcon type={type} size="md" />
        <div className="flex min-w-0 flex-col">
          <div className="flex items-center gap-2">
            <span className="truncate text-body-sm-medium text-primary">{type.name}</span>
            {type.is_default && (
              <span className="rounded-sm bg-layer-2 px-1.5 py-0.5 text-caption-sm-medium text-secondary">
                {t("common.default")}
              </span>
            )}
          </div>
          {type.description && <span className="truncate text-body-xs-regular text-tertiary">{type.description}</span>}
        </div>
      </div>

      {canManage && (
        <div className="flex shrink-0 items-center gap-1">
          {type.is_active ? (
            <>
              {!type.is_default && (
                <Tooltip label={t("work_item_types.settings.set_as_default")}>
                  <button
                    type="button"
                    className={ACTION_BUTTON_CLASSNAME}
                    onClick={onSetDefault}
                    aria-label={t("work_item_types.settings.set_as_default")}
                  >
                    <Star className="size-3.5" />
                  </button>
                </Tooltip>
              )}
              <Tooltip label={t("edit")}>
                <button type="button" className={ACTION_BUTTON_CLASSNAME} onClick={onEdit} aria-label={t("edit")}>
                  <Pencil className="size-3.5" />
                </button>
              </Tooltip>
              <Tooltip label={type.is_default ? t("work_item_types.settings.cant_archive_default") : t("archive")}>
                <button
                  type="button"
                  className={ACTION_BUTTON_CLASSNAME}
                  onClick={onArchive}
                  disabled={type.is_default}
                  aria-label={t("archive")}
                >
                  <Archive className="size-3.5" />
                </button>
              </Tooltip>
            </>
          ) : (
            <Tooltip label={t("restore")}>
              <button type="button" className={ACTION_BUTTON_CLASSNAME} onClick={onRestore} aria-label={t("restore")}>
                <ArchiveRestore className="size-3.5" />
              </button>
            </Tooltip>
          )}
        </div>
      )}
    </div>
  );
});
