"use client";
import { searchScore } from "@/lib/searching-algorithm";

import { AdminSectionSwitch } from "./admin-section-switch";
import { AdminTablePages } from "./admin-table-pages";
import { AdminRecordDialog } from "./admin-record-dialog";
import { AddressDropdown } from "./address-dropdown";
import { SuccessToast } from "./success-toast";
import styles from "./fulfillment-panel.module.css";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { message, request } from "./request";
import { isValidPhone, normalizePhone } from "@/lib/phone-validation";

type Supplier = { id: string; name: string; contact: string; email: string; phone: string; active: number };
type Stock = { id: string; sku: string; name: string; category: string; size: string; color: string; onHand: number; reserved: number; available: number; threshold: number; low: boolean };
type Operations = {
  inventory: Stock[];
  suppliers: Supplier[];
  orders: { id: string; supplier: string; expected: string; createdAt: string }[];
  lines: { orderId: string; variantId: string; sku: string; ordered: number; good: number; damaged: number }[];
  movements: { id: string; sku: string; kind: string; quantity: number; reason: string; actor: string | null; createdAt: string; referenceId: string | null }[];
};
const endpoint = "/api/admin/inventory/operations";

export function InventoryPanel({ admin, receive, embedded = false }: { admin: boolean; receive: boolean; embedded?: boolean }) {
  const [data, setData] = useState<Operations>();
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState("all");
  const [category, setCategory] = useState("");
  const [editing, setEditing] = useState<Supplier>();
  const [supplierPhone,setSupplierPhone]=useState("");
  const [lineCount, setLineCount] = useState(1);
  const [action, setAction] = useState(receive ? "receive" : "adjust");
  const [selectedVariant, setSelectedVariant] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [view, setView] = useState<"stock" | "suppliers" | "purchase" | "history">("stock");
  const [stockOpen, setStockOpen] = useState(false);
  const [supplierOpen, setSupplierOpen] = useState(false);
  const [purchaseOpen, setPurchaseOpen] = useState(false);
  const [purchaseSupplier, setPurchaseSupplier] = useState("");
  const [purchaseVariants, setPurchaseVariants] = useState<string[]>([]);
  const dialogOpen = stockOpen || supplierOpen || purchaseOpen;
  const pending = useRef(false);
  const retry = useRef<{ payload: string; id: string } | null>(null);

  useEffect(() => {
    let active = true;
    request<Operations>(endpoint).then(result => { if (active) setData(result); })
      .catch(issue => { if (active) setError(message(issue)); });
    return () => { active = false; };
  }, []);

  async function save(input: Record<string, unknown>, done?: () => void, successMessage = "Saved successfully.") {
    if (pending.current) return;
    pending.current = true;
    setBusy(true);
    setError("");
    setNotice("");
    const payload = JSON.stringify(input);
    if (retry.current?.payload !== payload) retry.current = { payload, id: crypto.randomUUID() };
    try {
      setData(await request<Operations>(endpoint, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...input, requestId: retry.current.id }),
      }));
      retry.current = null;
      setNotice(successMessage);
      done?.();
    } catch (issue) { setError(message(issue)); }
    finally { pending.current = false; setBusy(false); }
  }

  function submit(event: FormEvent<HTMLFormElement>, build: (fields: FormData) => Record<string, unknown>, done?: () => void, successMessage?: string) {
    event.preventDefault();
    const form = event.currentTarget;
    void save(build(new FormData(form)), () => { form.reset(); done?.(); }, successMessage);
  }

  const rows = data?.inventory ?? [];
  const lowCount = rows.filter(row => row.low).length;
  const outCount = rows.filter(row => row.available === 0).length;
  const categoryOptions = [...new Set(rows.map(row => row.category))].sort((a, b) => a.localeCompare(b));
  const actionLabels: Record<string, string> = {
    receive: "Receive stock (no purchase order)", adjust: "Correct stock quantity", damage: "Record damaged stock", threshold: "Change low-stock alert level",
  };
  const variantLabels = Object.fromEntries(rows.map(row => [row.id, `${row.name} · ${row.size} / ${row.color} · ${row.sku}`]));
  const activeSuppliers = (data?.suppliers ?? []).filter(supplier => supplier.active);
  const matched = rows.filter(row => (!category || row.category === category) &&
    searchScore(query, row.name, [row.sku, row.color, row.size].join(" ")) >= 0 &&
    (filter === "all" || (filter === "low" ? row.low : row.available === 0)));

  const Wrapper = embedded ? "div" : "main";
  return <Wrapper className={embedded ? undefined : "shell content-page"}>{!embedded && <h1>Inventory</h1>}
    {!dialogOpen && error && <p role="alert" className="error">{error}</p>}
    <SuccessToast message={notice} onDismiss={() => setNotice("")} />
    {!data && !error && <p role="status">Loading inventory…</p>}
    {data && <>
      {!embedded && <p className={styles.inventoryIntro}>Monitor product sizes and colours, update quantities, and review every stock movement.</p>}
      <AdminSectionSwitch label="Inventory sections" value={view} change={setView} options={[["stock","Stock"],["suppliers","Suppliers"],["purchase","Purchase orders"],["history","Movement history"]]} />
      <section className={styles.sectionBody} hidden={view !== "stock"}>
      <div className={styles.index}>
      <div className={`${styles.indexHeader} ${styles.inventoryHeader}`}><div><h2>Variant stock</h2><p>{rows.length ? `${rows.length} variants · ${lowCount} low stock · ${outCount} out of stock` : "Add product variants before recording inventory."}</p></div>
        {(receive || admin) && <button type="button" className="primary" disabled={!rows.length} aria-haspopup="dialog" onClick={() => { setError(""); setSelectedVariant(""); setStockOpen(true); }}>Add stock entry</button>}
      </div>
      <div className={`store-form ${styles.filters}`}>
        <label>Find a product or variant<input type="search" value={query} placeholder="Search product name, SKU, size or colour" onChange={e => setQuery(e.target.value)} /></label>
        <label>Availability<AddressDropdown name="stock-filter" value={filter} options={["all", "low", "out"]} labels={{ all: "All stock", low: "Low stock", out: "Out of stock" }} placeholder="Choose availability" onChange={setFilter} /></label>
        <label>Product category<AddressDropdown name="stock-category" value={category} options={categoryOptions} placeholder="All categories" onChange={setCategory} /></label>
      </div>
      <p className={styles.stockResultCount} aria-live="polite">Showing {matched.length} of {rows.length} variants{(query || category || filter !== "all") ? <button type="button" className="text-button" onClick={() => { setQuery(""); setCategory(""); setFilter("all"); }}>Clear filters</button> : null}</p>
      <AdminTablePages key={JSON.stringify([query,category,filter])} headings={["Product","SKU","On hand","Reserved","Available","Threshold"]}
        empty="No variants match these filters. Try changing your search or clearing the filters." rows={matched.map(row => <tr key={row.id}><th scope="row">{row.name}<small>{row.size} · {row.color}</small></th><td>{row.sku}</td><td>{row.onHand}</td><td>{row.reserved}</td><td><span className={styles.badge} data-state={row.available === 0 ? "CANCELLED" : row.low ? "PENDING" : "PAID"}>{row.available}{row.available === 0 ? " · Out" : row.low ? " · Low" : ""}</span></td><td>{row.threshold}</td></tr>)} />
      </div>
      </section>
      {stockOpen && (receive || admin) && <AdminRecordDialog title="Update inventory" subtitle="Choose the exact product size and colour, then record the stock change." close={() => { setStockOpen(false); setSelectedVariant(""); }}>
      <form className={`store-form ${styles.promotionForm} ${styles.stockEntryForm}`} onSubmit={e => { if (!selectedVariant) { e.preventDefault(); setError("Choose the product variant you want to update."); return; } submit(e, f => ({ action, variantId: f.get("variant"), quantity: Number(f.get("quantity")), reason: f.get("reason") }), () => { setStockOpen(false); setSelectedVariant(""); }, action === "threshold" ? "Low-stock alert level updated." : action === "damage" ? "Damaged stock recorded." : action === "adjust" ? "Stock quantity updated." : "Stock received successfully."); }}>
        {error && <p className="error" role="alert">{error}</p>}
        <div className={styles.stockEntryExplainer}><strong>What are you recording?</strong><p>Stock is tracked separately for every size and colour. Select a variant carefully so the correct product quantity is updated.</p></div>
        <label>Stock action<AddressDropdown name="stock-action" value={action} options={[...(receive ? ["receive"] : []), ...(admin ? ["adjust", "damage", "threshold"] : [])]} labels={actionLabels} placeholder="Choose an action" onChange={value => { setAction(value); setError(""); }} /></label>
        <label>Product variant<AddressDropdown name="variant" value={selectedVariant} options={rows.map(row => row.id)} labels={variantLabels} placeholder="Choose product, size and colour" onChange={value => { setSelectedVariant(value); setError(""); }} /></label>
        {selectedVariant && <p className={styles.selectedVariantNote}>Selected: {variantLabels[selectedVariant]}</p>}
        <label>{action === "adjust" ? "Quantity change" : action === "threshold" ? "Low-stock alert level" : "Units"}<input name="quantity" type="number" min={action === "adjust" ? -10000 : action === "threshold" ? 0 : 1} max={10000} placeholder={action === "adjust" ? "Use a negative number to remove units" : action === "threshold" ? "Alert when available stock reaches this number" : "Number of units"} required /><small>{action === "adjust" ? "Enter a positive number to add units or a negative number to remove them." : action === "threshold" ? "This changes the level that marks the variant as low stock." : "Enter the number of units being received or removed."}</small></label>
        {action !== "threshold" && <label>Reason for this change<input name="reason" minLength={3} maxLength={200} placeholder={action === "receive" ? "e.g. Opening stock or supplier delivery" : action === "damage" ? "e.g. Damaged during inspection" : "e.g. Stock count correction"} required /></label>}
        <div className={styles.editorActions}><button className="secondary" type="button" disabled={busy} onClick={() => { setStockOpen(false); setSelectedVariant(""); }}>Cancel</button><button className="primary" disabled={busy || !rows.length}>{busy ? "Saving…" : "Save stock update"}</button></div>
      </form></AdminRecordDialog>}

      <section className={styles.sectionBody} hidden={view !== "suppliers"}>
      <div className={styles.manageHeader}><div className={styles.manageTitleRow}><h2>Suppliers</h2>
        {admin && data.suppliers.length > 0 && <button type="button" className="primary" aria-haspopup="dialog" onClick={() => { setEditing(undefined); setSupplierPhone(""); setError(""); setSupplierOpen(true); }}>Add supplier</button>}</div>
        <p>Keep supplier contact details here for purchase orders.</p></div>
      {!data.suppliers.length && <div className={styles.inventoryEmpty}><strong>No suppliers added yet</strong><p>Add a supplier to start creating purchase orders and recording deliveries.</p>{admin && <button type="button" className="primary" onClick={() => { setEditing(undefined); setSupplierPhone(""); setError(""); setSupplierOpen(true); }}>Add your first supplier</button>}</div>}
      <div className={styles.supplierGrid}>{data.suppliers.map(supplier => <article className={styles.supplierCard} key={supplier.id}>
        <div className={styles.supplierCardTop}><div><span>SUPPLIER</span><h3>{supplier.name}</h3></div><span className={styles.supplierStatus} data-active={Boolean(supplier.active)}>{supplier.active ? "Active" : "Inactive"}</span></div>
        <dl><div><dt>Contact person</dt><dd>{supplier.contact || "Not provided"}</dd></div><div><dt>Email</dt><dd>{supplier.email || "Not provided"}</dd></div><div><dt>Phone</dt><dd>{supplier.phone || "Not provided"}</dd></div></dl>
        {admin && <button className="secondary" aria-haspopup="dialog" onClick={() => { setEditing(supplier); setSupplierPhone(supplier.phone); setError(""); setSupplierOpen(true); }}>Edit supplier</button>}
      </article>)}</div>
      {admin && supplierOpen && <AdminRecordDialog title={editing ? "Update supplier" : "Add a supplier"} subtitle="Supplier details are used to organise purchase orders and delivery records." close={() => { setSupplierOpen(false); setEditing(undefined); }}>
      <form key={editing?.id ?? "new"} className={`store-form ${styles.promotionForm} ${styles.supplierForm}`} onSubmit={e => submit(e, f => ({
        action: "supplier", id: editing?.id, name: f.get("name"), contact: f.get("contact"), email: f.get("email"),
        phone: f.get("phone"), active: f.get("active") === "on",
      }), () => { setEditing(undefined); setSupplierPhone(""); setSupplierOpen(false); }, editing ? "Supplier details updated." : "Supplier added successfully.")}>
        {error && <p className="error" role="alert">{error}</p>}
        <div className={styles.supplierFields}>
          <label className={styles.fullField}>Supplier name<input name="name" defaultValue={editing?.name} placeholder="e.g. Island Apparel Supplies" maxLength={120} required /></label>
          <label><span>Contact person <small>Optional</small></span><input name="contact" defaultValue={editing?.contact} placeholder="Name of your contact" maxLength={120} /></label>
          <label><span>Email <small>Optional</small></span><input name="email" type="email" defaultValue={editing?.email} placeholder="supplier@example.com" maxLength={254} /></label>
          <label><span>Phone <small>Optional</small></span><input name="phone" type="tel" inputMode="numeric" pattern="[0-9]{10}" value={supplierPhone} placeholder="10-digit number" maxLength={10} aria-invalid={supplierPhone.length>0&&!isValidPhone(supplierPhone)} aria-describedby="supplier-phone-hint" onChange={event=>setSupplierPhone(normalizePhone(event.target.value))} /><small id="supplier-phone-hint" aria-live="polite">{supplierPhone.length>0&&!isValidPhone(supplierPhone)?`Enter all 10 digits · ${supplierPhone.length}/10`: `${supplierPhone.length}/10 digits · numbers only`}</small></label>
        </div>
        <label className={styles.supplierActive}><input name="active" type="checkbox" defaultChecked={editing ? Boolean(editing.active) : true} /><span><strong>Supplier is active</strong><small>Active suppliers can be selected on new purchase orders.</small></span></label>
        <div className={styles.editorActions}><button type="button" className="secondary" disabled={busy} onClick={() => { setSupplierOpen(false); setEditing(undefined); }}>Cancel</button><button className="primary" disabled={busy}>{busy ? "Saving…" : editing ? "Save changes" : "Add supplier"}</button></div>
        {editing && <div className={styles.supplierDelete}>
          <button type="button" className="secondary" disabled={busy} onClick={() => {
            if (window.confirm("Delete this supplier? This cannot be undone.")) void save({ action: "deleteSupplier", id: editing.id }, () => { setEditing(undefined); setSupplierOpen(false); }, "Supplier deleted.");
          }}>Delete supplier</button></div>}
      </form></AdminRecordDialog>}
      </section>

      <section className={styles.sectionBody} hidden={view !== "purchase"}>
      <div className={styles.manageHeader}><div className={styles.manageTitleRow}><h2>Purchase orders</h2>
        {admin && data.orders.length > 0 && <button type="button" className="primary" aria-haspopup="dialog" onClick={() => { setError(""); setPurchaseSupplier(""); setPurchaseVariants([""]); setLineCount(1); setPurchaseOpen(true); }}>Create purchase order</button>}</div>
        <p>Create an order for a supplier, then record the quantities when the delivery arrives.</p></div>
      {!data.orders.length && <div className={styles.inventoryEmpty}><strong>No purchase orders yet</strong><p>Create an order to track expected deliveries and update stock when items arrive.</p>{admin && <button type="button" className="primary" onClick={() => { setError(""); setPurchaseSupplier(""); setPurchaseVariants([""]); setLineCount(1); setPurchaseOpen(true); }}>Create your first order</button>}</div>}
      {admin && purchaseOpen && <AdminRecordDialog title="Create purchase order" subtitle="Choose a supplier, add the variants and quantities, and set the expected delivery date." close={() => { setPurchaseOpen(false); setLineCount(1); setPurchaseSupplier(""); setPurchaseVariants([]); }}>
      <form className={`store-form ${styles.promotionForm} ${styles.purchaseForm}`} onSubmit={e => {
        if (!purchaseSupplier) { e.preventDefault(); setError("Choose an active supplier for this order."); return; }
        if (purchaseVariants.length !== lineCount || purchaseVariants.some(value => !value)) { e.preventDefault(); setError("Choose a product size and colour for every order line."); return; }
        if (new Set(purchaseVariants).size !== purchaseVariants.length) { e.preventDefault(); setError("Each variant can only appear once. Choose a different size or colour for each line."); return; }
        submit(e, f => ({
          action: "order", supplierId: f.get("supplier"), expected: f.get("expected"),
          lines: Array.from({ length: lineCount }, (_, i) => ({ variantId: f.get("variant-" + i), quantity: Number(f.get("quantity-" + i)) })),
        }), () => { setLineCount(1); setPurchaseOpen(false); setPurchaseSupplier(""); setPurchaseVariants([]); }, "Purchase order created successfully.");
      }}>
        {error && <p className="error" role="alert">{error}</p>}
        <div className={styles.purchaseIntro}><span>ORDER DETAILS</span><p>One order can include several product sizes and colours. Each variant can only be added once.</p></div>
        <div className={styles.purchaseBasics}>
          <label>Supplier<AddressDropdown name="supplier" value={purchaseSupplier} options={activeSuppliers.map(supplier => supplier.id)} labels={Object.fromEntries(activeSuppliers.map(supplier => [supplier.id, supplier.name]))} placeholder="Choose an active supplier" onChange={value => { setPurchaseSupplier(value); setError(""); }} /></label>
          <label>Expected delivery date<input type="date" name="expected" required /></label>
        </div>
        {!activeSuppliers.length && <p className={styles.formHint}>There are no active suppliers yet. Add or activate a supplier before creating a purchase order.</p>}
        {!rows.length && <p className={styles.formHint}>There are no product variants to order yet. Create a product with at least one size and colour first.</p>}
        <div className={styles.orderLinesHeading}><div><h3>Order items</h3><p>Select a variant and enter how many units to order.</p></div><span>{lineCount} {lineCount === 1 ? "item" : "items"}</span></div>
        <div className={styles.orderLines}>{Array.from({ length: lineCount }, (_, i) => {
          const choices = rows.filter(row => !purchaseVariants.some((value, index) => index !== i && value === row.id));
          return <fieldset key={i} className={styles.orderLine}>
            <legend className={styles.orderLineTitle}><strong>Item {i + 1}</strong>{lineCount > 1 && <button type="button" className="text-button" onClick={() => { setLineCount(lineCount - 1); setPurchaseVariants(current => current.filter((_, index) => index !== i)); }}>Remove</button>}</legend>
            <label>Product size and colour<AddressDropdown name={`variant-${i}`} value={purchaseVariants[i] ?? ""} options={choices.map(row => row.id)} labels={variantLabels} placeholder="Choose a product variant" onChange={value => { setPurchaseVariants(current => current.map((item, index) => index === i ? value : item)); setError(""); }} /></label>
            <label>Quantity<input type="number" name={`quantity-${i}`} min={1} max={10000} placeholder="Units" required /></label>
          </fieldset>;
        })}</div>
        <div className={styles.purchaseFooter}><button type="button" className="secondary" disabled={lineCount >= 100 || rows.length <= lineCount} onClick={() => { setLineCount(lineCount + 1); setPurchaseVariants(current => [...current, ""]); }}>Add another item</button>
          <div><button type="button" className="secondary" disabled={busy} onClick={() => { setPurchaseOpen(false); setLineCount(1); setPurchaseSupplier(""); setPurchaseVariants([]); }}>Cancel</button><button className="primary" disabled={busy || !activeSuppliers.length || !rows.length}>{busy ? "Creating…" : "Create purchase order"}</button></div></div>
      </form></AdminRecordDialog>}
      {data.orders.map(order => {
        const lines = data.lines.filter(line => line.orderId === order.id);
        const complete = lines.every(line => line.good + line.damaged === line.ordered);
        const started = lines.some(line => line.good + line.damaged > 0);
        const orderStatus = complete ? "Received in full" : started ? "Partially received" : "Awaiting delivery";
        return <details className={styles.purchaseOrder} key={order.id}>
          <summary><span><strong>{order.supplier}</strong><small>Order {order.id.slice(0, 8)} · Expected {order.expected}</small></span><span className={styles.purchaseStatus} data-state={complete ? "complete" : started ? "partial" : "pending"}>{orderStatus}</span></summary>
          <div className={styles.purchaseOrderBody}><p className={styles.orderCreated}>Created {order.createdAt}</p>
          {lines.map(line => {
            const outstanding = line.ordered - line.good - line.damaged;
            return <section key={line.variantId} className={styles.purchaseLine}>
              <div className={styles.purchaseLineHeading}><div><strong>{line.sku}</strong><small>Ordered {line.ordered} · Accepted {line.good} · Damaged {line.damaged} · Remaining {outstanding}</small></div><span className={styles.purchaseStatus} data-state={outstanding === 0 ? "complete" : line.good + line.damaged > 0 ? "partial" : "pending"}>{outstanding === 0 ? "Complete" : line.good + line.damaged > 0 ? "In progress" : "Not received"}</span></div>
              {receive && outstanding > 0 && <form className={`store-form ${styles.receiptForm}`} onSubmit={e => {
                const fields = new FormData(e.currentTarget);
                const good = Number(fields.get("good")); const damaged = Number(fields.get("damaged"));
                if (good + damaged < 1) { e.preventDefault(); setError("Enter at least one accepted or damaged unit to record this delivery."); return; }
                if (good + damaged > outstanding) { e.preventDefault(); setError(`The accepted and damaged quantities together cannot exceed the ${outstanding} units still outstanding.`); return; }
                submit(e, f => ({ action: "receipt", orderId: order.id, variantId: line.variantId, good: Number(f.get("good")), damaged: Number(f.get("damaged")) }), undefined, `${line.sku} delivery recorded.`);
              }}>
                <div className={styles.receiptIntro}><strong>Record delivered units</strong><span>{outstanding} unit{outstanding === 1 ? "" : "s"} still outstanding</span></div>
                <label>Accepted units<input name="good" type="number" min={0} max={outstanding} defaultValue={0} required /><small>Units added to available stock</small></label>
                <label>Damaged units<input name="damaged" type="number" min={0} max={outstanding} defaultValue={0} required /><small>Units excluded from stock</small></label>
                <button className="primary" disabled={busy}>{busy ? "Saving…" : "Record delivery"}</button>
              </form>}
            </section>;
          })}
          </div></details>;
      })}
      </section>
      <section className={`${styles.sectionBody} ${styles.index}`} hidden={view !== "history"}>
      <div className={styles.indexHeader}><h2>Stock movement history</h2></div>
      <AdminTablePages headings={["Date","SKU","Movement","Quantity","Reason","Staff","Reference"]} empty="No stock movements yet."
        rows={data.movements.map(row => <tr key={row.id}><td>{row.createdAt}</td><td>{row.sku}</td><td>{row.kind.replaceAll("_", " ")}</td><td>{row.quantity}</td><td>{row.reason}</td><td>{row.actor ?? "Unavailable"}</td><td>{row.referenceId?.slice(0, 8) ?? "—"}</td></tr>)} />
      </section>
    </>}
  </Wrapper>;
}
