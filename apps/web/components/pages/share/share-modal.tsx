/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { useEffect, useMemo, useState } from "react";
import { observer } from "mobx-react";
import { useParams } from "next/navigation";
import { ChevronDownOutline, DeleteOutline, GlobeOutline, LockOutline } from "@makeplane/propel/icons";
// plane imports
import { Avatar } from "@makeplane/propel/components/avatar";
import { Button } from "@makeplane/propel/components/button";
import {
  Dialog,
  DialogActions,
  DialogBody,
  DialogContent,
  DialogHeader,
  DialogHeading,
  DialogMain,
  DialogTitle,
} from "@makeplane/propel/components/dialog";
import { Icon } from "@makeplane/propel/components/icon";
import { Menu, MenuContent, MenuItem, MenuSeparator, MenuTrigger } from "@makeplane/propel/components/menu";
import { setToast } from "@plane/blocks/toast";
import { EPageAccess, EUserPermissions } from "@plane/constants";
import { useTranslation } from "@plane/i18n";
import type { TPageFolder, TPageShare, TPageShareRole } from "@plane/types";
import { getFileURL } from "@plane/utils";
// components
import { MemberSelect } from "@/components/dropdowns/member/member-select";
// hooks
import { useMember } from "@/hooks/store/use-member";
import { useUser, useUserPermissions } from "@/hooks/store/user";
import type { EPageStoreType } from "@/hooks/store";
import { usePageStore } from "@/hooks/store";
import { usePageOperations } from "@/hooks/use-page-operations";
// store
import type { TPageInstance } from "@/store/pages/base-page";

type TShareTarget = { kind: "page"; page: TPageInstance } | { kind: "folder"; folder: TPageFolder };

type Props = TShareTarget & {
  isOpen: boolean;
  onClose: () => void;
  projectId: string;
  storeType: EPageStoreType;
};

const SHARE_ROLES: TPageShareRole[] = ["viewer", "editor"];

type TRoleMenuProps = {
  role: TPageShareRole;
  disabled: boolean;
  /** false: the menu only offers removal (people may remove themselves) */
  canChangeRole?: boolean;
  allowEditor: boolean;
  onChange: (role: TPageShareRole) => void;
  onRemove?: () => void;
};

const ShareRoleMenu = function ShareRoleMenu(props: TRoleMenuProps) {
  const { role, disabled, canChangeRole = true, allowEditor, onChange, onRemove } = props;
  const { t } = useTranslation();
  const roleLabel = (value: TPageShareRole) => t(`page_share.roles.${value}`);

  if (disabled) return <span className="shrink-0 text-12 text-tertiary">{roleLabel(role)}</span>;

  return (
    <Menu>
      <MenuTrigger
        render={
          <Button
            variant="ghost"
            size="sm"
            stretch="auto"
            label={roleLabel(role)}
            icon={<Icon icon={ChevronDownOutline} />}
            iconPosition="end"
          />
        }
      />
      <MenuContent side="bottom" align="end">
        {SHARE_ROLES.filter((value) => canChangeRole && (allowEditor || value === "viewer")).map((value) => (
          <MenuItem key={value} label={roleLabel(value)} selected={value === role} onClick={() => onChange(value)} />
        ))}
        {onRemove && (
          <>
            {canChangeRole && <MenuSeparator />}
            <MenuItem
              variant="danger"
              icon={<Icon icon={DeleteOutline} />}
              label={t("page_share.remove_access")}
              onClick={onRemove}
            />
          </>
        )}
      </MenuContent>
    </Menu>
  );
};

/** Page access toggle; a separate component so the page operations hook only runs for pages. */
const PageGeneralAccess = observer(function PageGeneralAccess({ page }: { page: TPageInstance }) {
  const { t } = useTranslation();
  const { pageOperations } = usePageOperations({ page });
  const isPublic = page.access === EPageAccess.PUBLIC;
  // the API lets only the owner change public/private
  const canChange = page.isCurrentUserOwner && !page.archived_at;

  const option = (value: "public" | "private") => (
    <div className="flex min-w-0 items-center gap-2">
      <Icon icon={value === "public" ? GlobeOutline : LockOutline} />
      <div className="min-w-0">
        <p className="truncate text-13 text-primary">{t(`page_share.${value}`)}</p>
        <p className="truncate text-11 text-tertiary">{t(`page_share.${value}_description`)}</p>
      </div>
    </div>
  );

  return (
    <section className="space-y-2">
      <p className="text-12 font-medium text-secondary">{t("page_share.general_access")}</p>
      <div className="flex items-center justify-between gap-3">
        {option(isPublic ? "public" : "private")}
        {canChange && (
          <Menu>
            <MenuTrigger
              render={
                <Button
                  variant="ghost"
                  size="sm"
                  stretch="auto"
                  label={t(isPublic ? "page_share.public" : "page_share.private")}
                  icon={<Icon icon={ChevronDownOutline} />}
                  iconPosition="end"
                />
              }
            />
            <MenuContent side="bottom" align="end">
              <MenuItem
                label={t("page_share.public")}
                selected={isPublic}
                onClick={() => !isPublic && pageOperations.toggleAccess()}
              />
              <MenuItem
                label={t("page_share.private")}
                selected={!isPublic}
                onClick={() => isPublic && pageOperations.toggleAccess()}
              />
            </MenuContent>
          </Menu>
        )}
      </div>
    </section>
  );
});

export const PageShareModal = observer(function PageShareModal(props: Props) {
  const { isOpen, onClose, projectId, storeType } = props;
  const { t } = useTranslation();
  // router
  const { workspaceSlug } = useParams();
  const slug = workspaceSlug?.toString() ?? "";
  // states
  const [memberToAdd, setMemberToAdd] = useState<string | null>(null);
  const [roleToAdd, setRoleToAdd] = useState<TPageShareRole>("viewer");
  const [isSubmitting, setIsSubmitting] = useState(false);
  // store hooks
  const { shares: shareStore } = usePageStore(storeType);
  const {
    getUserDetails,
    project: { getProjectMemberIds, getProjectMemberDetails, fetchProjectMembers },
  } = useMember();
  const { data: currentUser } = useUser();
  const { getProjectRoleByWorkspaceSlugAndProjectId } = useUserPermissions();
  // derived values
  const kind = props.kind;
  const targetId = (props.kind === "page" ? props.page.id : props.folder.id) ?? "";
  const targetName = (props.kind === "page" ? props.page.name : props.folder.name) || t("page_share.untitled");
  const ownerId = props.kind === "page" ? props.page.owned_by : props.folder.created_by;
  const isAdmin = getProjectRoleByWorkspaceSlugAndProjectId(slug, projectId) === EUserPermissions.ADMIN;
  const canManage = (!!ownerId && ownerId === currentUser?.id) || isAdmin;
  const shares = shareStore.getShares(kind, targetId);
  const projectMemberIds = getProjectMemberIds(projectId, true);
  const isGuest = (userId: string) => getProjectMemberDetails(userId, projectId)?.role === EUserPermissions.GUEST;
  const excludeIds = useMemo(
    () => [...(ownerId ? [ownerId] : []), ...(shares ?? []).map((share) => share.user)],
    [ownerId, shares]
  );

  useEffect(() => {
    if (!isOpen || !slug || !targetId) return;
    shareStore.fetchShares(slug, projectId, kind, targetId).catch(() => undefined);
    if (!projectMemberIds) fetchProjectMembers(slug, projectId).catch(() => undefined);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, slug, projectId, kind, targetId]);

  useEffect(() => {
    if (!isOpen) {
      setMemberToAdd(null);
      setRoleToAdd("viewer");
    }
  }, [isOpen]);

  const handleError = (error: unknown) => {
    const message = (error as { error?: string } | undefined)?.error;
    setToast({ type: "error", title: t("page_share.error_title"), message: message ?? t("page_share.error") });
  };

  const handleAdd = async () => {
    if (!memberToAdd) return;
    setIsSubmitting(true);
    try {
      await shareStore.addShare(slug, projectId, kind, targetId, {
        member: memberToAdd,
        role: isGuest(memberToAdd) ? "viewer" : roleToAdd,
      });
      if (props.kind === "page") props.page.mutateProperties({ is_shared: true });
      setMemberToAdd(null);
    } catch (error) {
      handleError(error);
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleRoleChange = (share: TPageShare, role: TPageShareRole) => {
    if (role === share.role) return;
    shareStore.updateShareRole(slug, projectId, kind, targetId, share.id, role).catch(handleError);
  };

  const handleRemove = async (share: TPageShare) => {
    try {
      await shareStore.removeShare(slug, projectId, kind, targetId, share.id);
      if (props.kind === "page")
        props.page.mutateProperties({ is_shared: (shareStore.getShares(kind, targetId) ?? []).length > 0 });
      // removing yourself from a page shared with you closes the modal
      if (share.user === currentUser?.id) onClose();
    } catch (error) {
      handleError(error);
    }
  };

  const renderPerson = (userId: string, trailing: React.ReactNode) => {
    const user = getUserDetails(userId);
    const name = user?.display_name ?? "";
    return (
      <div key={userId} className="flex items-center justify-between gap-3 py-1.5">
        <div className="flex min-w-0 items-center gap-2">
          <Avatar alt={name} fallback={name?.[0]?.toUpperCase()} src={getFileURL(user?.avatar_url ?? "")} size="sm" />
          <span className="truncate text-13 text-primary">
            {name}
            {userId === currentUser?.id && <span className="text-tertiary"> ({t("you")})</span>}
          </span>
        </div>
        {trailing}
      </div>
    );
  };

  return (
    <Dialog
      open={isOpen}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <DialogContent size="md">
        <DialogMain>
          <DialogHeader>
            <DialogHeading>
              <DialogTitle>{t("page_share.title", { name: targetName })}</DialogTitle>
            </DialogHeading>
          </DialogHeader>
          <DialogBody>
            <div className="space-y-5">
              {props.kind === "page" ? (
                <PageGeneralAccess page={props.page} />
              ) : (
                <p className="text-12 text-tertiary">{t("page_share.folder_description")}</p>
              )}

              {canManage && (
                <section className="space-y-2">
                  <p className="text-12 font-medium text-secondary">{t("page_share.add_people")}</p>
                  <div className="flex items-center gap-2">
                    <div className="min-w-0 flex-1">
                      <MemberSelect
                        variant="select-md"
                        memberIds={projectMemberIds ?? []}
                        excludeIds={excludeIds}
                        value={memberToAdd}
                        onChange={(id) => setMemberToAdd(id)}
                        placeholder={t("page_share.select_member")}
                        className="w-full"
                      />
                    </div>
                    <ShareRoleMenu
                      role={memberToAdd && isGuest(memberToAdd) ? "viewer" : roleToAdd}
                      disabled={false}
                      allowEditor={!memberToAdd || !isGuest(memberToAdd)}
                      onChange={setRoleToAdd}
                    />
                    <Button
                      variant="primary"
                      size="md"
                      stretch="auto"
                      label={t("page_share.add")}
                      onClick={handleAdd}
                      loading={isSubmitting}
                      disabled={!memberToAdd}
                    />
                  </div>
                </section>
              )}

              <section className="space-y-1">
                <p className="text-12 font-medium text-secondary">{t("page_share.people_with_access")}</p>
                {ownerId &&
                  renderPerson(
                    ownerId,
                    <span className="shrink-0 text-12 text-tertiary">{t("page_share.owner")}</span>
                  )}
                {(shares ?? []).map((share) =>
                  renderPerson(
                    share.user,
                    <ShareRoleMenu
                      role={share.role}
                      disabled={!canManage && share.user !== currentUser?.id}
                      canChangeRole={canManage}
                      allowEditor={!isGuest(share.user)}
                      onChange={(role) => handleRoleChange(share, role)}
                      onRemove={() => void handleRemove(share)}
                    />
                  )
                )}
                {shares && shares.length === 0 && (
                  <p className="py-1.5 text-12 text-tertiary">{t("page_share.empty")}</p>
                )}
              </section>
            </div>
          </DialogBody>
        </DialogMain>
        <DialogActions>
          <Button variant="secondary" size="md" stretch="auto" onClick={onClose} label={t("page_share.done")} />
        </DialogActions>
      </DialogContent>
    </Dialog>
  );
});
