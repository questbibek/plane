/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { useCallback } from "react";
// plane imports
import type { ICustomField, TCustomFieldValueData, TIssue, TIssueRelationTypes } from "@plane/types";
import { convertHTMLToMarkdown, generateWorkItemLink } from "@plane/utils";
// hooks
import { useEstimate, useProjectEstimates } from "@/hooks/store/estimates";
import { useCustomField } from "@/hooks/store/use-custom-field";
import { useCycle } from "@/hooks/store/use-cycle";
import { useIssueDetail } from "@/hooks/store/use-issue-detail";
import { useLabel } from "@/hooks/store/use-label";
import { useMember } from "@/hooks/store/use-member";
import { useModule } from "@/hooks/store/use-module";
import { useProject } from "@/hooks/store/use-project";
import { useProjectState } from "@/hooks/store/use-project-state";
import { useWorkItemType } from "@/hooks/store/use-work-item-type";
import { useParseEditorContent } from "@/hooks/use-parse-editor-content";
// local imports
import type { TExportCustomField, TExportRef, TExportRichText, TWorkItemExport } from "./serialize";
import { RELATION_LABELS, WORK_ITEM_EXPORT_SCHEMA } from "./serialize";

type TArgs = {
  workspaceSlug: string;
  issue: TIssue;
};

export type TCollectOptions = {
  /** Drop images from the description and comments. */
  noAssets: boolean;
  /** Fetch comments before exporting; skipped when the user excludes them. */
  includeComments: boolean;
};

const getOrigin = () => (typeof window !== "undefined" ? (window.location.origin ?? "") : "");

/**
 * Resolves one work item into a self-contained {@link TWorkItemExport} snapshot: ids become names,
 * rich text is available as Markdown and editor HTML, and lists that the detail view loads lazily
 * (comments, sub-work items, relations, links, attachments, custom field values) are fetched first.
 */
export const useWorkItemExport = ({ workspaceSlug, issue }: TArgs) => {
  const projectId = issue.project_id ?? "";
  // store hooks
  const {
    issue: { getIssueById },
    comment: { fetchComments, getCommentsByIssueId, getCommentById },
    subIssues: { fetchSubIssues, subIssuesByIssueId },
    relation: { fetchRelations, getRelationsByIssueId },
    link: { fetchLinks, getLinksByIssueId, getLinkById },
    attachment: { fetchAttachments, getAttachmentsByIssueId, getAttachmentById },
  } = useIssueDetail();
  const { getProjectById, getProjectIdentifierById } = useProject();
  const { getStateById } = useProjectState();
  const { getUserDetails } = useMember();
  const { getLabelById } = useLabel();
  const { getCycleById } = useCycle();
  const { getModuleById } = useModule();
  const { getWorkItemTypeById } = useWorkItemType();
  const { fetchProjectCustomFields, fetchIssueCustomFieldValues, getProjectCustomFields, getIssueCustomFieldValue } =
    useCustomField();
  const { currentActiveEstimateIdByProjectId } = useProjectEstimates();
  const { estimatePointById } = useEstimate(projectId ? currentActiveEstimateIdByProjectId(projectId) : undefined);
  const { getEditorMetaData, replaceCustomComponentsFromMarkdownContent } = useParseEditorContent({
    projectId,
    workspaceSlug,
  });

  const toRichText = useCallback(
    (html: string | undefined, noAssets: boolean): TExportRichText => {
      const source = html?.trim() ? html : "";
      if (!source || source === "<p></p>") return { html: "", markdown: "" };
      const markdown = replaceCustomComponentsFromMarkdownContent({
        markdownContent: convertHTMLToMarkdown({ description_html: source, metaData: getEditorMetaData(source) }),
        noAssets,
      });
      return { html: source, markdown };
    },
    [getEditorMetaData, replaceCustomComponentsFromMarkdownContent]
  );

  const workItemUrl = useCallback(
    (item: Pick<TIssue, "id" | "project_id" | "sequence_id" | "archived_at">) =>
      `${getOrigin()}${generateWorkItemLink({
        workspaceSlug,
        projectId: item.project_id,
        issueId: item.id,
        projectIdentifier: getProjectIdentifierById(item.project_id),
        sequenceId: item.sequence_id,
        isArchived: !!item.archived_at,
      })}`,
    [getProjectIdentifierById, workspaceSlug]
  );

  const toRef = useCallback(
    (item: TIssue | undefined): TExportRef | null => {
      if (!item) return null;
      return {
        id: item.id,
        identifier: `${getProjectIdentifierById(item.project_id) ?? ""}-${item.sequence_id}`,
        name: item.name,
        state: getStateById(item.state_id)?.name,
        url: workItemUrl(item),
      };
    },
    [getProjectIdentifierById, getStateById, workItemUrl]
  );

  const formatCustomFieldValue = useCallback(
    (field: ICustomField, value: TCustomFieldValueData | undefined): TExportCustomField["value"] => {
      if (value === undefined || value === null) return null;
      const options = field.settings?.options ?? [];
      const optionName = (id: string) => options.find((option) => option.id === id)?.name ?? id;
      const asList = Array.isArray(value) ? value : [String(value)];
      switch (field.field_type) {
        case "select":
          return optionName(String(value));
        case "multi_select":
          return asList.map(optionName);
        case "label":
          return asList.map((id) => getLabelById(id)?.name ?? id);
        case "member":
          return asList.map((id) => getUserDetails(id)?.display_name ?? id).join(", ");
        default:
          return value;
      }
    },
    [getLabelById, getUserDetails]
  );

  const collect = useCallback(
    async (options: TCollectOptions): Promise<TWorkItemExport> => {
      const issueId = issue.id;
      // A failed side fetch should not block the export; whatever is already in the store is used.
      if (projectId) {
        await Promise.allSettled([
          options.includeComments ? fetchComments(workspaceSlug, projectId, issueId, "mutate") : Promise.resolve(),
          fetchSubIssues(workspaceSlug, projectId, issueId),
          fetchRelations(workspaceSlug, projectId, issueId),
          fetchLinks(workspaceSlug, projectId, issueId),
          fetchAttachments(workspaceSlug, projectId, issueId),
          fetchProjectCustomFields(workspaceSlug, projectId),
          fetchIssueCustomFieldValues(workspaceSlug, projectId, issueId),
        ]);
      }
      // re-read after the fetches so the latest description is used
      const current = getIssueById(issueId) ?? issue;
      const project = getProjectById(current.project_id);
      const projectIdentifier = getProjectIdentifierById(current.project_id) ?? "";
      const state = getStateById(current.state_id);
      const parent = current.parent_id ? (getIssueById(current.parent_id) ?? undefined) : undefined;

      const customFields: TExportCustomField[] = (getProjectCustomFields(current.project_id) ?? [])
        .filter((field) => field.is_active)
        .map((field) => ({
          name: field.name,
          type: field.field_type,
          value: formatCustomFieldValue(field, getIssueCustomFieldValue(issueId, field.id)?.value),
        }));

      const relationMap = getRelationsByIssueId(issueId);
      const relations: TWorkItemExport["relations"] = {};
      (Object.keys(RELATION_LABELS) as TIssueRelationTypes[]).forEach((key) => {
        const refs = (relationMap?.[key] ?? [])
          .map((id) => toRef(getIssueById(id)))
          .filter((ref): ref is TExportRef => !!ref);
        if (refs.length > 0) relations[key] = refs;
      });

      const comments = options.includeComments
        ? (getCommentsByIssueId(issueId) ?? [])
            .map((id) => getCommentById(id))
            .filter((comment) => !!comment)
            // sorts the fresh array from filter(), not store state; toSorted() is not in this app's TS lib
            // oxlint-disable-next-line unicorn/no-array-sort
            .sort((a, b) => a.created_at.localeCompare(b.created_at))
            .map((comment) => ({
              id: comment.id,
              author: comment.actor_detail?.display_name ?? getUserDetails(comment.actor)?.display_name ?? "Unknown",
              created_at: comment.created_at,
              edited_at: comment.edited_at ?? undefined,
              access: comment.access,
              body: toRichText(comment.comment_html, options.noAssets),
            }))
        : [];

      return {
        schema: WORK_ITEM_EXPORT_SCHEMA,
        exported_at: new Date().toISOString(),
        url: workItemUrl(current),
        work_item: {
          id: current.id,
          identifier: `${projectIdentifier}-${current.sequence_id}`,
          sequence_id: current.sequence_id,
          name: current.name,
          type: getWorkItemTypeById(current.type_id)?.name ?? null,
          project: project ? { id: project.id, identifier: project.identifier, name: project.name } : null,
          state: state ? { name: state.name, group: state.group } : null,
          priority: current.priority && current.priority !== "none" ? current.priority : null,
          assignees: current.assignee_ids
            .map((id) => getUserDetails(id)?.display_name)
            .filter((name): name is string => !!name),
          labels: current.label_ids.map((id) => getLabelById(id)?.name).filter((name): name is string => !!name),
          estimate: current.estimate_point ? (estimatePointById?.(current.estimate_point)?.value ?? null) : null,
          start_date: current.start_date,
          target_date: current.target_date,
          completed_at: current.completed_at,
          archived_at: current.archived_at,
          cycle: current.cycle_id ? (getCycleById(current.cycle_id)?.name ?? null) : null,
          modules: (current.module_ids ?? [])
            .map((id) => getModuleById(id)?.name)
            .filter((name): name is string => !!name),
          parent: toRef(parent),
          created_by: getUserDetails(current.created_by)?.display_name ?? null,
          created_at: current.created_at,
          updated_at: current.updated_at,
        },
        custom_fields: customFields,
        description: toRichText(current.description_html, options.noAssets),
        sub_work_items: (subIssuesByIssueId(issueId) ?? [])
          .map((id) => toRef(getIssueById(id)))
          .filter((ref): ref is TExportRef => !!ref),
        relations,
        links: (getLinksByIssueId(issueId) ?? [])
          .map((id) => getLinkById(id))
          .filter((link) => !!link)
          .map((link) => ({ title: link.title, url: link.url })),
        attachments: (getAttachmentsByIssueId(issueId) ?? [])
          .map((id) => getAttachmentById(id))
          .filter((file) => !!file)
          .map((file) => ({
            name: file.attributes?.name ?? "attachment",
            url: file.asset_url ? new URL(file.asset_url, getOrigin() || undefined).toString() : "",
            size: file.attributes?.size ?? 0,
          })),
        comments,
      };
    },
    [
      issue,
      projectId,
      workspaceSlug,
      fetchComments,
      fetchSubIssues,
      fetchRelations,
      fetchLinks,
      fetchAttachments,
      fetchProjectCustomFields,
      fetchIssueCustomFieldValues,
      getIssueById,
      getProjectById,
      getProjectIdentifierById,
      getStateById,
      getProjectCustomFields,
      getIssueCustomFieldValue,
      formatCustomFieldValue,
      getRelationsByIssueId,
      toRef,
      getCommentsByIssueId,
      getCommentById,
      getUserDetails,
      toRichText,
      workItemUrl,
      getWorkItemTypeById,
      getLabelById,
      estimatePointById,
      getCycleById,
      getModuleById,
      subIssuesByIssueId,
      getLinksByIssueId,
      getLinkById,
      getAttachmentsByIssueId,
      getAttachmentById,
    ]
  );

  return { collect };
};
