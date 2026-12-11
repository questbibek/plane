/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { useState } from "react";
import type { PageProps } from "@react-pdf/renderer";
import { pdf } from "@react-pdf/renderer";
import { observer } from "mobx-react";
import { Controller, useForm } from "react-hook-form";
// plane imports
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
import { setToast } from "@plane/blocks/toast";
import type { TIssue } from "@plane/types";
import { copyTextToClipboard } from "@plane/utils";
// components
import type { TExportOption } from "@/components/common/export-option-select";
import { ExportOptionSelect } from "@/components/common/export-option-select";
import { PDFDocument } from "@/components/editor/pdf";
// hooks
import { useParseEditorContent } from "@/hooks/use-parse-editor-content";
// local imports
import type { TWorkItemExport } from "./serialize";
import { buildWorkItemJSON, buildWorkItemMarkdown, buildWorkItemPdfHtml, getWorkItemExportFileName } from "./serialize";
import { useWorkItemExport } from "./use-work-item-export";

type Props = {
  workspaceSlug: string;
  issue: TIssue;
  isOpen: boolean;
  onClose: () => void;
};

type TExportFormat = "markdown" | "pdf" | "json";
type TPageFormat = Exclude<PageProps["size"], undefined>;
type TContentVariety = "everything" | "no-assets";
type TYesNo = "yes" | "no";

type TFormValues = {
  export_format: TExportFormat;
  page_format: TPageFormat;
  content_variety: TContentVariety;
  include_comments: TYesNo;
};

const EXPORT_FORMATS: TExportOption<TExportFormat>[] = [
  { key: "markdown", label: "Markdown" },
  { key: "pdf", label: "PDF" },
  { key: "json", label: "JSON" },
];

const PAGE_FORMATS: TExportOption<TPageFormat>[] = [
  { key: "A4", label: "A4" },
  { key: "A3", label: "A3" },
  { key: "LETTER", label: "Letter" },
  { key: "LEGAL", label: "Legal" },
];

const CONTENT_VARIETY: TExportOption<TContentVariety>[] = [
  { key: "everything", label: "Everything" },
  { key: "no-assets", label: "No images" },
];

const YES_NO: TExportOption<TYesNo>[] = [
  { key: "yes", label: "Yes" },
  { key: "no", label: "No" },
];

const defaultValues: TFormValues = {
  export_format: "markdown",
  page_format: "A4",
  content_variety: "everything",
  include_comments: "yes",
};

const initiateDownload = (blob: Blob, filename: string) => {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
};

export const ExportWorkItemModal = observer(function ExportWorkItemModal(props: Props) {
  const { workspaceSlug, issue, isOpen, onClose } = props;
  // states
  const [pendingAction, setPendingAction] = useState<"export" | "copy" | null>(null);
  // form info
  const { control, reset, watch } = useForm<TFormValues>({ defaultValues });
  // hooks
  const { collect } = useWorkItemExport({ workspaceSlug, issue });
  const { replaceCustomComponentsFromHTMLContent } = useParseEditorContent({
    projectId: issue.project_id ?? undefined,
    workspaceSlug,
  });
  // derived values
  const exportFormat = watch("export_format");
  const pageFormat = watch("page_format");
  const noAssets = watch("content_variety") === "no-assets";
  const includeComments = watch("include_comments") === "yes";
  const isPDF = exportFormat === "pdf";

  const handleClose = () => {
    onClose();
    setTimeout(() => reset(), 300);
  };

  const serializeText = (data: TWorkItemExport) =>
    exportFormat === "json"
      ? buildWorkItemJSON(data, { includeComments })
      : buildWorkItemMarkdown(data, { includeComments });

  const handleExport = async () => {
    setPendingAction("export");
    try {
      const data = await collect({ noAssets, includeComments });
      const fileName = getWorkItemExportFileName(data.work_item.identifier, data.work_item.name);
      if (isPDF) {
        const html = await replaceCustomComponentsFromHTMLContent({
          htmlContent: buildWorkItemPdfHtml(data, { includeComments }),
          noAssets,
        });
        const blob = await pdf(<PDFDocument content={html} pageFormat={pageFormat} />).toBlob();
        initiateDownload(blob, `${fileName}.pdf`);
      } else if (exportFormat === "json") {
        initiateDownload(new Blob([serializeText(data)], { type: "application/json" }), `${fileName}.json`);
      } else {
        initiateDownload(new Blob([serializeText(data)], { type: "text/markdown" }), `${fileName}.md`);
      }
      setToast({ type: "success", title: "Success!", message: "Work item exported successfully." });
      handleClose();
    } catch (error) {
      console.error("Error in exporting work item:", error);
      setToast({
        type: "error",
        title: "Error!",
        message: "Work item could not be exported. Please try again later.",
      });
    } finally {
      setPendingAction(null);
    }
  };

  // Copying skips the file round trip, e.g. to paste straight into an AI chat.
  const handleCopy = async () => {
    setPendingAction("copy");
    try {
      const data = await collect({ noAssets, includeComments });
      await copyTextToClipboard(serializeText(data));
      setToast({
        type: "success",
        title: "Copied!",
        message: `Work item copied as ${exportFormat === "json" ? "JSON" : "Markdown"}.`,
      });
      handleClose();
    } catch (error) {
      console.error("Error in copying work item:", error);
      setToast({ type: "error", title: "Error!", message: "Work item could not be copied. Please try again." });
    } finally {
      setPendingAction(null);
    }
  };

  return (
    <Dialog
      open={isOpen}
      onOpenChange={(open) => {
        if (!open) handleClose();
      }}
    >
      <DialogContent size="xs">
        <DialogMain>
          <DialogHeader>
            <DialogHeading>
              <DialogTitle>Export work item</DialogTitle>
            </DialogHeading>
          </DialogHeader>
          <DialogBody>
            <div className="flex flex-col gap-3">
              <div className="flex items-center justify-between gap-2">
                <span className="shrink-0 text-body-sm-medium text-primary">Export format</span>
                <Controller
                  control={control}
                  name="export_format"
                  render={({ field: { onChange, value } }) => (
                    <ExportOptionSelect
                      label="Export format"
                      options={EXPORT_FORMATS}
                      value={value}
                      onChange={(val) => onChange(val as TExportFormat)}
                    />
                  )}
                />
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="shrink-0 text-body-sm-medium text-primary">Include comments</span>
                <Controller
                  control={control}
                  name="include_comments"
                  render={({ field: { onChange, value } }) => (
                    <ExportOptionSelect
                      label="Include comments"
                      options={YES_NO}
                      value={value}
                      onChange={(val) => onChange(val as TYesNo)}
                    />
                  )}
                />
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="shrink-0 text-body-sm-medium text-primary">Include content</span>
                <Controller
                  control={control}
                  name="content_variety"
                  render={({ field: { onChange, value } }) => (
                    <ExportOptionSelect
                      label="Include content"
                      options={CONTENT_VARIETY}
                      value={value}
                      onChange={(val) => onChange(val as TContentVariety)}
                    />
                  )}
                />
              </div>
              {isPDF && (
                <div className="flex items-center justify-between gap-2">
                  <span className="shrink-0 text-body-sm-medium text-primary">Page format</span>
                  <Controller
                    control={control}
                    name="page_format"
                    render={({ field: { onChange, value } }) => (
                      <ExportOptionSelect
                        label="Page format"
                        options={PAGE_FORMATS}
                        value={value}
                        onChange={(val) => onChange(val as TPageFormat)}
                      />
                    )}
                  />
                </div>
              )}
            </div>
          </DialogBody>
        </DialogMain>
        <DialogActions>
          <Button variant="secondary" size="md" stretch="auto" label="Cancel" onClick={handleClose} />
          {!isPDF && (
            <Button
              variant="secondary"
              size="md"
              stretch="auto"
              label={pendingAction === "copy" ? "Copying" : "Copy"}
              loading={pendingAction === "copy"}
              disabled={pendingAction !== null}
              onClick={handleCopy}
            />
          )}
          <Button
            variant="primary"
            size="md"
            stretch="auto"
            label={pendingAction === "export" ? "Exporting" : "Export"}
            loading={pendingAction === "export"}
            disabled={pendingAction !== null}
            onClick={handleExport}
          />
        </DialogActions>
      </DialogContent>
    </Dialog>
  );
});
