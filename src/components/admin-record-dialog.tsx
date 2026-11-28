"use client";

import { useEffect, useId, useRef, type ReactNode } from "react";
import styles from "./fulfillment-panel.module.css";

export function AdminRecordDialog({ title, subtitle, close, children }: {
  title: string; subtitle?: string; close: () => void; children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  useEffect(() => { ref.current?.showModal(); }, []);
  return <dialog ref={ref} className={styles.dialog}
    onClick={event => { if (event.target === event.currentTarget) ref.current?.close(); }}
    onClose={close} aria-labelledby={titleId}>
    <div className={styles.dialogHeader}>
      <div><h2 id={titleId}>{title}</h2>{subtitle && <p>{subtitle}</p>}</div>
      <button type="button" className="secondary" onClick={() => ref.current?.close()}>Close</button>
    </div>
    {children}
  </dialog>;
}
