/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { Editor } from "@tiptap/core";
import { generateHTML, generateJSON } from "@tiptap/html";
import { afterEach, describe, expect, it } from "vitest";
import { CORE_EXTENSIONS } from "@/constants/extension";
import { CommentMarkExtension } from "../comment-mark/extension";
import { findCommentMarkRanges } from "../comment-mark/extension-config";
import { CoreEditorExtensionsWithoutProps, DocumentEditorExtensionsWithoutProps } from "../core-without-props";
import { CustomStarterKitExtension } from "../starter-kit";

const DOCUMENT_EXTENSIONS = [...CoreEditorExtensionsWithoutProps, ...DocumentEditorExtensionsWithoutProps];

type TMarkJSON = { type: string; attrs: { commentId?: string } };
// other span-based marks (colors) also match a plain span; only the comment marks matter here
const commentMarks = (marks: TMarkJSON[]) => marks.filter((mark) => mark.type === CORE_EXTENSIONS.COMMENT_MARK);

describe("comment mark schema", () => {
  it("round-trips the comment id through HTML", () => {
    const html = '<p>before <span data-comment-id="c1" class="page-comment-mark">anchored</span> after</p>';
    const json = generateJSON(html, DOCUMENT_EXTENSIONS);
    const textNode = json.content[0].content.find((node: { text: string }) => node.text === "anchored");
    expect(commentMarks(textNode.marks)).toEqual([{ type: CORE_EXTENSIONS.COMMENT_MARK, attrs: { commentId: "c1" } }]);

    const rendered = generateHTML(json, DOCUMENT_EXTENSIONS);
    expect(rendered).toContain('data-comment-id="c1"');
    expect(rendered).toContain("page-comment-mark");
  });

  it("keeps overlapping marks of two threads", () => {
    const html =
      '<p><span data-comment-id="a" class="page-comment-mark"><span data-comment-id="b" class="page-comment-mark">both</span></span></p>';
    const json = generateJSON(html, DOCUMENT_EXTENSIONS);
    const ids = commentMarks(json.content[0].content[0].marks).map((mark) => mark.attrs.commentId);
    expect(ids.toSorted()).toEqual(["a", "b"]);
  });
});

describe("comment mark commands", () => {
  let editor: Editor | undefined;
  afterEach(() => editor?.destroy());

  const createEditor = (content: string) => {
    editor = new Editor({
      extensions: [CustomStarterKitExtension({ enableHistory: false }), CommentMarkExtension],
      content,
    });
    return editor;
  };

  it("wraps the selection and removes only the mark with the given id", () => {
    const instance = createEditor("<p>hello world</p>");
    // "hello" spans positions 1..6
    instance.commands.setTextSelection({ from: 1, to: 6 });
    expect(instance.commands.setCommentMark("first")).toBe(true);
    instance.commands.setTextSelection({ from: 7, to: 12 });
    instance.commands.setCommentMark("second");

    expect(findCommentMarkRanges(instance.state.doc, "first")).toEqual([{ from: 1, to: 6 }]);
    expect(findCommentMarkRanges(instance.state.doc, "second")).toEqual([{ from: 7, to: 12 }]);

    expect(instance.commands.unsetCommentMark("first")).toBe(true);
    expect(findCommentMarkRanges(instance.state.doc, "first")).toEqual([]);
    expect(findCommentMarkRanges(instance.state.doc, "second")).toEqual([{ from: 7, to: 12 }]);
  });

  it("does nothing for an empty selection or an unknown id", () => {
    const instance = createEditor("<p>hello</p>");
    instance.commands.setTextSelection(2);
    expect(instance.commands.setCommentMark("x")).toBe(false);
    expect(instance.commands.unsetCommentMark("missing")).toBe(false);
  });

  it("highlights only open threads", () => {
    const instance = createEditor(
      '<p><span data-comment-id="open">one</span> <span data-comment-id="resolved">two</span></p>'
    );
    instance.commands.setCommentMarkState({ openIds: ["open"], activeId: "open" });
    const open = instance.view.dom.querySelectorAll(".page-comment-mark--open");
    expect(open).toHaveLength(1);
    expect(open[0].textContent).toBe("one");
    expect(open[0].classList.contains("page-comment-mark--active")).toBe(true);
  });
});
