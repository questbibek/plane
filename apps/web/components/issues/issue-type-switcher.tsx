/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { observer } from "mobx-react";
import { useParams } from "next/navigation";
// plane imports
import { useTranslation } from "@plane/i18n";
// store hooks
import { useIssueDetail } from "@/hooks/store/use-issue-detail";
import { useProjectWorkItemTypes } from "@/hooks/use-project-work-item-types";
// components
import { IssueIdentifier } from "@/components/issues/issue-detail/issue-identifier";
import type { TIssueOperations } from "@/components/issues/issue-detail/root";
import { WorkItemTypeSelect } from "@/components/work-item-types/type-select";

export type TIssueTypeSwitcherProps = {
  issueId: string;
  disabled: boolean;
  /** Used to persist a type change; without it the type is shown read-only. */
  issueOperations?: TIssueOperations;
};

/** Work item type picker + identifier shown in the detail page and peek overview header. */
export const IssueTypeSwitcher = observer(function IssueTypeSwitcher(props: TIssueTypeSwitcherProps) {
  const { issueId, disabled, issueOperations } = props;
  // router
  const { workspaceSlug } = useParams();
  // translation
  const { t } = useTranslation();
  // store hooks
  const {
    issue: { getIssueById },
  } = useIssueDetail();
  // derived values
  const issue = getIssueById(issueId);
  const { workItemTypes } = useProjectWorkItemTypes(issue?.project_id);

  if (!issue || !issue.project_id) return <></>;

  const projectId = issue.project_id;
  const hasTypes = !!workItemTypes && workItemTypes.length > 0;

  return (
    <div className="flex min-w-0 items-center gap-1.5">
      {(hasTypes || issue.type_id) && (
        <WorkItemTypeSelect
          testId="work-item-detail-type-select"
          projectId={projectId}
          value={issue.type_id}
          onChange={(typeId) => {
            if (!workspaceSlug || typeId === issue.type_id) return;
            void issueOperations?.update(workspaceSlug.toString(), projectId, issueId, { type_id: typeId });
          }}
          variant="pill-sm"
          disabled={disabled || !issueOperations}
          tooltip={{ heading: t("work_item_types.type") }}
        />
      )}
      <IssueIdentifier issueId={issueId} projectId={projectId} size="md" enableClickToCopyIdentifier />
    </div>
  );
});
