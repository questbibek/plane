/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { v4 as uuidv4 } from "uuid";
// local imports
import { ECustomImageAttributeNames, ECustomImageStatus } from "@/extensions/custom-image/types";

/**
 * What an imported image becomes in the page:
 * - `asset`: a file already uploaded for this page, referenced by its asset id
 * - `duplicate`: an asset id from another Plane page; the image node copies it into this page on load
 * - `url`: an external image that stays hot-linked
 * - `drop`: the image could not be resolved and is left out
 */
export type TImportedImageResolution =
  | { kind: "asset"; assetId: string }
  | { kind: "duplicate"; assetId: string }
  | { kind: "url"; url: string }
  | { kind: "drop" };

export type TImportedImageResolver = (src: string) => Promise<TImportedImageResolution>;

export type TPreparedImport = {
  /** markdown with every image rewritten to an `image-component` tag */
  content: string;
  /** number of images found in the source */
  imageCount: number;
  /** sources of the images that had to be left out */
  droppedImages: string[];
};

type TImageMatch = {
  start: number;
  end: number;
  src: string;
  width?: string;
  height?: string;
};

// a fence runs to its closing fence, or to the end of the document when it is never closed
const FENCED_CODE_REGEX =
  /^ {0,3}(`{3,}|~{3,})[^\n]*(?:\n[\s\S]*?)?(?:\n {0,3}\1[`~]*[ \t]*(?=\n|(?![\s\S]))|(?![\s\S]))/gm;
const INLINE_CODE_REGEX = /(`+)(?!`)[\s\S]*?(?<!`)\1(?!`)/g;
const FRONT_MATTER_REGEX = /^﻿?---[ \t]*\r?\n[\s\S]*?\r?\n(?:---|\.\.\.)[ \t]*(?:\r?\n|$)/;
// ![alt](src "title") - src may be wrapped in <...>
const MARKDOWN_IMAGE_REGEX =
  /!\[((?:\\.|[^\]\\])*)\]\(\s*(?:<([^>\n]*)>|([^\s)]+(?:\([^\s)]*\)[^\s)]*)*))(?:\s+(?:"[^"]*"|'[^']*'|\([^)]*\)))?\s*\)/g;
// ![alt][ref], ![alt][] and ![ref]
const MARKDOWN_REFERENCE_IMAGE_REGEX = /!\[((?:\\.|[^\]\\])*)\](?:\[((?:\\.|[^\]\\])*)\])?/g;
const REFERENCE_DEFINITION_REGEX =
  /^ {0,3}\[((?:\\.|[^\]\\])+)\]:[ \t]*(?:<([^>\n]*)>|(\S+))(?:[ \t]+(?:"[^"]*"|'[^']*'|\([^)]*\)))?[ \t]*$/gm;
const HTML_IMAGE_REGEX = /<(img|image-component)\b([^>]*?)\/?>(?:\s*<\/image-component>)?/gi;
const HTML_ATTRIBUTE_REGEX = /([a-zA-Z_:][\w:.-]*)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+))/g;

const escapeHTML = (value: string): string =>
  value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

const decodeHTMLEntities = (value: string): string =>
  value
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&amp;/g, "&");

const normalizeReferenceLabel = (label: string): string => label.trim().replace(/\s+/g, " ").toLowerCase();

/** `300` -> `300px`; values that already carry a unit (`300px`, `50%`) are kept */
const toCSSSize = (value: string | undefined): string | undefined => {
  if (!value) return undefined;
  const trimmed = value.trim();
  if (/^\d+(\.\d+)?$/.test(trimmed)) return `${trimmed}px`;
  if (/^\d+(\.\d+)?(px|%)$/.test(trimmed)) return trimmed;
  return undefined;
};

/** ranges of fenced code blocks and inline code, where image syntax is literal text */
const getCodeRanges = (markdown: string): [number, number][] => {
  const ranges: [number, number][] = [];
  for (const match of markdown.matchAll(FENCED_CODE_REGEX)) {
    ranges.push([match.index, match.index + match[0].length]);
  }
  const isInsideFence = (index: number) => ranges.some(([start, end]) => index >= start && index < end);
  const inlineRanges: [number, number][] = [];
  for (const match of markdown.matchAll(INLINE_CODE_REGEX)) {
    if (!isInsideFence(match.index)) inlineRanges.push([match.index, match.index + match[0].length]);
  }
  return [...ranges, ...inlineRanges];
};

const getAttributes = (rawAttributes: string): Record<string, string> => {
  const attributes: Record<string, string> = {};
  for (const match of rawAttributes.matchAll(HTML_ATTRIBUTE_REGEX)) {
    attributes[match[1].toLowerCase()] = decodeHTMLEntities(match[2] ?? match[3] ?? match[4] ?? "");
  }
  return attributes;
};

const getStyleSize = (style: string | undefined, property: "width" | "height"): string | undefined => {
  if (!style) return undefined;
  const match = new RegExp(`(?:^|;)\\s*${property}\\s*:\\s*([^;]+)`, "i").exec(style);
  return match?.[1];
};

const findImages = (markdown: string): TImageMatch[] => {
  const codeRanges = getCodeRanges(markdown);
  const matches: TImageMatch[] = [];
  const overlaps = (start: number, end: number) =>
    codeRanges.some(([codeStart, codeEnd]) => start < codeEnd && end > codeStart) ||
    matches.some((match) => start < match.end && end > match.start);

  for (const match of markdown.matchAll(MARKDOWN_IMAGE_REGEX)) {
    const start = match.index;
    const end = start + match[0].length;
    const src = (match[2] ?? match[3] ?? "").trim();
    if (!src || overlaps(start, end)) continue;
    matches.push({ start, end, src });
  }

  const definitions = new Map<string, string>();
  for (const match of markdown.matchAll(REFERENCE_DEFINITION_REGEX)) {
    if (overlaps(match.index, match.index + match[0].length)) continue;
    const label = normalizeReferenceLabel(match[1]);
    if (!definitions.has(label)) definitions.set(label, (match[2] ?? match[3] ?? "").trim());
  }
  if (definitions.size > 0) {
    for (const match of markdown.matchAll(MARKDOWN_REFERENCE_IMAGE_REGEX)) {
      const start = match.index;
      const end = start + match[0].length;
      // `![alt](...)` is an inline image, already handled above
      if (markdown[end] === "(" || overlaps(start, end)) continue;
      const label = normalizeReferenceLabel(match[2] || match[1]);
      const src = definitions.get(label);
      if (!src) continue;
      matches.push({ start, end, src });
    }
  }

  for (const match of markdown.matchAll(HTML_IMAGE_REGEX)) {
    const start = match.index;
    const end = start + match[0].length;
    if (overlaps(start, end)) continue;
    const attributes = getAttributes(match[2]);
    const src = attributes.src?.trim();
    if (!src) continue;
    matches.push({
      start,
      end,
      src,
      width: toCSSSize(attributes.width ?? getStyleSize(attributes.style, "width")),
      height: toCSSSize(attributes.height ?? getStyleSize(attributes.style, "height")),
    });
  }

  return matches.toSorted((a, b) => a.start - b.start);
};

const buildImageComponent = (resolution: TImportedImageResolution, image: TImageMatch): string => {
  if (resolution.kind === "drop") return "";
  const attributes: [string, string][] = [];
  if (resolution.kind === "url") {
    attributes.push([ECustomImageAttributeNames.SOURCE, resolution.url]);
    attributes.push([ECustomImageAttributeNames.STATUS, ECustomImageStatus.UPLOADED]);
  } else {
    attributes.push([ECustomImageAttributeNames.SOURCE, resolution.assetId]);
    attributes.push([ECustomImageAttributeNames.ID, uuidv4()]);
    attributes.push([
      ECustomImageAttributeNames.STATUS,
      resolution.kind === "duplicate" ? ECustomImageStatus.DUPLICATING : ECustomImageStatus.UPLOADED,
    ]);
  }
  if (image.width) attributes.push([ECustomImageAttributeNames.WIDTH, image.width]);
  if (image.height) attributes.push([ECustomImageAttributeNames.HEIGHT, image.height]);
  const serializedAttributes = attributes.map(([key, value]) => `${key}="${escapeHTML(value)}"`).join(" ");
  return `<image-component ${serializedAttributes}></image-component>`;
};

/** drop a leading YAML/TOML-style front matter block, which would otherwise render as a rule and stray text */
export const stripFrontMatter = (markdown: string): string => markdown.replace(FRONT_MATTER_REGEX, "");

/** every image source referenced by the markdown, in document order, de-duplicated */
export const getMarkdownImageSources = (markdown: string): string[] => [
  ...new Set(findImages(stripFrontMatter(markdown)).map((image) => image.src)),
];

/**
 * Rewrites a markdown document so the page editor can load it with its images intact.
 * Every image (markdown inline, reference-style, `<img>` or `<image-component>`) is resolved
 * once per unique source through `resolveImage` and replaced by an `image-component` tag;
 * everything else - formatting, tables, task lists, inline HTML styles - is left for the
 * editor's markdown parser.
 */
export const prepareMarkdownForImport = async (args: {
  markdown: string;
  resolveImage: TImportedImageResolver;
}): Promise<TPreparedImport> => {
  const { resolveImage } = args;
  const markdown = stripFrontMatter(args.markdown.replace(/\r\n?/g, "\n"));
  const images = findImages(markdown);
  const sources = [...new Set(images.map((image) => image.src))];

  const resolutions = new Map<string, TImportedImageResolution>();
  await Promise.all(
    sources.map(async (src) => {
      try {
        resolutions.set(src, await resolveImage(src));
      } catch (error) {
        console.error("Failed to resolve imported image:", error);
        resolutions.set(src, { kind: "drop" });
      }
    })
  );

  let content = "";
  let cursor = 0;
  for (const image of images) {
    content += markdown.slice(cursor, image.start);
    content += buildImageComponent(resolutions.get(image.src) ?? { kind: "drop" }, image);
    cursor = image.end;
  }
  content += markdown.slice(cursor);

  return {
    content,
    imageCount: images.length,
    droppedImages: sources.filter((src) => resolutions.get(src)?.kind === "drop"),
  };
};

/**
 * Turns plain text into editor HTML so it is kept verbatim (no markdown interpretation):
 * blank lines separate paragraphs and single line breaks are preserved.
 */
export const convertPlainTextToHTML = (text: string): string => {
  const normalized = text.replace(/^﻿/, "").replace(/\r\n?/g, "\n");
  const paragraphs = normalized
    .split(/\n[ \t]*\n/)
    .map((paragraph) => paragraph.replace(/^\n+|\n+$/g, ""))
    .filter((paragraph) => paragraph.trim().length > 0);
  if (paragraphs.length === 0) return "<p></p>";
  return paragraphs.map((paragraph) => `<p>${paragraph.split("\n").map(escapeHTML).join("<br>")}</p>`).join("");
};
