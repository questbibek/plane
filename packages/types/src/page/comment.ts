/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import type { IUserLite } from "../users";

export type TPageComment = {
  id: string;
  page: string;
  project: string;
  workspace: string;
  /** thread root id for replies, null for a thread root */
  parent: string | null;
  comment_html: string;
  comment_json: object;
  comment_stripped: string;
  actor: string | null;
  actor_detail: IUserLite | null;
  edited_at: string | null;
  /** set on the thread root only */
  resolved_at: string | null;
  resolved_by: string | null;
  resolved_by_detail: IUserLite | null;
  /** id carried by the comment mark in the page document, set on the thread root only */
  anchor_id: string | null;
  /** snapshot of the text the thread was anchored to */
  anchor_text: string | null;
  created_at: string;
  updated_at: string;
  created_by: string | null;
};

export type TPageCommentThread = TPageComment & {
  replies: TPageComment[];
};

export type TPageCommentCreatePayload = {
  comment_html: string;
  parent?: string;
  anchor_id?: string;
  anchor_text?: string;
};

export type TPageCommentUpdatePayload = {
  comment_html: string;
};
