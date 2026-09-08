"use client";

import { useState, type FormEvent } from "react";

export type MasterOptionView = {
  id: string;
  label: string;
  code?: string;
  active: boolean;
  /** Workbook-derived options have no record of their own; they are switched off by key. */
  key?: string;
  source: "workbook" | "added";
};

export type CustomFieldCategory = {
  id: string;
  title: string;
  /** What one entry is, in the singular — used on the add button and the empty state. */
  noun: string;
  /** Shown under the heading: what this list controls. */
  blurb: string;
  /** True when entries carry a code alongside a name, as a site does. */
  hasCode?: boolean;
  options: MasterOptionView[];
};

export type CustomFieldsProps = {
  categories: CustomFieldCategory[];
  onAdd: (categoryId: string, entry: { label: string; code: string }) => void;
  onSetActive: (categoryId: string, option: MasterOptionView, active: boolean) => void;
  busy?: boolean;
  notice?: string;
  error?: string;
};

/**
 * Master data management, for Finance Administrators.
 *
 * The lists here are what every requester's dropdowns offer. Removing an option deactivates it: it leaves
 * tomorrow's dropdowns and stays on the PRFs that already used it, because a purchase order approved in
 * March has to keep rendering the funding source it was charged to long after that source closes.
 *
 * Nothing here deletes. That is a deliberate limit on what an administrator can do, not an omission.
 */
export function CustomFields({ categories, onAdd, onSetActive, busy = false, notice = "", error = "" }: CustomFieldsProps) {
  const [open, setOpen] = useState(categories[0]?.id || "");
  const [label, setLabel] = useState("");
  const [code, setCode] = useState("");
  const [showInactive, setShowInactive] = useState(false);

  const active = categories.find(category => category.id === open) || categories[0];
  if (!active) return null;

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (busy || !label.trim()) return;
    onAdd(active.id, { label: label.trim(), code: code.trim() });
    setLabel("");
    setCode("");
  };

  const visible = active.options.filter(option => showInactive || option.active);

  return (
    <section className="customFields">
      <header>
        <h2>Custom Fields</h2>
        <p>
          The options every requester can choose from. Adding one makes it available immediately; removing
          one hides it from new requests and leaves it intact on the requests that already used it.
        </p>
      </header>

      <nav className="fieldTabs" aria-label="Custom field categories">
        {categories.map(category => (
          <button
            key={category.id}
            type="button"
            className={category.id === active.id ? "isCurrent" : ""}
            onClick={() => setOpen(category.id)}
          >
            {category.title}
            <small>{category.options.filter(option => option.active).length}</small>
          </button>
        ))}
      </nav>

      <div className="fieldPanel">
        <p className="fieldBlurb">{active.blurb}</p>

        {notice && <p className="profileNotice" role="status">{notice}</p>}
        {error && <p className="profileError" role="alert">{error}</p>}

        <form className="addField" onSubmit={submit}>
          <label>
            <span>Add {active.noun}</span>
            <input
              value={label}
              onChange={event => setLabel(event.target.value)}
              placeholder={`New ${active.noun.toLowerCase()} name`}
              disabled={busy}
            />
          </label>
          {active.hasCode && (
            <label className="codeField">
              <span>Code</span>
              <input value={code} onChange={event => setCode(event.target.value)} placeholder="e.g. 7704" disabled={busy} />
            </label>
          )}
          <button type="submit" disabled={busy || !label.trim()}>
            Add {active.noun}
          </button>
        </form>

        <div className="fieldListHead">
          <strong>
            {visible.length} {visible.length === 1 ? active.noun.toLowerCase() : `${active.noun.toLowerCase()}s`}
          </strong>
          <label className="inactiveToggle">
            <input type="checkbox" checked={showInactive} onChange={event => setShowInactive(event.target.checked)} />
            Show removed
          </label>
        </div>

        {visible.length === 0 ? (
          <p className="muted">Nothing here yet. Add the first {active.noun.toLowerCase()} above.</p>
        ) : (
          <ul className="fieldList">
            {visible.map(option => (
              <li key={option.key || option.id} className={option.active ? "" : "isInactive"}>
                <span className="fieldName">
                  {option.label}
                  {option.code && <em>{option.code}</em>}
                </span>
                <span className="fieldSource">{option.source === "workbook" ? "From the FY27 workbook" : "Added here"}</span>
                {option.active ? (
                  <button type="button" className="fieldRemove" disabled={busy} onClick={() => onSetActive(active.id, option, false)}>
                    Remove
                  </button>
                ) : (
                  <button type="button" className="fieldRestore" disabled={busy} onClick={() => onSetActive(active.id, option, true)}>
                    Restore
                  </button>
                )}
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}
