/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import type { LucideIcon } from "lucide-react";
import {
  BookOpen,
  Bug,
  CircleHelp,
  FlaskConical,
  Flag,
  Rocket,
  Shield,
  Sparkles,
  SquareCheck,
  TrendingUp,
  Wrench,
  Zap,
} from "lucide-react";
// plane imports
import type { IWorkItemType, TLogoProps } from "@plane/types";

/**
 * Icon set for work item types, keyed by the `logo_props.icon.name` the API stores.
 * The four seeded defaults use `task`, `bug`, `improvement` and `feature`.
 */
export const WORK_ITEM_TYPE_ICONS: Record<string, LucideIcon> = {
  task: SquareCheck,
  bug: Bug,
  improvement: TrendingUp,
  feature: Sparkles,
  story: BookOpen,
  epic: Zap,
  chore: Wrench,
  question: CircleHelp,
  research: FlaskConical,
  release: Rocket,
  security: Shield,
  milestone: Flag,
};

export const WORK_ITEM_TYPE_ICON_KEYS = Object.keys(WORK_ITEM_TYPE_ICONS);

export const DEFAULT_WORK_ITEM_TYPE_ICON = "task";
export const DEFAULT_WORK_ITEM_TYPE_COLOR = "#3F76FF";

/** Swatches offered by the type form; any hex colour is accepted by the API. */
export const WORK_ITEM_TYPE_COLORS = [
  "#3F76FF",
  "#E5484D",
  "#26B5CE",
  "#8E4EC6",
  "#30A46C",
  "#F76B15",
  "#FFB224",
  "#D6409F",
  "#6E56CF",
  "#5B6B7F",
];

export const getWorkItemTypeIconName = (type: Pick<IWorkItemType, "logo_props"> | undefined): string => {
  const name = type?.logo_props?.icon?.name;
  return name && WORK_ITEM_TYPE_ICONS[name] ? name : DEFAULT_WORK_ITEM_TYPE_ICON;
};

export const getWorkItemTypeColor = (type: Pick<IWorkItemType, "logo_props"> | undefined): string =>
  type?.logo_props?.icon?.color || DEFAULT_WORK_ITEM_TYPE_COLOR;

export const buildWorkItemTypeLogoProps = (iconName: string, color: string): TLogoProps => ({
  in_use: "icon",
  icon: { name: iconName, color },
});
