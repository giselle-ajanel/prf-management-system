"use client";

import { useEffect, useRef, useState } from "react";
import type { CSSProperties, KeyboardEvent as ReactKeyboardEvent } from "react";
import { createPortal } from "react-dom";
import type { ComboOption } from "../types";

export type SearchableComboboxProps = {
  /** Field label, shown above the input. Pass `""` for a bare field inside a table cell. */
  label: string;
  /** Currently selected option value, or `""` for no selection. */
  value: string;
  options: ComboOption[];
  onChange: (value: string) => void;
  disabled?: boolean;
  /** Input placeholder. Defaults to `Search {label}…`. */
  placeholder?: string;
  /**
   * Lets the field accept a value that is not in `options`.
   *
   * The list gains a standing "enter custom" row, and typing something unmatched offers to use the text
   * as typed. This is what makes a mid-year partnership usable before it reaches the master workbook.
   */
  allowCustom?: boolean;
  /** Label of the standing custom row. */
  customLabel?: string;
  /**
   * Called instead of `onChange` when a custom value is committed, so the caller can record that the
   * value was typed rather than chosen. Falls back to `onChange` when not supplied.
   */
  onCustom?: (value: string) => void;
  /** Badge shown on the field when the current value was entered by hand. */
  customTag?: string;
  /** True when the current value is a custom entry — drives the badge and the free-text input mode. */
  isCustom?: boolean;
};

/** Sentinel value for the standing "enter a custom value" row. */
export const CUSTOM_OPTION = "__custom__";

/**
 * Type-ahead select with grouped options, rendered through a portal so the menu escapes
 * `overflow: hidden` ancestors such as the PRF editor's scroll container.
 *
 * Matching runs over each option's `label` plus its optional `search` terms, so a site can be found by
 * code, region or funding source as well as by name. The menu flips above the field when there is not
 * enough room below.
 *
 * ```tsx
 * <SearchableCombobox
 *   label="SITE"
 *   value={siteKey}
 *   options={siteOptions}
 *   onChange={selectSite}
 *   placeholder="Search all sites by name or code…"
 * />
 * ```
 */
export function SearchableCombobox({
  label,
  value,
  options,
  onChange,
  disabled = false,
  placeholder,
  allowCustom = false,
  customLabel = "+ Enter Custom / Unlisted Site",
  onCustom,
  customTag = "custom",
  isCustom = false,
}: SearchableComboboxProps) {
  // An empty `value` means nothing is chosen, so it must not resolve to the "-- select --" sentinel row —
  // that would render the sentinel's label as the field's text and typing would append to it.
  const selected = value ? options.find(option => option.value === value) : undefined;
  // `query` is the type-ahead term and is only ever shown while the menu is open, starting empty each time
  // it opens. Showing the selected label as the search term filtered the list down to that one row.
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const [menuStyle, setMenuStyle] = useState<CSSProperties>({});

  /**
   * Pins the portalled menu to the field.
   *
   * Every edge is written explicitly, including the one that is not in use, which is set to `"auto"` rather
   * than left undefined. React omits an undefined style property entirely, and the stylesheet underneath
   * carries `.comboMenu{position:absolute;top:41px;left:0}` for the non-portalled case. So an undefined
   * `top` did not mean "no top" — it meant the stylesheet's `top:41px` survived, and the menu was stretched
   * between that and the inline `bottom`. Its height became `rect.top - 46` no matter what `max-height`
   * said: fine on a tall window, a sliver on a short one, and nothing at all once the field sat within
   * ~46px of the viewport top. That is why the list opened on one machine and appeared not to open on
   * another — it is a function of viewport height and browser zoom, not of the data.
   */
  const position = () => {
    const rect = inputRef.current?.getBoundingClientRect();
    if (!rect) return;
    const gap = 5, margin = 12;
    const below = window.innerHeight - rect.bottom - margin;
    const above = rect.top - margin;
    // Drop downward whenever the result is usable; only flip up when that genuinely buys more room.
    const useAbove = below < 200 && above > below;
    // Clamp to the room that exists. The previous floor of 180 was applied even when there was less than
    // 180px available, which pushed the last rows past the viewport edge where a fixed element cannot be
    // scrolled to. The menu scrolls internally, so a short menu is legible; an overflowing one is not.
    const maxHeight = Math.min(300, Math.max(useAbove ? above : below, 120), window.innerHeight - 2 * margin);
    const width = Math.max(rect.width, Math.min(310, window.innerWidth - 2 * margin));
    setMenuStyle({
      position: "fixed",
      // Keep the menu on screen when the field sits near the right edge and the 310px minimum would
      // otherwise push it out of view on a narrow window.
      left: Math.max(margin, Math.min(rect.left, window.innerWidth - width - margin)),
      right: "auto",
      top: useAbove ? "auto" : rect.bottom + gap,
      bottom: useAbove ? window.innerHeight - rect.top + gap : "auto",
      width,
      maxHeight,
      overflowY: "auto",
    });
  };

  useEffect(() => {
    if (!open) return;
    const reposition = () => position();
    window.addEventListener("resize", reposition);
    window.addEventListener("scroll", reposition, true);
    const active = menuRef.current?.querySelector<HTMLElement>("button.selected");
    active?.scrollIntoView({ block: "nearest" });
    return () => {
      window.removeEventListener("resize", reposition);
      window.removeEventListener("scroll", reposition, true);
    };
  }, [open]);

  const term = query.trim().toLowerCase();
  const matched = options.filter(
    option => !term || `${option.label} ${option.search || ""}`.toLowerCase().includes(term),
  );
  const typed = query.trim();
  const commitCustom = (text: string) => {
    const next = text.trim();
    if (!next) return;
    (onCustom || onChange)(next);
    setQuery("");
    setOpen(false);
  };
  // With custom entry on, the list gains a standing row, and typing something unmatched offers the text
  // as-is. The exact-match guard stops "use X" appearing when X is already a real option.
  const exactMatch = options.some(option => option.label.toLowerCase() === typed.toLowerCase());
  const customRows: ComboOption[] = allowCustom
    ? typed && !exactMatch
      ? [{ value: CUSTOM_OPTION, label: `+ Use "${typed}"`, group: "", tag: customTag }]
      : !typed
        ? [{ value: CUSTOM_OPTION, label: customLabel, group: "" }]
        : []
    : [];
  const filtered = [...customRows, ...matched];
  const groups = [...new Set(filtered.map(option => option.group || ""))];

  const choose = (option: ComboOption) => {
    if (option.value === CUSTOM_OPTION) {
      // The standing row with nothing typed just parks the field in free-text mode.
      if (typed) commitCustom(typed);
      else { setOpen(false); inputRef.current?.focus(); }
      return;
    }
    onChange(option.value);
    setQuery("");
    setOpen(false);
  };
  const openMenu = () => {
    position();
    setQuery("");
    setOpen(true);
  };
  // While closed the field displays the current selection, so a keystroke arriving then would otherwise be
  // appended to that label; strip it so the first character starts a fresh search instead.
  const onType = (next: string) => {
    const shown = selected?.label || "";
    setQuery(open ? next : next.startsWith(shown) ? next.slice(shown.length) : next);
    position();
    setOpen(true);
  };
  const keys = (event: ReactKeyboardEvent<HTMLInputElement>) => {
    if (event.key === "Escape") {
      setQuery("");
      setOpen(false);
      return;
    }
    if (event.key === "ArrowDown" && !open) {
      openMenu();
      return;
    }
    if (event.key === "Enter" && open) {
      const first = filtered.find(option => option.value);
      if (first) {
        event.preventDefault();
        choose(first);
      }
    }
  };

  const menu = (
    <div className="comboMenu portalMenu" ref={menuRef} style={menuStyle} role="listbox">
      {groups.map(group => (
        <div key={group || "options"}>
          {group && <div className="comboGroup">{group}</div>}
          {filtered
            .filter(option => (option.group || "") === group)
            .map(option => (
              <button
                type="button"
                role="option"
                aria-selected={option.value === value}
                className={
                  [option.value === value ? "selected" : "", option.value === CUSTOM_OPTION ? "customRow" : ""]
                    .filter(Boolean)
                    .join(" ")
                }
                key={`${group}-${option.value}`}
                title={option.title}
                onPointerDown={event => {
                  event.preventDefault();
                  choose(option);
                }}
              >
                {option.label}
                {option.tag && <small className="comboTag">{option.tag}</small>}
              </button>
            ))}
        </div>
      ))}
      {!filtered.length && (
        <p className="comboEmpty">
          {options.length
            ? "No matching options"
            : "No options loaded yet — reload the page if this does not clear."}
        </p>
      )}
    </div>
  );

  // A value that is not in `options` still has to display — that is the whole point of custom entry, and
  // it also keeps an older request readable after its funding source has been renamed or period-split.
  const shownValue = selected?.label ?? (value || "");

  return (
    <div className="comboField">
      <small>
        {label}
        {isCustom && <span className="customBadge">{customTag}</span>}
      </small>
      <div className={`combo ${open ? "open" : ""}`}>
        <input
          ref={inputRef}
          aria-label={label || placeholder || "Search"}
          role="combobox"
          aria-expanded={open}
          aria-autocomplete="list"
          value={open ? query : shownValue}
          disabled={disabled}
          placeholder={
            open && shownValue
              ? shownValue
              : placeholder || (allowCustom ? `Search or type ${label.toLowerCase()}…` : `Search ${label.toLowerCase()}…`)
          }
          onFocus={openMenu}
          onClick={openMenu}
          onKeyDown={keys}
          onChange={event => onType(event.target.value)}
          onBlur={() =>
            window.setTimeout(() => {
              // Typing a name and clicking away is how the brief describes entering an unlisted site, so
              // an unmatched entry is committed rather than discarded.
              if (allowCustom && query.trim() && !options.some(o => o.label.toLowerCase() === query.trim().toLowerCase())) {
                commitCustom(query);
                return;
              }
              setOpen(false);
              setQuery("");
            }, 180)
          }
        />
        <span aria-hidden="true">⌄</span>
        {open && createPortal(menu, document.body)}
      </div>
    </div>
  );
}
