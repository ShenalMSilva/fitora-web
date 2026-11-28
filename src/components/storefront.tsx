"use client";
import { searchScore } from "@/lib/searching-algorithm";
import { colourHex, colourSwatch } from "@/lib/color-swatch";

import { CustomerOrderDetails } from "./customer-order-details";

import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState, type CSSProperties, type FormEvent, type KeyboardEvent } from "react";
import { Check, ChevronDown } from "lucide-react";
import { checkoutShipping, type ShippingMethod, type ShippingRate } from "@/lib/checkout-shipping";
import type { StoreAddress, DeliveryProfile } from "@/lib/store";
import type { StaffTask, StaffActivity } from "./staff-workspace";
import { message, request } from "./request";
import { PasswordInput } from "./password-input";
import { passwordValidationError, sanitizePhoneInput } from "@/lib/phone-validation";
import type { ProfileView, Size } from "@/lib/catalogue";
import { Settings } from "./settings";
import { AdminRecordDialog } from "./admin-record-dialog";
import { AddressDropdown } from "./address-dropdown";
import { SuccessToast } from "./success-toast";
import { AdminTablePages } from "./admin-table-pages";
import adminStyles from "./fulfillment-panel.module.css";

const money = new Intl.NumberFormat("en-LK", { style: "currency", currency: "LKR", maximumFractionDigits: 0 });
async function requestJson(url: string, init?: RequestInit) {
  const response = await fetch(url, { ...init, headers: { "Content-Type": "application/json", ...init?.headers } });
  const body = await response.json();
  if (!response.ok) throw new Error(body.error || "The request could not be completed.");
  return body;
}

type Cart = { items: { cartItemId: string; variantId: string; sku: string; quantity: number; size: string; color: string; price: number;
  available: number; name: string; imagePath: string; productId: string;
  variants: { id: string; sku: string; size: string; color: string; price: number; available: number }[] }[];
  itemCount: number; subtotal: number; discount: number; shipping: number; total: number; guest?: boolean };
function announceCartCount(count: number) { window.dispatchEvent(new CustomEvent("fitora:cart-count", { detail: count })); }

function CartVariantSelect({ label, value, options, disabled, onChange }: {
  label: string; value: string; options: { value: string; label: string; disabled?: boolean }[]; disabled?: boolean; onChange: (value: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const selected = options.find(option => option.value === value);
  useEffect(() => {
    if (!open) return;
    function dismiss(event: PointerEvent) { if (root.current && !root.current.contains(event.target as Node)) setOpen(false); }
    function escape(event: globalThis.KeyboardEvent) { if (event.key === "Escape") { setOpen(false); trigger.current?.focus(); } }
    document.addEventListener("pointerdown", dismiss);
    document.addEventListener("keydown", escape);
    return () => { document.removeEventListener("pointerdown", dismiss); document.removeEventListener("keydown", escape); };
  }, [open]);
  useEffect(() => {
    if (open) menu.current?.querySelector<HTMLButtonElement>('.cart-variant-option[aria-selected="true"]:not(:disabled)')?.focus();
  }, [open]);
  function moveFocus(event: KeyboardEvent<HTMLButtonElement>) {
    if (!menu.current || !["ArrowDown", "ArrowUp", "Home", "End"].includes(event.key)) return;
    event.preventDefault();
    const choices = Array.from(menu.current.querySelectorAll<HTMLButtonElement>(".cart-variant-option:not(:disabled)"));
    const current = choices.indexOf(document.activeElement as HTMLButtonElement);
    const next = event.key === "Home" ? 0 : event.key === "End" ? choices.length - 1
      : (current + (event.key === "ArrowDown" ? 1 : -1) + choices.length) % choices.length;
    choices[next]?.focus();
  }
  return <div className={`cart-variant-picker${open ? " is-open" : ""}`} ref={root}>
    <span className="cart-variant-label">{label}</span>
    <button ref={trigger} type="button" className="cart-variant-trigger" aria-haspopup="listbox" aria-expanded={open} disabled={disabled}
      onClick={() => setOpen(value => !value)} onKeyDown={event => { if (event.key === "ArrowDown" && !open) { event.preventDefault(); setOpen(true); } }}>
      <span>{selected?.label ?? value}</span><ChevronDown aria-hidden="true" />
    </button>
    {open && <div className="cart-variant-menu" ref={menu} role="listbox" aria-label={`Choose ${label.toLowerCase()}`}>
      {options.map(option => <button key={option.value} type="button" role="option" aria-selected={option.value === value} disabled={option.disabled}
        onKeyDown={moveFocus} className={`cart-variant-option${option.value === value ? " is-selected" : ""}`} onClick={() => { onChange(option.value); setOpen(false); trigger.current?.focus(); }}>
        <span>{option.label}</span>{option.value === value && <Check aria-hidden="true" />}
      </button>)}
    </div>}
  </div>;
}

export function CartPage({ embedded = false, onCheckout, onCountChange }: { embedded?: boolean; onCheckout?: () => void; onCountChange?: (count: number) => void }) {
  const [cart, setCart] = useState<Cart | null>(null); const [error, setError] = useState("");
  const [updating, setUpdating] = useState("");
  function acceptCart(next: Cart) { setCart(next); onCountChange?.(next.itemCount); announceCartCount(next.itemCount); setError(""); }
  useEffect(() => {
    let active = true;
    requestJson("/api/cart").then((data: Cart) => { if (active) {
      setCart(data); onCountChange?.(data.itemCount); announceCartCount(data.itemCount); setError("");
    } })
      .catch(issue => { if (active) setError(message(issue)); });
    return () => { active = false; };
  }, [onCountChange]);
  async function change(itemId: string, quantity: number) {
    setUpdating(itemId);
    try { acceptCart(await requestJson("/api/cart", { method: "PATCH", body: JSON.stringify({ itemId, quantity }) })); }
    catch (issue) { setError(message(issue)); }
    finally { setUpdating(""); }
  }
  async function remove(itemId: string) {
    setUpdating(itemId);
    try { acceptCart(await requestJson(`/api/cart?item=${encodeURIComponent(itemId)}`, { method: "DELETE" })); }
    catch (issue) { setError(message(issue)); }
    finally { setUpdating(""); }
  }
  async function changeVariant(itemId: string, variantId: string) {
    setUpdating(itemId);
    try { acceptCart(await requestJson("/api/cart", { method: "PATCH", body: JSON.stringify({ itemId, variantId }) })); }
    catch (issue) { setError(message(issue)); }
    finally { setUpdating(""); }
  }
  async function retryLoad() {
    setError(""); setCart(null);
    try { acceptCart(await requestJson("/api/cart")); }
    catch (issue) { setError(message(issue)); }
  }
  function variantFor(item: Cart["items"][number], field: "size" | "color", value: string) {
    const matches = item.variants.filter(option => option[field] === value && option.available >= item.quantity);
    return matches.find(option => field === "size" ? option.color === item.color : option.size === item.size) ?? matches[0];
  }
  const Container = embedded ? "section" : "main";
  const freeDeliveryRemaining = cart ? Math.max(0, 10_000 - cart.subtotal) : 0;
  return <Container className={embedded ? "popup-cart" : "shell content-page"} aria-label="Shopping cart">{!embedded && <h1>Shopping cart</h1>}
    {error && <div className="error cart-error" role="alert"><span>{error} {error.includes("Sign in") && <Link href="/login">Sign in</Link>}</span>{!error.includes("Sign in") && <button className="secondary" type="button" onClick={() => void retryLoad()}>Try again</button>}</div>}
    {cart && (cart.items.length ? <div className="cart-layout"><section className="cart-items" aria-label="Items in your bag">
      <div className="cart-items-heading"><div><h3>Your items</h3><p>{cart.itemCount} {cart.itemCount === 1 ? "piece" : "pieces"} in your bag</p></div><Link href="/shop" onClick={onCheckout}>Continue shopping</Link></div>
      {cart.items.map(item => <article className={`cart-item${updating === item.cartItemId ? " is-updating" : ""}`} key={item.cartItemId} aria-busy={updating === item.cartItemId}>
        <Link className="cart-item-image" href={`/shop?product=${encodeURIComponent(item.productId)}#collection`} onClick={onCheckout} aria-label={`View ${item.name}`}>
          <Image unoptimized width={110} height={138} src={item.imagePath} alt={item.name} />
        </Link>
        <div className="cart-item-body"><div className="cart-item-title"><Link href={`/shop?product=${encodeURIComponent(item.productId)}#collection`} onClick={onCheckout}><strong>{item.name}</strong></Link><span>{money.format(item.price)} each</span></div>
          <span className="cart-item-sku">Style code · {item.sku}</span>
          <span className={`cart-stock${item.available <= 3 ? " is-low" : ""}`}>{item.available > 0 ? `${item.available} available` : "Out of stock"}</span>
          <div className="cart-variant-selectors">
            <CartVariantSelect label="Size" value={item.size} disabled={updating === item.cartItemId} options={[...new Set(item.variants.map(option => option.size))].map(size => {
              const option = variantFor(item, "size", size); return { value: size, label: `${size}${option && option.available < item.quantity ? ` · ${option.available} left` : ""}`, disabled: !option };
            })} onChange={value => { const option = variantFor(item, "size", value); if (option) void changeVariant(item.cartItemId, option.id); }} />
            <CartVariantSelect label="Colour" value={item.color} disabled={updating === item.cartItemId} options={[...new Set(item.variants.map(option => option.color))].map(color => {
              const option = variantFor(item, "color", color); return { value: color, label: `${color}${option && option.available < item.quantity ? ` · ${option.available} left` : ""}`, disabled: !option };
            })} onChange={value => { const option = variantFor(item, "color", value); if (option) void changeVariant(item.cartItemId, option.id); }} />
          </div>
          <div className="cart-item-actions"><div className="cart-quantity" aria-label={`Quantity for ${item.name}`}>
            <button type="button" disabled={updating === item.cartItemId || item.quantity <= 1} onClick={() => void change(item.cartItemId, item.quantity - 1)} aria-label={`Reduce ${item.name} quantity`}>−</button>
            <span aria-live="polite" aria-atomic="true">{item.quantity}</span>
            <button type="button" disabled={updating === item.cartItemId || item.quantity >= Math.min(item.available, 20)} onClick={() => void change(item.cartItemId, item.quantity + 1)} aria-label={`Increase ${item.name} quantity`}>+</button>
          </div><button className="cart-remove" type="button" disabled={updating === item.cartItemId} onClick={() => void remove(item.cartItemId)}>Remove</button></div>
          {updating === item.cartItemId && <span className="cart-updating" role="status">Updating…</span>}
        </div><strong className="cart-line-total">{money.format(item.price * item.quantity)}</strong>
      </article>)}
    </section>
      <aside className="panel cart-summary" aria-label="Order summary"><span className="cart-summary-eyebrow">FITORA · YOUR BAG</span><h2>Order summary</h2><p><span>Subtotal</span><strong>{money.format(cart.subtotal)}</strong></p>
        {cart.discount > 0 && <p><span>Discount</span><strong>−{money.format(cart.discount)}</strong></p>}
        <p><span>Delivery</span><strong>{cart.shipping ? money.format(cart.shipping) : "Free"}</strong></p>
        <p className="summary-total"><span>Total</span><strong>{money.format(cart.total)}</strong></p>
        <div className="cart-delivery-note" role="status">{freeDeliveryRemaining > 0 ? <><span>Free delivery starts at <strong>LKR 10,000</strong>. Add <strong>{money.format(freeDeliveryRemaining)}</strong> in items to unlock it.</span><div className="cart-delivery-progress" role="progressbar" aria-label="Free delivery progress" aria-valuemin={0} aria-valuemax={10_000} aria-valuenow={Math.min(cart.subtotal, 10_000)}><span style={{ width: `${Math.min(cart.subtotal / 10_000 * 100, 100)}%` }} /></div></> : <span>Free delivery unlocked for this order.</span>}</div>
        {cart.total > 0 ? cart.guest ? <Link className="primary cart-checkout" href="/login?next=%2Fcheckout" onClick={onCheckout}>Sign in to checkout</Link>
          : embedded ? <button className="primary cart-checkout" type="button" onClick={onCheckout}>Proceed to checkout</button>
            : <Link className="primary cart-checkout" href="/checkout" onClick={onCheckout}>Proceed to checkout</Link> : null}
        <small className="cart-secure-note">Secure checkout · Delivery options shown at checkout</small>
      </aside></div> : <div className="empty cart-empty"><span className="cart-empty-mark" aria-hidden="true">♡</span><h2>Your bag is waiting.</h2><p className="muted">Explore the collection and add a style you love.</p><Link className="primary" href="/shop" onClick={onCheckout}>Explore the collection</Link></div>)}
    {!cart && !error && <div className="cart-loading" role="status"><span /><span /><span />Loading your bag…</div>}
  </Container>;
}

type CheckoutConfig = { delivery?: DeliveryProfile; addresses: StoreAddress[]; signedIn: boolean; bankInstructions?: string; rates: ShippingRate[] };
export function CheckoutPage({ delivery: initialDelivery, addresses: initialAddresses = [], signedIn: initialSignedIn = true, bankInstructions: initialBankInstructions, rates: initialRates = [], embedded = false, onCheckoutBack, onCheckoutClose }: {
  delivery?: DeliveryProfile; addresses?: StoreAddress[]; signedIn?: boolean; bankInstructions?: string; rates?: ShippingRate[];
  embedded?: boolean; onCheckoutBack?: () => void; onCheckoutClose?: () => void;
}) {
  const [checkoutConfig, setCheckoutConfig] = useState<CheckoutConfig | null>(null);
  const [configLoading, setConfigLoading] = useState(embedded);
  const [configError, setConfigError] = useState("");
  const [configAttempt, setConfigAttempt] = useState(0);
  const [addressId, setAddressId] = useState(initialAddresses.find(address => address.isDefaultShipping)?.id ?? "");
  const [district, setDistrict] = useState("");
  const [shipping, setShipping] = useState<ShippingMethod>("STANDARD");
  const [payment, setPayment] = useState("COD");
  const [couponDraft, setCouponDraft] = useState(""); const [couponCode, setCouponCode] = useState("");
  const [promotionQuote, setPromotionQuote] = useState<{ subtotal:number; discount:number; shipping:number; total:number; promotion:{name:string;code:string;kind:string}|null }|null>(null);
  const [couponMessage, setCouponMessage] = useState("");
  const [error, setError] = useState(""); const [order, setOrder] = useState<{ orderNumber: string; total: number; discount:number; paymentStatus: string; paymentMethod: string } | null>(null);
  const [busy, setBusy] = useState(false); const [cart, setCart] = useState<Cart | null>(null);
  const idempotencyKey = useRef("");
  const delivery = checkoutConfig?.delivery ?? initialDelivery;
  const addresses = checkoutConfig?.addresses ?? initialAddresses;
  const rates = checkoutConfig?.rates ?? initialRates;
  const signedIn = checkoutConfig?.signedIn ?? initialSignedIn;
  const bankInstructions = checkoutConfig?.bankInstructions ?? initialBankInstructions;
  useEffect(() => {
    if (!embedded) return;
    let active = true;
    request<CheckoutConfig>("/api/checkout/config").then(result => {
      if (!active) return;
      setCheckoutConfig(result);
      const preferred = result.addresses.find(address => address.isDefaultShipping);
      setAddressId(preferred?.id ?? "");
      setDistrict(preferred?.district ?? "");
    }).catch(issue => { if (active) setConfigError(message(issue)); })
      .finally(() => { if (active) setConfigLoading(false); });
    return () => { active = false; };
  }, [embedded, configAttempt]);
  const refreshPromotionQuote = useCallback(async (code:string, method=shipping, selectedAddress=addressId, selectedDistrict=district) => {
    try {
      const result=await requestJson("/api/checkout/promotion", {method:"POST",body:JSON.stringify({code,shippingMethod:method,addressId:selectedAddress,district:selectedDistrict})});
      setPromotionQuote(result); setCouponMessage("");
    } catch(issue) { setPromotionQuote(null); if(code) setCouponMessage(message(issue)); }
  }, [shipping,addressId,district]);
  useEffect(() => {
    let active = true;
    requestJson("/api/cart").then(data => { if (active) { setCart(data); void refreshPromotionQuote(""); } }).catch(issue => { if (active) setError(message(issue)); });
    return () => { active = false; };
  }, [refreshPromotionQuote]);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setBusy(true); setError("");
    idempotencyKey.current ||= crypto.randomUUID();
    const form = new FormData(event.currentTarget);
    try {
      for (const field of ["customerName", "phone", "addressLine1", "city"]) {
        if (!form.has(field)) form.set(field, "");
      }
      form.set("addressId", addressId);
      form.set("couponCode", couponCode);
      form.set("idempotencyKey", idempotencyKey.current);
      const result = await request<{ order: NonNullable<typeof order> }>("/api/checkout", { method: "POST", body: form });
      setOrder(result.order); announceCartCount(0); if (!embedded) window.scrollTo({ top: 0, behavior: "smooth" });
    } catch (issue) { setError(message(issue)); setBusy(false); }
  }
  if (order && embedded) return <section className="checkout-complete"><span className="eyebrow">ORDER CONFIRMED</span><h1>Thanks for your order.</h1>
    <div className="panel"><p>Order <strong>{order.orderNumber}</strong> was saved. {order.paymentMethod === "SIMULATED" ? "Development payment simulated successfully." : order.paymentMethod === "COD" ? "Pay when your order arrives." : "Your bank transfer is awaiting verification."}</p>
      {order.discount>0&&<p>Discount saved <strong>{money.format(order.discount)}</strong></p>}
      <p className="summary-total">Total <strong>{money.format(order.total)}</strong></p><Link className="secondary" href="/account?section=orders" onClick={onCheckoutClose}>View my order</Link>
      <button className="primary" type="button" onClick={onCheckoutClose}>Continue shopping</button></div></section>;
  if (order) return <main className="shell content-page narrow"><span className="eyebrow">ORDER CONFIRMED</span><h1>Thanks for your order.</h1>
    <div className="panel"><p>Order <strong>{order.orderNumber}</strong> was saved. {order.paymentMethod === "SIMULATED" ? "Development payment simulated successfully." : order.paymentMethod === "COD" ? "Pay when your order arrives." : "Your bank transfer is awaiting verification."}</p>
      {order.discount>0&&<p>Discount saved <strong>{money.format(order.discount)}</strong></p>}
      <p className="summary-total">Total <strong>{money.format(order.total)}</strong></p><Link className="primary" href="/account?section=orders">View my order</Link></div></main>;
  if (embedded && configLoading) return <section className="checkout-loading" role="status"><span /><span /><span />Preparing your checkout…</section>;
  if (embedded && configError) return <section className="checkout-config-error" role="alert"><p>{configError}</p><button className="primary" type="button" onClick={() => { setConfigError(""); setConfigLoading(true); setConfigAttempt(value => value + 1); }}>Try again</button></section>;
  if (!signedIn) return <main className="shell content-page narrow"><span className="eyebrow">CHECKOUT</span><h1>Sign in to continue.</h1>
    <div className="panel"><p>Your guest cart will be saved and merged into your account when you sign in or create an account.</p>
      {cart && <p className="summary-total">Cart total <strong>{money.format(cart.total)}</strong></p>}
      <Link className="primary" href="/login?next=%2Fcheckout">Sign in to checkout</Link>
      <p className="muted">New to FITORA? <Link href="/register?next=%2Fcheckout">Create an account</Link></p>
      <Link href="/cart">Return to your cart</Link></div></main>;
  const shippingDistrict = addresses.find(address => address.id === addressId)?.district ?? district;
  const quote = (method: ShippingMethod) => checkoutShipping(cart?.subtotal ?? 0, method, rates, shippingDistrict);
  const alternate = shipping === "STANDARD" ? "EXPRESS" : "STANDARD";
  const selectedShipping = quote(shipping) === null && quote(alternate) !== null ? alternate : shipping;
  const deliveryCost = cart?.items.length ? (promotionQuote?.shipping ?? quote(selectedShipping)) : 0;
  function shippingLabel(method: ShippingMethod) {
    const cost = quote(method);
    return cost === null ? "Unavailable" : cost ? money.format(cost) : "Free";
  }
  const Container = embedded ? "section" : "main";
  return <Container className={embedded ? "checkout-embedded" : "shell content-page narrow"}>{!embedded && <><span className="eyebrow">CHECKOUT</span><h1>Delivery details</h1></>}
    {embedded && <div className="checkout-popup-intro"><span className="eyebrow">SECURE CHECKOUT</span><p>Delivery details</p><small>Review your order and tell us where to deliver it.</small></div>}
    <div className={embedded ? "checkout-modal-layout" : "checkout-page-layout"}>
    {cart && <aside className="panel checkout-summary"><h2>Order review <span>{cart.itemCount} {cart.itemCount === 1 ? "item" : "items"}</span></h2>
      <div className="checkout-review-items">{cart.items.map(item => <article className="checkout-review-item" key={item.cartItemId}>
        <Image src={item.imagePath} alt="" width={64} height={78} />
        <div><strong>{item.name}</strong><small>{item.size} · {item.color} · Qty {item.quantity}</small><b>{money.format(item.price * item.quantity)}</b></div>
      </article>)}</div>
      <p><span>Subtotal</span><strong>{money.format(cart.subtotal)}</strong></p>
      <p><span>Discount{promotionQuote?.promotion?` · ${promotionQuote.promotion.name}`:""}</span><strong>{money.format(promotionQuote?.discount ?? cart.discount)}</strong></p>
      <p><span>Delivery</span><strong>{deliveryCost === null ? "Unavailable" : deliveryCost ? money.format(deliveryCost) : "Free"}</strong></p>
      <p className="summary-total"><span>Total</span><strong>{money.format(promotionQuote?.total ?? (cart.subtotal - cart.discount + (deliveryCost ?? 0)))}</strong></p>
      <div className="checkout-assurance"><span aria-hidden="true">✓</span><p><strong>Secure checkout</strong><small>Stock and final totals are checked again when you place the order.</small></p></div>
      {embedded ? <button className="checkout-edit-cart" type="button" onClick={onCheckoutBack}>Edit cart</button> : <Link href="/cart">Edit cart</Link>}</aside>}
    <form className="store-form panel" onSubmit={submit}>
      {cart?.items.length === 0 && <p>Your cart is empty. <Link href="/shop">Continue shopping</Link></p>}
      <section className="coupon-entry" aria-label="Coupon code"><label>Coupon code<input value={couponDraft} onChange={event=>setCouponDraft(event.target.value)} placeholder="Enter a code" maxLength={32} /></label>
        <div className="button-row">{couponCode?<button className="secondary" type="button" onClick={()=>{setCouponCode("");setCouponDraft("");setCouponMessage("");void refreshPromotionQuote("");}}>Remove</button>:<button className="primary" type="button" disabled={!couponDraft.trim()} onClick={()=>{const code=couponDraft.trim().toUpperCase();setCouponCode(code);void refreshPromotionQuote(code);}}>Apply</button>}</div>
        {couponMessage&&<p className="error" role="alert">{couponMessage}</p>}{couponCode&&!couponMessage&&promotionQuote?.promotion&&<p role="status">{couponCode} applied.</p>}
        {promotionQuote?.promotion&&!couponCode&&<p role="status">{promotionQuote.promotion.name} applied automatically.</p>}</section>
      {addresses.length > 0 && <label className="checkout-field-full">Delivery address<select value={addressId} onChange={e => {setAddressId(e.target.value);void refreshPromotionQuote(couponCode,shipping,e.target.value,district);}}>
        <option value="">Enter a different address</option>
        {addresses.map(address => <option key={address.id} value={address.id}>{address.label} · {address.addressLine1}, {address.city}</option>)}
      </select></label>}
      {!addressId && <>
      <label className="checkout-field-half">Recipient name<input name="customerName" defaultValue={delivery?.customerName} autoComplete="name" minLength={2} maxLength={100} required /></label>
      <label className="checkout-field-half">Phone number<input name="phone" defaultValue={delivery?.phone} type="tel" inputMode="numeric" pattern="[0-9]{10}" autoComplete="tel" maxLength={10} onInput={sanitizePhoneInput} required /><small>Enter all 10 digits.</small></label>
      <label className="checkout-field-full">Delivery address<textarea name="addressLine1" defaultValue={delivery?.addressLine1} autoComplete="street-address" minLength={5} maxLength={300} required /></label>
      <label className="checkout-field-half">City<input name="city" defaultValue={delivery?.city} autoComplete="address-level2" minLength={2} maxLength={100} required /></label>
      <label className="checkout-field-half">District<input name="district" value={district} onChange={event => {setDistrict(event.target.value);void refreshPromotionQuote(couponCode,shipping,addressId,event.target.value);}} maxLength={100} /></label>
      </>}
      <label className="checkout-field-half">Shipping method<select name="shippingMethod" value={selectedShipping} onChange={e => {const method=e.target.value as ShippingMethod;setShipping(method);void refreshPromotionQuote(couponCode,method,addressId,district);}}>
        <option value="STANDARD" disabled={quote("STANDARD") === null}>Standard · {shippingLabel("STANDARD")}</option>
        <option value="EXPRESS" disabled={quote("EXPRESS") === null}>Express · {shippingLabel("EXPRESS")}</option>
      </select></label>
      <label className="checkout-field-half">Payment method<select name="paymentMethod" value={payment} onChange={e => setPayment(e.target.value)}>
        <option value="COD">Cash on delivery</option><option value="BANK_TRANSFER">Bank transfer · manual verification</option>
      </select></label>
      {payment === "BANK_TRANSFER" && <>
        <p className="muted checkout-field-full">{bankInstructions || "Contact FITORA for the bank transfer details before sending payment."}</p>
        <label className="checkout-field-full">Transfer proof (required, up to 2 MB)<input name="proof" type="file" accept="image/jpeg,image/png,image/webp" required /></label>
      </>}
      <label className="checkout-field-full">Delivery notes (optional)<textarea name="notes" maxLength={500} /></label>
      {payment === "BANK_TRANSFER" && <p className="muted checkout-field-full checkout-payment-note">Your order will be confirmed after the transfer is verified.</p>}
      <button className="primary checkout-field-full checkout-place-order" disabled={busy || !cart?.items.length || deliveryCost === null}>{busy ? "Placing order…" : "Place order"}</button>
      {error && <p className="error checkout-field-full" role="alert">{error} {error.includes("Sign in") && <Link href="/login">Sign in</Link>}</p>}
    </form>
    </div>
  </Container>;
}

export function AccountPanel() {
  const router = useRouter();
  const [user, setUser] = useState<{ name: string; email: string; role: string; canUseFittingProfile: boolean } | null>(null);
  const [fittingProfile, setFittingProfile] = useState<ProfileView | null>(null);
  const [showFittingSettings, setShowFittingSettings] = useState(false);
  const [orders, setOrders] = useState<Record<string, unknown>[]>([]); const [error, setError] = useState("");
  useEffect(() => { void (async () => {
    try { const session = await requestJson("/api/auth/me");
      if (!session.user) { router.replace("/login"); return; }
      setUser({ ...session.user, canUseFittingProfile: session.canUseFittingProfile });
      if (session.canUseFittingProfile) {
        try { const profile = await requestJson("/api/profile"); setFittingProfile(profile); } catch { /* The settings link remains available for retry. */ }
      }
      const data = await requestJson("/api/account/orders"); setOrders(data.orders); }
    catch (issue) { setError(message(issue)); }
  })(); }, [router]);
  async function logout() { await requestJson("/api/auth/logout", { method: "POST" }); router.replace("/"); }
  async function cancel(orderId: string) {
    if (!window.confirm("Cancel this unprocessed order? The reserved stock will be released.")) return;
    try { await requestJson(`/api/account/orders/${orderId}/cancel`, { method: "POST" });
      const data = await requestJson("/api/account/orders"); setOrders(data.orders); }
    catch (issue) { setError(message(issue)); }
  }
  return <main className="shell content-page"><span className="eyebrow">MY FITORA</span><h1>My account</h1>
    <nav className="account-nav" aria-label="Account sections">
      {(["Profile", "Addresses", "My orders", "Wishlist", "Try-on history", ["Fitting Profile", "Fitting settings"], "Reviews", "Notifications", "Support", "Change password", "Settings"] as const).map(item => {
        const label = Array.isArray(item) ? item[0] : item;
        const target = Array.isArray(item) ? item[1] : item;
        return <button key={label} className="secondary" onClick={() => window.dispatchEvent(new CustomEvent("fitora:account-panel", { detail: target }))}>{label}</button>;
      })}
      <a className="secondary" href="#customer-orders">Returns and exchanges</a>
    </nav>
    {user && <div className="account-heading"><div><strong>{user.name}</strong><p className="muted">{user.email}</p></div>
      <div className="actions">{user.role === "SUPER_ADMIN" || user.role === "ADMIN" ? <Link className="secondary" href="/admin">Store admin</Link>
        : user.role !== "CUSTOMER" && <Link className="secondary" href="/staff">Staff work</Link>}
        {user.canUseFittingProfile && <button className="secondary" onClick={() => setShowFittingSettings(true)}>Fitting profile settings</button>}
        <button className="secondary" onClick={() => void logout()}>Sign out</button></div></div>}
    {user?.canUseFittingProfile && <section className="panel account-fitting-profile" id="fitting-profile">
      <div><span className="eyebrow">VIRTUAL TRY-ON</span><h2>Your fitting photo</h2>
        <p className="muted">{fittingProfile?.photoUrl ? "Your photo is saved privately to your account." : "Add a photo to try selected styles on yourself."}</p>
        <button className="primary" disabled={!fittingProfile} onClick={() => setShowFittingSettings(value => !value)}>
          {showFittingSettings ? "Close fitting settings" : fittingProfile?.photoUrl ? "Manage fitting profile" : "Set up fitting profile"}
        </button>
      </div>
      {fittingProfile?.photoUrl && <Image unoptimized width={180} height={240} src={fittingProfile.photoUrl} alt="Your saved fitting photo" className="account-fitting-photo" />}
    </section>}
    {showFittingSettings && fittingProfile && <Settings initial={fittingProfile} embedded onChange={setFittingProfile} />}
    {error && <p role="alert" className="error">{error}</p>}
    <h2 id="customer-orders">My orders</h2>{orders.length ? <div className="orders-list">{orders.map(order => <article className="panel order-card" key={String(order.id)}>
      <div><strong>{String(order.orderNumber)}</strong><span>{String(order.createdAt)}</span></div>
      <div><span>{String(order.orderStatus)} · {String(order.fulfillmentStatus)}</span><span>Payment: {String(order.paymentStatus)} ({String(order.paymentMethod)})</span></div>
      <strong>{money.format(Number(order.total))}</strong>
      <CustomerOrderDetails id={String(order.id)} />
      {order.orderStatus === "CONFIRMED" && order.fulfillmentStatus === "UNFULFILLED" && order.paymentStatus === "PENDING" &&
        <button className="secondary" onClick={() => void cancel(String(order.id))}>Cancel order</button>}
      <ul>{(order.items as { productName: string; size: string; color: string; quantity: number }[]).map((item, index) =>
        <li key={`${item.productName}-${index}`}>{item.productName} · {item.size} · {item.color} × {item.quantity}</li>)}</ul>
    </article>)}</div> : !error && <p className="empty">No orders yet.</p>}
  </main>;
}

type AdminProduct = { id: string; name: string; description: string; category: string; price: number; imagePath: string; sizes: string[];
  sizeChart: Size[]; published: boolean; archived: boolean; featured: boolean; newArrival: boolean; bestSeller: boolean;
  tryOn: boolean; brand: string; material: string; fitType: string; subcategory: string; gender: string; collection: string; longDescription: string; careInstructions: string;
  discountPrice: number | null; variants: { id: string; sku: string; size: string; color: string; price: number; compareAtPrice?: number | null; onHand: number; reserved: number; active: number }[]; gallery: { id: string; path: string; isCover: number }[] };
function parseAdminVariants(value: string, productId: string, fallbackPrice: number) {
  const rows = value.split(/\r?\n/).map(row => row.trim()).filter(Boolean);
  return rows.map(row => { const [sku, size, color, price, compareAtPrice, active] = row.split("|").map(item => item.trim());
    return { sku: sku || `${productId}-${size}-${color}`.toUpperCase().replace(/[^A-Z0-9]+/g, "-"), size, color, price: Number(price || fallbackPrice), compareAtPrice: compareAtPrice ? Number(compareAtPrice) : null, active: active !== "0" }; });
}
const chartAreas = ["chest", "waist", "shoulder", "hip", "inseam", "length", "sleeve"] as const;
function parseAdminChart(value: string): Size[] {
  return value.split(",").map(row => row.trim()).filter(Boolean).map(line => {
    const [label, ...values] = line.split(":").map(value => value.trim());
    const row: Size = { label };
    chartAreas.forEach((area, index) => {
      if (!values[index]) return;
      const [first, last] = values[index].split("-");
      row[area] = Number(last ?? first);
      if (last !== undefined) row[`${area}Min`] = Number(first);
    });
    return row;
  });
}
const sizeChoices = ["XS", "S", "M", "L", "XL", "XXL", "28", "30", "32", "34", "36", "38", "40", "One Size"];
type ChartArea = (typeof chartAreas)[number];
const chartLabels: Record<ChartArea, string> = { chest: "Bust / chest", waist: "Waist", shoulder: "Shoulder width", hip: "Hip", inseam: "Inside leg", length: "Garment length", sleeve: "Sleeve length" };
const womenSizeChoices = ["0", "2", "4", "6", "8", "10", "12", "14", "16", "18", "20", "22"];
function measurementPreset(category: string, subcategory: string, gender: string): ChartArea[] {
  const garment = `${category} ${subcategory}`.toLowerCase();
  if (/dress|jumpsuit|romper/.test(garment)) return ["chest", "waist", "hip", "length"];
  if (/skirt/.test(garment)) return ["waist", "hip", "length"];
  if (/bottom|trouser|pant|jean|legging|short/.test(garment)) return /short/.test(garment) ? ["waist", "hip", "length"] : ["waist", "hip", "inseam"];
  if (/blouse|tunic/.test(garment)) return ["chest", "waist", "shoulder", "sleeve"];
  if (/shirt/.test(garment) && !/t-shirt/.test(garment)) return ["chest", "waist", "shoulder", "sleeve"];
  return gender === "Women" ? ["chest", "waist", "hip"] : ["chest", "waist", "shoulder"];
}
function productIdFromName(name: string, existing: AdminProduct[], currentId?: string | null) {
  const base = name.toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 68) || "new-product";
  const occupied = new Set(existing.filter(product => product.id !== currentId).map(product => product.id));
  let candidate = base; let suffix = 2;
  while (occupied.has(candidate)) candidate = `${base}-${suffix++}`;
  return candidate;
}
function generatedVariantSku(id: string, size: string, color: string) {
  const hash = Array.from(`${id}|${size}|${color}`).reduce((value, character) => (value * 31 + character.charCodeAt(0)) >>> 0, 7).toString(36).toUpperCase();
  const sizeToken = size.toUpperCase().replace(/[^A-Z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 12);
  const colorToken = color.toUpperCase().replace(/[^A-Z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 18);
  return `${id.slice(0, 30)}-${hash}-${sizeToken}-${colorToken}`.slice(0, 80).replace(/-+$/g, "");
}

function ProductEditorFields({ initial, taxonomy, existing }: {
  initial: AdminProduct | null; taxonomy: { categories: string[]; brands: string[]; collections: string[] }; existing: AdminProduct[];
}) {
  const [name, setName] = useState(initial?.name ?? "");
  const [category, setCategory] = useState(initial?.category ?? "");
  const [brand, setBrand] = useState(initial?.brand ?? "FITORA");
  const [collection, setCollection] = useState(initial?.collection ?? "");
  const [gender, setGender] = useState(initial?.gender ?? "Unisex");
  const [subcategory, setSubcategory] = useState(initial?.subcategory ?? "");
  const [fitType, setFitType] = useState(initial?.fitType ?? "");
  const [price, setPrice] = useState(String(initial?.price ?? ""));
  const [sizes, setSizes] = useState<string[]>(initial?.sizes ?? ["S", "M", "L", "XL"]);
  const [sizeDraft, setSizeDraft] = useState("");
  const [colors, setColors] = useState<string[]>(Array.from(new Set(initial?.variants.map(variant => variant.color) ?? [])));
  const [colorDraft, setColorDraft] = useState("");
  const [coverImage, setCoverImage] = useState(initial?.imagePath ?? "");
  const [coverFile, setCoverFile] = useState<File | null>(null);
  const [coverPreview, setCoverPreview] = useState("");
  useEffect(() => () => { if (coverPreview) URL.revokeObjectURL(coverPreview); }, [coverPreview]);
  const bottom = /bottom|trouser|pant|jean|legging|short|skirt/i.test(`${category} ${subcategory}`);
  const defaultAreas = measurementPreset(category, subcategory, gender);
  const [areas, setAreas] = useState<ChartArea[]>(initial?.sizeChart.length
    ? chartAreas.filter(area => defaultAreas.includes(area) && initial.sizeChart.some(row => row[area] !== undefined))
    : [...defaultAreas]);
  const [measurements, setMeasurements] = useState<Record<string, string>>(() => Object.fromEntries(
    (initial?.sizeChart ?? []).flatMap(row => chartAreas.map(area => {
      const max = row[area]; const min = row[`${area}Min`];
      return [`${row.label}|${area}`, max === undefined ? "" : min === undefined ? String(max) : `${min}-${max}`];
    })),
  ));
  const [variantValues, setVariantValues] = useState<Record<string, { price: string; compare: string; active: boolean }>>(() => Object.fromEntries(
    (initial?.variants ?? []).map(variant => [`${variant.size}|${variant.color}`, { price: String(variant.price), compare: String(variant.compareAtPrice ?? ""), active: Boolean(variant.active) }]),
  ));
  const id = initial?.id ?? productIdFromName(name, existing);
  const selectedMeasurements = sizes.map(size => [size, ...chartAreas.map(area => areas.includes(area) ? measurements[`${size}|${area}`] ?? "" : "")].join(":" )).join(",");
  const pairs = sizes.flatMap(size => colors.map(color => ({ size, color, key: `${size}|${color}` })));
  const variants = pairs.map(({ size, color, key }) => {
    const values = variantValues[key] ?? { price, compare: "", active: true };
    const sku = initial?.variants.find(variant => variant.size === size && variant.color === color)?.sku ?? generatedVariantSku(id, size, color);
    return `${sku}|${size}|${color}|${values.price || price}|${values.compare}|${values.active ? 1 : 0}`;
  }).join("\n");
  const categoryOptions = Array.from(new Set(["T-shirts", "Shirts", "Tops", "Bottoms", "Dresses", "Skirts", "Activewear", "Jumpsuits", ...taxonomy.categories, ...(initial ? [initial.category] : [])]));
  const categoryKind = `${category} ${subcategory}`.toLowerCase();
  const subcategoryOptions = Array.from(new Set([...(categoryKind.includes("dress") ? ["Mini dress", "Midi dress", "Maxi dress", "Shirt dress"] : categoryKind.includes("skirt") ? ["Mini skirt", "Midi skirt", "Maxi skirt"] : bottom ? ["Trousers", "Jeans", "Chinos", "Shorts", "Skirts", "Leggings"] : gender === "Women" ? ["Blouses", "T-shirts", "Polo shirts", "Tunics"] : ["T-shirts", "Polo shirts", "Casual shirts", "Formal shirts", "Tank tops"]), ...(subcategory ? [subcategory] : [])]));
  const availableSizes = Array.from(new Set([...sizeChoices, ...(gender === "Women" ? womenSizeChoices : []), ...(initial?.sizes ?? []), ...sizes]));

  function toggleSize(size: string) { setSizes(current => current.includes(size) ? current.filter(value => value !== size) : [...current, size]); }
  function addSize() {
    const value = sizeDraft.trim().replace(/\s+/g, " ").slice(0, 16);
    if (!value || sizes.some(size => size.toLowerCase() === value.toLowerCase())) return;
    setSizes(current => [...current, value]); setSizeDraft("");
  }
  function toggleArea(area: (typeof chartAreas)[number]) {
    if (area === "waist") return;
    setAreas(current => current.includes(area) ? current.filter(value => value !== area) : [...current, area]);
  }
  function addColor() {
    const value = colorDraft.trim().replace(/[|\r\n]/g, "").replace(/\s+/g, " ").slice(0, 40);
    if (!value || colors.some(color => color.toLowerCase() === value.toLowerCase())) return;
    setColors(current => [...current, value]); setColorDraft("");
  }
  function setVariant(key: string, field: "price" | "compare" | "active", value: string | boolean) {
    setVariantValues(current => ({ ...current, [key]: { ...(current[key] ?? { price, compare: "", active: true }), [field]: value } }));
  }

  return <>
    <input type="hidden" name="id" value={id} />
    <input type="hidden" name="sizes" value={sizes.join(",")} />
    <input type="hidden" name="sizeChart" value={selectedMeasurements} />
    <input type="hidden" name="variants" value={variants} />
    <input type="hidden" name="imagePath" value={coverImage} />
    <div className="product-form-intro"><span>PRODUCT DETAILS</span><p>Start with the key details, then choose sizes, colours and stock variants.</p></div>
    <label>Product name<input name="name" value={name} onChange={event => setName(event.target.value)} minLength={2} maxLength={100} placeholder="e.g. Linen Resort Shirt" required /></label>
    <label>Short description<input name="description" minLength={2} maxLength={180} defaultValue={initial?.description} placeholder="A short colour or style description" required /></label>
    <div className="admin-form-grid">
      <label>Category<AddressDropdown name="category" value={category} options={categoryOptions} placeholder="Choose a category" onChange={value => { setCategory(value); setSubcategory(""); setAreas(measurementPreset(value, "", gender)); }} /></label>
      <label>Subcategory<AddressDropdown name="subcategory" value={subcategory} options={subcategoryOptions} placeholder="Optional" onChange={value => { setSubcategory(value); setAreas(measurementPreset(category, value, gender)); }} /></label>
    </div>
    <div className="admin-form-grid">
      <label>Brand<AddressDropdown name="brand" value={brand} options={Array.from(new Set(["FITORA", ...taxonomy.brands, ...(initial ? [initial.brand] : [])]))} placeholder="Choose a brand" onChange={setBrand} /></label>
      <label>Collection<AddressDropdown name="collection" value={collection} options={Array.from(new Set([...taxonomy.collections, ...(initial?.collection ? [initial.collection] : [])]))} placeholder="No collection" onChange={setCollection} /></label>
    </div>
    <div className="admin-form-grid">
      <label>Gender<AddressDropdown name="gender" value={gender} options={["Unisex", "Men", "Women"]} placeholder="Choose gender" onChange={value => { setGender(value); setAreas(measurementPreset(category, subcategory, value)); }} /></label>
      <label>Fit type<AddressDropdown name="fitType" value={fitType} options={["Regular", "Relaxed", "Oversized", "Slim", "Straight"]} placeholder="Choose fit" onChange={setFitType} /></label>
    </div>
    <label>Material<input name="material" defaultValue={initial?.material} placeholder="e.g. 100% cotton" /></label>
    <div className="admin-form-grid"><label>Price (LKR)<input name="price" type="number" min="0" max="10000000" step="1" value={price} onChange={event => setPrice(event.target.value)} required /></label><label>Sale price<input name="discountPrice" type="number" min="0" max="10000000" step="1" defaultValue={initial?.discountPrice ?? ""} placeholder="Optional" /></label></div>

    <section className="product-form-section" aria-labelledby="cover-image-heading"><div className="product-form-section-heading"><div><h3 id="cover-image-heading">Cover image</h3><p>Choose the main photo customers will see first.</p></div></div>
      <div className="product-cover-upload-row"><label className="product-cover-upload"><span>{initial ? "Upload a replacement cover image" : "Upload your cover image"}</span><input name="coverImageUpload" type="file" accept="image/jpeg,image/png,image/webp" onChange={event => {
        const file = event.target.files?.[0];
        if (file) { if (coverPreview) URL.revokeObjectURL(coverPreview); setCoverFile(file); setCoverPreview(URL.createObjectURL(file)); setCoverImage(""); }
      }} /><small>JPG, PNG or WebP · up to 8 MB</small></label>
        {coverPreview ? <div className="product-cover-preview"><img src={coverPreview} alt="Selected cover image preview" /><span><strong>New cover selected</strong><small>{coverFile?.name}</small><button type="button" className="secondary" onClick={() => { setCoverFile(null); setCoverPreview(""); setCoverImage(initial?.imagePath ?? ""); }}>Remove upload</button></span></div>
          : initial?.imagePath ? <div className="product-cover-current"><Image unoptimized src={initial.imagePath} alt="Current product cover" width={64} height={78} /><span><strong>Current cover image</strong><small>Upload a replacement above if you want to change it.</small></span></div>
            : <p className="product-empty-note">Your uploaded photo preview will appear here.</p>}
      </div>
    </section>
    <label>Additional product photos<input name="images" type="file" accept="image/jpeg,image/png,image/webp" multiple /><small>{initial ? "New images are added to the product gallery." : "Add alternate views and detail photos after choosing a cover image."}</small></label>

    <section className="product-form-section" aria-labelledby="size-heading"><div className="product-form-section-heading"><div><h3 id="size-heading">Sizes and measurements</h3><p>Select available sizes, then enter the measurement ranges that apply to this garment.</p></div></div>
      <fieldset className="product-choice-group"><legend>Available sizes <small>{gender === "Women" ? "Choose the letter or regional number labels used for this product." : "Choose every size available for this product."}</small></legend><div className="product-size-choices">{availableSizes.map(size => <label key={size} className={sizes.includes(size) ? "selected" : ""}><input type="checkbox" checked={sizes.includes(size)} onChange={() => toggleSize(size)} /><span>{size}</span></label>)}</div><div className="product-size-entry"><label htmlFor="product-size-input">Add a regional or custom size<input id="product-size-input" value={sizeDraft} onChange={event => setSizeDraft(event.target.value)} onKeyDown={event => { if (event.key === "Enter") { event.preventDefault(); addSize(); } }} placeholder={gender === "Women" ? "e.g. UK 10" : "e.g. 42 or XXL Tall"} /></label><button type="button" className="secondary" onClick={addSize} disabled={!sizeDraft.trim()}>Add size</button></div></fieldset>
      <fieldset className="product-choice-group"><legend>Measurements to include <small>All garment measurements are available. The suggested set changes with category, type and gender. Waist is required for size recommendations.</small></legend><div className="product-measure-choices">{chartAreas.map(area => <label key={area} className={areas.includes(area) ? "selected" : ""}><input type="checkbox" checked={areas.includes(area)} disabled={area === "waist"} onChange={() => toggleArea(area)} /><span>{chartLabels[area]}</span></label>)}</div></fieldset>
      <div className="product-measurement-list">{sizes.map(size => <div className="product-measurement-row" key={size} style={{ "--measurement-count": areas.length } as CSSProperties}><strong>Size {size}</strong>{areas.map(area => <label key={area}>{chartLabels[area]} (cm)<input value={measurements[`${size}|${area}`] ?? ""} onChange={event => setMeasurements(current => ({ ...current, [`${size}|${area}`]: event.target.value }))} placeholder="e.g. 70-78" aria-label={`${chartLabels[area]} for size ${size}`} required={area !== "shoulder"} /></label>)}</div>)}{!sizes.length && <p className="product-empty-note">Choose at least one size to add measurements.</p>}</div>
    </section>

    <section className="product-form-section" aria-labelledby="colour-heading"><div className="product-form-section-heading"><div><h3 id="colour-heading">Colours and variants</h3><p>Add each colour once. We’ll create one variant for every selected size and colour.</p></div></div>
      <div className="product-color-entry"><label htmlFor="product-color-input">Add a colour<input id="product-color-input" value={colorDraft} onChange={event => setColorDraft(event.target.value)} onKeyDown={event => { if (event.key === "Enter") { event.preventDefault(); addColor(); } }} placeholder="Type a colour, then press Enter" /></label>
        <span className="product-color-preview" aria-live="polite"><i style={{ background: colourSwatch(colorDraft) }} /><code>{colourHex(colorDraft) ?? "Multi-colour"}</code></span>
        <button type="button" className="secondary" onClick={addColor} disabled={!colorDraft.trim()}>Add colour</button></div>
      <div className="product-color-tags" aria-label="Selected colours">{colors.map(color => <span key={color}><i style={{ background: colourSwatch(color) }} />{color}<button type="button" aria-label={`Remove ${color}`} onClick={() => setColors(current => current.filter(value => value !== color))}>×</button></span>)}{!colors.length && <p className="product-empty-note">No colours added yet. Add at least one to build product variants.</p>}</div>
      {pairs.length > 0 && <div className="product-variant-list"><div className="product-variant-heading"><h4>Variant setup</h4><span>{pairs.length} {pairs.length === 1 ? "variant" : "variants"}</span></div>{pairs.map(({ size, color, key }) => {
        const values = variantValues[key] ?? { price, compare: "", active: true };
        const sku = initial?.variants.find(variant => variant.size === size && variant.color === color)?.sku ?? generatedVariantSku(id, size, color);
        return <div className="product-variant-row" key={key}><div><strong>{size} · {color}</strong><small>SKU {sku}</small></div><label>Price<input type="number" min="0" max="10000000" step="1" value={values.price} onChange={event => setVariant(key, "price", event.target.value)} placeholder="Uses product price" /></label><label>Compare at<input type="number" min="0" max="10000000" step="1" value={values.compare} onChange={event => setVariant(key, "compare", event.target.value)} placeholder="Optional" /></label><label className="product-variant-active"><input type="checkbox" checked={values.active} onChange={event => setVariant(key, "active", event.target.checked)} />Active</label></div>;
      })}</div>}
    </section>

    <section className="product-form-section product-copy-section" aria-labelledby="product-copy-heading"><div className="product-form-section-heading"><div><h3 id="product-copy-heading">Product copy and care</h3><p>Help shoppers understand the fabric, finish and how to care for it.</p></div></div>
      <label>Description<textarea name="longDescription" defaultValue={initial?.longDescription} placeholder="Describe the fabric, details and feel." /></label>
      <label>Care instructions<textarea name="careInstructions" defaultValue={initial?.careInstructions} placeholder="e.g. Machine wash cold. Do not bleach." /></label>
    </section>
    <fieldset className="product-publishing"><legend>Store settings</legend><p>Choose how this product appears and which store features are enabled.</p><div className="product-publish-options">
      <label><input name="tryOn" type="checkbox" defaultChecked={initial?.tryOn ?? true} /><span><strong>Fit On</strong><small>Allow virtual try-on</small></span></label>
      <label><input name="published" type="checkbox" defaultChecked={initial?.published} /><span><strong>Published</strong><small>Visible in the store</small></span></label>
      <label><input name="featured" type="checkbox" defaultChecked={initial?.featured} /><span><strong>Featured</strong><small>Show in featured picks</small></span></label>
      <label><input name="newArrival" type="checkbox" defaultChecked={initial?.newArrival} /><span><strong>New arrival</strong><small>Mark as recently added</small></span></label>
      <label><input name="bestSeller" type="checkbox" defaultChecked={initial?.bestSeller} /><span><strong>Best seller</strong><small>Highlight popular items</small></span></label>
      <label><input name="archived" type="checkbox" defaultChecked={initial?.archived} /><span><strong>Archived</strong><small>Hide from active listings</small></span></label>
    </div></fieldset>
  </>;
}
export function ProductAdminPanel({ createOnly = false }: { createOnly?: boolean } = {}) {
  const [products, setProducts] = useState<AdminProduct[]>([]); const [editing, setEditing] = useState<AdminProduct | null>(null);
  const [taxonomy, setTaxonomy] = useState<{ categories: string[]; brands: string[]; collections: string[] }>({ categories: [], brands: [], collections: [] });
  const [taxonomyName, setTaxonomyName] = useState(""); const [taxonomyType, setTaxonomyType] = useState("category");
  const [taxonomyBusy, setTaxonomyBusy] = useState(false);
  const taxonomyTypeLabel = taxonomyType === "brand" ? "Brand" : taxonomyType === "collection" ? "Collection" : "Category";
  const taxonomyPluralLabel = taxonomyType === "category" ? "categories" : `${taxonomyTypeLabel.toLowerCase()}s`;
  const [error, setError] = useState(""); const [saved, setSaved] = useState(""); const [busy, setBusy] = useState(false);
  const [editorOpen, setEditorOpen] = useState(false);
  const [listsOpen, setListsOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [productState, setProductState] = useState("");
  const [loading, setLoading] = useState(true);
  function applyProducts(data: { products: AdminProduct[] }) { setProducts(data.products); }
  async function load() { const [data, options] = await Promise.all([requestJson("/api/admin/products"), requestJson("/api/admin/catalogue")]); applyProducts(data); setTaxonomy(options); }
  useEffect(() => { let active = true; Promise.all([requestJson("/api/admin/products"), requestJson("/api/admin/catalogue")]).then(([data, options]) => { if (active) { applyProducts(data); setTaxonomy(options); } }).catch(issue => { if (active) setError(message(issue)); }).finally(() => { if (active) setLoading(false); }); return () => { active = false; }; }, []);
  async function addTaxonomy(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const name = taxonomyName.trim();
    if (!name || taxonomyBusy) return;
    setError(""); setSaved(""); setTaxonomyBusy(true);
    try {
      const result = await requestJson("/api/admin/catalogue", { method: "POST", body: JSON.stringify({ type: taxonomyType, name }) });
      setTaxonomy(result.options); setTaxonomyName("");
      setSaved(`${name} added. It is now available as a ${taxonomyTypeLabel.toLowerCase()} on product forms.`);
    } catch (issue) { setError(message(issue)); }
    finally { setTaxonomyBusy(false); }
  }
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setBusy(true); setError(""); setSaved(""); const formElement = event.currentTarget; const form = new FormData(formElement);
    const productName = String(form.get("name") ?? "").trim(); const id = editing?.id ?? productIdFromName(productName, products);
    const selectedSizes = String(form.get("sizes") ?? "").split(",").map(value => value.trim()).filter(Boolean);
    const selectedVariants = parseAdminVariants(String(form.get("variants") || ""), id, Number(form.get("price")));
    if (!selectedSizes.length) { setError("Choose at least one available size."); setBusy(false); return; }
    if (!selectedVariants.length) { setError("Add at least one colour to create the product variants."); setBusy(false); return; }
    if (!form.get("category")) { setError("Choose a product category."); setBusy(false); return; }
    const coverUpload = form.get("coverImageUpload");
    const coverFile = coverUpload instanceof File && coverUpload.size ? coverUpload : null;
    if (!coverFile && !form.get("imagePath")) { setError("Choose an existing cover image or upload a new one."); setBusy(false); return; }
    if (coverFile && coverFile.size > 8 * 1024 * 1024) { setError("Cover image must be 8 MB or smaller."); setBusy(false); return; }
    const payload = { id, name: productName, description: String(form.get("description")), category: String(form.get("category")),
      subcategory: String(form.get("subcategory") || ""), gender: String(form.get("gender") || "Unisex"), collection: String(form.get("collection") || ""), brand: String(form.get("brand") || "FITORA"),
      material: String(form.get("material") || ""), fitType: String(form.get("fitType") || ""), longDescription: String(form.get("longDescription") || ""), careInstructions: String(form.get("careInstructions") || ""),
      price: Number(form.get("price")), discountPrice: form.get("discountPrice") ? Number(form.get("discountPrice")) : null,
      imagePath: String(form.get("imagePath") || editing?.imagePath || "/src/graphic-jersey.webp"),
      sizes: selectedSizes, sizeChart: parseAdminChart(String(form.get("sizeChart") || "")),
      variants: selectedVariants, tryOn: form.get("tryOn") === "on", published: form.get("published") === "on",
      archived: form.get("archived") === "on", featured: form.get("featured") === "on", newArrival: form.get("newArrival") === "on", bestSeller: form.get("bestSeller") === "on" };
    let productWasCreated = false;
    try {
      const result = await requestJson(editing ? `/api/admin/products/${editing.id}` : "/api/admin/products", { method: editing ? "PATCH" : "POST", body: JSON.stringify(payload) });
      productWasCreated = !editing;
      const files = Array.from(form.getAll("images")).filter(value => value instanceof File && value.size);
      if (coverFile) {
        const imageData = new FormData(); imageData.append("image", coverFile); imageData.append("alt", productName);
        await fetch(`/api/admin/products/${result.product.id}/images?cover=1`, { method: "POST", body: imageData }).then(async response => { if (!response.ok) throw new Error((await response.json()).error || "Cover image upload failed."); });
      }
      for (const image of files) { const imageData = new FormData(); imageData.append("image", image); await fetch(`/api/admin/products/${result.product.id}/images`, { method: "POST", body: imageData }).then(async response => { if (!response.ok) throw new Error((await response.json()).error || "Image upload failed."); }); }
      await load(); setEditing(null); setEditorOpen(false); setSaved(editing ? "Product updated." : "Product created."); formElement.reset();
    } catch (issue) {
      if (productWasCreated) {
        await load().catch(() => undefined);
        setEditing(null); setEditorOpen(false); setError("");
        setSaved("Product created, but an image upload did not finish. Open the product to add the images again.");
      } else setError(message(issue));
    } finally { setBusy(false); }
  }
  async function action(item: AdminProduct, actionName: "duplicate" | "publish" | "archive") {
    try { if (actionName === "duplicate") await requestJson(`/api/admin/products/${item.id}`, { method: "POST", body: JSON.stringify({ action: "duplicate" }) });
      else await requestJson(`/api/admin/products/${item.id}`, { method: "PATCH", body: JSON.stringify(actionName === "publish" ? { published: !item.published } : { archived: !item.archived, published: false }) }); await load(); setSaved(actionName === "duplicate" ? "Product duplicated as a draft." : "Product status updated."); }
    catch (issue) { setError(message(issue)); }
  }
  const initial = editing;
  const stateOf = (item: AdminProduct) => item.archived ? "Archived" : item.published ? "Published" : "Draft";
  const visible = products.filter(item => (!productState || stateOf(item) === productState) &&
    searchScore(query, item.name, [item.id, item.category, item.brand, ...item.variants.map(variant => variant.sku)].join(" ")) >= 0);
  function openEditor(item: AdminProduct | null) { setEditing(item); setError(""); setSaved(""); setEditorOpen(true); }
  function closeEditor() { setEditing(null); setEditorOpen(false); setError(""); }
  const Wrapper = createOnly ? "section" : "main";
  return <Wrapper className={createOnly ? "content-page" : "shell content-page"}><h1>{createOnly ? "Add products" : "Products"}</h1>
    <SuccessToast message={saved} onDismiss={() => setSaved("")} />
    {editorOpen && <AdminRecordDialog title={initial ? "Edit product" : "Add product"} subtitle="Create a clear, complete listing for your catalogue." close={closeEditor}>
    <form key={initial?.id ?? "new-product"} className={`store-form ${adminStyles.promotionForm} product-editor-form`} onSubmit={save}>
      {error && <p className="error" role="alert">{error}</p>}
      <ProductEditorFields key={initial?.id ?? "new-product"} initial={initial} taxonomy={taxonomy} existing={products} />
      <div className={adminStyles.editorActions}><button className="secondary" type="button" onClick={closeEditor}>Cancel</button><button className="primary" disabled={busy}>{busy ? "Saving…" : initial ? "Save product" : "Create product"}</button></div>
    </form></AdminRecordDialog>}
    {listsOpen && <AdminRecordDialog title="Catalogue options" subtitle="Manage the names available when creating or editing products." close={() => { setListsOpen(false); setError(""); }}>
      <form className={`store-form ${adminStyles.promotionForm} catalogue-list-form`} onSubmit={addTaxonomy}>
        <div className="catalogue-list-intro">
          <span className="catalogue-list-step">PRODUCT SETUP</span>
          <p>Add reusable categories, brands and collections here. These options appear on product forms; adding one does not create a product.</p>
        </div>
        <fieldset className="catalogue-list-types">
          <legend>What would you like to add?</legend>
          <div className="catalogue-list-type-options">
            {[
              { value: "category", label: "Category", hint: "Group similar products", items: taxonomy.categories },
              { value: "brand", label: "Brand", hint: "Set the product label", items: taxonomy.brands },
              { value: "collection", label: "Collection", hint: "Curate a product range", items: taxonomy.collections },
            ].map(option => <button key={option.value} type="button" className={taxonomyType === option.value ? "selected" : ""} aria-pressed={taxonomyType === option.value}
              onClick={() => { setTaxonomyType(option.value); setTaxonomyName(""); setError(""); setSaved(""); }}>
              <strong>{option.label}</strong><small>{option.hint}</small><span>{option.items.length} {option.items.length === 1 ? "option" : "options"}</span>
            </button>)}
          </div>
        </fieldset>
        <section className="catalogue-list-current" aria-live="polite">
          <div><h3>Current {taxonomyPluralLabel}</h3><span>{taxonomy[taxonomyType === "brand" ? "brands" : taxonomyType === "collection" ? "collections" : "categories"].length}</span></div>
          {taxonomy[taxonomyType === "brand" ? "brands" : taxonomyType === "collection" ? "collections" : "categories"].length
            ? <ul>{taxonomy[taxonomyType === "brand" ? "brands" : taxonomyType === "collection" ? "collections" : "categories"].map((item, index) => <li key={`${item}-${index}`}>{item}</li>)}</ul>
            : <p>No {taxonomyPluralLabel} yet. Add the first one below.</p>}
        </section>
        <section className="catalogue-list-add">
          <div><h3>Add a {taxonomyTypeLabel.toLowerCase()}</h3><p>It will be ready to select on the product form as soon as it is saved.</p></div>
          <label htmlFor="catalogue-new-name">{taxonomyTypeLabel} name</label>
          <input id="catalogue-new-name" value={taxonomyName} onChange={event => setTaxonomyName(event.target.value)} placeholder={taxonomyType === "category" ? "e.g. Shirts" : taxonomyType === "brand" ? "e.g. FITORA" : "e.g. Summer essentials"} maxLength={80} required aria-describedby={error ? "catalogue-list-error" : undefined} />
          {saved && <p className="catalogue-list-success" role="status">{saved}</p>}
          {error && <p className="error" id="catalogue-list-error" role="alert">{error}</p>}
        </section>
        <div className={adminStyles.editorActions}><button className="primary" type="submit" disabled={taxonomyBusy || !taxonomyName.trim()}>{taxonomyBusy ? "Adding…" : `Add ${taxonomyTypeLabel.toLowerCase()}`}</button></div>
      </form>
    </AdminRecordDialog>}
    {!editorOpen && !listsOpen && <>{error && <p className="error" role="alert">{error}</p>}</>}
    <section className={adminStyles.index} aria-label="Product catalogue">
      <div className={adminStyles.indexHeader}><div><h2>{createOnly ? "Current products" : "Catalogue"}</h2><p>{loading ? "Loading catalogue…" : `${visible.length} products`}</p></div>
        <div className={adminStyles.queueTools}>{!createOnly && <button className="secondary" type="button" disabled={loading} aria-haspopup="dialog" onClick={() => { setError(""); setSaved(""); setListsOpen(true); }}>Catalogue lists</button>}
        <button className="primary" type="button" disabled={loading} aria-haspopup="dialog" onClick={() => openEditor(null)}>Add product</button></div></div>
      <div className={`store-form ${adminStyles.filters}`}>
        <label>Search products<input type="search" value={query} placeholder="Name, SKU, category or brand" onChange={event => setQuery(event.target.value)} /></label>
        <label>Status<select value={productState} onChange={event => setProductState(event.target.value)}><option value="">All statuses</option>{["Published","Draft","Archived"].map(value => <option key={value}>{value}</option>)}</select></label>
      </div>
      {!loading && <AdminTablePages key={JSON.stringify([query,productState])} headings={createOnly ? ["Product","Status","Price","Variants"] : ["Product","Status","Price","Variants","Actions"]} empty={error ? "Could not load products." : "No products match these filters."} rows={visible.map(item => <tr key={item.id}>
        <th scope="row"><div className={adminStyles.productCell}><Image unoptimized width={40} height={48} src={item.imagePath} alt="" /><div>{createOnly ? <strong>{item.name}</strong> : <button type="button" className={adminStyles.orderLink} onClick={() => openEditor(item)}>{item.name}</button>}<small>{item.category} · {item.brand}</small></div></div></th>
        <td><span className={adminStyles.badge} data-state={item.published && !item.archived ? "PAID" : "INACTIVE"}>{stateOf(item)}</span></td>
        <td>{money.format(item.discountPrice ?? item.price)}</td><td>{item.variants.length}</td>
        {!createOnly && <td><details className={adminStyles.rowActions}><summary>Actions</summary><div>
          <button className="secondary" type="button" onClick={() => void action(item, "duplicate")}>Duplicate</button>
          {!item.archived && <button className="secondary" type="button" onClick={() => void action(item, "publish")}>{item.published ? "Unpublish" : "Publish"}</button>}
          <button className="secondary" type="button" onClick={() => void action(item, "archive")}>{item.archived ? "Restore" : "Archive"}</button>
        </div></details></td>}
      </tr>)} />}
    </section>
  </Wrapper>;
}

type StaffMember = { permissions: string[]; restricted: string[]; id: string; name: string; email: string; role: string; active: number; deliveryRoute: string; createdAt: string };

export function StaffAdminPanel() { const [staffRoles, setStaffRoles] = useState<string[]>([]); const [actorId, setActorId] = useState("");
  const [staff, setStaff] = useState<StaffMember[]>([]); const [error, setError] = useState("");
  const [saved, setSaved] = useState(""); const [busy, setBusy] = useState(false);
  const [tasks, setTasks] = useState<StaffTask[]>([]);
  const [activity, setActivity] = useState<StaffActivity[]>([]);
  const [createOpen, setCreateOpen] = useState(false);
  const [createRole, setCreateRole] = useState("");
  const [staffQuery, setStaffQuery] = useState("");
  const [selectedMember, setSelectedMember] = useState<string | null>(null);
  const [editingRole, setEditingRole] = useState("");
  const [loading, setLoading] = useState(true);
  function apply(data: { staff: StaffMember[]; assignableRoles: string[]; actorId: string; tasks: StaffTask[]; activity: StaffActivity[] }) {
    setStaff(data.staff); setStaffRoles(data.assignableRoles); setActorId(data.actorId); setTasks(data.tasks); setActivity(data.activity);
  }
  async function load() { apply(await requestJson("/api/admin/staff")); }
  useEffect(() => {
    let active = true;
    requestJson("/api/admin/staff").then(data => { if (active) apply(data); })
      .catch(issue => { if (active) setError(message(issue)); }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, []);
  async function create(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setBusy(true); setError(""); setSaved(""); const formElement = event.currentTarget; const form = new FormData(formElement);
    const passwordError = passwordValidationError(form.get("password"));
    if (passwordError) { setError(passwordError); setBusy(false); return; }
    try { await requestJson("/api/admin/staff", { method: "POST", body: JSON.stringify({ name: form.get("name"),
      email: form.get("email"), password: form.get("password"), role: form.get("role"), deliveryRoute: String(form.get("deliveryRoute") ?? "") }) });
      await load(); setSaved("Staff account created."); setCreateOpen(false); formElement.reset(); }
    catch (issue) { setError(message(issue)); } finally { setBusy(false); }
  }
  async function update(item: StaffMember, changes: { role?: string; active?: boolean; name?: string; email?: string; deliveryRoute?: string; restricted?: string[] }) {
    setError(""); setSaved(""); setBusy(true);
    try { await requestJson("/api/admin/staff", { method: "PATCH", body: JSON.stringify({ id: item.id, ...changes }) }); await load(); setSaved("Staff account updated."); }
    catch (issue) { setError(message(issue)); } finally { setBusy(false); }
  }
  const visibleStaff = staff.filter(item => searchScore(staffQuery, item.name, item.email + " " + item.role + " " + item.deliveryRoute) >= 0);
  const currentMember = staff.find(item => item.id === selectedMember);
  return <main className="shell content-page"><h1>Staff access</h1>
    {createOpen && <AdminRecordDialog title="Create staff account" close={() => { setCreateOpen(false); setError(""); }}>
    <form className={`store-form ${adminStyles.promotionForm}`} onSubmit={create}>{error && <p className="error" role="alert">{error}</p>}
      <label>Name<input name="name" minLength={2} maxLength={100} required /></label>
      <label>Email<input name="email" type="email" maxLength={254} required /></label>
      <label>Temporary password<PasswordInput name="password" minLength={10} maxLength={200} autoComplete="new-password" required /></label>
      <label>Role<select name="role" value={createRole || staffRoles[0] || ""} onChange={event => setCreateRole(event.target.value)}>{staffRoles.map(role => <option key={role}>{role}</option>)}</select></label>
      {createRole === "DELIVERY" && <label>Delivery route name<input name="deliveryRoute" placeholder="e.g. Galle rider" minLength={2} maxLength={80} required /><small>This label appears in the order processing rider list.</small></label>}
      <button className="primary" disabled={busy}>{busy ? "Saving…" : "Create staff account"}</button>
    </form></AdminRecordDialog>}
    {!createOpen && !currentMember && <>{saved && <p className="ready" role="status">{saved}</p>}{error && <p className="error" role="alert">{error}</p>}</>}
    <section className={adminStyles.index} aria-label="Account directory">
      <div className={adminStyles.indexHeader}><div><h2>Account directory</h2><p>Open an account to manage access and review activity.</p></div>
        <button type="button" className="primary" aria-haspopup="dialog" disabled={!staffRoles.length} onClick={() => { setError(""); setSaved(""); setCreateRole(staffRoles[0] || ""); setCreateOpen(true); }}>Create staff account</button></div>
      <div className={`store-form ${adminStyles.filters}`}><label>Search accounts<input type="search" value={staffQuery} placeholder="Name, email or role" onChange={event => setStaffQuery(event.target.value)} /></label></div>
      {loading ? <p role="status" className={adminStyles.empty}>Loading accounts…</p> :
      <AdminTablePages key={staffQuery} headings={["Account","Role","Delivery route","Status"]} empty={error ? "Could not load accounts." : "No accounts match your search."} rows={visibleStaff.map(item => <tr key={item.id}>
        <th scope="row"><button type="button" className={adminStyles.orderLink} aria-haspopup="dialog" onClick={() => { setError(""); setSaved(""); setEditingRole(item.role); setSelectedMember(item.id); }}>{item.name}</button><small>{item.email}</small></th>
        <td>{item.role.replaceAll("_"," ")}</td><td>{item.role === "DELIVERY" ? item.deliveryRoute || "Route not set" : "—"}</td><td><span className={adminStyles.badge} data-state={item.active ? "PAID" : "INACTIVE"}>{item.active ? "Active" : "Inactive"}</span></td>
      </tr>)} />}
    </section>
    {currentMember && [currentMember].map(item => {
      const editable = item.id !== actorId && item.role !== "SUPER_ADMIN" && (item.role !== "ADMIN" || staffRoles.includes("ADMIN"));
      const operational = !["ADMIN", "SUPER_ADMIN", "CUSTOMER"].includes(item.role);
      const assigned = tasks.filter(task => task.assigneeId === item.id);
      const events = activity.filter(event => event.subjectId === item.id);
      return <AdminRecordDialog key={item.id} title={item.name} subtitle={item.email} close={() => setSelectedMember(null)}>
        <article className={adminStyles.orderBody}>
        {saved && <p className="ready" role="status">{saved}</p>}{error && <p className="error" role="alert">{error}</p>}
        <p>{item.role.replaceAll("_", " ")} · {item.active ? "Active" : "Inactive"}</p>
        {item.role === "DELIVERY" && <p><strong>Delivery route:</strong> {item.deliveryRoute || "Not set"}</p>}
        {editable && <details><summary>Edit staff account</summary>
          <form key={JSON.stringify(item)} className="store-form" onSubmit={event => {
            event.preventDefault();
            const fields = new FormData(event.currentTarget);
            const role = String(fields.get("role"));
            void update(item, { name: String(fields.get("name")), email: String(fields.get("email")), role,
              deliveryRoute: role === "DELIVERY" ? String(fields.get("deliveryRoute") ?? "") : undefined,
              restricted: operational && role === item.role ? item.permissions.filter(permission => !fields.has(permission)) : undefined });
          }}>
            <label>Name<input name="name" defaultValue={item.name} minLength={2} maxLength={100} required /></label>
            <label>Email<input name="email" type="email" defaultValue={item.email} maxLength={254} required /></label>
            <label>Role<select name="role" value={editingRole || item.role} onChange={event => setEditingRole(event.target.value)}>{[item.role, ...staffRoles.filter(role => role !== item.role)].map(role => <option key={role}>{role}</option>)}</select></label>
            {editingRole === "DELIVERY" && <label>Delivery route name<input name="deliveryRoute" defaultValue={item.deliveryRoute} placeholder="e.g. Galle rider" minLength={2} maxLength={80} required /><small>This label appears in the order processing rider list.</small></label>}
            {operational && <fieldset><legend>Enabled permissions for the current role</legend>
              <p className="muted">Choosing a different role applies that role’s defaults. You can then narrow its permissions here.</p>
              {item.permissions.map(permission => <label key={permission} className="check-label">
                <input type="checkbox" name={permission} defaultChecked={!item.restricted.includes(permission)} />{permission}
              </label>)}
            </fieldset>}
            <button className="primary" disabled={busy}>Save account</button>
          </form>
          <button className="secondary" disabled={busy} onClick={() => void update(item, { active: !item.active })}>{item.active ? "Deactivate" : "Reactivate"}</button>
        </details>}
        <details><summary>Assigned tasks ({assigned.length})</summary>
          <ul>{assigned.map(task => <li key={task.id}>{task.title} · {task.status.replaceAll("_", " ")}</li>)}</ul>
        </details>
        <details><summary>Activity ({events.length})</summary>
          <ul>{events.map(event => <li key={event.id}>{event.createdAt} · {event.actor} · {event.kind.replaceAll("_", " ")} · {event.detail}</li>)}</ul>
        </details>
        </article>
      </AdminRecordDialog>;
    })}
  </main>;
}

