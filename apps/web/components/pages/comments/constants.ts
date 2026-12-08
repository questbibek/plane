/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

/** value of the navigation pane query param (`paneTab`) that opens the comments panel */
export const PAGE_COMMENTS_PANE_TAB = "comments";
/** query param that focuses a comment (thread root or reply) in the comments panel */
export const PAGE_COMMENT_QUERY_PARAM = "comment";
export const PAGE_COMMENTS_PANE_WIDTH = 360;
/** longest anchor text snapshot stored with a thread */
export const PAGE_COMMENT_ANCHOR_TEXT_MAX_LENGTH = 500;

export const getPageCommentsSWRKey = (pageId: string) => `PAGE_COMMENTS_${pageId}`;
