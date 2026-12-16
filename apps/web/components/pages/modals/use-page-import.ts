/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { useCallback } from "react";
import { v4 as uuidv4 } from "uuid";
// plane imports
import { API_BASE_URL } from "@plane/constants";
import { convertPlainTextToHTML, prepareMarkdownForImport } from "@plane/editor";
import type { EditorRefApi, TImportedImageResolution } from "@plane/editor";
import { EFileAssetType } from "@plane/types";
import { isValidAssetId } from "@plane/utils";
// hooks
import { useEditorAsset } from "@/hooks/store/use-editor-asset";
import { useFileSize } from "@/hooks/use-file-size";

export type TPageImportMode = "replace" | "append";

export type TPageImportResult = {
  imageCount: number;
  droppedImages: string[];
};

/** formats the asset endpoint stores as-is; anything else is converted to PNG first */
const UPLOADABLE_IMAGE_TYPES = new Set(["image/jpeg", "image/jpg", "image/png", "image/webp", "image/gif"]);

const MARKDOWN_EXTENSIONS = new Set(["md", "markdown", "mdown", "mkd"]);

export const isMarkdownFile = (file: File) =>
  MARKDOWN_EXTENSIONS.has(file.name.split(".").pop()?.toLowerCase() ?? "") || file.type === "text/markdown";

export const isImportableTextFile = (file: File) =>
  isMarkdownFile(file) || file.name.toLowerCase().endsWith(".txt") || file.type === "text/plain";

const isRemoteSource = (src: string) => /^(https?:)?\/\//i.test(src);

/** `./images/My%20Pic.png?raw=1` -> `images/my pic.png` */
const normalizeLocalPath = (path: string) => {
  let normalized = path.split(/[?#]/)[0] ?? "";
  try {
    normalized = decodeURIComponent(normalized);
  } catch {
    // keep the raw path when it is not valid URI encoding
  }
  return normalized
    .replace(/\\/g, "/")
    .replace(/^(\.\/|\/)+/, "")
    .toLowerCase();
};

const getBaseName = (path: string) => path.split("/").pop() ?? path;

/** image sources a markdown file references on the user's disk, which need the files picked alongside it */
export const isLocalImageSource = (src: string) =>
  !isRemoteSource(src) && !src.startsWith("data:") && !src.startsWith("blob:") && !isValidAssetId(src);

/** finds the picked file a relative image path points to: exact relative path first, then the file name */
export const findLocalImageFile = (src: string, files: File[]): File | undefined => {
  const path = normalizeLocalPath(src);
  const byPath = files.find((file) => {
    const relativePath = normalizeLocalPath(file.webkitRelativePath || file.name);
    return relativePath === path || relativePath.endsWith(`/${path}`);
  });
  if (byPath) return byPath;
  const baseName = getBaseName(path);
  return files.find((file) => file.name.toLowerCase() === baseName);
};

const getFileNameFromSource = (src: string, type: string) => {
  const name = getBaseName(normalizeLocalPath(src.startsWith("data:") ? "" : src));
  if (name && /\.[a-z0-9]+$/i.test(name)) return name;
  return `image.${type.split("/")[1]?.split("+")[0] ?? "png"}`;
};

/** draws an image the asset endpoint does not accept (svg, bmp, avif, ...) onto a canvas and exports it as PNG */
const convertToPNG = async (blob: Blob, name: string): Promise<File> => {
  const objectUrl = URL.createObjectURL(blob);
  try {
    const image = new Image();
    image.src = objectUrl;
    await image.decode();
    const canvas = document.createElement("canvas");
    canvas.width = image.naturalWidth || 1024;
    canvas.height = image.naturalHeight || 768;
    const context = canvas.getContext("2d");
    if (!context) throw new Error("Canvas is not supported");
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    const png = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/png"));
    if (!png) throw new Error("Could not convert the image to PNG");
    return new File([png], name.replace(/\.[^.]+$/, "") + ".png", { type: "image/png" });
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
};

const toUploadableFile = async (blob: Blob, name: string): Promise<File> => {
  if (!blob.type.startsWith("image/")) throw new Error(`"${name}" is not an image`);
  if (UPLOADABLE_IMAGE_TYPES.has(blob.type)) return new File([blob], name, { type: blob.type });
  return convertToPNG(blob, name);
};

const fetchImage = async (url: string): Promise<Blob> => {
  const absoluteUrl = url.startsWith("//") ? `${window.location.protocol}${url}` : url;
  // Plane's own asset URLs need the session cookie; third-party hosts must not receive it
  const isPlaneUrl =
    absoluteUrl.startsWith(window.location.origin) || (!!API_BASE_URL && absoluteUrl.startsWith(API_BASE_URL));
  const response = await fetch(absoluteUrl, { credentials: isPlaneUrl ? "include" : "omit" });
  if (!response.ok) throw new Error(`Image request failed with ${response.status}`);
  return response.blob();
};

type TArgs = {
  pageId: string | undefined;
  projectId: string | undefined;
  workspaceSlug: string;
};

export const usePageImport = (args: TArgs) => {
  const { pageId, projectId, workspaceSlug } = args;
  // store hooks
  const { uploadEditorAsset } = useEditorAsset();
  const { maxFileSize } = useFileSize();

  const uploadImage = useCallback(
    async (file: File): Promise<string> => {
      if (file.size > maxFileSize) throw new Error(`"${file.name}" is larger than the upload limit`);
      const { asset_id } = await uploadEditorAsset({
        blockId: uuidv4(),
        data: {
          entity_identifier: pageId ?? "",
          entity_type: EFileAssetType.PAGE_DESCRIPTION,
        },
        file,
        projectId,
        workspaceSlug,
      });
      return asset_id;
    },
    [maxFileSize, pageId, projectId, uploadEditorAsset, workspaceSlug]
  );

  const resolveImage = useCallback(
    async (src: string, localImages: File[]): Promise<TImportedImageResolution> => {
      // exported from a Plane page: copy the asset into this page
      if (isValidAssetId(src)) return { kind: "duplicate", assetId: src };

      if (isRemoteSource(src)) {
        // re-host it so the page does not depend on the original host; hot-link when it cannot be fetched (CORS, auth)
        try {
          const blob = await fetchImage(src);
          return {
            kind: "asset",
            assetId: await uploadImage(await toUploadableFile(blob, getFileNameFromSource(src, blob.type))),
          };
        } catch (error) {
          console.warn("Keeping imported image as an external link:", src, error);
          const url = src.startsWith("//") ? `${window.location.protocol}${src}` : src;
          return { kind: "url", url };
        }
      }

      if (src.startsWith("data:")) {
        const blob = await (await fetch(src)).blob();
        return {
          kind: "asset",
          assetId: await uploadImage(await toUploadableFile(blob, getFileNameFromSource(src, blob.type))),
        };
      }

      const localFile = findLocalImageFile(src, localImages);
      if (!localFile) return { kind: "drop" };
      return { kind: "asset", assetId: await uploadImage(await toUploadableFile(localFile, localFile.name)) };
    },
    [uploadImage]
  );

  const importIntoPage = useCallback(
    async (props: {
      editorRef: EditorRefApi;
      file: File;
      localImages: File[];
      mode: TPageImportMode;
    }): Promise<TPageImportResult> => {
      const { editorRef, file, localImages, mode } = props;
      const text = await file.text();

      let content: string;
      let result: TPageImportResult = { imageCount: 0, droppedImages: [] };
      if (isMarkdownFile(file)) {
        const prepared = await prepareMarkdownForImport({
          markdown: text,
          resolveImage: (src) => resolveImage(src, localImages),
        });
        content = prepared.content;
        result = { imageCount: prepared.imageCount, droppedImages: prepared.droppedImages };
      } else {
        content = convertPlainTextToHTML(text);
      }

      if (mode === "replace") editorRef.setEditorValue(content, true);
      else editorRef.appendContent(content);

      return result;
    },
    [resolveImage]
  );

  return { importIntoPage };
};
