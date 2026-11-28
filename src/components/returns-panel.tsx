"use client";
import { searchScore } from "@/lib/searching-algorithm";

import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import { message, request } from "./request";
import { AdminRecordDialog } from "./admin-record-dialog";
import { SuccessToast } from "./success-toast";
import styles from "./fulfillment-panel.module.css";

type History = { action:string; note:string; createdAt:string };
type ReturnRow = {
  id:string; quantity:number; reason:string; note:string; resolution:string; status:string; resellable:number|null;
  refundEscalated:number; hasEvidence:number; productName:string; sku:string; size:string; color:string; unitPrice:number;
  orderNumber:string; exchangeSku:string|null; exchangeSize:string|null; exchangeColor:string|null; refundAmount:number|null;
  refundReference?:string|null; history:History[];
};
type CustomerView = { eligible:boolean; returns:ReturnRow[]; items: {
  id:string; productName:string; sku:string; size:string; color:string; returnable:number;
  variants:{ id:string; sku:string; size:string; color:string; available:number }[];
}[] };
type StaffView = { access:{ review:boolean; receive:boolean; admin:boolean }; returns:ReturnRow[] };
const endpoint = "/api/staff/returns";
const label = (value:string) => value.toLowerCase().replaceAll("_"," ");
const money = (value:number) => new Intl.NumberFormat("en-LK",{style:"currency",currency:"LKR"}).format(value);

function ReturnEvidencePreview({ returnId }: {returnId:string}) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  return <>
    <button type="button" className={styles.returnEvidence} onClick={() => ref.current?.showModal()}>View customer evidence</button>
    <dialog ref={ref} className={styles.evidenceDialog} aria-labelledby={titleId}
      onClick={event => { if (event.target === event.currentTarget) ref.current?.close(); }}>
      <header><div><h2 id={titleId}>Customer evidence</h2><p>Photo attached to this return request</p></div>
        <button type="button" className="secondary" onClick={() => ref.current?.close()}>Close</button></header>
      <div><img src={`/api/returns/${encodeURIComponent(returnId)}/evidence`} alt="Customer-provided return evidence" /></div>
    </dialog>
  </>;
}

function ReturnSummary({ row, evidence }: {row:ReturnRow;evidence:boolean}) {
  return <section className={styles.returnSummary} aria-label="Return request summary">
    <div className={styles.returnProduct}>
      <div><span className={styles.returnEyebrow}>Requested item</span><strong>{row.productName}</strong>
        <small>{row.sku} · Size {row.size} · {row.color} · Qty {row.quantity}</small></div>
      <span className={`${styles.badge} ${styles.capitalize}`} data-state={row.status}>{label(row.status)}</span>
    </div>
    <div className={styles.returnFacts}>
      <div><span>Resolution</span><strong>{label(row.resolution)}</strong></div>
      <div><span>Reason</span><strong>{label(row.reason)}</strong></div>
      {row.resellable !== null && <div><span>Inspection</span><strong>{row.resellable} resellable · {row.quantity-row.resellable} damaged</strong></div>}
      {row.refundAmount !== null && <div><span>Refund recorded</span><strong>{money(row.refundAmount)}</strong></div>}
    </div>
    {row.note && <p className={styles.returnNote}><strong>Customer note</strong>{row.note}</p>}
    {row.exchangeSku && <p className={styles.returnNote}><strong>Replacement</strong>{row.exchangeSku} · {row.exchangeSize} / {row.exchangeColor}</p>}
    {!!row.refundEscalated && row.status === "INSPECTED" && <p className={styles.returnNotice}>Refund escalated for approval.</p>}
    {row.refundReference && <p className={styles.returnNote}><strong>External refund reference</strong>{row.refundReference}</p>}
    {evidence && !!row.hasEvidence && <ReturnEvidencePreview returnId={row.id} />}
    <details className={styles.returnHistory}><summary><span>Return history</span><small>{row.history.length} {row.history.length === 1 ? "update" : "updates"}</small></summary>
      <ol>{row.history.map((item,index) => <li key={index}><time>{item.createdAt}</time><strong>{label(item.action)}</strong>{item.note && <p>{item.note}</p>}</li>)}</ol>
    </details>
  </section>;
}

export function OrderReturns({ orderId }: {orderId:string}) {
  const url = `/api/account/orders/${encodeURIComponent(orderId)}/returns`;
  const [data,setData] = useState<CustomerView>();
  const [itemId,setItemId] = useState("");
  const [quantity,setQuantity] = useState(1);
  const [resolution,setResolution] = useState("REFUND");
  const [error,setError] = useState("");
  const [success,setSuccess] = useState("");
  const [evidenceName,setEvidenceName] = useState("");
  const [busy,setBusy] = useState(false);
  const [loading,setLoading] = useState(false);
  const [dialogOpen,setDialogOpen] = useState(false);
  const loadingRef = useRef(false);
  const item = data?.items.find(line => line.id === itemId);
  function loadOptions() {
    if (data || loadingRef.current) return;
    loadingRef.current = true; setLoading(true); setError("");
    request<CustomerView>(url).then(setData).catch(issue => setError(message(issue))).finally(() => {
      loadingRef.current = false; setLoading(false);
    });
  }
  function openReturns() { setError(""); setDialogOpen(true); loadOptions(); }
  async function submit(event:FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    setBusy(true); setError("");
    try {
      setData(await request<CustomerView>(url,{method:"POST",body:new FormData(form)}));
      form.reset(); setItemId(""); setQuantity(1); setResolution("REFUND"); setEvidenceName(""); setDialogOpen(false); setSuccess("Return request submitted. You can follow its progress below.");
    } catch (issue) { setError(message(issue)); }
    finally { setBusy(false); }
  }
  return <><SuccessToast message={success} onDismiss={() => setSuccess("")} />
    <button type="button" className="customer-return-trigger" aria-haspopup="dialog" onClick={openReturns}>
      <span><strong>Returns and exchanges</strong><small>Request a refund or exchange for this order</small></span><span aria-hidden="true">›</span>
    </button>
    {dialogOpen && <AdminRecordDialog title="Returns and exchanges" subtitle="Request a refund or exchange for an item in this order." close={() => { setDialogOpen(false); setError(""); }}>
    <div className="customer-return-dialog-body">
    {error && !data && <div className="customer-return-load-error"><p role="alert" className="error">{error}</p><button type="button" className="secondary" onClick={loadOptions}>Try again</button></div>}
    {!data && !error && <p role="status" className="customer-return-loading">{loading ? "Loading return options…" : "Preparing return options…"}</p>}
    {data && <>
      {!!data.returns.length && <section className="customer-return-history"><h3>Your return requests</h3><div>{data.returns.map(row => <article key={row.id} className="panel"><ReturnSummary row={row} evidence /></article>)}</div></section>}
      {!data.eligible ? <p className="customer-return-notice">Returns are available for delivered, paid orders.</p>
        : !data.items.some(line => line.returnable > 0) ? <p className="customer-return-notice">No items remain available for return.</p>
        : <form className="store-form customer-return-form" onSubmit={submit}>
          <div className="customer-return-intro"><span>RETURN REQUEST</span><p>Choose what you’re returning, tell us why, and select how you’d like us to resolve it.</p></div>
          {error && <p role="alert" className="error customer-return-error">{error}</p>}
          <section className="customer-return-section">
            <div className="customer-return-section-heading"><span>01</span><div><h3>Choose the item</h3><p>Select the product and how many units you want to return.</p></div></div>
            <div className="customer-return-fields">
          <label>Product<select name="itemId" value={itemId} onChange={event => { setItemId(event.target.value); setQuantity(1); setError(""); }} required>
            <option value="">Choose an item</option>
            {data.items.filter(line => line.returnable > 0).map(line => <option key={line.id} value={line.id}>
              {line.productName} · {line.sku} · {line.size} / {line.color}
            </option>)}
          </select></label>
          <label>Quantity<input name="quantity" type="number" min={1} max={item?.returnable ?? 1} value={quantity} onChange={event => setQuantity(Number(event.target.value))} disabled={!item} required /><small>{item ? `${item.returnable} unit${item.returnable === 1 ? "" : "s"} available to return` : "Choose a product first"}</small></label>
            </div>
            {item && <p className="customer-return-selected"><strong>Selected:</strong> {item.productName} · {item.size} / {item.color} <span>{item.returnable} returnable</span></p>}
          </section>
          <section className="customer-return-section">
            <div className="customer-return-section-heading"><span>02</span><div><h3>Tell us what you need</h3><p>Choose a reason and your preferred resolution.</p></div></div>
            <div className="customer-return-fields">
          <label>Reason<select name="reason" required>
            <option value="SIZE_FIT">Size or fit</option><option value="DAMAGED">Damaged</option><option value="WRONG_ITEM">Wrong item</option><option value="OTHER">Other</option>
          </select></label>
          <label>Resolution<select name="resolution" value={resolution} onChange={event => setResolution(event.target.value)}>
            <option value="REFUND">Refund</option><option value="EXCHANGE">Size or colour exchange</option>
          </select><small>{resolution === "REFUND" ? "We’ll review the return and confirm any refund after inspection." : "Choose an available size or colour for the replacement."}</small></label>
          {resolution === "EXCHANGE" && <label className="customer-return-wide">Replacement size and colour<select name="exchangeVariantId" key={itemId} required defaultValue="" disabled={!item}>
            <option value="">Choose a replacement</option>
            {item?.variants.filter(variant => variant.available > 0).map(variant => <option key={variant.id} value={variant.id}>{variant.size} / {variant.color} · {variant.available} available</option>)}
          </select>{item && !item.variants.some(variant => variant.available > 0) && <small>No replacement sizes are currently available. Choose a refund instead.</small>}</label>}
            </div>
          </section>
          <section className="customer-return-section customer-return-extra">
            <div className="customer-return-section-heading"><span>03</span><div><h3>Add details or a photo</h3><p>Optional, but it can help us review your request faster.</p></div></div>
            <label>Additional details <small>Optional</small><textarea name="note" maxLength={500} placeholder="Share any details that may help us with your request." /></label>
            <label className="customer-return-file">Photo evidence <small>Optional · JPG, PNG or WebP · up to 2 MB</small><input type="file" name="evidence" accept="image/jpeg,image/png,image/webp" onChange={event => {
              const file = event.currentTarget.files?.[0];
              if (file && file.size > 2097152) { event.currentTarget.value = ""; setEvidenceName(""); setError("Choose an image smaller than 2 MB."); return; }
              setError(""); setEvidenceName(file?.name ?? "");
            }} />{evidenceName && <span className="customer-return-file-name">Selected: {evidenceName}</span>}</label>
          </section>
          <div className="customer-return-submit"><p>We’ll review your request and show updates in this order.</p><button className="primary" disabled={busy || !item || (resolution === "EXCHANGE" && !item.variants.some(variant => variant.available > 0))}>{busy ? "Submitting…" : "Submit return request"}</button></div>
        </form>}
    </>}
    </div></AdminRecordDialog>}
  </>;
}

export function StaffReturnsPanel({ embedded = false }: { embedded?: boolean }) {
  const [data,setData] = useState<StaffView>();
  const [error,setError] = useState("");
  const [busy,setBusy] = useState(false);
  const [query,setQuery] = useState("");
  const [status, setStatus] = useState("");
  const [selected, setSelected] = useState<string | null>(null);
  const [notice, setNotice] = useState("");
  useEffect(() => {
    const controller = new AbortController();
    request<StaffView>(endpoint,{signal:controller.signal}).then(value => { if (!controller.signal.aborted) setData(value); })
      .catch(issue => { if (!controller.signal.aborted) setError(message(issue)); });
    return () => controller.abort();
  },[]);
  async function act(event:FormEvent<HTMLFormElement>, id:string, action:string) {
    event.preventDefault();
    if (busy) return;
    const form = event.currentTarget;
    const fields = new FormData(form);
    if (action === "review") action = String(fields.get("decision"));
    setBusy(true); setError(""); setNotice("");
    try {
      setData(await request<StaffView>(endpoint,{
        method:"PATCH",headers:{"Content-Type":"application/json"},
        body:JSON.stringify({id,action,note:fields.get("note") ?? "",resellable:Number(fields.get("resellable")),
          reference:fields.get("reference"),confirmed:fields.has("confirmed")}),
      }));
      form.reset();
      setNotice("Return updated.");
    } catch (issue) { setError(message(issue)); }
    finally { setBusy(false); }
  }
  const visible = data?.returns.filter(row => (!status || row.status === status) &&
    searchScore(query, row.productName, [row.orderNumber, row.sku].join(" ")) >= 0) ?? [];
  const active = data?.returns.find(row => row.id === selected);
  const Wrapper = embedded ? "div" : "main";
  return <Wrapper className={embedded ? undefined : "shell content-page"}>{!embedded && <h1>Returns and exchanges</h1>}
    <div className={styles.workspace}>
      {!active && error && <p role="alert" className="error">{error}</p>}
      {!active && notice && <p role="status">{notice}</p>}
      <section className={styles.index} aria-label="Return requests">
        <div className={styles.indexHeader}><div><h2>Return requests</h2><p>Select an order to review its request and available actions.</p></div></div>
        <div className={`store-form ${styles.filters}`}>
          <label>Search returns<input type="search" placeholder="Order number, product or SKU" value={query} onChange={event => setQuery(event.target.value)} /></label>
          <label>Status<select value={status} onChange={event => setStatus(event.target.value)}><option value="">All statuses</option>
            {[...new Set(data?.returns.map(row => row.status) ?? [])].sort().map(value => <option key={value} value={value}>{label(value)}</option>)}
          </select></label>
          {(query || status) && <button className="secondary" onClick={() => { setQuery(""); setStatus(""); }}>Clear filters</button>}
        </div>
        <p className={styles.result} role="status">{data ? `${visible.length} ${visible.length === 1 ? "request" : "requests"}` : error ? "Returns unavailable" : "Loading returns…"}</p>
        {data && visible.length === 0 && <p className={styles.empty}>{data.returns.length ? "No returns match your filters." : "No return requests yet."}</p>}
        {visible.length > 0 && <div className={styles.tableWrap}><table className={styles.table}>
          <thead><tr><th scope="col">Order</th><th scope="col">Item</th><th scope="col">Resolution</th><th scope="col">Status</th><th scope="col">Quantity</th></tr></thead>
          <tbody>{visible.map(row => <tr key={row.id}>
            <th scope="row"><button type="button" className={styles.orderLink} aria-haspopup="dialog" onClick={() => { setSelected(row.id); setError(""); setNotice(""); }}>{row.orderNumber}</button></th>
            <td>{row.productName}<small>{row.size} / {row.color} · {row.sku}</small></td>
            <td className={styles.capitalize}>{label(row.resolution)}</td>
            <td><span className={`${styles.badge} ${styles.capitalize}`} data-state={row.status}>{label(row.status)}</span></td>
            <td>{row.quantity}</td>
          </tr>)}</tbody>
        </table></div>}
      </section>
    </div>
    {data && active && [active].map(row => {
      const access = data.access;
      let action = "";
      let button = "";
      if (access.review && row.status === "REQUESTED") { action = "review"; button = "Save decision"; }
      if (access.receive && row.status === "APPROVED") { action = "receive"; button = "Confirm receipt"; }
      if (access.receive && row.status === "RECEIVED") { action = "inspect"; button = "Save inspection"; }
      if (row.status === "INSPECTED" && row.resolution === "REFUND") {
        if (access.review && !row.refundEscalated) { action = "escalate"; button = "Escalate refund"; }
        if (access.admin && row.refundEscalated) { action = "approveRefund"; button = "Approve refund"; }
      }
      if (access.admin && row.status === "REFUND_APPROVED") { action = "recordRefund"; button = "Record completed manual refund"; }
      if (access.admin && row.status === "INSPECTED" && row.resolution === "EXCHANGE") { action = "authorizeExchange"; button = "Authorize and reserve replacement"; }
      if (access.receive && row.status === "EXCHANGE_ALLOCATED") { action = "issueExchange"; button = "Confirm replacement issued"; }
      const noteRequired = ["review","inspect","escalate","approveRefund","authorizeExchange"].includes(action);
      return <AdminRecordDialog key={row.id} title={row.orderNumber} subtitle="Return details" close={() => { setSelected(null); setError(""); }}>
      <article className={styles.orderBody}>
        {error && <p role="alert" className="error">{error}</p>}
        {notice && <p role="status">{notice}</p>}
        <ReturnSummary row={row} evidence={access.review || access.admin} />
        {action && <form key={action} className="store-form" onSubmit={event => void act(event,row.id,action)}>
          {action === "review" && <p className={styles.returnFormIntro}>Review the item and customer note, then choose an outcome.</p>}
          {action === "review" && <label>Decision<select name="decision" required defaultValue=""><option value="" disabled>Select an outcome</option><option value="approve">Approve return</option><option value="reject">Reject return</option></select></label>}
          {action === "inspect" && <label>Resellable units (remaining units are damaged)<input type="number" name="resellable" min={0} max={row.quantity} required /></label>}
          {(noteRequired || action === "receive") && <label>{action === "receive" ? "Receipt note (optional)" : "Reason or inspection notes"}
            <textarea name="note" minLength={noteRequired ? 3 : undefined} maxLength={500} required={noteRequired} /></label>}
          {["approveRefund","recordRefund"].includes(action) && <p>Merchandise refund: {money(row.unitPrice*row.quantity)}</p>}
          {action === "recordRefund" && <>
            <label>External refund reference<input name="reference" minLength={3} maxLength={150} required /></label>
            <label className="check-label"><input type="checkbox" name="confirmed" required />I verified that the refund was completed outside FITORA.</label>
          </>}
          <button className="primary" disabled={busy}>{button}</button>
        </form>}
      </article>
      </AdminRecordDialog>;
    })}
  </Wrapper>;
}
