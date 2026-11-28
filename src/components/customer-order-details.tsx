"use client";

import { useState } from "react";
import { Check, CircleAlert, PackageCheck, RefreshCw, Truck } from "lucide-react";
import { StorePopup } from "./store-popup";
import { OrderReturns } from "./returns-panel";
import { message, request } from "./request";

type Entry = { kind: string; note: string; createdAt: string; toStatus?: string };
type Detail = {
  orderNumber: string; customerName: string; orderStatus: string; paymentStatus: string; shippingMethod: string;
  fulfillmentStatus: string;
  address: Record<string,string | undefined>; shipment?: { courier: string; tracking: string };
  events: Entry[]; history: Entry[];
};
const steps = [
  { label: "Order placed", icon: Check },
  { label: "Confirmed", icon: Check },
  { label: "Being prepared", icon: PackageCheck },
  { label: "Shipped", icon: Truck },
  { label: "Delivered", icon: Check },
];
const formatDate = (value: string) => new Intl.DateTimeFormat("en-LK", { dateStyle: "medium", timeStyle: "short" }).format(new Date(/[zZ]|[+-]\d\d:\d\d$/.test(value) ? value : `${value.replace(" ", "T")}Z`));
const human = (value: string) => value.replaceAll("_", " ").toLowerCase().replace(/^\w/, char => char.toUpperCase());

export function CustomerOrderDetails({ id }: { id: string }) {
  const url = `/api/account/orders/${encodeURIComponent(id)}`;
  const [detail,setDetail] = useState<Detail>();
  const [error,setError] = useState("");
  const [busy,setBusy] = useState(false);
  const [open,setOpen] = useState(false);
  const latestDeliveryEvent = detail?.events.at(-1)?.kind;
  const deliveryStatus = detail?.fulfillmentStatus === "DISPATCHED" && latestDeliveryEvent === "OUT_FOR_DELIVERY" ? "Out for delivery"
    : detail?.fulfillmentStatus === "DISPATCHED" && latestDeliveryEvent === "FAILED_ATTEMPT" ? "Delivery attempt unsuccessful"
    : detail ? human(detail.fulfillmentStatus) : "";
  const currentStep = detail?.orderStatus === "CANCELLED" ? -1
    : detail?.fulfillmentStatus === "DELIVERED" ? 4
    : detail?.fulfillmentStatus === "DISPATCHED" ? 3
    : detail?.fulfillmentStatus === "PICKING" || detail?.fulfillmentStatus === "PACKED" ? 2 : 1;

  async function load() {
    setBusy(true); setError("");
    try { setDetail(await request<Detail>(url)); }
    catch (issue) { setError(message(issue)); }
    finally { setBusy(false); }
  }
  function openTracking() { setOpen(true); void load(); }
  const eventDate = (predicate: (entry: Entry) => boolean) => {
    const entry = detail?.history.find(predicate);
    return entry?.createdAt ? formatDate(entry.createdAt) : "";
  };

  return <>
    <div className="customer-order-actions">
      <button className="secondary" type="button" onClick={openTracking}>Track order</button>
      <a className="secondary" href={url + "?invoice=1"}>Download invoice</a>
    </div>
    <div className="customer-order-returns"><OrderReturns orderId={id} /></div>
    {open && <StorePopup title={`Track order · ${detail?.orderNumber ?? "Order"}`} close={() => setOpen(false)}>
      <div className="order-tracking">
        {busy && <div className="order-tracking-loading" role="status"><span className="tracking-loader" />Loading the latest order status…</div>}
        {error && <p role="alert" className="error">{error}</p>}
        {detail && <>
          <section className="tracking-summary">
            <div><span className="tracking-eyebrow">CURRENT STATUS</span><h3>{detail.orderStatus === "CANCELLED" ? "Order cancelled" : deliveryStatus}</h3></div>
            <button className="secondary tracking-refresh" type="button" onClick={() => void load()} disabled={busy}><RefreshCw size={15} aria-hidden="true" />{busy ? "Refreshing…" : "Refresh status"}</button>
          </section>
          {detail.orderStatus === "CANCELLED" ? <div className="tracking-cancelled"><CircleAlert size={18} /><span>This order was cancelled.</span></div> : <ol className="tracking-steps" aria-label="Order delivery progress">
            {steps.map((step,index) => {
              const Icon = step.icon;
              const completed = index < currentStep;
              const active = index === currentStep;
              const date = index === 0 ? eventDate(entry => entry.kind === "ORDER_CREATED")
                : index === 1 ? eventDate(entry => entry.toStatus === "CONFIRMED")
                : index === 2 ? eventDate(entry => ["PICKING","PACKED"].includes(entry.toStatus ?? ""))
                : index === 3 ? eventDate(entry => entry.toStatus === "DISPATCHED")
                : eventDate(entry => entry.toStatus === "DELIVERED");
              return <li key={step.label} className={completed ? "is-complete" : active ? "is-current" : ""}>
                <span className="tracking-step-icon"><Icon size={16} aria-hidden="true" /></span><span className="tracking-step-copy"><strong>{step.label}</strong><small>{date || (active ? "In progress" : completed ? "Complete" : "Waiting")}</small></span>
              </li>;
            })}
          </ol>}
          <section className="tracking-information">
            <div><span>Delivery method</span><strong>{human(detail.shippingMethod)}</strong></div>
            <div><span>Payment</span><strong>{human(detail.paymentStatus)} · {human(detail.orderStatus === "CANCELLED" ? detail.orderStatus : detail.fulfillmentStatus)}</strong></div>
            {detail.shipment && <div><span>Courier</span><strong>{detail.shipment.courier}</strong></div>}
            {detail.shipment?.tracking && <div><span>Tracking number</span><strong>{detail.shipment.tracking}</strong></div>}
            <div className="tracking-address"><span>Delivering to</span><strong>{[detail.customerName, ...["addressLine1","addressLine2","city","district","province","postalCode","country"].map(key => detail.address[key])].filter(Boolean).join(", ")}</strong></div>
          </section>
          <section className="tracking-history"><h4>Order updates</h4>
            {[...detail.history,...detail.events].sort((a,b) => a.createdAt.localeCompare(b.createdAt)).length
              ? <ol>{[...detail.history,...detail.events].sort((a,b) => a.createdAt.localeCompare(b.createdAt)).map((entry,index) => <li key={`${entry.createdAt}-${index}`}><span className="tracking-history-dot" /><div><strong>{human(entry.toStatus || entry.kind)}</strong>{entry.note && <p>{entry.note}</p>}<time dateTime={entry.createdAt}>{formatDate(entry.createdAt)}</time></div></li>)}</ol>
              : <p className="muted">Updates will appear here as your order progresses.</p>}
          </section>
        </>}
      </div>
    </StorePopup>}
  </>;
}
