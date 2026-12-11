/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { Select, SelectDropdownPlacementContext } from "@plane/blocks/select";

export type TExportOption<T> = { key: T; label: string };

// The dropdowns open flush with the control's right edge, as `placement="bottom-end"` did.
const DROPDOWN_PLACEMENT = { side: "bottom", align: "end" } as const;

/** Borderless single-select for one export setting (legacy `CustomSelect` with `buttonClassName="border-none"`). */
export function ExportOptionSelect<T>(props: {
  label: string;
  options: TExportOption<T>[];
  value: T;
  onChange: (value: string) => void;
}) {
  const { label, options, value, onChange } = props;
  // derive the selection from the stored key, so an unknown key still renders instead of blanking
  const selected = options.find((option) => option.key === value) ?? { key: value, label: String(value) };

  return (
    <div className="flex-shrink-0">
      <SelectDropdownPlacementContext.Provider value={DROPDOWN_PLACEMENT}>
        <Select<TExportOption<T>>
          getValues={() => options}
          value={selected}
          onChange={onChange}
          getOptionValue={(option) => String(option.key)}
          getOptionLabel={(option) => option.label}
          showSearch={false}
          pinSelected={false}
          // never shown (a value is always selected); it names the trigger, e.g. "Export format, PDF"
          placeholder={label}
        >
          {/* Ghost triggers hide their chevron until hover; this row keeps it visible. */}
          <Select.Trigger variant="select-ghost-md" className="w-auto text-secondary [&_svg]:visible">
            <span className="truncate">{selected.label}</span>
          </Select.Trigger>
        </Select>
      </SelectDropdownPlacementContext.Provider>
    </div>
  );
}
