/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import type { Node as ProseMirrorNode } from "@tiptap/pm/model";
import { Plugin, PluginKey } from "@tiptap/pm/state";
import { Decoration, DecorationSet } from "@tiptap/pm/view";
// constants
import { CORE_EXTENSIONS } from "@/constants/extension";
// local imports
import { CommentMarkExtensionConfig } from "./extension-config";
import { COMMENT_MARK_EVENTS } from "./types";
import type { TCommentMarkClickEventDetail, TCommentMarkState } from "./types";

export const commentMarkPluginKey = new PluginKey<TCommentMarkPluginState>("pageCommentMark");

type TCommentMarkPluginState = TCommentMarkState & {
  decorations: DecorationSet;
};

declare module "@tiptap/core" {
  interface Commands<ReturnType> {
    pageCommentMarkState: {
      /**
       * Tell the editor which comment ids belong to open threads (highlighted) and which one is focused
       */
      setCommentMarkState: (state: TCommentMarkState) => ReturnType;
    };
  }
}

const buildDecorations = (doc: ProseMirrorNode, { openIds, activeId }: TCommentMarkState): DecorationSet => {
  if (openIds.length === 0) return DecorationSet.empty;
  const open = new Set(openIds);
  const decorations: Decoration[] = [];
  doc.descendants((node, pos) => {
    if (!node.isText) return;
    node.marks.forEach((mark) => {
      if (mark.type.name !== CORE_EXTENSIONS.COMMENT_MARK) return;
      const commentId = mark.attrs.commentId as string | null;
      if (!commentId || !open.has(commentId)) return;
      decorations.push(
        Decoration.inline(pos, pos + node.nodeSize, {
          class:
            commentId === activeId ? "page-comment-mark--open page-comment-mark--active" : "page-comment-mark--open",
        })
      );
    });
  });
  return DecorationSet.create(doc, decorations);
};

/** Ids of open comment threads anchored at a document position. */
const getOpenCommentIdsAt = (doc: ProseMirrorNode, pos: number, openIds: string[]): string[] => {
  const node = doc.nodeAt(pos);
  if (!node?.isText) return [];
  return node.marks
    .filter((mark) => mark.type.name === CORE_EXTENSIONS.COMMENT_MARK)
    .map((mark) => mark.attrs.commentId as string)
    .filter((commentId) => openIds.includes(commentId));
};

/**
 * Inline comment anchors for the page editor. The page decides which threads are open via
 * `setCommentMarkState`; only those are highlighted, so marks of resolved, deleted or abandoned
 * threads stay in the document but are invisible. Clicking a highlight dispatches
 * COMMENT_MARK_EVENTS.CLICK on window so the page can focus the thread.
 */
export const CommentMarkExtension = CommentMarkExtensionConfig.extend({
  addCommands() {
    return {
      ...this.parent?.(),
      setCommentMarkState:
        (state) =>
        ({ tr, dispatch }) => {
          if (dispatch) tr.setMeta(commentMarkPluginKey, state);
          return true;
        },
    };
  },

  addProseMirrorPlugins() {
    return [
      new Plugin<TCommentMarkPluginState>({
        key: commentMarkPluginKey,
        state: {
          init: () => ({ openIds: [], activeId: undefined, decorations: DecorationSet.empty }),
          apply: (tr, value, _oldState, newState) => {
            const meta = tr.getMeta(commentMarkPluginKey) as TCommentMarkState | undefined;
            if (meta) {
              return { ...meta, decorations: buildDecorations(newState.doc, meta) };
            }
            if (tr.docChanged) {
              return { ...value, decorations: buildDecorations(newState.doc, value) };
            }
            return value;
          },
        },
        props: {
          decorations: (state) => commentMarkPluginKey.getState(state)?.decorations,
          handleClick: (view, pos) => {
            const pluginState = commentMarkPluginKey.getState(view.state);
            if (!pluginState || pluginState.openIds.length === 0) return false;
            // the click position sits between characters; check the character on either side
            const ids = [
              ...getOpenCommentIdsAt(view.state.doc, pos, pluginState.openIds),
              ...(pos > 0 ? getOpenCommentIdsAt(view.state.doc, pos - 1, pluginState.openIds) : []),
            ];
            if (ids.length === 0) return false;
            const { activeId } = pluginState;
            const commentId = activeId && ids.includes(activeId) ? activeId : ids[0];
            const detail: TCommentMarkClickEventDetail = { commentId };
            window.dispatchEvent(new CustomEvent(COMMENT_MARK_EVENTS.CLICK, { detail }));
            // keep the default behaviour (caret placement) so editing is not blocked
            return false;
          },
        },
      }),
    ];
  },
});
