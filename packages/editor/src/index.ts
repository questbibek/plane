/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

// editors
export {
  CollaborativeDocumentEditorWithRef,
  DocumentEditorWithRef,
  LiteTextEditorWithRef,
  RichTextEditorWithRef,
} from "@/components/editors";

// constants
export * from "@/constants/common";

// helpers
export * from "@/helpers/common";
export * from "@/helpers/yjs-utils";
export * from "@/helpers/import-content";

export { CORE_EXTENSIONS } from "@/constants/extension";
export { ADDITIONAL_EXTENSIONS } from "@/constants/extensions";

// types
export * from "@/types";

// additional exports
export { TrailingNode } from "@/extensions/trailing-node";

// page comment marks
export { COMMENT_MARK_EVENTS } from "@/extensions/comment-mark/types";
export type {
  TCommentMarkClickEventDetail,
  TCommentMarkCreateEventDetail,
  TCommentMarkState,
} from "@/extensions/comment-mark/types";
