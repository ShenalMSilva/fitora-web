"use client";

import { ChevronDown } from "lucide-react";
import { useEffect, useRef, useState, type CSSProperties } from "react";

export function AddressDropdown({ name, value, options, placeholder, disabled = false, labels, onChange }: {
  name: string; value: string; options: string[]; placeholder: string; disabled?: boolean; labels?: Record<string, string>; onChange: (value: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [openUp, setOpenUp] = useState(false);
  const [menuHeight, setMenuHeight] = useState(220);
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => {
    function outside(event: PointerEvent) { if (!root.current?.contains(event.target as Node)) setOpen(false); }
    function escape(event: KeyboardEvent) { if (event.key === "Escape") setOpen(false); }
    document.addEventListener("pointerdown", outside);
    document.addEventListener("keydown", escape);
    return () => { document.removeEventListener("pointerdown", outside); document.removeEventListener("keydown", escape); };
  }, []);
  useEffect(() => {
    if (!open || !root.current) return;
    const trigger = root.current.getBoundingClientRect();
    const popup = root.current.closest(".store-popup, dialog")?.getBoundingClientRect();
    const top = popup?.top ?? 8;
    const bottom = popup?.bottom ?? window.innerHeight - 8;
    const above = trigger.top - top - 12;
    const below = bottom - trigger.bottom - 12;
    const upward = below < 220 && above > below;
    setOpenUp(upward);
    setMenuHeight(Math.max(100, Math.min(220, upward ? above : below)));
  }, [open]);
  return <div className="address-dropdown" ref={root}>
    <input type="hidden" name={name} value={value} />
    <button type="button" className="address-dropdown-trigger" aria-haspopup="listbox" aria-expanded={open} disabled={disabled}
      onClick={() => setOpen(current => !current)} onKeyDown={event => {
        if (disabled || !["ArrowDown", "ArrowUp"].includes(event.key)) return;
        event.preventDefault(); setOpen(true);
      }}>
      <span className={value ? "" : "is-placeholder"}>{(labels?.[value] ?? value) || placeholder}</span><ChevronDown size={16} aria-hidden="true" />
    </button>
    {open && <div className={`address-dropdown-menu${openUp ? " opens-up" : ""}`} style={{ "--address-menu-height": `${menuHeight}px` } as CSSProperties} role="listbox" aria-label={name}>
      {placeholder && <button type="button" role="option" aria-selected={!value} onClick={() => { onChange(""); setOpen(false); }}>{placeholder}</button>}
      {options.map(option => <button type="button" role="option" key={option} aria-selected={value === option} onClick={() => { onChange(option); setOpen(false); }}>{labels?.[option] ?? option}</button>)}
    </div>}
  </div>;
}
