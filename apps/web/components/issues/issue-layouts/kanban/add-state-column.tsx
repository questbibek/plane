/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { useState } from "react";
import type { FormEvent } from "react";
import { observer } from "mobx-react";
// plane imports
import { Button } from "@makeplane/propel/components/button";
import { Input } from "@makeplane/propel/components/input";
import { Select, SelectContent, SelectItem, SelectList, SelectTrigger } from "@makeplane/propel/components/select";
import { AddOutline } from "@makeplane/propel/icons";
import { StateGroupIcon } from "@plane/blocks/icons";
import { setToast } from "@plane/blocks/toast";
import { STATE_GROUPS } from "@plane/constants";
import { useTranslation } from "@plane/i18n";
import type { TStateGroups } from "@plane/types";
// hooks
import { useProjectState } from "@/hooks/store/use-project-state";

type TKanbanAddStateColumnProps = {
  workspaceSlug: string;
  projectId: string;
};

const STATE_GROUP_KEYS = Object.keys(STATE_GROUPS) as TStateGroups[];

/**
 * The trailing "Add column" control of a board grouped by state: opens a small inline form (name + state group)
 * that creates a project state, which then shows up as a new column.
 */
export const KanbanAddStateColumn = observer(function KanbanAddStateColumn(props: TKanbanAddStateColumnProps) {
  const { workspaceSlug, projectId } = props;
  // plane hooks
  const { t } = useTranslation();
  // store hooks
  const { projectStates, createState } = useProjectState();
  // states
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [name, setName] = useState("");
  const [group, setGroup] = useState<TStateGroups>("unstarted");
  const [isSubmitting, setIsSubmitting] = useState(false);
  // derived values
  const groupOptions = STATE_GROUP_KEYS.map((key) => ({ value: key, label: t(`workspace_projects.state.${key}`) }));

  const openForm = () => {
    // Default to the group of the last column, so a new column lands next to it.
    const lastStateGroup = projectStates?.[projectStates.length - 1]?.group;
    setGroup(lastStateGroup ?? "unstarted");
    setName("");
    setIsFormOpen(true);
  };

  const closeForm = () => {
    setIsFormOpen(false);
    setName("");
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const trimmedName = name.trim();
    if (!trimmedName || isSubmitting) return;
    setIsSubmitting(true);
    try {
      await createState(workspaceSlug, projectId, {
        name: trimmedName,
        group,
        color: STATE_GROUPS[group].color,
      });
      closeForm();
    } catch (error) {
      const status = (error as { status?: number } | undefined)?.status;
      setToast({
        type: "error",
        title: t("common.error.label"),
        message: status === 400 ? t("issue.board_columns.name_exists") : t("issue.board_columns.create_error"),
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  if (!isFormOpen)
    return (
      <div className="flex w-70 shrink-0 items-start">
        <button
          type="button"
          onClick={openForm}
          className="flex w-full items-center gap-1.5 rounded-lg border border-dashed border-subtle-1 px-3 py-2.5 text-body-sm-medium text-secondary hover:bg-layer-transparent-hover hover:text-primary focus-visible:ring-2 focus-visible:ring-accent-strong focus-visible:outline-none"
        >
          <AddOutline className="size-3.5 shrink-0" />
          {t("issue.board_columns.add_column")}
        </button>
      </div>
    );

  return (
    <div className="flex w-70 shrink-0 items-start">
      <form
        onSubmit={(event) => void handleSubmit(event)}
        onKeyDown={(event) => {
          if (event.key === "Escape") {
            event.stopPropagation();
            closeForm();
          }
        }}
        className="flex w-full flex-col gap-2 rounded-lg bg-layer-1 p-3"
        aria-label={t("issue.board_columns.add_column")}
      >
        <Input
          size="md"
          // The form opens on the user's click, so its first field takes focus.
          // eslint-disable-next-line jsx-a11y/no-autofocus
          autoFocus
          maxLength={100}
          autoComplete="off"
          aria-label={t("issue.board_columns.name_placeholder")}
          placeholder={t("issue.board_columns.name_placeholder")}
          value={name}
          onChange={(e) => setName(e.target.value)}
        />
        <Select<TStateGroups> items={groupOptions} value={group} onValueChange={(next) => next && setGroup(next)}>
          <SelectTrigger
            size="md"
            aria-label={t("issue.board_columns.state_group")}
            icon={<StateGroupIcon stateGroup={group} color={STATE_GROUPS[group].color} />}
          />
          <SelectContent side="bottom" align="start">
            <SelectList>
              {groupOptions.map((option) => (
                <SelectItem
                  key={option.value}
                  value={option.value}
                  label={option.label}
                  icon={<StateGroupIcon stateGroup={option.value} color={STATE_GROUPS[option.value].color} />}
                />
              ))}
            </SelectList>
          </SelectContent>
        </Select>
        <div className="flex items-center justify-end gap-2">
          <Button
            type="button"
            variant="secondary"
            size="sm"
            stretch="auto"
            label={t("common.cancel")}
            disabled={isSubmitting}
            onClick={closeForm}
          />
          <Button
            type="submit"
            variant="primary"
            size="sm"
            stretch="auto"
            label={t("common.add")}
            loading={isSubmitting}
            disabled={!name.trim()}
          />
        </div>
      </form>
    </div>
  );
});
