"use client";

import { CustomerOrderDetails } from "./customer-order-details";
import { CalendarDays, Check, Download, Eye, X } from "lucide-react";
import { useEffect, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import type { DeliveryProfile, StoreAddress, StoreOrderView } from "@/lib/store";
import { request, message } from "./request";
import Link from "next/link";
import styles from "@/app/(storefront)/account/account-dashboard.module.css";
import { StorePopup } from "./store-popup";
import { addressCountries, addressLocations } from "@/lib/address-location-options";
import { ADDRESS_PHONE_LENGTH, isValidAddressPhone, normalizeAddressPhone, sanitizePhoneInput } from "@/lib/phone-validation";
import { AddressDropdown } from "./address-dropdown";
import { PasswordInput } from "./password-input";
import { SuccessToast } from "./success-toast";

export function AccountReviewLinks() {
  const [orders,setOrders]=useState<StoreOrderView[]|null>(null);const [error,setError]=useState("");
  useEffect(()=>{request<{orders:StoreOrderView[]}>('/api/account/orders').then(data=>setOrders(data.orders)).catch(issue=>setError(message(issue)));},[]);
  if(error)return <p className="error" role="alert">{error}</p>;
  if(!orders)return <p role="status">Loading eligible purchases…</p>;
  const eligible=new Map<string,{orderItemId:string;productId:string;productName:string;orderNumber:string}>();
  for(const order of orders)if(order.paymentStatus==="PAID"&&order.fulfillmentStatus==="DELIVERED")for(const item of order.items)
    if(!eligible.has(item.id))eligible.set(item.id,{orderItemId:item.id,productId:item.productId,productName:item.productName,orderNumber:order.orderNumber});
  if(!eligible.size)return <div><p className="muted">Verified reviews are available after a paid purchase has been delivered.</p><Link className="secondary" href="/shop">Browse the collection</Link></div>;
  return <div className="order-popup-list"><p className="muted">Choose a delivered purchase. We’ll open its review form.</p>{[...eligible.values()].map(item=><Link className="panel" key={item.orderItemId} href={`/shop?product=${encodeURIComponent(item.productId)}&review=1&orderItem=${encodeURIComponent(item.orderItemId)}#collection`}><strong>{item.productName}</strong><small>Order {item.orderNumber} · Write or update review</small></Link>)}</div>;
}

export function AccountDetails({ name, email }: { name: string; email: string }) {
  const router = useRouter();
  const [profile, setProfile] = useState<{ name: string; email: string; phone: string } | null>(null);
  const [error, setError] = useState("");
  const [toast, setToast] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => { request<{ user: { name: string; email: string; phone: string } }>("/api/account/settings").then(data => setProfile(data.user)).catch(issue => setError(message(issue))); }, []);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setBusy(true); setError(""); setToast("");
    try {
      const fields = Object.fromEntries(new FormData(event.currentTarget));
      const result = await request<{ user: { name: string; email: string; phone: string } }>("/api/account/settings", {
        method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ section: "profile", ...fields }),
      });
      setProfile(result.user); setToast("Account details saved."); router.refresh();
    } catch (issue) { setError(message(issue)); } finally { setBusy(false); }
  }
  return <form className={`popup-password settings-form ${styles.accountDetailsForm}`} onSubmit={submit}>
    <div className={styles.accountFields}>
      <label>Full name<input name="name" autoComplete="name" defaultValue={profile?.name ?? name} minLength={2} maxLength={100} required /></label>
      <label>Sign-in email<input name="email" type="email" autoComplete="email" defaultValue={profile?.email ?? email} maxLength={254} required /></label>
      <label>Phone number<input name="phone" type="tel" inputMode="numeric" pattern="[0-9]{10}" autoComplete="tel" defaultValue={profile?.phone ?? ""} maxLength={10} onInput={sanitizePhoneInput} /><small>Optional · enter 10 digits.</small></label>
      <label>Current password<PasswordInput name="currentPassword" autoComplete="current-password" maxLength={200} /><small className={styles.fieldHint}>Only needed when changing email</small></label>
    </div>
    {error && <p className="error" role="alert">{error}</p>}
    <SuccessToast message={toast} onDismiss={() => setToast("")} />
    <button className="primary" disabled={busy}>{busy ? "Saving…" : "Save changes"}</button>
  </form>;
}

export function DeliverySettings({ name }: { name: string }) {
  const [record, setRecord] = useState<{ delivery: DeliveryProfile | null }>();
  const [error, setError] = useState("");
  const [removing, setRemoving] = useState(false);
  const [formVersion, setFormVersion] = useState(0);
  const [toast, setToast] = useState("");
  useEffect(() => {
    const controller = new AbortController();
    request<{ delivery: DeliveryProfile | null }>("/api/account/settings", { signal: controller.signal })
      .then(setRecord).catch(issue => { if (!controller.signal.aborted) setError(message(issue)); });
    return () => controller.abort();
  }, []);

  async function remove() {
    setRemoving(true);
    setError("");
    try {
      setRecord(await request("/api/account/settings", { method: "DELETE" }));
      setFormVersion(value => value + 1);
      setToast("Saved address removed.");
    }
    catch (issue) { setError(message(issue)); }
    finally { setRemoving(false); }
  }

  return <>
    <SuccessToast message={toast} onDismiss={() => setToast("")} />
    <p className="muted">Save a default address to fill in your delivery details at checkout.</p>
    {error && <p className="error" role="alert">{error}</p>}
    {!record && !error && <p role="status">Loading delivery details…</p>}
    {record && <SettingsForm key={formVersion} section="delivery" saved={setRecord}>
      <label>Recipient<input name="customerName" autoComplete="name" defaultValue={record.delivery?.customerName ?? name} minLength={2} maxLength={100} required /></label>
      <label>Phone<input type="tel" name="phone" inputMode="numeric" pattern="[0-9]{10}" autoComplete="tel" defaultValue={record.delivery?.phone} maxLength={10} onInput={sanitizePhoneInput} required /><small>Enter all 10 digits.</small></label>
      <label>Address<textarea name="addressLine1" autoComplete="street-address" defaultValue={record.delivery?.addressLine1} minLength={5} maxLength={300} required /></label>
      <label>City<input name="city" autoComplete="address-level2" defaultValue={record.delivery?.city} minLength={2} maxLength={100} required /></label>
    </SettingsForm>}
    {record?.delivery && <button type="button" className="secondary delivery-remove" disabled={removing} onClick={() => void remove()}>Remove saved address</button>}
  </>;
}

type AddressBookResponse = { addresses: StoreAddress[] };
const emptyAddress = { label: "Home", recipientName: "", phone: "", addressLine1: "", addressLine2: "", city: "", district: "", province: "", postalCode: "", country: "Sri Lanka", isDefaultShipping: false, isDefaultBilling: false };
export function AddressBook({ name }: { name: string }) {
  const [addresses, setAddresses] = useState<StoreAddress[] | null>(null);
  const [editing, setEditing] = useState<StoreAddress | null>(null);
  const [error, setError] = useState(""); const [status, setStatus] = useState(""); const [busy, setBusy] = useState(false);
  const [location, setLocation] = useState({ country: "Sri Lanka", province: "", district: "", city: "" });
  const [phone, setPhone] = useState("");
  const [toast, setToast] = useState("");
  useEffect(() => { if (!toast) return; const timer = window.setTimeout(() => setToast(""), 4500); return () => window.clearTimeout(timer); }, [toast]);
  useEffect(() => { request<AddressBookResponse>("/api/account/addresses").then(data => setAddresses(data.addresses)).catch(issue => setError(message(issue))); }, []);
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setError(""); setStatus("");
    if (!isValidAddressPhone(phone)) { setError("Enter a valid 10-digit phone number."); return; }
    if (!location.city.trim()) { setError("Select a city for this address."); return; }
    setBusy(true);
    try {
      const fields = Object.fromEntries(new FormData(event.currentTarget));
      const body = { ...fields, phone, country: location.country, province: location.province, district: location.district, city: location.city, isDefaultShipping: fields.isDefaultShipping === "on", isDefaultBilling: fields.isDefaultBilling === "on" };
      const existingId = editing?.id;
      const result = await request<{ address: StoreAddress }>(existingId ? `/api/account/addresses/${existingId}` : "/api/account/addresses", {
        method: existingId ? "PATCH" : "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
      });
      setAddresses(current => existingId ? current?.map(item => item.id === result.address.id ? result.address : item) ?? [result.address] : [...(current ?? []), result.address]);
      setEditing(null); setStatus("Address saved."); setToast("Address saved.");
    } catch (issue) { setError(message(issue)); } finally { setBusy(false); }
  }
  async function remove(id: string) {
    if (!window.confirm("Delete this saved address?")) return;
    try { const result = await request<AddressBookResponse>(`/api/account/addresses/${id}`, { method: "DELETE" }); setAddresses(result.addresses); }
    catch (issue) { setError(message(issue)); }
  }
  const draft = editing ?? ({ ...emptyAddress, recipientName: name } as unknown as StoreAddress);
  const addressFields = ["label", "recipientName", "phone", "country", "addressLine1", "addressLine2", "city", "district", "province", "postalCode"] as const;
  const addressLabels: Record<(typeof addressFields)[number], string> = { label: "Address label", recipientName: "Recipient name", phone: "Phone number", addressLine1: "Address line 1", addressLine2: "Address line 2 (optional)", city: "City", district: "District", province: "Province", postalCode: "Postal code", country: "Country" };
  const locations = addressLocations[location.country];
  const provinces = Object.keys(locations?.provinces ?? {});
  const districts = Object.keys(locations?.provinces[location.province] ?? {});
  const allDistricts = Object.values(locations?.provinces ?? {}).flatMap(items => Object.keys(items));
  const districtOptions = location.province ? districts : allDistricts;
  const cities = locations?.provinces[location.province]?.[location.district] ?? [];
  function openAddress(value: StoreAddress) {
    const selectedCountry = addressLocations[value.country] ? value.country : "Sri Lanka";
    const countryLocations = addressLocations[selectedCountry];
    const located = Object.entries(countryLocations.provinces).flatMap(([province, items]) => Object.entries(items).map(([district, cities]) => ({ province, district, cities })))
      .find(item => item.province === value.province && item.district === value.district)
      ?? Object.entries(countryLocations.provinces).flatMap(([province, items]) => Object.entries(items).map(([district, cities]) => ({ province, district, cities })))
        .find(item => item.district === value.district || item.cities.includes(value.city));
    setEditing(value);
    setPhone(normalizeAddressPhone(value.phone ?? ""));
    setLocation({ country: selectedCountry, province: value.province || located?.province || "", district: value.district || located?.district || "", city: value.city ?? "" });
    setStatus(""); setError("");
  }
  return <div className="address-book">
    {error && <p className="error" role="alert">{error}</p>}{status && <p className="ready" role="status">{status}</p>}
    {toast && <div className="product-cart-toast" role="status" aria-live="polite" aria-atomic="true"><span className="product-cart-toast-icon"><Check size={16} aria-hidden="true" /></span><span>{toast}</span><button type="button" className="product-cart-toast-dismiss" aria-label="Dismiss notification" onClick={() => setToast("")}><X size={15} aria-hidden="true" /></button></div>}
    {!addresses && !error && <p role="status">Loading addresses…</p>}
    <div className="address-book-heading"><div><h3>Saved addresses</h3><p>Manage where your FITORA orders are delivered.</p></div><button className="primary" type="button" onClick={() => { setPhone(""); setLocation({ country: "Sri Lanka", province: "", district: "", city: "" }); setEditing({ ...emptyAddress, recipientName: name } as unknown as StoreAddress); setStatus(""); setError(""); }}>Add address</button></div>
    {addresses?.length === 0 && <p className="muted">No saved addresses yet.</p>}
    {addresses?.map(address => <article className="panel address-card" key={address.id}><div><strong>{address.label}</strong>{address.isDefaultShipping ? <small> · Default shipping</small> : null}{address.isDefaultBilling ? <small> · Default billing</small> : null}</div>
      <p>{address.recipientName} · {address.phone}<br />{address.addressLine1}{address.addressLine2 && <><br />{address.addressLine2}</>}<br />{address.city}{address.district && `, ${address.district}`}{address.province && `, ${address.province}`} {address.postalCode}</p>
      <div className="actions"><button className="secondary" onClick={() => openAddress(address)}>Edit</button><button className="secondary" onClick={() => void remove(address.id)}>Delete</button></div>
    </article>)}
    {editing && <StorePopup title={addresses?.some(item => item.id === editing.id) ? "Edit address" : "Add address"} close={() => setEditing(null)}>
      <form className="store-form address-form" onSubmit={save}>
        <p className="muted">Add the delivery details for this address. Fields marked required must be completed.</p>
        <div className="address-form-grid">{addressFields.map(field => {
          const required = field === "recipientName" || field === "phone" || field === "addressLine1" || field === "city";
          if (field === "country") return <label key={field}><span className="address-field-label">Country</span><AddressDropdown name="country" value={location.country} options={[...new Set([...addressCountries, location.country])]} placeholder="Select country" onChange={country => setLocation({ country, province: "", district: "", city: "" })} /></label>;
          if (field === "province") return <label key={field}><span className="address-field-label">Province</span><AddressDropdown name="province" value={location.province} options={[...new Set([...provinces, ...(location.province && !provinces.includes(location.province) ? [location.province] : [])])]} placeholder="Select province" disabled={!provinces.length} onChange={province => setLocation(current => ({ ...current, province, district: "", city: "" }))} /></label>;
          if (field === "district") return <label key={field}><span className="address-field-label">District</span><AddressDropdown name="district" value={location.district} options={[...new Set([...districtOptions, ...(location.district && !districtOptions.includes(location.district) ? [location.district] : [])])]} placeholder="Select district" disabled={!allDistricts.length} onChange={district => {
            const province = location.province && locations?.provinces[location.province]?.[district] ? location.province : provinces.find(item => locations?.provinces[item]?.[district]) ?? "";
            setLocation(current => ({ ...current, province, district, city: "" }));
          }} /></label>;
          if (field === "city") return <label key={field}><span className="address-field-label">City <em aria-hidden="true">*</em></span><AddressDropdown name="city" value={location.city} options={[...new Set([...cities, ...(location.city && !cities.includes(location.city) ? [location.city] : [])])]} placeholder="Select city" disabled={!cities.length} onChange={city => setLocation(current => ({ ...current, city }))} /></label>;
          if (field === "phone") return <label key={field}><span className="address-field-label">Phone number <em aria-hidden="true">*</em></span><input name="phone" type="tel" inputMode="numeric" autoComplete="tel" value={phone} maxLength={ADDRESS_PHONE_LENGTH} minLength={ADDRESS_PHONE_LENGTH} pattern="[0-9]{10}" aria-invalid={!!phone && !isValidAddressPhone(phone)} aria-describedby="address-phone-hint" onChange={event => setPhone(normalizeAddressPhone(event.target.value))} required /><small id="address-phone-hint" className={`address-phone-hint${phone && !isValidAddressPhone(phone) ? " is-invalid" : ""}`}>{phone && !isValidAddressPhone(phone) ? "Enter all 10 digits." : `${phone.length}/${ADDRESS_PHONE_LENGTH} digits`}</small></label>;
          return <label key={field}><span className="address-field-label">{addressLabels[field]}{required && <em aria-hidden="true"> *</em>}</span><input name={field} autoComplete={field === "recipientName" ? "name" : field === "addressLine1" ? "street-address" : undefined} defaultValue={draft[field] as string} required={required} /></label>;
        })}</div>
        <div className="address-form-options"><label className="check-label"><input name="isDefaultShipping" type="checkbox" defaultChecked={!!draft.isDefaultShipping} /> Default shipping address</label><label className="check-label"><input name="isDefaultBilling" type="checkbox" defaultChecked={!!draft.isDefaultBilling} /> Default billing address</label></div>
        <div className="actions"><button className="primary" disabled={busy}>{busy ? "Saving…" : "Save address"}</button><button type="button" className="secondary" onClick={() => setEditing(null)}>Cancel</button></div>
      </form>
    </StorePopup>}
  </div>;
}

export function AccountSecuritySettings({ onDeactivated }: { onDeactivated: () => void }) {
  const [error, setError] = useState(""); const [busy, setBusy] = useState(false);
  async function deactivate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!window.confirm("Deactivate your FITORA account? Your orders and fitting data will be retained, but you will be signed out.")) return;
    setBusy(true); setError("");
    try { const fields = Object.fromEntries(new FormData(event.currentTarget)); await request("/api/account/deactivate", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ password: fields.password }) }); onDeactivated(); }
    catch (issue) { setError(message(issue)); setBusy(false); }
  }
  return <div className="account-security"><p className="muted">Deactivate your account if you no longer want to shop with FITORA. Existing order and fitting records are retained securely.</p>
    <form className="store-form" onSubmit={deactivate}><label>Current password<PasswordInput name="password" autoComplete="current-password" maxLength={200} required /></label><button className="secondary" disabled={busy}>{busy ? "Deactivating…" : "Deactivate account"}</button></form>
    {error && <p className="error" role="alert">{error}</p>}
  </div>;
}

export function TryOnHistory() {
  const [history, setHistory] = useState<{ id: string; productName: string; status: string; errorMessage: string | null; createdAt: string; image: string | null }[] | null>(null);
  const [error, setError] = useState("");
  const [preview, setPreview] = useState<NonNullable<typeof history>[number] | null>(null);
  useEffect(() => { request<{ history: typeof history }>("/api/account/try-ons").then(data => setHistory(data.history)).catch(issue => setError(message(issue))); }, []);
  if (error) return <p className="error" role="alert">{error}</p>;
  if (!history) return <p role="status">Loading try-on history…</p>;
  if (!history.length) return <p className="muted">Your completed try-ons will appear here.</p>;
  return <>
    <div className="try-on-history-list">{history.map(item => <article className="try-on-history-card" key={item.id}>
      <div className="try-on-history-preview" aria-hidden="true">{item.image
        ? <img src={item.image} alt="" loading="lazy" />
        : <span><Eye size={21} /></span>}</div>
      <div className="try-on-history-content">
        <div className="try-on-history-heading"><strong>{item.productName}</strong><span className="try-on-history-status" data-status={item.status.toLowerCase()}>{item.status.replaceAll("_", " ")}</span></div>
        <p className="try-on-history-date"><CalendarDays size={14} aria-hidden="true" />{new Intl.DateTimeFormat("en-LK", { dateStyle: "medium", timeStyle: "short" }).format(new Date(item.createdAt))}</p>
        {item.errorMessage && <p className="try-on-history-error" role="status">{item.errorMessage}</p>}
        {item.image ? <div className="try-on-history-actions">
          <button className="secondary" type="button" onClick={() => setPreview(item)}><Eye size={15} aria-hidden="true" />View preview</button>
          <a className="secondary" href={`/api/try-on/${item.id}?download=1`}><Download size={15} aria-hidden="true" />Download PNG</a>
        </div> : <p className="try-on-history-unavailable">Preview unavailable for this try-on.</p>}
      </div>
    </article>)}</div>
    {preview?.image && <StorePopup title={preview.productName} close={() => setPreview(null)}>
      <div className="try-on-preview-viewer">
        <p>Saved virtual try-on preview</p>
        <img src={preview.image} alt={`Virtual try-on preview for ${preview.productName}`} />
        <a className="primary" href={`/api/try-on/${preview.id}?download=1`}><Download size={16} aria-hidden="true" />Download image</a>
      </div>
    </StorePopup>}
  </>;
}

function SettingsForm({ section, saved, children }: {
  section: "delivery" | "profile";
  saved: (value: { delivery: DeliveryProfile | null }) => void;
  children: React.ReactNode;
}) {
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [toast, setToast] = useState("");
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true); setToast("");
    setError("");
    try {
      const fields = Object.fromEntries(new FormData(event.currentTarget));
      saved(await request("/api/account/settings", {
        method: "PATCH", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ section, ...fields }),
      }));
      setToast("Changes saved.");
    } catch (issue) { setError(message(issue)); }
    finally { setBusy(false); }
  }
  return <form className="popup-password settings-form" onSubmit={submit}>
    {children}
    {error && <p className="error" role="alert">{error}</p>}
    <SuccessToast message={toast} onDismiss={() => setToast("")} />
    <button className="primary" disabled={busy}>{busy ? "Saving…" : "Save changes"}</button>
  </form>;
}

export function OrderHistory() {
  const [orders, setOrders] = useState<StoreOrderView[]>();
  const [error, setError] = useState("");
  useEffect(() => {
    const controller = new AbortController();
    request<{ orders: StoreOrderView[] }>("/api/account/orders", { signal: controller.signal })
      .then(data => setOrders(data.orders))
      .catch(issue => { if (!controller.signal.aborted) setError(message(issue)); });
    return () => controller.abort();
  }, []);
  if (error) return <p className="error" role="alert">{error}</p>;
  if (!orders) return <p role="status">Loading orders…</p>;
  if (!orders.length) return <div className="account-empty"><strong>No orders yet</strong><p>Your orders will appear here after checkout.</p></div>;
  const status = (value: string) => value.toLowerCase().replaceAll("_", " ");
  const money = new Intl.NumberFormat("en-LK", { style: "currency", currency: "LKR", maximumFractionDigits: 0 });
  return <div className="account-order-list">{orders.map(order => <article className="account-order-card" key={order.id}>
    <header><div><span>ORDER</span><strong>{order.orderNumber}</strong><time dateTime={order.createdAt}>{new Intl.DateTimeFormat("en-LK", { dateStyle: "medium" }).format(new Date(`${order.createdAt.replace(" ", "T")}Z`))}</time></div><span className={`account-order-status${order.orderStatus === "CANCELLED" ? " is-cancelled" : ""}`}>{status(order.orderStatus)}</span></header>
    <ul className="account-order-items">{order.items.map((item, index) => <li key={`${item.sku}-${index}`}><span><strong>{item.productName}</strong><small>{item.size} · {item.color} · Qty {item.quantity}</small></span><strong>{money.format(item.lineTotal)}</strong></li>)}</ul>
    <footer><div><span>Delivery · {status(order.fulfillmentStatus)}</span><span>Payment · {status(order.paymentStatus)}</span></div><strong>{money.format(order.total)}</strong></footer>
    <CustomerOrderDetails id={order.id} />
  </article>)}</div>;
}
