"use client";
import { searchScore } from "@/lib/searching-algorithm";

import { useEffect, useState } from "react";
import { AdminRecordDialog } from "./admin-record-dialog";
import { AdminTablePages } from "./admin-table-pages";
import { message, request } from "./request";
import styles from "./fulfillment-panel.module.css";

type Review = {
  id: string; rating: number; title: string; body: string; status: string; moderationNote: string;
  customerName: string; customerEmail: string; productName: string; orderNumber: string; createdAt: string;
};
const endpoint = "/api/admin/reviews";

export function ReviewModeration() {
  const [rows, setRows] = useState<Review[]>();
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [filter, setFilter] = useState("");
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    request<{ reviews: Review[] }>(endpoint, { signal: controller.signal })
      .then(data => { if (!controller.signal.aborted) setRows(data.reviews); })
      .catch(issue => { if (!controller.signal.aborted) setError(message(issue)); });
    return () => controller.abort();
  }, []);

  async function moderate(id: string, status: "APPROVED" | "REJECTED") {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await request(endpoint, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id, status }) });
      setRows((await request<{ reviews: Review[] }>(endpoint)).reviews);
      setNotice(status === "APPROVED" ? "Review approved." : "Review rejected.");
    } catch (issue) { setError(message(issue)); }
    finally { setBusy(false); }
  }

  const active = rows?.find(row => row.id === selected);
  const visible = rows?.filter(row => (!filter || row.status === filter) &&
    searchScore(query, row.productName, [row.title, row.customerName, row.orderNumber].join(" ")) >= 0) ?? [];
  return <main className="shell content-page"><h1>Review moderation</h1>
    {!active && error && <p className="error" role="alert">{error}</p>}
    {!active && notice && <p role="status">{notice}</p>}
    <section className={styles.index} aria-label="Review queue">
      <div className={styles.indexHeader}><div><h2>Review queue</h2><p>{rows ? rows.filter(row => row.status === "PENDING").length + " awaiting moderation" : "Verified purchase reviews"}</p></div></div>
      <div className={`store-form ${styles.filters}`}>
        <label>Search reviews<input type="search" value={query} placeholder="Product, review, customer or order" onChange={event => setQuery(event.target.value)} /></label>
        <label>Status<select value={filter} onChange={event => setFilter(event.target.value)}>
          <option value="">All statuses</option><option value="PENDING">Pending</option><option value="APPROVED">Approved</option><option value="REJECTED">Rejected</option>
        </select></label>
      </div>
      {rows ? <AdminTablePages key={JSON.stringify([query,filter])} headings={["Review","Customer","Rating","Status"]} empty="No reviews match these filters."
        rows={visible.map(row => <tr key={row.id}><th scope="row">
          <button type="button" className={styles.orderLink} aria-haspopup="dialog" onClick={() => { setSelected(row.id); setNotice(""); setError(""); }}>{row.title || "Read review"}</button>
          <small>{row.productName}</small></th><td>{row.customerName}</td><td>{row.rating} / 5</td>
          <td><span className={styles.badge} data-state={row.status}>{row.status.toLowerCase()}</span></td></tr>)} />
        : <p className={styles.empty} role="status">{error ? "Reviews unavailable." : "Loading reviews…"}</p>}
    </section>
    {active && <AdminRecordDialog title={active.title || "Review"} subtitle={active.productName + " · " + active.rating + " / 5"} close={() => setSelected(null)}>
      <div className={styles.orderBody}>
        {error && <p className="error" role="alert">{error}</p>}{notice && <p role="status">{notice}</p>}
        <p>{active.body}</p>
        <p className="muted">{active.customerName} · {active.orderNumber} · {new Date(active.createdAt).toLocaleString()}</p>
        {active.moderationNote && <p>{active.moderationNote}</p>}
        <div className={styles.queueTools}>
          {active.status !== "APPROVED" && <button className="primary" disabled={busy} onClick={() => void moderate(active.id, "APPROVED")}>{busy?"Saving…":active.status === "REJECTED"?"Approve review":"Approve"}</button>}
          {active.status !== "REJECTED" && <button className="secondary" disabled={busy} onClick={() => void moderate(active.id, "REJECTED")}>{busy?"Saving…":active.status === "APPROVED"?"Reject review":"Reject"}</button>}
        </div>
      </div>
    </AdminRecordDialog>}
  </main>;
}
