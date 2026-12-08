/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { useState } from "react";
import { observer } from "mobx-react";
import useSWR from "swr";
// plane imports
import { Button } from "@makeplane/propel/components/button";
import { ConfirmDialog } from "@plane/blocks/dialog";
import { Loader } from "@plane/blocks/skeleton";
import { setToast } from "@plane/blocks/toast";
import { useTranslation } from "@plane/i18n";
import type { IWorkItemType, TWorkItemTypePayload } from "@plane/types";
// hooks
import { useWorkItemType } from "@/hooks/store/use-work-item-type";
import { getWorkItemTypesSWRKey } from "@/hooks/use-project-work-item-types";
// local imports
import { WorkItemTypeForm } from "./form";
import { WorkItemTypeListItem } from "./list-item";

type TWorkItemTypesSettingsRootProps = {
  workspaceSlug: string;
  projectId: string;
  canManage: boolean;
};

type TApiError = { error?: string; name?: string[] | string } | undefined;

const isConflictError = (error: TApiError) => {
  if (!error) return false;
  const nameError = Array.isArray(error.name) ? error.name.join(" ") : error.name;
  return !!nameError?.toLowerCase().includes("already exists") || !!error.error?.toLowerCase().includes("already");
};

export const WorkItemTypesSettingsRoot = observer(function WorkItemTypesSettingsRoot(
  props: TWorkItemTypesSettingsRootProps
) {
  const { workspaceSlug, projectId, canManage } = props;
  // translation
  const { t } = useTranslation();
  // store
  const {
    fetchProjectWorkItemTypes,
    getProjectWorkItemTypes,
    createWorkItemType,
    updateWorkItemType,
    setDefaultWorkItemType,
    archiveWorkItemType,
    restoreWorkItemType,
  } = useWorkItemType();
  // states
  const [isCreating, setIsCreating] = useState(false);
  const [editingTypeId, setEditingTypeId] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [archivingType, setArchivingType] = useState<IWorkItemType | null>(null);
  const [isArchiving, setIsArchiving] = useState(false);

  // always revalidate here, so admins see changes made elsewhere
  const { isLoading } = useSWR(`${getWorkItemTypesSWRKey(workspaceSlug, projectId)}_SETTINGS`, () =>
    fetchProjectWorkItemTypes(workspaceSlug, projectId)
  );

  const allTypes = getProjectWorkItemTypes(projectId, true);
  const activeTypes = allTypes?.filter((type) => type.is_active);
  const archivedTypes = allTypes?.filter((type) => !type.is_active);

  const showError = (message?: string) =>
    setToast({ type: "error", title: t("error"), message: message ?? t("work_item_types.settings.toast.error") });

  const handleCreate = async (data: TWorkItemTypePayload) => {
    setIsSubmitting(true);
    try {
      const lastLevel = allTypes?.length ? Math.max(...allTypes.map((type) => type.level)) : -1;
      await createWorkItemType(workspaceSlug, projectId, { ...data, level: lastLevel + 1 });
      setToast({ type: "success", title: t("work_item_types.create.toast.success.message") });
      setIsCreating(false);
    } catch (error) {
      showError(
        isConflictError(error as TApiError)
          ? t("work_item_types.create.toast.error.message.conflict", { name: data.name })
          : t("work_item_types.create.toast.error.message.default")
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleUpdate = async (typeId: string, data: TWorkItemTypePayload) => {
    setIsSubmitting(true);
    try {
      await updateWorkItemType(workspaceSlug, projectId, typeId, data);
      setToast({ type: "success", title: t("work_item_types.update.toast.success.message", { name: data.name }) });
      setEditingTypeId(null);
    } catch (error) {
      showError(
        isConflictError(error as TApiError)
          ? t("work_item_types.update.toast.error.message.conflict", { name: data.name })
          : t("work_item_types.update.toast.error.message.default")
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleSetDefault = async (type: IWorkItemType) => {
    try {
      await setDefaultWorkItemType(workspaceSlug, projectId, type.id);
      setToast({ type: "success", title: t("work_item_types.settings.toast.default_success", { name: type.name }) });
    } catch {
      showError();
    }
  };

  const handleArchive = async () => {
    if (!archivingType) return;
    setIsArchiving(true);
    try {
      await archiveWorkItemType(workspaceSlug, projectId, archivingType.id);
      setToast({
        type: "success",
        title: t("work_item_types.settings.toast.archive_success", { name: archivingType.name }),
      });
      setArchivingType(null);
    } catch {
      showError();
    } finally {
      setIsArchiving(false);
    }
  };

  const handleRestore = async (type: IWorkItemType) => {
    try {
      await restoreWorkItemType(workspaceSlug, projectId, type.id);
      setToast({ type: "success", title: t("work_item_types.settings.toast.restore_success", { name: type.name }) });
    } catch {
      showError();
    }
  };

  const renderItem = (type: IWorkItemType) =>
    editingTypeId === type.id ? (
      <WorkItemTypeForm
        key={type.id}
        data={type}
        isSubmitting={isSubmitting}
        onSubmit={(data) => handleUpdate(type.id, data)}
        onCancel={() => setEditingTypeId(null)}
      />
    ) : (
      <WorkItemTypeListItem
        key={type.id}
        type={type}
        canManage={canManage}
        onEdit={() => {
          setIsCreating(false);
          setEditingTypeId(type.id);
        }}
        onSetDefault={() => void handleSetDefault(type)}
        onArchive={() => setArchivingType(type)}
        onRestore={() => void handleRestore(type)}
      />
    );

  if (isLoading && !allTypes) {
    return (
      <Loader className="flex flex-col gap-2">
        <Loader.Item height="52px" />
        <Loader.Item height="52px" />
        <Loader.Item height="52px" />
        <Loader.Item height="52px" />
      </Loader>
    );
  }

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-2">
        {canManage && !isCreating && (
          <div className="flex justify-end">
            <Button
              variant="primary"
              size="sm"
              stretch="auto"
              label={t("work_item_types.create.button")}
              onClick={() => {
                setEditingTypeId(null);
                setIsCreating(true);
              }}
            />
          </div>
        )}
        {isCreating && (
          <WorkItemTypeForm isSubmitting={isSubmitting} onSubmit={handleCreate} onCancel={() => setIsCreating(false)} />
        )}
        {activeTypes?.length === 0 && !isCreating && (
          <p className="rounded-lg border border-dashed border-subtle px-4 py-6 text-center text-body-xs-regular text-tertiary">
            {t("work_item_types.settings.empty")}
          </p>
        )}
        {activeTypes?.map(renderItem)}
      </div>

      {!!archivedTypes?.length && (
        <div className="flex flex-col gap-2">
          <span className="text-caption-md-medium text-tertiary">{t("work_item_types.settings.archived_section")}</span>
          {archivedTypes.map(renderItem)}
        </div>
      )}

      <ConfirmDialog
        isOpen={!!archivingType}
        handleClose={() => setArchivingType(null)}
        handleSubmit={handleArchive}
        isSubmitting={isArchiving}
        variant="warning"
        primaryButtonText={{ default: t("archive"), loading: t("work_item_types.settings.archiving") }}
        title={t("work_item_types.settings.archive_confirmation.title", { name: archivingType?.name ?? "" })}
        content={t("work_item_types.settings.archive_confirmation.description")}
      />
    </div>
  );
});
