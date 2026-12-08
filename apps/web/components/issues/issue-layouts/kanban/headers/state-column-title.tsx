/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { useRef, useState } from "react";
import { observer } from "mobx-react";
// plane imports
import { Input } from "@makeplane/propel/components/input";
import { setToast } from "@plane/blocks/toast";
import { useTranslation } from "@plane/i18n";
// hooks
import { useProjectState } from "@/hooks/store/use-project-state";

type TKanbanStateColumnTitleProps = {
  workspaceSlug: string;
  projectId: string;
  stateId: string;
  title: string;
};

/**
 * Column title for a board grouped by state: click (or Enter/Space) to rename the state inline.
 * Enter or blur saves, Escape cancels.
 */
export const KanbanStateColumnTitle = observer(function KanbanStateColumnTitle(props: TKanbanStateColumnTitleProps) {
  const { workspaceSlug, projectId, stateId, title } = props;
  // plane hooks
  const { t } = useTranslation();
  // store hooks
  const { updateState } = useProjectState();
  // states
  const [isEditing, setIsEditing] = useState(false);
  const [value, setValue] = useState(title);
  // refs: Enter and the blur that follows it must not save twice; Escape must not save at all
  const isSettledRef = useRef(false);

  const startEditing = () => {
    isSettledRef.current = false;
    setValue(title);
    setIsEditing(true);
  };

  const cancel = () => {
    isSettledRef.current = true;
    setIsEditing(false);
  };

  const save = async () => {
    if (isSettledRef.current) return;
    isSettledRef.current = true;
    setIsEditing(false);
    const name = value.trim();
    if (!name || name === title) return;
    try {
      await updateState(workspaceSlug, projectId, stateId, { name });
    } catch (error) {
      const status = (error as { status?: number } | undefined)?.status;
      setToast({
        type: "error",
        title: t("common.error.label"),
        message: status === 400 ? t("issue.board_columns.name_exists") : t("issue.board_columns.rename_error"),
      });
    }
  };

  if (isEditing)
    return (
      <Input
        size="md"
        // The user just asked to rename, so the field takes focus.
        // eslint-disable-next-line jsx-a11y/no-autofocus
        autoFocus
        maxLength={100}
        aria-label={t("issue.board_columns.rename")}
        value={value}
        onChange={(e) => setValue(e.target.value)}
        onFocus={(e) => e.target.select()}
        onBlur={() => void save()}
        onKeyDown={(e) => {
          if (e.key === "Enter") {
            e.preventDefault();
            void save();
          } else if (e.key === "Escape") {
            e.preventDefault();
            e.stopPropagation();
            cancel();
          }
        }}
      />
    );

  return (
    <button
      type="button"
      onClick={startEditing}
      title={t("issue.board_columns.rename")}
      aria-label={`${t("issue.board_columns.rename")}: ${title}`}
      className="line-clamp-1 inline-block cursor-text truncate overflow-hidden rounded-xs text-left text-body-sm-medium text-primary hover:bg-layer-transparent-hover focus-visible:ring-2 focus-visible:ring-accent-strong focus-visible:outline-none"
    >
      {title}
    </button>
  );
});
