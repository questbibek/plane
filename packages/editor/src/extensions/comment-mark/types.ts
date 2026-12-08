/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

/** Window events the page editor uses to talk to the page comments panel. */
export const COMMENT_MARK_EVENTS = {
  /** the user wrapped the selection in a new comment mark; detail: TCommentMarkCreateEventDetail */
  CREATE: "plane:page-comment-mark:create",
  /** the user clicked an open comment highlight; detail: TCommentMarkClickEventDetail */
  CLICK: "plane:page-comment-mark:click",
} as const;

export type TCommentMarkCreateEventDetail = {
  commentId: string;
  text: string;
};

export type TCommentMarkClickEventDetail = {
  commentId: string;
};

export type TCommentMarkState = {
  /** comment mark ids of open threads; only these are highlighted */
  openIds: string[];
  /** the focused thread, highlighted more strongly */
  activeId?: string;
};
