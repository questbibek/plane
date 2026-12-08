/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { Mark, mergeAttributes } from "@tiptap/core";
import type { Node as ProseMirrorNode } from "@tiptap/pm/model";
// constants
import { CORE_EXTENSIONS } from "@/constants/extension";

export const COMMENT_MARK_ID_ATTRIBUTE = "data-comment-id";
export const COMMENT_MARK_CLASS_NAME = "page-comment-mark";

declare module "@tiptap/core" {
  interface Commands<ReturnType> {
    [CORE_EXTENSIONS.COMMENT_MARK]: {
      /**
       * Wrap the current selection in a comment mark carrying the given id
       * @example editor.commands.setCommentMark("3f1c…")
       */
      setCommentMark: (commentId: string) => ReturnType;
      /**
       * Remove every comment mark carrying the given id, wherever it is in the document
       * @example editor.commands.unsetCommentMark("3f1c…")
       */
      unsetCommentMark: (commentId: string) => ReturnType;
    };
  }
}

/** Every [from, to) range covered by a comment mark with the given id, in document order. */
export const findCommentMarkRanges = (doc: ProseMirrorNode, commentId: string): { from: number; to: number }[] => {
  const ranges: { from: number; to: number }[] = [];
  doc.descendants((node, pos) => {
    if (!node.isText) return;
    const hasMark = node.marks.some(
      (mark) => mark.type.name === CORE_EXTENSIONS.COMMENT_MARK && mark.attrs.commentId === commentId
    );
    if (hasMark) ranges.push({ from: pos, to: pos + node.nodeSize });
  });
  return ranges;
};

/**
 * Schema-only definition of the inline comment anchor, shared by the editor and the collaboration server.
 * The mark only stores the id; whether a thread is open (and so highlighted) is decided by the page.
 * Marks of this type may overlap, so two threads can anchor to the same text.
 */
export const CommentMarkExtensionConfig = Mark.create({
  name: CORE_EXTENSIONS.COMMENT_MARK,
  inclusive: false,
  excludes: "",
  spanning: true,

  addAttributes() {
    return {
      commentId: {
        default: null,
        parseHTML: (element: HTMLElement) => element.getAttribute(COMMENT_MARK_ID_ATTRIBUTE),
        renderHTML: (attributes: { commentId: string | null }) =>
          attributes.commentId ? { [COMMENT_MARK_ID_ATTRIBUTE]: attributes.commentId } : {},
      },
    };
  },

  parseHTML() {
    // checked before other span-based marks (e.g. colors) and non-consuming, so a span carrying
    // both a comment id and other formatting keeps all of its marks
    return [{ tag: `span[${COMMENT_MARK_ID_ATTRIBUTE}]`, priority: 100, consuming: false }];
  },

  renderHTML({ HTMLAttributes }) {
    return ["span", mergeAttributes(HTMLAttributes, { class: COMMENT_MARK_CLASS_NAME }), 0];
  },

  addCommands() {
    return {
      setCommentMark:
        (commentId) =>
        ({ state, tr, dispatch }) => {
          const { from, to, empty } = state.selection;
          if (empty || !commentId) return false;
          if (dispatch) tr.addMark(from, to, this.type.create({ commentId }));
          return true;
        },
      unsetCommentMark:
        (commentId) =>
        ({ state, tr, dispatch }) => {
          const ranges = findCommentMarkRanges(state.doc, commentId);
          if (ranges.length === 0) return false;
          if (dispatch) {
            const mark = this.type.create({ commentId });
            ranges.forEach(({ from, to }) => tr.removeMark(from, to, mark));
          }
          return true;
        },
    };
  },
});
