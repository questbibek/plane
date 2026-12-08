/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

// plane imports
import type { IWorkItemType } from "@plane/types";
import { cn } from "@plane/utils";
// local imports
import { WORK_ITEM_TYPE_ICONS, getWorkItemTypeColor, getWorkItemTypeIconName } from "./constants";

type TWorkItemTypeGlyphProps = {
  iconName: string;
  color: string;
  size?: "xs" | "sm" | "md";
  className?: string;
};

const SIZE_CLASSNAMES: Record<NonNullable<TWorkItemTypeGlyphProps["size"]>, { box: string; icon: string }> = {
  xs: { box: "size-3.5 rounded-[3px]", icon: "size-2.5" },
  sm: { box: "size-4 rounded-sm", icon: "size-3" },
  md: { box: "size-5 rounded", icon: "size-3.5" },
};

/** A white glyph on a rounded square filled with the type colour. */
export function WorkItemTypeGlyph(props: TWorkItemTypeGlyphProps) {
  const { iconName, color, size = "sm", className } = props;
  const Icon = WORK_ITEM_TYPE_ICONS[iconName] ?? WORK_ITEM_TYPE_ICONS.task;
  const sizes = SIZE_CLASSNAMES[size];
  return (
    <span
      className={cn("grid flex-shrink-0 place-items-center", sizes.box, className)}
      style={{ backgroundColor: color }}
      aria-hidden
    >
      <Icon className={cn("text-white", sizes.icon)} strokeWidth={2.5} />
    </span>
  );
}

type TWorkItemTypeIconProps = {
  type: Pick<IWorkItemType, "logo_props"> | undefined;
  size?: TWorkItemTypeGlyphProps["size"];
  className?: string;
};

export function WorkItemTypeIcon(props: TWorkItemTypeIconProps) {
  const { type, size, className } = props;
  return (
    <WorkItemTypeGlyph
      iconName={getWorkItemTypeIconName(type)}
      color={getWorkItemTypeColor(type)}
      size={size}
      className={className}
    />
  );
}
