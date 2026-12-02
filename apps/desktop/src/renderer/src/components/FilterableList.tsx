import { useId, useState, type ReactNode } from "react";

const PREVIEW_COUNT = 8;

/** Keep large inventories searchable without pushing every later panel offscreen. */
export function FilterableList<T>({ items, label, searchText, children }: {
  items: T[];
  label: string;
  searchText: (item: T) => string;
  children: (visible: T[]) => ReactNode;
}) {
  const [query, setQuery] = useState("");
  const [expanded, setExpanded] = useState(false);
  const resultsId = useId();
  if (items.length <= PREVIEW_COUNT && !query) return <>{children(items)}</>;

  const terms = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const matches = terms.length ? items.filter(item => {
    const text = searchText(item).toLowerCase();
    return terms.every(term => text.includes(term));
  }) : items;
  const visible = expanded ? matches : matches.slice(0, PREVIEW_COUNT);

  return <>
    <div className="border-om-border/60 flex items-center gap-2 border-b px-3 py-1.5">
      <input type="search" aria-label={`Filter ${label}`} aria-controls={resultsId}
        placeholder={`Filter ${label}…`} value={query}
        onChange={event => { setQuery(event.target.value); setExpanded(false); }}
        onKeyDown={event => { if (event.key === "Escape") { setQuery(""); setExpanded(false); } }}
        className="border-om-border bg-om-bg placeholder:text-om-muted focus:border-om-amber h-7 min-w-0 flex-1 rounded-[4px] border px-2 text-xs outline-none" />
      {query && <button type="button" className="text-om-muted hover:text-om-text text-[11px]"
        aria-label={`Clear ${label} filter`} onClick={() => { setQuery(""); setExpanded(false); }}>Clear</button>}
      <span className="text-om-muted shrink-0 text-[11px]" role="status" aria-live="polite">
        {visible.length} of {items.length}{terms.length ? ` · ${matches.length} matched` : ""}
      </span>
    </div>
    <div id={resultsId} className="flex flex-col">
      {visible.length ? children(visible) : <p className="text-om-muted px-3 py-2 text-xs">No {label} match “{query}”.</p>}
    </div>
    {matches.length > PREVIEW_COUNT && <button type="button" aria-expanded={expanded} aria-controls={resultsId}
      className="border-om-border/60 text-om-muted hover:bg-om-raised hover:text-om-text border-t px-3 py-2 text-left text-[11px]"
      onClick={() => setExpanded(!expanded)}>
      {expanded ? `Show fewer ${label}` : `Show all ${matches.length}${terms.length ? " matching" : ""} ${label}`}
    </button>}
  </>;
}
