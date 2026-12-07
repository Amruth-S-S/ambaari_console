"use client";

import { useEffect } from "react";

// On phones the list tables are shown as one card per row (see the
// "Phone layout" rules in app/dashboard/dashboard.module.css). Each card line
// needs its column name, so this copies every header's text onto the cells
// below it as data-label — accounting for rowSpan/colSpan — and keeps doing so
// as rows are loaded, filtered or paged. Purely presentational; the desktop
// table ignores the attribute.
const TABLE_SELECTOR = 'table[class*="_table__"]';

function labelTable(table: HTMLTableElement) {
  const headRow = table.tHead?.rows[table.tHead.rows.length - 1];
  if (!headRow) return;
  const labels: string[] = [];
  for (const th of Array.from(headRow.cells)) {
    const text = (th.textContent || "").replace(/\s+/g, " ").trim();
    for (let i = 0; i < th.colSpan; i++) labels.push(text);
  }

  for (const body of Array.from(table.tBodies)) {
    // column index → rows it is still covered for by a rowSpan cell above.
    const spans = new Map<number, number>();
    for (const row of Array.from(body.rows)) {
      const added: [number, number][] = [];
      let col = 0;
      for (const cell of Array.from(row.cells)) {
        while ((spans.get(col) ?? 0) > 0) col++;
        // A full-width cell (empty state, expanded detail row) gets no label.
        const label = cell.colSpan >= labels.length ? "" : labels[col] ?? "";
        if (cell.getAttribute("data-label") !== label) cell.setAttribute("data-label", label);
        if (cell.rowSpan > 1) for (let i = 0; i < cell.colSpan; i++) added.push([col + i, cell.rowSpan]);
        col += cell.colSpan;
      }
      spans.forEach((n, c) => (n > 1 ? spans.set(c, n - 1) : spans.delete(c)));
      for (const [c, n] of added) spans.set(c, n - 1);
    }
  }
}

export default function MobileTableLabels() {
  useEffect(() => {
    let frame = 0;
    const run = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => document.querySelectorAll<HTMLTableElement>(TABLE_SELECTOR).forEach(labelTable));
    };
    run();
    const obs = new MutationObserver(run);
    obs.observe(document.body, { childList: true, subtree: true, characterData: true });
    return () => {
      obs.disconnect();
      cancelAnimationFrame(frame);
    };
  }, []);
  return null;
}
