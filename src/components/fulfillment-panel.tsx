"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { message, request } from "./request";
import type { ShippingRate } from "@/lib/checkout-shipping";
import styles from "./fulfillment-panel.module.css";
import { AdminRecordDialog as QueueDialog } from "./admin-record-dialog";

type Entry = { kind: string; note: string; createdAt: string; toStatus?: string };
type Order = {
  id: string; orderNumber: string; orderStatus: string; fulfillmentStatus: string; total: number;
  customerName: string; phone: string; addressLine1: string; city: string; addressSnapshot: string | null;
  paymentMethod: string; paymentStatus: string; shippingMethod: string | null; hasProof: number;
  processorId: string | null; processor: string | null; deliveryId: string | null; driver: string | null;
  courier: string | null; tracking: string | null; codCollectedAt: string | null;
  items: { id: string; productName: string; sku: string; size: string; color: string; quantity: number }[];
  history: Entry[]; events: Entry[];
};
export type FulfillmentQueue = { orders: Order[]; count: number; staff: { id: string; name: string; role: string; deliveryRoute?: string }[]; rates: ShippingRate[] };
type Queue = FulfillmentQueue;
const initialFilters = new URLSearchParams({ q:"",status:"",page:"1" }).toString();
const endpoint = "/api/staff/orders";
const money = new Intl.NumberFormat("en-LK",{ style:"currency",currency:"LKR" });
const label = (value: string) => value === "COD" ? "Cash on delivery" : value === "UNFULFILLED" ? "Processing"
  : value.replaceAll("_", " ").toLowerCase().replace(/^./, first => first.toUpperCase());
const fulfillmentLabel = (order: Order) => order.fulfillmentStatus === "UNFULFILLED" && order.paymentMethod === "BANK_TRANSFER" && order.paymentStatus === "PENDING"
  ? "Awaiting payment approval" : label(order.fulfillmentStatus);

export function StaffOrdersPanel({ role, canVerify, canProcess, canDeliver, initialQueue }: {
  role: string; canVerify: boolean; canProcess: boolean; canDeliver: boolean;
  initialQueue?: Queue;
}) {
  const [queue,setQueue] = useState(initialQueue);
  const [query,setQuery] = useState("");
  const [status,setStatus] = useState("");
  const [page,setPage] = useState(1);
  const [revision,setRevision] = useState(0);
  const [error,setError] = useState("");
  const [busy,setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [shippingOpen, setShippingOpen] = useState(false);
  const [editingRate, setEditingRate] = useState<ShippingRate | null>(null);
  const [loadedFilters, setLoadedFilters] = useState(initialQueue ? initialFilters : "");
  const usingInitialQueue = useRef(Boolean(initialQueue));
  const filters = new URLSearchParams({ q:query,status,page:String(page) }).toString();
  const loading = loadedFilters !== filters;
  const selection = queue?.orders.find(order => order.id === selectedId);
  const riders = queue?.staff.filter(user => user.role === "DELIVERY") ?? [];
  const supervisor = ["ADMIN","SUPER_ADMIN","MANAGER"].includes(role);
  const processor = canProcess && (role === "ORDER_PROCESSING" || role === "ADMIN" || role === "SUPER_ADMIN");
  const rider = role === "DELIVERY";
  const processing = role === "ORDER_PROCESSING";
  const heading = rider ? "My deliveries" : processing ? "Processing queue" : role === "SUPPORT" ? "Order lookup" : "Order queue";
  const statuses = rider ? ["DISPATCHED","OUT_FOR_DELIVERY","FAILED_ATTEMPT","DELIVERED"] : ["UNFULFILLED","PICKING","PACKED","DISPATCHED","DELIVERED","CANCELLED"];

  useEffect(() => {
    if (usingInitialQueue.current && filters === initialFilters && revision === 0) return;
    usingInitialQueue.current = false;
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      request<Queue>(endpoint + "?" + filters, { signal:controller.signal })
        .then(data => { if (!controller.signal.aborted) { setQueue(data); setLoadedFilters(filters); } })
        .catch(issue => { if (!controller.signal.aborted) setError(message(issue)); });
    }, query ? 220 : 0);
    return () => { window.clearTimeout(timer); controller.abort(); };
  },[filters,query,revision,initialQueue]);

  async function mutate(body: object, url = endpoint) {
    if (busy) return;
    setBusy(true); setError(""); setNotice("");
    try {
      await request(url,{ method:url === endpoint ? "PATCH" : "POST", headers:{"Content-Type":"application/json"},body:JSON.stringify(body) });
      setNotice("Changes saved.");
      try {
        setQueue(await request<Queue>(endpoint + "?" + filters));
      } catch {
        setError("Changes were saved, but the order list could not be refreshed. Reopen the order list to retry.");
      }
    } catch (issue) { setError(message(issue)); }
    finally { setBusy(false); }
  }
  function submit(event: FormEvent<HTMLFormElement>, build: (form: FormData) => object) {
    event.preventDefault();
    void mutate(build(new FormData(event.currentTarget)));
  }

  return <div className={styles.workspace}>
    {!selection && !shippingOpen && error && <p role="alert" className="error">{error} <button className="secondary" onClick={() => { setError(""); setRevision(value => value + 1); }}>Retry</button></p>}
    {shippingOpen && supervisor && processor && <QueueDialog title="Shipping rates" subtitle="Manage standard and express delivery fees."
      close={() => { setShippingOpen(false); setEditingRate(null); setNotice(""); }}>
      <div className={styles.shippingBody}>
      {error && <p role="alert" className="error">{error}</p>}
      {notice && <p role="status">{notice}</p>}
      <section aria-label="Saved rates">
        <h3>Saved rates</h3>
        {queue?.rates.length ? <ul className={styles.rateList}>{queue.rates.map(rate => <li key={rate.zone + ":" + rate.method}>
          <div><strong>{rate.zone === "*" ? "Default zone" : rate.zone} · {label(rate.method)}</strong>
            <small>{money.format(rate.fee)} · {rate.active ? "Enabled" : "Disabled"}{rate.freeFrom !== null && " · Free from " + money.format(rate.freeFrom)}</small></div>
          <button className="secondary" type="button" disabled={busy} aria-label={`Edit ${rate.zone === "*" ? "default zone" : rate.zone} ${label(rate.method)} rate`}
            onClick={() => { setEditingRate(rate); setError(""); setNotice(""); }}>Edit</button>
        </li>)}</ul> : <p>No shipping rates have been saved.</p>}
      </section>
      <form key={editingRate ? editingRate.zone + ":" + editingRate.method : "new"} className={`store-form ${styles.rateForm}`} onSubmit={e => submit(e,f => ({
        action:"shipping", zone:f.get("zone"), method:f.get("method"), fee:Number(f.get("fee")),
        freeFrom:f.get("freeFrom") === "" ? null : Number(f.get("freeFrom")), active:f.has("active"),
      }))}>
        <div className={styles.rateActions}><h3>{editingRate ? "Edit rate" : "Add a rate"}</h3>
          {editingRate && <button type="button" className="secondary" disabled={busy} onClick={() => { setEditingRate(null); setError(""); setNotice(""); }}>Add new rate</button>}</div>
        <label>District<input name="zone" defaultValue={editingRate?.zone ?? ""} readOnly={!!editingRate} placeholder="Colombo or * for default" required maxLength={100} /></label>
        <label>Method<select name="method" defaultValue={editingRate?.method ?? "STANDARD"} disabled={!!editingRate}><option value="STANDARD">Standard</option><option value="EXPRESS">Express</option></select>
          {editingRate && <input type="hidden" name="method" value={editingRate.method} />}</label>
        <label>Fee (LKR)<input name="fee" type="number" defaultValue={editingRate?.fee} min={0} max={1000000} required /></label>
        <label>Free shipping from (optional)<input name="freeFrom" type="number" defaultValue={editingRate?.freeFrom ?? ""} min={0} max={1000000} /></label>
        <label className="check-label"><input name="active" type="checkbox" defaultChecked={editingRate ? Boolean(editingRate.active) : true} />Enabled</label>
        <button className="primary" disabled={busy}>{busy ? "Saving…" : "Save rate"}</button>
      </form>
      </div>
    </QueueDialog>}
    {!selection && !shippingOpen && notice && <p role="status">{notice}</p>}
    <section className={styles.index} aria-label="Order queue">
    <div className={styles.indexHeader}>
      <div><h2>{heading}</h2><p>{rider ? "Open a delivery to view the address and update its progress." : processing ? "Open an order to pick, pack, or dispatch it." : "Open an order to view its details and available actions."}</p></div>
      {supervisor && processor && <button type="button" className={`primary ${styles.greenAction}`} disabled={!queue || busy} aria-haspopup="dialog"
        onClick={() => { setError(""); setNotice(""); setShippingOpen(true); }}>Manage shipping rates</button>}
    </div>
    <div className={`store-form ${styles.filters}`}>
      <label>Search orders<input type="search" placeholder="Order number, customer or SKU" value={query} disabled={busy} onChange={e => { setError(""); setQuery(e.target.value); setPage(1); }} /></label>
      <label>{rider ? "Delivery status" : "Fulfillment status"}<select value={status} disabled={busy} onChange={e => { setError(""); setStatus(e.target.value); setPage(1); }}>
        <option value="">All statuses</option>
        {statuses.map(value => <option key={value} value={value}>{rider && value === "DISPATCHED" ? "All dispatched" : label(value)}</option>)}
      </select></label>
      {(query || status) && <button type="button" className="secondary" disabled={busy} onClick={() => { setQuery(""); setStatus(""); setPage(1); setError(""); }}>Clear filters</button>}
    </div>
    <p className={styles.result} role="status">{loading ? (error ? "Could not refresh the queue" : "Loading…") : `${queue?.count ?? 0} ${rider ? "deliveries" : "orders"}`}</p>
    {!loading && queue?.orders.length === 0 && <p className={styles.empty}>{rider && !query && !status ? "No deliveries assigned yet." : "No results match your search or filters."}</p>}
    {!!queue?.orders.length && <div className={styles.tableWrap} aria-busy={loading}><table className={styles.table}>
      <thead><tr><th scope="col">{rider ? "Delivery" : "Order"}</th><th scope="col">{rider ? "Recipient" : "Customer"}</th><th scope="col">{rider ? "Delivery status" : "Fulfillment"}</th><th scope="col">Payment</th><th scope="col">{rider ? "COD due" : "Total"}</th></tr></thead>
      <tbody>{queue.orders.map(order => {
        const lastEvent = order.events.at(-1)?.kind;
        const fulfillment = order.orderStatus === "CANCELLED" ? "CANCELLED"
          : order.fulfillmentStatus === "DISPATCHED" && (lastEvent === "OUT_FOR_DELIVERY" || lastEvent === "FAILED_ATTEMPT")
            ? lastEvent : order.fulfillmentStatus;
        return <tr key={order.id}>
          <th scope="row"><button type="button" className={styles.orderLink} aria-haspopup="dialog" disabled={loading || busy}
            onClick={() => { setError(""); setNotice(""); setSelectedId(order.id); }}>{order.orderNumber}</button></th>
          <td>{order.customerName}{rider && <small>{order.city}</small>}</td>
          <td><span className={styles.badge} data-state={order.fulfillmentStatus === "UNFULFILLED" && order.paymentMethod === "BANK_TRANSFER" && order.paymentStatus === "PENDING" ? "PENDING" : fulfillment}>{fulfillmentLabel(order)}</span></td>
          <td><span className={styles.badge} data-state={order.paymentStatus}>{label(order.paymentStatus)}</span><small>{label(order.paymentMethod)}</small></td>
          <td className={styles.total}>{!rider || (order.paymentMethod === "COD" && order.paymentStatus !== "PAID") ? money.format(order.total) : "—"}</td>
        </tr>;
      })}</tbody>
    </table></div>}
    {queue && queue.count > 25 && <div className={styles.pagination}>
      <button className="secondary" disabled={loading || busy || page === 1} onClick={() => setPage(page-1)}>Previous</button>
      <span>Page {page} of {Math.ceil(queue.count/25)}</span>
      <button className="secondary" disabled={loading || busy || page*25 >= queue.count} onClick={() => setPage(page+1)}>Next</button>
    </div>}
    </section>
    {queue && selection && [selection].map(order => {
      const state = order.fulfillmentStatus;
      const active = order.orderStatus !== "CANCELLED";
      const paymentReady = order.paymentMethod === "COD" || order.paymentStatus === "PAID";
      const out = order.events.at(-1)?.kind === "OUT_FOR_DELIVERY";
      const address = order.addressSnapshot ? JSON.parse(order.addressSnapshot) : {};
      const deliver = canDeliver && state === "DISPATCHED" && order.deliveryId && order.tracking;
      const action = (name: string, extras?: object) => ({ action:name, orderId:order.id, ...extras });
      return <QueueDialog key={order.id} title={order.orderNumber} subtitle={order.customerName + " · " + money.format(order.total)}
        close={() => { setSelectedId(null); setNotice(""); }}>
        <article className={styles.orderBody} aria-busy={busy}>
        {error && <p role="alert" className={`error ${styles.orderError}`}>{error}</p>}
        {notice && <p role="status" className={styles.orderNotice}>{notice}</p>}
        <p className={styles.statusLine}><span className={styles.badge} data-state={order.orderStatus}>{label(order.orderStatus)}</span><span className={styles.badge} data-state={state}>{fulfillmentLabel(order)}</span><span className={styles.badge} data-state={order.paymentStatus}>{label(order.paymentStatus)}</span></p>
        <section className={styles.orderDetailsGrid} aria-label="Order details">
          <article className={styles.orderFact}><span>Customer</span><strong>{order.customerName}</strong><p>{rider ? <a href={`tel:${order.phone.replace(/[^+\d]/g, "")}`}>{order.phone}</a> : order.phone}</p></article>
          <article className={styles.orderFact}><span>Payment &amp; shipping</span><strong>{label(order.paymentMethod)}</strong><p>{label(order.shippingMethod ?? "STANDARD")} shipping · {label(order.paymentStatus)}</p>{order.codCollectedAt && <small>COD collected {order.codCollectedAt}</small>}</article>
          <article className={`${styles.orderFact} ${styles.orderAddress}`}><span>Delivery address</span><strong>{[order.addressLine1,address.addressLine2].filter(Boolean).join(", ")}</strong><p>{[order.city,address.district,address.province,address.postalCode,address.country].filter(Boolean).join(", ")}</p></article>
          <article className={styles.orderFact}><span>Order handling</span><strong>{order.processor ?? "Processing team"}</strong><p>Delivery: {order.driver ?? "Unassigned"}</p>{order.tracking && <small>{order.courier ?? order.driver ?? "Assigned"} · {order.tracking}</small>}</article>
        </section>
        <section className={styles.orderItems} aria-labelledby="order-items-heading">
          <div className={styles.orderSectionHeading}><div><h3 id="order-items-heading">Items in this order</h3><p>Check the size and colour before packing.</p></div><span>{order.items.length} {order.items.length === 1 ? "item" : "items"}</span></div>
          <ul className={styles.orderItemList}>{order.items.map(item => <li className={styles.orderItem} key={item.id}>
            <div><strong>{item.productName}</strong><small>{item.sku} · {item.size} / {item.color}</small></div><span className={styles.orderQuantity}>× {item.quantity}</span>
          </li>)}</ul>
        </section>
        <details className={styles.orderHistory}>
          <summary><span>Order and shipment history</span><small>{order.history.length + order.events.length} updates</small></summary>
          <ol>{[...order.history,...order.events].sort((a,b) => a.createdAt.localeCompare(b.createdAt)).map((entry,index) =>
            <li key={index}><time>{entry.createdAt}</time><strong>{(entry.toStatus || entry.kind).replaceAll("_"," ")}</strong>{entry.note && <p>{entry.note}</p>}</li>)}</ol>
        </details>
        {canVerify && !!order.hasProof && <p><a href={`/api/admin/orders/${order.id}/payment`}>View bank transfer proof</a></p>}
        {active && canVerify && order.paymentMethod === "BANK_TRANSFER" && order.paymentStatus === "PENDING" && !order.hasProof &&
          <p className="muted">Waiting for the customer to upload a bank transfer slip before this payment can be verified.</p>}
        {active && canVerify && order.paymentMethod === "BANK_TRANSFER" && order.paymentStatus === "PENDING" &&
          <button className="secondary" disabled={busy} onClick={() => void mutate({},`/api/admin/orders/${order.id}/payment`)}>Verify bank transfer</button>}
        {active && supervisor && processor && state === "UNFULFILLED" && order.paymentMethod === "BANK_TRANSFER" && order.paymentStatus === "PENDING" &&
          <p className="muted">Waiting for the manager to verify the bank transfer. This order will enter the processing queue after approval.</p>}
        {active && processor && paymentReady && ["UNFULFILLED","PICKING"].includes(state) && <form className={`store-form ${styles.packingForm}`} onSubmit={e => submit(e,f => action("pack",{ verified:f.getAll("verified") }))}>
          <div className={styles.orderSectionHeading}><div><h3>Packing checklist</h3><p>Confirm each item has been picked in the correct size and colour.</p></div></div>
          <fieldset className={styles.packingChecklist}><legend>Items to verify</legend>
            {order.items.map(item => <label key={item.id} className={styles.packingItem}>
              <input type="checkbox" name="verified" value={item.id} required /><span><strong>{item.productName}</strong><small>{item.sku} · {item.size} / {item.color}</small></span><em>× {item.quantity}</em>
            </label>)}
          </fieldset><button className="primary" disabled={busy}>{busy ? "Saving…" : "Confirm packing & mark packed"}</button>
        </form>}
        {active && processor && !paymentReady && <p className="muted">Waiting for the manager to verify this payment before processing.</p>}
        {active && processor && state === "PACKED" && !order.tracking && paymentReady &&
          <form className={`store-form ${styles.shipmentForm}`} onSubmit={e => submit(e,f => action("ship",{riderId:f.get("rider")}))}>
            <div className={styles.orderSectionHeading}><div><h3>Prepare shipment</h3><p>Download the packing slip, then choose a rider to create this shipment.</p></div></div>
            <div className={styles.shipmentTools}><a className={`secondary ${styles.packingSlipLink}`} href={`/api/staff/orders/${order.id}/packing-slip`}>Download packing slip</a>
              <label>Delivery rider<select name="rider" key={order.deliveryId ?? "unassigned"} defaultValue={order.deliveryId ?? ""} required>
              <option value="">Choose a rider</option>{riders.map(user =>
                <option key={user.id} value={user.id}>{user.deliveryRoute || user.name}{user.deliveryRoute ? ` · ${user.name}` : ""}</option>)}
              </select></label></div>
            {!riders.length && <p className={styles.shipmentHint}>No active delivery riders are available. Ask an admin to add or activate a delivery account.</p>}
            <button className="primary" disabled={busy || !riders.length || (order.paymentMethod !== "COD" && order.paymentStatus !== "PAID")}>{busy ? "Creating shipment…" : "Create shipment & assign rider"}</button>
            {order.paymentMethod !== "COD" && order.paymentStatus !== "PAID" && <p className={styles.shipmentHint}>Payment must be verified before assigning this shipment.</p>}
          </form>}
        {active && processor && ["PACKED","DISPATCHED","DELIVERED"].includes(state) &&
          !(state === "PACKED" && !order.tracking && paymentReady) && <div className={styles.packingSlipOnly}><span>ORDER DOCUMENT</span><a className={`secondary ${styles.packingSlipLink}`} href={`/api/staff/orders/${order.id}/packing-slip`}>Download packing slip</a></div>}
        {active && deliver && (!out
          ? <button className="primary" disabled={busy} onClick={() => void mutate(action("out"))}>Mark out for delivery</button>
          : <>
            <form className="store-form" onSubmit={e => submit(e,f => action("failed",{note:f.get("note")}))}>
              <label>Failed attempt reason<input name="note" required minLength={3} maxLength={300} /></label>
              <button className="secondary" disabled={busy}>Record failed attempt</button>
            </form>
            <form className="store-form" onSubmit={e => submit(e,f => action("deliver",{collected:f.has("collected")}))}>
              {order.paymentMethod === "COD" && order.paymentStatus !== "PAID" &&
                <label className="check-label"><input type="checkbox" name="collected" required />Collected {money.format(order.total)} in cash</label>}
              <button className="primary" disabled={busy}>Confirm delivered</button>
            </form>
          </>)}
        </article>
      </QueueDialog>;
    })}
  </div>;
}
