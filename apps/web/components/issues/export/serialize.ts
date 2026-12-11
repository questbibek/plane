/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

/**
 * Pure serializers for exporting a single work item. They take an already resolved
 * snapshot (names instead of ids, description and comments in both HTML and Markdown)
 * so they have no store or DOM dependencies.
 */

export const WORK_ITEM_EXPORT_SCHEMA = "plane.work_item.export/v1";

export type TExportRef = {
  id: string;
  identifier: string;
  name: string;
  state?: string;
  url?: string;
};

export type TExportRichText = {
  html: string;
  markdown: string;
};

export type TExportComment = {
  id: string;
  author: string;
  created_at: string;
  edited_at?: string;
  access?: string;
  body: TExportRichText;
};

export type TExportCustomField = {
  name: string;
  type: string;
  value: string | number | boolean | string[] | null;
};

export type TWorkItemExport = {
  schema: typeof WORK_ITEM_EXPORT_SCHEMA;
  exported_at: string;
  url: string;
  work_item: {
    id: string;
    identifier: string;
    sequence_id: number;
    name: string;
    type: string | null;
    project: { id: string; identifier: string; name: string } | null;
    state: { name: string; group: string } | null;
    priority: string | null;
    assignees: string[];
    labels: string[];
    estimate: string | null;
    start_date: string | null;
    target_date: string | null;
    completed_at: string | null;
    archived_at: string | null;
    cycle: string | null;
    modules: string[];
    parent: TExportRef | null;
    created_by: string | null;
    created_at: string;
    updated_at: string;
  };
  custom_fields: TExportCustomField[];
  description: TExportRichText;
  sub_work_items: TExportRef[];
  relations: Record<string, TExportRef[]>;
  links: { title: string; url: string }[];
  attachments: { name: string; url: string; size: number }[];
  comments: TExportComment[];
};

export const RELATION_LABELS: Record<string, string> = {
  blocking: "Blocking",
  blocked_by: "Blocked by",
  duplicate: "Duplicate of",
  relates_to: "Relates to",
};

/** `ORBITAI-60` + title → `orbitai-60-standard-kpi-lead-status`, capped so file systems accept it. */
export const getWorkItemExportFileName = (identifier: string, name: string): string =>
  `${identifier}-${name}`
    .toLowerCase()
    .replace(/[^a-z0-9-_]/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 80)
    .replace(/-$/, "");

/** ISO timestamp → `2026-12-11 09:30 UTC`; dates without a time are returned unchanged. */
export const formatExportTimestamp = (value: string | null | undefined): string => {
  if (!value) return "";
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) return value;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return `${date.toISOString().slice(0, 16).replace("T", " ")} UTC`;
};

const formatValue = (value: TExportCustomField["value"]): string => {
  if (value === null || value === undefined || value === "") return "";
  if (Array.isArray(value)) return value.join(", ");
  if (typeof value === "boolean") return value ? "Yes" : "No";
  return String(value);
};

const formatRef = (ref: TExportRef): string => `${ref.identifier} ${ref.name}${ref.state ? ` (${ref.state})` : ""}`;

/** Ordered `[label, value]` rows shared by the Markdown and PDF property tables; empty values are dropped. */
export const getPropertyRows = (data: TWorkItemExport): [string, string][] => {
  const item = data.work_item;
  const rows: [string, string][] = [
    ["ID", item.identifier],
    ["Type", item.type ?? ""],
    ["Project", item.project?.name ?? ""],
    ["State", item.state ? `${item.state.name} (${item.state.group})` : ""],
    ["Priority", item.priority ?? ""],
    ["Assignees", item.assignees.join(", ")],
    ["Labels", item.labels.join(", ")],
    ["Estimate", item.estimate ?? ""],
    ["Start date", formatExportTimestamp(item.start_date)],
    ["Due date", formatExportTimestamp(item.target_date)],
    ["Completed at", formatExportTimestamp(item.completed_at)],
    ["Archived at", formatExportTimestamp(item.archived_at)],
    ["Cycle", item.cycle ?? ""],
    ["Modules", item.modules.join(", ")],
    ["Parent", item.parent ? formatRef(item.parent) : ""],
    ["Created by", item.created_by ?? ""],
    ["Created at", formatExportTimestamp(item.created_at)],
    ["Updated at", formatExportTimestamp(item.updated_at)],
    ...data.custom_fields.map((field): [string, string] => [field.name, formatValue(field.value)]),
    ["URL", data.url],
  ];
  return rows.filter(([, value]) => value !== "");
};

// ---------- Markdown ----------

const escapeMarkdownCell = (value: string): string =>
  value.replace(/\\/g, "\\\\").replace(/\|/g, "\\|").replace(/\r?\n/g, "<br>");

const escapeMarkdownInline = (value: string): string => value.replace(/([\\`*_[\]<>])/g, "\\$1");

const markdownRef = (ref: TExportRef): string => {
  const label = `${ref.identifier} ${escapeMarkdownInline(ref.name)}`;
  const linked = ref.url ? `[${label}](${ref.url})` : label;
  return `- ${linked}${ref.state ? ` (${escapeMarkdownInline(ref.state)})` : ""}`;
};

export const buildWorkItemMarkdown = (data: TWorkItemExport, options: { includeComments: boolean }): string => {
  const item = data.work_item;
  const sections: string[] = [];

  sections.push(`# ${item.identifier}: ${escapeMarkdownInline(item.name)}`);

  const rows = getPropertyRows(data).map(
    ([label, value]) => `| ${escapeMarkdownCell(label)} | ${escapeMarkdownCell(value)} |`
  );
  sections.push(["| Property | Value |", "| --- | --- |", ...rows].join("\n"));

  sections.push(`## Description\n\n${data.description.markdown.trim() || "_No description._"}`);

  if (data.sub_work_items.length > 0) {
    sections.push(`## Sub-work items\n\n${data.sub_work_items.map(markdownRef).join("\n")}`);
  }

  const relationBlocks = Object.entries(data.relations)
    .filter(([, refs]) => refs.length > 0)
    .map(([key, refs]) => `### ${RELATION_LABELS[key] ?? key}\n\n${refs.map(markdownRef).join("\n")}`);
  if (relationBlocks.length > 0) sections.push(`## Relations\n\n${relationBlocks.join("\n\n")}`);

  if (data.links.length > 0) {
    const links = data.links.map((link) => `- [${escapeMarkdownInline(link.title || link.url)}](${link.url})`);
    sections.push(`## Links\n\n${links.join("\n")}`);
  }

  if (data.attachments.length > 0) {
    const attachments = data.attachments.map((file) =>
      file.url ? `- [${escapeMarkdownInline(file.name)}](${file.url})` : `- ${escapeMarkdownInline(file.name)}`
    );
    sections.push(`## Attachments\n\n${attachments.join("\n")}`);
  }

  if (options.includeComments && data.comments.length > 0) {
    const comments = data.comments.map((comment) => {
      const meta = [formatExportTimestamp(comment.created_at), comment.edited_at ? "edited" : ""]
        .filter(Boolean)
        .join(", ");
      return `### ${escapeMarkdownInline(comment.author)} — ${meta}\n\n${comment.body.markdown.trim()}`;
    });
    sections.push(`## Comments (${data.comments.length})\n\n${comments.join("\n\n")}`);
  }

  sections.push(`---\n\n_Exported from Plane on ${formatExportTimestamp(data.exported_at)}._`);

  return `${sections.join("\n\n")}\n`;
};

// ---------- JSON ----------

export const buildWorkItemJSON = (data: TWorkItemExport, options: { includeComments: boolean }): string =>
  JSON.stringify(options.includeComments ? data : { ...data, comments: [] }, null, 2);

// ---------- PDF (HTML handed to react-pdf-html) ----------

export const escapeHTML = (value: string): string =>
  value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#x27;");

const htmlRefList = (refs: TExportRef[]): string =>
  `<ul>${refs.map((ref) => `<li><p>${escapeHTML(formatRef(ref))}</p></li>`).join("")}</ul>`;

/** Builds the document body; the caller still runs it through the editor HTML cleanup (mentions, images). */
export const buildWorkItemPdfHtml = (data: TWorkItemExport, options: { includeComments: boolean }): string => {
  const item = data.work_item;
  const parts: string[] = [];

  parts.push(`<h1 class="page-title">${escapeHTML(`${item.identifier}: ${item.name}`)}</h1>`);

  const rows = getPropertyRows(data)
    .map(
      ([label, value]) =>
        `<tr><td><p><strong>${escapeHTML(label)}</strong></p></td><td><p>${escapeHTML(value)}</p></td></tr>`
    )
    .join("");
  parts.push(`<table><tbody>${rows}</tbody></table>`);

  parts.push(`<h2>Description</h2>${data.description.html.trim() || "<p>No description.</p>"}`);

  if (data.sub_work_items.length > 0) parts.push(`<h2>Sub-work items</h2>${htmlRefList(data.sub_work_items)}`);

  const relationBlocks = Object.entries(data.relations)
    .filter(([, refs]) => refs.length > 0)
    .map(([key, refs]) => `<h3>${escapeHTML(RELATION_LABELS[key] ?? key)}</h3>${htmlRefList(refs)}`);
  if (relationBlocks.length > 0) parts.push(`<h2>Relations</h2>${relationBlocks.join("")}`);

  if (data.links.length > 0) {
    const links = data.links
      .map((link) => `<li><p>${escapeHTML(link.title || link.url)}: ${escapeHTML(link.url)}</p></li>`)
      .join("");
    parts.push(`<h2>Links</h2><ul>${links}</ul>`);
  }

  if (data.attachments.length > 0) {
    const attachments = data.attachments.map((file) => `<li><p>${escapeHTML(file.name)}</p></li>`).join("");
    parts.push(`<h2>Attachments</h2><ul>${attachments}</ul>`);
  }

  if (options.includeComments && data.comments.length > 0) {
    const comments = data.comments
      .map(
        (comment) =>
          `<h3>${escapeHTML(`${comment.author} — ${formatExportTimestamp(comment.created_at)}`)}</h3>${comment.body.html}`
      )
      .join("");
    parts.push(`<h2>Comments (${data.comments.length})</h2>${comments}`);
  }

  return parts.join("");
};
