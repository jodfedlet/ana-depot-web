import { Check, ChevronDown } from "lucide-react";
import { useId, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { cn } from "@/lib/cn";
import { searchKey } from "@/lib/geo/haiti";
import { Shell, control, describedBy } from "./field";

export interface ComboboxOption {
  value: string;
  label: string;
  /** Shown before the label, hidden from assistive technology (the label says it all). */
  prefix?: ReactNode;
}

interface ComboboxProps {
  label: string;
  options: ComboboxOption[];
  /** The chosen option's value, "" for none. */
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  hint?: string;
  error?: string;
  optional?: boolean;
  requiredMark?: boolean;
  disabled?: boolean;
  /** Shown instead of the list when the search matches nothing. */
  noResults: string;
  className?: string;
  name?: string;
  autoComplete?: string;
}

/**
 * A searchable single choice (WAI-ARIA 1.2 combobox with a listbox popup). Typing filters, ignoring accents and case ("gonaives" finds "Gonaïves"); ↓/↑ move,
 * Home/End jump, Enter chooses, Escape closes and restores the choice, Tab leaves. Only listed values can be chosen: free text never becomes a value. With
 * `optional`, clearing the text and leaving removes the choice.
 */
export function Combobox({ label, options, value, onChange, placeholder, hint, error, optional, requiredMark, disabled, noResults, className, name, autoComplete = "off" }: ComboboxProps) {
  const id = useId();
  const listId = `${id}-list`;
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLUListElement>(null);
  const selected = options.find((o) => o.value === value);

  const matches = useMemo(() => {
    const q = searchKey(query);
    if (!q) return options;
    const starts: ComboboxOption[] = [];
    const contains: ComboboxOption[] = [];
    for (const o of options) {
      const k = searchKey(o.label);
      if (k.startsWith(q)) starts.push(o);
      else if (k.includes(q)) contains.push(o);
    }
    return [...starts, ...contains];
  }, [options, query]);

  const show = (start = "") => {
    if (disabled) return;
    setQuery(start);
    const index = start ? 0 : Math.max(0, options.findIndex((o) => o.value === value));
    setActive(index);
    setOpen(true);
    window.requestAnimationFrame(() => listRef.current?.querySelector<HTMLElement>(`[data-index="${index}"]`)?.scrollIntoView?.({ block: "nearest" }));
  };
  const close = () => { setOpen(false); setQuery(""); };
  const choose = (option: ComboboxOption) => {
    onChange(option.value);
    close();
    inputRef.current?.focus();
  };
  const move = (to: number) => {
    if (matches.length === 0) return;
    const next = (to + matches.length) % matches.length;
    setActive(next);
    listRef.current?.querySelector<HTMLElement>(`[data-index="${next}"]`)?.scrollIntoView?.({ block: "nearest" });
  };

  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "ArrowDown") { e.preventDefault(); if (open) move(active + 1); else show(); }
    else if (e.key === "ArrowUp") { e.preventDefault(); if (open) move(active - 1); else show(); }
    else if (e.key === "Home" && open) { e.preventDefault(); move(0); }
    else if (e.key === "End" && open) { e.preventDefault(); move(matches.length - 1); }
    else if (e.key === "Enter") { if (open && matches[active]) { e.preventDefault(); choose(matches[active]); } }
    else if (e.key === "Escape") { if (open) { e.preventDefault(); close(); } }
    else if (e.key === "Tab") close();
  };

  const onBlur = () => {
    // a click inside the list keeps the focus on the input (mousedown is prevented), so a blur means the person left the field
    if (optional && open && query.trim() === "" && value) onChange("");
    close();
  };

  const activeId = open && matches[active] ? `${id}-opt-${active}` : undefined;
  return (
    <Shell {...{ id, label, hint, error, optional, requiredMark, className }}>
      <div className="relative">
        <input
          ref={inputRef}
          id={id}
          name={name}
          type="text"
          role="combobox"
          autoComplete={autoComplete}
          aria-autocomplete="list"
          aria-expanded={open}
          aria-controls={listId}
          aria-activedescendant={activeId}
          aria-required={requiredMark || undefined}
          aria-invalid={error ? true : undefined}
          aria-describedby={describedBy(id, hint, error, optional)}
          disabled={disabled}
          placeholder={open && selected ? selected.label : placeholder}
          value={open ? query : (selected?.label ?? "")}
          onChange={(e) => { if (!open) show(e.target.value); else { setQuery(e.target.value); setActive(0); } }}
          onClick={() => { if (!open) show(); }}
          onKeyDown={onKeyDown}
          onBlur={onBlur}
          className={cn(control, "pr-10", selected?.prefix && !open ? "pl-10" : "", error ? "border-danger-fg" : "border-line-strong")}
        />
        {selected?.prefix && !open && <span aria-hidden className="pointer-events-none absolute inset-y-0 left-3 flex items-center">{selected.prefix}</span>}
        <button
          type="button"
          tabIndex={-1}
          aria-hidden
          disabled={disabled}
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => { if (open) close(); else { show(); inputRef.current?.focus(); } }}
          className="absolute inset-y-0 right-0 flex w-10 items-center justify-center text-ink-muted disabled:opacity-50"
        >
          <ChevronDown className={cn("size-4 transition-transform", open && "rotate-180")} />
        </button>
        <ul
          ref={listRef}
          id={listId}
          role="listbox"
          aria-label={label}
          hidden={!open}
          onMouseDown={(e) => e.preventDefault()}
          className="absolute z-30 mt-1 max-h-72 w-full overflow-auto rounded-control border border-line-strong bg-surface py-1 shadow-lg"
        >
          {matches.map((o, i) => (
            <li
              key={o.value}
              id={`${id}-opt-${i}`}
              data-index={i}
              role="option"
              aria-selected={o.value === value}
              onClick={() => choose(o)}
              onMouseMove={() => { if (active !== i) setActive(i); }}
              className={cn("text-body flex min-h-11 cursor-pointer items-center gap-2 px-3 py-2", i === active && "bg-brand-50", o.value === value && "font-semibold")}
            >
              {o.prefix && <span aria-hidden className="shrink-0">{o.prefix}</span>}
              <span className="min-w-0 flex-1">{o.label}</span>
              {o.value === value && <Check aria-hidden className="size-4 shrink-0 text-brand-700" />}
            </li>
          ))}
          {open && matches.length === 0 && <li role="presentation" className="text-label px-3 py-2 font-normal text-ink-soft">{noResults}</li>}
        </ul>
      </div>
    </Shell>
  );
}
