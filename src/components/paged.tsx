import { useState, type ReactNode } from "react";
import { Pager } from "@/components/item-bulk-tools";

/**
 * Renders one page of a long list (default 20 rows) plus the shared
 * 10/20/50/100 pager, so screens never put thousands of rows on the page.
 * The pager appears only when the list is longer than one page.
 */
export function Paged<T>({ items, size: initial = 20, children }: { items: T[]; size?: number; children: (shown: T[]) => ReactNode }) {
  const [page, setPage] = useState(1);
  const [size, setSize] = useState(initial);
  const pages = Math.max(1, Math.ceil(items.length / size));
  const p = Math.min(page, pages);
  const shown = items.length > size ? items.slice((p - 1) * size, p * size) : items;
  return (
    <>
      {children(shown)}
      {items.length > Math.min(size, 10) && <div className="mt-3"><Pager total={items.length} page={p} size={size} onPage={setPage} onSize={setSize} /></div>}
    </>
  );
}
