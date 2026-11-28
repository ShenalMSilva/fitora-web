"use client";

import { useState, type ReactNode } from "react";
import styles from "./fulfillment-panel.module.css";

export function AdminTablePages({ headings, rows, empty = "No records to display." }: {
  headings: string[]; rows: ReactNode[]; empty?: string;
}) {
  const [page, setPage] = useState(1);
  const size = 12;
  const pages = Math.max(1, Math.ceil(rows.length / size));
  const current = Math.min(page, pages);
  const offset = (current - 1) * size;
  if (!rows.length) return <p className={styles.empty}>{empty}</p>;
  return <>
    <div className={styles.tableWrap}><table className={styles.table}>
      <thead><tr>{headings.map(heading => <th scope="col" key={heading}>{heading}</th>)}</tr></thead>
      <tbody>{rows.slice(offset, offset + size)}</tbody>
    </table></div>
    {pages > 1 && <div className={styles.pagination}>
      <span role="status">{offset + 1}–{Math.min(offset + size, rows.length)} of {rows.length}</span>
      <button type="button" className="secondary" disabled={current === 1} onClick={() => setPage(current - 1)}>Previous</button>
      <button type="button" className="secondary" disabled={current === pages} onClick={() => setPage(current + 1)}>Next</button>
    </div>}
  </>;
}
