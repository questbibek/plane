/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { describe, expect, it, vi } from "vitest";
import { ECustomImageStatus } from "@/extensions/custom-image/types";
import {
  convertPlainTextToHTML,
  getMarkdownImageSources,
  prepareMarkdownForImport,
  stripFrontMatter,
} from "../import-content";
import type { TImportedImageResolution } from "../import-content";

const ASSET_ID = "0f8fad5b-d9cb-469f-a165-70867728950e";

const getImageComponents = (content: string) =>
  Array.from(new DOMParser().parseFromString(content, "text/html").querySelectorAll("image-component"));

describe("getMarkdownImageSources", () => {
  it("finds inline, titled, angle-bracket, reference and HTML images once each", () => {
    const markdown = [
      "![one](images/one.png)",
      '![two](https://example.com/two.png "Two")',
      "![three](<my images/three.png>)",
      "![four][logo] and ![logo][] and ![logo]",
      '<img src="five.jpg" width="200">',
      `<image-component src="${ASSET_ID}"></image-component>`,
      "![again](images/one.png)",
      "",
      '[logo]: ./logo.svg "Logo"',
    ].join("\n");

    expect(getMarkdownImageSources(markdown)).toEqual([
      "images/one.png",
      "https://example.com/two.png",
      "my images/three.png",
      "./logo.svg",
      "five.jpg",
      ASSET_ID,
    ]);
  });

  it("ignores image syntax inside fenced and inline code", () => {
    const markdown = [
      "```md",
      "![in fence](fence.png)",
      "```",
      "~~~",
      '<img src="tilde.png">',
      "~~~",
      "Use `![inline](inline.png)` to add an image.",
      "![real](real.png)",
    ].join("\n");

    expect(getMarkdownImageSources(markdown)).toEqual(["real.png"]);
  });

  it("treats an unclosed fence as running to the end of the document", () => {
    expect(getMarkdownImageSources("![a](a.png)\n```\n![b](b.png)\n")).toEqual(["a.png"]);
  });
});

describe("prepareMarkdownForImport", () => {
  it("replaces each image with an image-component built from its resolution", async () => {
    const resolutions: Record<string, TImportedImageResolution> = {
      "uploaded.png": { kind: "asset", assetId: ASSET_ID },
      "https://example.com/hot.png": { kind: "url", url: "https://example.com/hot.png" },
      [ASSET_ID]: { kind: "duplicate", assetId: ASSET_ID },
    };
    const resolveImage = vi.fn(async (src: string) => resolutions[src] ?? { kind: "drop" as const });

    const { content, imageCount, droppedImages } = await prepareMarkdownForImport({
      markdown: [
        "# Title",
        "",
        "![a](uploaded.png)",
        "![b](https://example.com/hot.png)",
        `<img src="${ASSET_ID}" style="width: 320px">`,
        "![c](missing.png)",
        "![a again](uploaded.png)",
      ].join("\n"),
      resolveImage,
    });

    expect(resolveImage).toHaveBeenCalledTimes(4);
    expect(imageCount).toBe(5);
    expect(droppedImages).toEqual(["missing.png"]);
    expect(content.startsWith("# Title\n\n<image-component ")).toBe(true);
    expect(content).not.toContain("missing.png");

    const images = getImageComponents(content);
    expect(images).toHaveLength(4);
    expect(images[0].getAttribute("src")).toBe(ASSET_ID);
    expect(images[0].getAttribute("status")).toBe(ECustomImageStatus.UPLOADED);
    expect(images[0].getAttribute("id")).toBeTruthy();
    expect(images[1].getAttribute("src")).toBe("https://example.com/hot.png");
    expect(images[1].getAttribute("id")).toBeNull();
    expect(images[2].getAttribute("status")).toBe(ECustomImageStatus.DUPLICATING);
    expect(images[2].getAttribute("width")).toBe("320px");
    // every image node gets its own id, even when the source repeats
    expect(images[3].getAttribute("id")).not.toBe(images[0].getAttribute("id"));
  });

  it("keeps the HTML image size and converts unitless values to pixels", async () => {
    const { content } = await prepareMarkdownForImport({
      markdown: '<img src="a.png" width="240" height="50%" />',
      resolveImage: async () => ({ kind: "asset", assetId: ASSET_ID }),
    });

    const [image] = getImageComponents(content);
    expect(image.getAttribute("width")).toBe("240px");
    expect(image.getAttribute("height")).toBe("50%");
  });

  it("drops an image whose resolver throws instead of failing the import", async () => {
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => {});
    const result = await prepareMarkdownForImport({
      markdown: "before ![x](x.png) after",
      resolveImage: async () => {
        throw new Error("network");
      },
    });
    consoleError.mockRestore();

    expect(result.content).toBe("before  after");
    expect(result.droppedImages).toEqual(["x.png"]);
  });

  it("escapes quotes in sources so the tag cannot be broken out of", async () => {
    const { content } = await prepareMarkdownForImport({
      markdown: "![x](x.png)",
      resolveImage: async () => ({ kind: "url", url: 'https://example.com/a".png' }),
    });

    expect(content).toContain('src="https://example.com/a&quot;.png"');
    expect(getImageComponents(content)[0].getAttribute("src")).toBe('https://example.com/a".png');
  });

  it("leaves everything other than images, including code and front matter removal, as is", async () => {
    const markdown = '---\ntitle: Doc\n---\n**bold** <span style="color: red">red</span>\n\n```\n![code](c.png)\n```';
    const { content, imageCount } = await prepareMarkdownForImport({
      markdown,
      resolveImage: async () => ({ kind: "drop" }),
    });

    expect(imageCount).toBe(0);
    expect(content).toBe('**bold** <span style="color: red">red</span>\n\n```\n![code](c.png)\n```');
  });
});

describe("stripFrontMatter", () => {
  it("removes only a leading front matter block", () => {
    expect(stripFrontMatter("---\na: 1\n---\n# Doc")).toBe("# Doc");
    expect(stripFrontMatter("# Doc\n\n---\na: 1\n---\n")).toBe("# Doc\n\n---\na: 1\n---\n");
  });
});

describe("convertPlainTextToHTML", () => {
  it("keeps text verbatim, splitting paragraphs on blank lines and keeping line breaks", () => {
    expect(convertPlainTextToHTML("Hello **not bold**\nline two\r\n\r\n\n<b>tag</b> & more\n")).toBe(
      "<p>Hello **not bold**<br>line two</p><p>&lt;b&gt;tag&lt;/b&gt; &amp; more</p>"
    );
  });

  it("returns an empty paragraph for empty text", () => {
    expect(convertPlainTextToHTML("  \n\n")).toBe("<p></p>");
  });
});
