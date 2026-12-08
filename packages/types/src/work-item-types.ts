/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import type { TLogoProps } from "./common";

/**
 * A project-scoped work item type (Task, Bug, Improvement, New Feature, ...).
 * `logo_props.icon.name` holds a key from the web app's type icon set and
 * `logo_props.icon.color` the type colour.
 */
export interface IWorkItemType {
  id: string;
  name: string;
  description: string;
  logo_props: TLogoProps;
  is_default: boolean;
  /** `false` once the type is archived; archived types stay on existing work items. */
  is_active: boolean;
  level: number;
  project_id: string;
  workspace_id: string;
  created_at: string;
  updated_at: string;
}

export type TWorkItemTypePayload = Partial<Pick<IWorkItemType, "name" | "description" | "logo_props" | "level">> & {
  is_default?: boolean;
  is_active?: boolean;
};
