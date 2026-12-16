/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { useMemo, useRef, useState } from "react";
import { useDropzone } from "react-dropzone";
import { useParams } from "react-router";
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
import { getMarkdownImageSources } from "@plane/editor";
import type { EditorRefApi } from "@plane/editor";
import { cn } from "@plane/utils";
// components
import { ExportOptionSelect } from "@/components/common/export-option-select";
// local imports
import {
  findLocalImageFile,
  isImportableTextFile,
  isLocalImageSource,
  isMarkdownFile,
  usePageImport,
} from "./use-page-import";
import type { TPageImportMode } from "./use-page-import";

type Props = {
  editorRef: EditorRefApi | null;
  isOpen: boolean;
  onClose: () => void;
  pageId: string | undefined;
};

const IMPORT_MODES: { key: TPageImportMode; label: string }[] = [
  { key: "append", label: "Add to the end" },
  { key: "replace", label: "Replace page content" },
];

const ACCEPTED_FILES = {
  "text/markdown": [".md", ".markdown", ".mdown", ".mkd"],
  "text/plain": [".txt"],
};

export function ImportPageModal(props: Props) {
  const { editorRef, isOpen, onClose, pageId } = props;
  // states
  const [file, setFile] = useState<File | null>(null);
  const [localImageSources, setLocalImageSources] = useState<string[]>([]);
  const [localImages, setLocalImages] = useState<File[]>([]);
  const [mode, setMode] = useState<TPageImportMode>("append");
  const [isImporting, setIsImporting] = useState(false);
  // refs
  const imageInputRef = useRef<HTMLInputElement>(null);
  // params
  const { workspaceSlug, projectId } = useParams();
  // import
  const { importIntoPage } = usePageImport({ pageId, projectId, workspaceSlug: workspaceSlug ?? "" });
  // derived values
  const matchedLocalImageCount = useMemo(
    () => localImageSources.filter((src) => !!findLocalImageFile(src, localImages)).length,
    [localImageSources, localImages]
  );

  const handleFileSelect = async (selectedFile: File) => {
    if (!isImportableTextFile(selectedFile)) {
      setToast({ type: "error", title: "Error!", message: "Only .md and .txt files can be imported." });
      return;
    }
    setFile(selectedFile);
    setLocalImages([]);
    if (isMarkdownFile(selectedFile)) {
      const sources = getMarkdownImageSources(await selectedFile.text());
      setLocalImageSources(sources.filter(isLocalImageSource));
    } else {
      setLocalImageSources([]);
    }
  };

  const { getRootProps, getInputProps, isDragActive } = useDropzone({
    onDrop: (acceptedFiles, rejectedFiles) => {
      const selectedFile = acceptedFiles[0] ?? rejectedFiles[0]?.file;
      if (selectedFile) void handleFileSelect(selectedFile);
    },
    accept: ACCEPTED_FILES,
    multiple: false,
    disabled: isImporting,
  });

  const handleClose = () => {
    if (isImporting) return;
    onClose();
    setTimeout(() => {
      setFile(null);
      setLocalImageSources([]);
      setLocalImages([]);
      setMode("append");
    }, 300);
  };

  const handleImport = async () => {
    if (!file || !editorRef) return;
    setIsImporting(true);
    try {
      const { droppedImages, imageCount } = await importIntoPage({ editorRef, file, localImages, mode });
      if (droppedImages.length > 0) {
        setToast({
          type: "warning",
          title: "Imported with missing images",
          message: `${imageCount - droppedImages.length} of ${imageCount} images were imported. Missing: ${droppedImages.join(", ")}`,
        });
      } else {
        setToast({ type: "success", title: "Success!", message: "File imported successfully." });
      }
      setIsImporting(false);
      handleClose();
    } catch (error) {
      console.error("Error in importing file into page:", error);
      setToast({ type: "error", title: "Error!", message: "File could not be imported. Please try again." });
      setIsImporting(false);
    }
  };

  return (
    <Dialog
      open={isOpen}
      onOpenChange={(open) => {
        if (!open) handleClose();
      }}
    >
      <DialogContent size="sm">
        <DialogMain>
          <DialogHeader>
            <DialogHeading>
              <DialogTitle>Import into page</DialogTitle>
            </DialogHeading>
          </DialogHeader>
          <DialogBody>
            <div className="flex flex-col gap-3">
              <div
                {...getRootProps()}
                className={cn(
                  "flex cursor-pointer flex-col items-center justify-center gap-1 rounded-md border border-dashed border-subtle px-4 py-6 text-center",
                  {
                    "border-accent-strong bg-accent-subtle": isDragActive,
                  }
                )}
              >
                <input {...getInputProps()} />
                {file ? (
                  <>
                    <span className="text-body-sm-medium break-all text-primary">{file.name}</span>
                    <span className="text-caption-md-regular text-tertiary">Click or drop to choose another file</span>
                  </>
                ) : (
                  <>
                    <span className="text-body-sm-medium text-primary">
                      {isDragActive ? "Drop the file here" : "Drop a file here or click to browse"}
                    </span>
                    <span className="text-caption-md-regular text-tertiary">Markdown (.md) or text (.txt)</span>
                  </>
                )}
              </div>
              {localImageSources.length > 0 && (
                <div className="flex items-center justify-between gap-2">
                  <span className="text-caption-md-regular text-secondary">
                    {localImages.length === 0
                      ? `This file uses ${localImageSources.length} image${localImageSources.length > 1 ? "s" : ""} from your computer. Select them to include them.`
                      : `${matchedLocalImageCount} of ${localImageSources.length} local images matched.`}
                  </span>
                  <input
                    ref={imageInputRef}
                    type="file"
                    accept="image/*"
                    multiple
                    className="hidden"
                    onChange={(e) => {
                      setLocalImages(Array.from(e.target.files ?? []));
                      e.target.value = "";
                    }}
                  />
                  <Button
                    variant="secondary"
                    size="sm"
                    stretch="auto"
                    label="Select images"
                    disabled={isImporting}
                    onClick={() => imageInputRef.current?.click()}
                  />
                </div>
              )}
              <div className="flex items-center justify-between gap-2">
                <span className="shrink-0 text-body-sm-medium text-primary">Import as</span>
                <ExportOptionSelect
                  label="Import as"
                  options={IMPORT_MODES}
                  value={mode}
                  onChange={(val) => setMode(val as TPageImportMode)}
                />
              </div>
            </div>
          </DialogBody>
        </DialogMain>
        <DialogActions>
          <Button
            variant="secondary"
            size="md"
            stretch="auto"
            label="Cancel"
            disabled={isImporting}
            onClick={handleClose}
          />
          <Button
            variant="primary"
            size="md"
            stretch="auto"
            label={isImporting ? "Importing" : "Import"}
            loading={isImporting}
            disabled={!file || !editorRef}
            onClick={handleImport}
          />
        </DialogActions>
      </DialogContent>
    </Dialog>
  );
}
