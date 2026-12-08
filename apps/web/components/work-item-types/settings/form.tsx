/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { useState } from "react";
// plane imports
import { Button } from "@makeplane/propel/components/button";
import { InputField } from "@makeplane/propel/components/input-field";
import { Popover, PopoverContent, PopoverTrigger } from "@makeplane/propel/components/popover";
import { TextAreaField } from "@makeplane/propel/components/text-area-field";
import { ColorSwatchPicker } from "@plane/blocks/common";
import { useTranslation } from "@plane/i18n";
import type { IWorkItemType, TWorkItemTypePayload } from "@plane/types";
import { cn } from "@plane/utils";
// local imports
import {
  WORK_ITEM_TYPE_COLORS,
  WORK_ITEM_TYPE_ICON_KEYS,
  buildWorkItemTypeLogoProps,
  getWorkItemTypeColor,
  getWorkItemTypeIconName,
} from "../constants";
import { WorkItemTypeGlyph } from "../type-icon";

type TWorkItemTypeFormProps = {
  data?: IWorkItemType;
  isSubmitting: boolean;
  onSubmit: (data: TWorkItemTypePayload) => Promise<void>;
  onCancel: () => void;
};

export function WorkItemTypeForm(props: TWorkItemTypeFormProps) {
  const { data, isSubmitting, onSubmit, onCancel } = props;
  // translation
  const { t } = useTranslation();
  // form state
  const [name, setName] = useState(data?.name ?? "");
  const [description, setDescription] = useState(data?.description ?? "");
  const [iconName, setIconName] = useState(getWorkItemTypeIconName(data));
  const [color, setColor] = useState(getWorkItemTypeColor(data));
  const [error, setError] = useState<string | undefined>(undefined);

  const handleSubmit = async (event: React.MouseEvent<HTMLButtonElement>) => {
    event.preventDefault();
    const trimmedName = name.trim();
    if (!trimmedName) {
      setError(t("work_item_types.settings.name_required"));
      return;
    }
    await onSubmit({
      name: trimmedName,
      description: description.trim(),
      logo_props: buildWorkItemTypeLogoProps(iconName, color),
    });
  };

  return (
    <div className="relative rounded-lg border border-subtle bg-layer-2">
      <div className="space-y-3 p-4">
        <div className="flex items-start gap-2.5">
          {/* icon + colour */}
          <div className="shrink-0 pt-0.5">
            <Popover>
              <PopoverTrigger
                render={
                  <button
                    type="button"
                    className="grid size-8 place-items-center rounded-md border border-subtle-1 focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-strong"
                    aria-label={t("work_item_types.settings.icon_and_color")}
                  >
                    <WorkItemTypeGlyph iconName={iconName} color={color} size="md" />
                  </button>
                }
              />
              <PopoverContent variant="rich" side="bottom" align="start">
                <div className="flex w-64 flex-col gap-3">
                  <div className="flex flex-col gap-1.5">
                    <span className="text-caption-sm-medium text-tertiary">{t("work_item_types.settings.icon")}</span>
                    <div className="grid grid-cols-6 gap-1.5">
                      {WORK_ITEM_TYPE_ICON_KEYS.map((key) => (
                        <button
                          key={key}
                          type="button"
                          aria-label={key}
                          aria-pressed={key === iconName}
                          onClick={() => setIconName(key)}
                          className={cn(
                            "grid size-8 place-items-center rounded-md border border-transparent hover:bg-layer-1-hover",
                            { "border-accent-strong bg-layer-1-selected": key === iconName }
                          )}
                        >
                          <WorkItemTypeGlyph iconName={key} color={color} size="md" />
                        </button>
                      ))}
                    </div>
                  </div>
                  <div className="flex flex-col gap-1.5">
                    <span className="text-caption-sm-medium text-tertiary">{t("work_item_types.settings.color")}</span>
                    <ColorSwatchPicker value={color} colors={WORK_ITEM_TYPE_COLORS} onChange={setColor} />
                  </div>
                </div>
              </PopoverContent>
            </Popover>
          </div>
          {/* name */}
          <div className="min-w-0 flex-1">
            <InputField
              size="lg"
              orientation="vertical"
              id="work-item-type-name"
              type="text"
              name="name"
              aria-label={t("name")}
              placeholder={t("work_item_types.create_update.form.name.placeholder")}
              value={name}
              onChange={(e) => {
                setName(e.target.value);
                setError(undefined);
              }}
              maxLength={255}
              error={error}
            />
          </div>
        </div>
        {/* description */}
        <TextAreaField
          size="lg"
          resize="none"
          autoResize
          maxRows={6}
          id="work-item-type-description"
          name="description"
          aria-label={t("description")}
          placeholder={t("work_item_types.create_update.form.description.placeholder")}
          value={description}
          onChange={(e) => setDescription(e.target.value)}
        />
      </div>
      <div className="flex items-center justify-end gap-3 border-t border-subtle-1 px-4 py-3">
        <Button
          type="button"
          variant="secondary"
          size="md"
          stretch="auto"
          label={t("cancel")}
          disabled={isSubmitting}
          onClick={onCancel}
        />
        <Button
          variant="primary"
          size="md"
          stretch="auto"
          label={data ? t("save") : t("work_item_types.create.button")}
          onClick={handleSubmit}
          disabled={isSubmitting}
        />
      </div>
    </div>
  );
}
