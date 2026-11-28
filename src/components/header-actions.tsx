"use client";
import Link from "next/link";
import Image from "next/image";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type FormEvent, type MouseEvent } from "react";
import type { ProfileView } from "@/lib/catalogue";
import { NavIcon } from "./nav-icon";
import { Settings } from "./settings";
import { CartPage, CheckoutPage } from "./storefront";
import { StorePopup } from "./store-popup";
import { request, message } from "./request";
import { AccountDetails, AccountReviewLinks, AccountSecuritySettings, AddressBook, OrderHistory, TryOnHistory } from "./account-settings";
import { NotificationsPanel } from "./notifications-panel";
import { NotificationsPopover } from "./notifications-popover";
import { SupportPanel } from "./support-panel";
import { WishlistPopover } from "./wishlist-popover";
import { PasswordInput } from "./password-input";
import { SuccessToast } from "./success-toast";
import { passwordValidationError, passwordsMatch } from "@/lib/phone-validation";

type Favorite = { id: string; name: string; price: number; imagePath: string; available: number; defaultVariantId: string | null };
type ProductSuggestion = { id: string; name: string; imagePath: string; description: string; price: number; available: number };
type Panel = "Cart" | "Checkout" | "Wishlist" | "Profile" | "Account details" | "Addresses" | "My orders" | "Try-on history" | "Fitting settings" | "Change password" | "Settings" | "Notifications" | "Support" | "Reviews";
const lkr = new Intl.NumberFormat("en-LK", { style: "currency", currency: "LKR", maximumFractionDigits: 0 });
const customerSections: Partial<Record<Panel, string>> = {
  Profile: "overview", "Account details": "profile", Addresses: "addresses", "My orders": "orders",
  Wishlist: "wishlist", "Try-on history": "try-ons", "Fitting settings": "fitting", Reviews: "reviews",
  Notifications: "notifications", Support: "support", "Change password": "password", Settings: "settings",
};
const customerHref = (panel: Panel) => {
  const section = customerSections[panel] ?? "overview";
  return section === "overview" ? "/account" : `/account?section=${encodeURIComponent(section)}`;
};

export function openProduct(id: string) {
  window.dispatchEvent(new CustomEvent("fitora:product", { detail: id }));
}
export function ProductLink({ id, children }: { id: string; children: React.ReactNode }) {
  function click(event: MouseEvent<HTMLAnchorElement>) {
    if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    openProduct(id);
  }
  return <Link href={`/shop?product=${encodeURIComponent(id)}#collection`} onClick={click}>{children}</Link>;
}

export function HeaderActions({ user, profile, cartCount: initialCartCount = 0 }: {
  user: { name: string; email: string; role: string } | null; profile: ProfileView | null; cartCount?: number;
}) {
  const [panel, setPanel] = useState<Panel | null>(null);
  const [cartCount, setCartCount] = useState(initialCartCount);
  const [notificationCount,setNotificationCount]=useState(0);
  const [notificationsOpen,setNotificationsOpen]=useState(false);
  const [wishlistOpen,setWishlistOpen]=useState(false);
  const notificationRoot=useRef<HTMLDivElement>(null);
  const wishlistRoot=useRef<HTMLDivElement>(null);
  const accountRoot=useRef<HTMLDetailsElement>(null);
  const [favorites, setFavorites] = useState<Favorite[] | null>(null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [search, setSearch] = useState("");
  const [suggestions, setSuggestions] = useState<ProductSuggestion[]>([]);
  const [suggestionState, setSuggestionState] = useState<"idle" | "loading" | "ready">("idle");
  const [activeSuggestion, setActiveSuggestion] = useState(-1);
  const router = useRouter();
  function updateSearch(value: string) {
    const term = value.trim();
    setSearch(value);
    setActiveSuggestion(-1);
    if (!term) { setSuggestions([]); setSuggestionState("idle"); }
    else setSuggestionState("loading");
  }
  function open(next: Panel) {
    if (user && user.role !== "CUSTOMER" && next === "Profile") {
      router.push(user.role === "ADMIN" || user.role === "SUPER_ADMIN" ? "/admin?view=account" : "/staff?view=account");
      return;
    }
    if (user?.role === "CUSTOMER" && next !== "Cart") {
      setPanel(null);
      setError("");
      router.push(customerHref(next));
      return;
    }
    setError("");
    setNotice("");
    setPanel(next);
    if (next === "Wishlist") {
      setFavorites(null);
      request<Favorite[]>("/api/wishlist").then(setFavorites).catch(issue => setError(message(issue)));
    }
  }
  useEffect(() => {
    if(user)fetch("/api/notifications").then(response=>response.ok?response.json():null).then(data=>{if(data)setNotificationCount(data.unread??0);}).catch(()=>{});
    function fitting() {
      if (user?.role === "CUSTOMER") router.push(customerHref("Fitting settings"));
      else { setError(""); setPanel("Fitting settings"); }
    }
    function cartUpdated(event: Event) {
      const count = (event as CustomEvent<number>).detail;
      if (Number.isInteger(count) && count >= 0) setCartCount(count);
    }
    function notificationUpdated(event:Event){const count=(event as CustomEvent<number>).detail;if(Number.isInteger(count)&&count>=0)setNotificationCount(count);}
    function accountPanel(event: Event) {
      const requested = (event as CustomEvent<Panel>).detail;
      if (["Profile", "Addresses", "My orders", "Wishlist", "Try-on history", "Fitting settings", "Change password", "Settings", "Notifications", "Support", "Reviews"].includes(requested)) {
        if (user?.role === "CUSTOMER") router.push(customerHref(requested));
        else {
          setError(""); setPanel(requested);
          if (requested === "Wishlist") { setFavorites(null); request<Favorite[]>("/api/wishlist").then(setFavorites).catch(issue => setError(message(issue))); }
        }
      }
    }
    window.addEventListener("fitora:fitting-settings", fitting);
    window.addEventListener("fitora:account-panel", accountPanel);
    window.addEventListener("fitora:cart-count", cartUpdated);
    window.addEventListener("fitora:notifications-count",notificationUpdated);
    return () => { window.removeEventListener("fitora:fitting-settings", fitting); window.removeEventListener("fitora:account-panel", accountPanel);
      window.removeEventListener("fitora:cart-count", cartUpdated);window.removeEventListener("fitora:notifications-count",notificationUpdated); };
  }, [user, router]);
  useEffect(()=>{
    if(!notificationsOpen)return;
    function dismissOutside(event:globalThis.MouseEvent){
      if(notificationRoot.current&&!notificationRoot.current.contains(event.target as Node))setNotificationsOpen(false);
    }
    function dismissEscape(event:globalThis.KeyboardEvent){if(event.key==="Escape")setNotificationsOpen(false);}
    document.addEventListener("mousedown",dismissOutside);
    document.addEventListener("keydown",dismissEscape);
    return()=>{document.removeEventListener("mousedown",dismissOutside);document.removeEventListener("keydown",dismissEscape);};
  },[notificationsOpen]);
  useEffect(()=>{
    if(!wishlistOpen)return;
    function dismissOutside(event:globalThis.MouseEvent){
      if(wishlistRoot.current&&!wishlistRoot.current.contains(event.target as Node))setWishlistOpen(false);
    }
    function dismissEscape(event:globalThis.KeyboardEvent){if(event.key==="Escape")setWishlistOpen(false);}
    document.addEventListener("mousedown",dismissOutside);
    document.addEventListener("keydown",dismissEscape);
    return()=>{document.removeEventListener("mousedown",dismissOutside);document.removeEventListener("keydown",dismissEscape);};
  },[wishlistOpen]);
  useEffect(()=>{
    function dismissAccountOutside(event:globalThis.PointerEvent){
      if(accountRoot.current?.open&&!accountRoot.current.contains(event.target as Node))accountRoot.current.open=false;
    }
    document.addEventListener("pointerdown",dismissAccountOutside);
    return()=>document.removeEventListener("pointerdown",dismissAccountOutside);
  },[]);
  useEffect(() => {
    const term = search.trim();
    if (!term) {
      return;
    }
    let active = true;
    const timer = window.setTimeout(() => { fetch(`/api/store/products?q=${encodeURIComponent(term)}&suggest=1`).then(response => response.ok ? response.json() : null)
      .then(data => { if (active) { setSuggestions(data?.suggestions ?? []); setSuggestionState("ready"); } })
      .catch(() => { if (active) { setSuggestions([]); setSuggestionState("ready"); } }); }, 160);
    return () => { active = false; window.clearTimeout(timer); };
  }, [search]);

  function chooseSuggestion(item: ProductSuggestion) {
    setSuggestions([]);
    setSuggestionState("idle");
    setActiveSuggestion(-1);
    router.push(`/shop?q=${encodeURIComponent(item.name)}&product=${encodeURIComponent(item.id)}#collection`);
  }

  async function act(action: () => Promise<void>) {
    setPending(true);
    setError("");
    try { await action(); }
    catch (issue) { setError(message(issue)); }
    finally { setPending(false); }
  }

  function password(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    const validationError = passwordValidationError(fields.get("next"));
    if (validationError) {
      setError(validationError);
      return;
    }
    if (!passwordsMatch(fields.get("next"), fields.get("confirm"))) {
      setError("The new passwords do not match.");
      return;
    }
    void act(async () => {
      await request("/api/account/password", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ current: fields.get("current"), next: fields.get("next") }),
      });
      setPanel("Profile");
      setNotice("Password changed.");
      router.refresh();
    });
  }

  return <div className={`header-actions${user ? " has-user" : ""}`}>
    <form className={`header-search${search.trim() ? " is-searching" : ""}`} role="search" action="/shop" onSubmit={() => { setSuggestions([]); setSuggestionState("idle"); }}>
      <input name="q" type="search" autoComplete="off" aria-label="Search products" aria-autocomplete="list"
        aria-expanded={search.trim().length > 0 && (suggestionState === "loading" || suggestionState === "ready")}
        aria-controls="product-search-suggestions" aria-activedescendant={activeSuggestion >= 0 ? `product-search-option-${activeSuggestion}` : undefined}
        role="combobox" placeholder="Search products" value={search} onChange={event => updateSearch(event.target.value)}
        onKeyDown={event => {
          if (event.key === "Escape") { setSuggestions([]); setSuggestionState("idle"); setActiveSuggestion(-1); }
          else if (event.key === "ArrowDown" && suggestions.length) { event.preventDefault(); setActiveSuggestion(index => (index + 1) % suggestions.length); }
          else if (event.key === "ArrowUp" && suggestions.length) { event.preventDefault(); setActiveSuggestion(index => (index - 1 + suggestions.length) % suggestions.length); }
          else if (event.key === "Enter" && activeSuggestion >= 0 && suggestions[activeSuggestion]) { event.preventDefault(); chooseSuggestion(suggestions[activeSuggestion]); }
        }} required />
      <button aria-label="Search"><NavIcon name="search" /></button>
      {search.trim() && suggestionState !== "idle" && <div className="search-suggestions" id="product-search-suggestions" role="listbox" aria-label="Product suggestions">
        {suggestionState === "loading" ? <p className="search-suggestions-status" role="status">Looking for matching styles…</p> : suggestions.length ? suggestions.map((item, index) =>
          <Link key={item.id} id={`product-search-option-${index}`} role="option" aria-selected={activeSuggestion === index}
            className={activeSuggestion === index ? "active" : ""} href={`/shop?q=${encodeURIComponent(item.name)}&product=${encodeURIComponent(item.id)}#collection`}
            onMouseEnter={() => setActiveSuggestion(index)} onClick={() => { setSuggestions([]); setSuggestionState("idle"); }}>
            <Image unoptimized src={item.imagePath} width={44} height={52} alt="" />
            <span><strong>{item.name}</strong><small>{item.description}</small></span>
            <b>{lkr.format(item.price)}</b>
          </Link>) : <p className="search-suggestions-status" role="status">No matching styles. Try a product name, colour or category.</p>}
      </div>}
    </form>
    {user && <div className="notification-anchor wishlist-anchor" ref={wishlistRoot}>
      <button className="icon-link" aria-label="Wishlist" aria-expanded={wishlistOpen} aria-controls="store-wishlist-popover" title="Wishlist" onClick={() => { setPanel(null); setNotificationsOpen(false); setWishlistOpen(value => !value); }}><NavIcon name="heart" /></button>
      {wishlistOpen&&<WishlistPopover id="store-wishlist-popover" onClose={()=>setWishlistOpen(false)} onViewAll={()=>{setWishlistOpen(false);open("Wishlist");}}/>}
    </div>}
    {user && <div className="notification-anchor" ref={notificationRoot}>
      <button className="icon-link cart-nav-link" aria-label={`Notifications${notificationCount?`, ${notificationCount} unread`:""}`} aria-expanded={notificationsOpen} aria-controls="store-notification-popover" title="Notifications" onClick={()=>{setPanel(null);setWishlistOpen(false);setNotificationsOpen(value=>!value);}}><NavIcon name="notifications"/>{notificationCount>0&&<span className="nav-count">{notificationCount>99?"99+":notificationCount}</span>}</button>
      {notificationsOpen&&<NotificationsPopover id="store-notification-popover" unread={notificationCount} onUpdate={setNotificationCount} onClose={()=>setNotificationsOpen(false)} onAlertCenter={()=>{
        setNotificationsOpen(false);
        if(user.role==="CUSTOMER")router.push(customerHref("Notifications"));
        else open("Notifications");
      }}/>}
    </div>}
    <button className="icon-link cart-nav-link" aria-label={`Cart${cartCount ? `, ${cartCount} ${cartCount === 1 ? "item" : "items"}` : ""}`}
      title="Cart" onClick={() => open("Cart")}><NavIcon name="bag" />{cartCount > 0 && <span className="nav-count">{cartCount > 99 ? "99+" : cartCount}</span>}</button>
    {user ? <details ref={accountRoot} className="account-dropdown" onKeyDown={event => {
      if (event.key === "Escape" && event.currentTarget.open) {
        event.currentTarget.open = false;
        event.currentTarget.querySelector("summary")?.focus();
      }
    }}>
      <summary className="icon-link" aria-label={`Account menu for ${user.name}`}><NavIcon name="account" /></summary>
      <div className="account-menu" onClick={event => { const menu = event.currentTarget.closest("details"); if (menu) menu.open = false; }}>
        <strong>{user.name}</strong>
        <button onClick={() => open("Profile")}>Account settings</button>
        <button onClick={() => open("My orders")}>My orders</button>
        <button onClick={() => open("Wishlist")}>Wishlist</button>
        <button onClick={() => open("Notifications")}>Notifications{notificationCount?` · ${notificationCount}`:""}</button>
        {user.role==="CUSTOMER"&&<button onClick={()=>open("Support")}>Customer support</button>}
        {(user.role === "ADMIN" || user.role === "SUPER_ADMIN") && <Link href="/admin">Store admin</Link>}
        {!(["ADMIN", "SUPER_ADMIN", "CUSTOMER"].includes(user.role)) && <Link href="/staff">Staff workspace</Link>}
        <button disabled={pending} onClick={() => void act(async () => {
          await request("/api/auth/logout", { method: "POST" });
          setPanel(null);
          router.refresh();
        })}><NavIcon name="logout" /> Sign out</button>
      </div>
    </details> : <Link className="icon-link" href="/login" aria-label="Sign in"><NavIcon name="account" /></Link>}
    {!panel && error && <span role="alert" className="header-feedback error">{error}</span>}
    {panel && <StorePopup key={panel} title={panel === "Profile" ? "My account" : panel} close={() => setPanel(null)}>
      {error && <p role="alert" className="error">{error}</p>}
      <SuccessToast message={notice} onDismiss={() => setNotice("")} />
      {panel === "Cart" && <CartPage embedded onCheckout={() => setPanel(user ? "Checkout" : null)} onCountChange={setCartCount} />}
      {panel === "Checkout" && <CheckoutPage embedded onCheckoutBack={() => setPanel("Cart")} onCheckoutClose={() => setPanel(null)} />}
      {panel === "Notifications"&&<NotificationsPanel/>}
      {panel === "Support"&&<SupportPanel mode="customer"/>}
      {panel === "Reviews"&&<AccountReviewLinks/>}
      {panel === "Profile" && user && <div className="popup-profile">
        <div className="account-identity"><span aria-hidden="true">{user.name.trim()[0]?.toUpperCase()}</span><div><strong>{user.name}</strong><p className="muted">{user.email}</p></div></div>
        <div className="account-tiles">
          {([
            ["Account details", "Edit your name and view your sign-in email"],
            ["Addresses", "Manage shipping and billing addresses"],
            ["My orders", "View purchases and order status"],
            ["Wishlist", "View saved products and move them to your cart"],
            ["Try-on history", "Review your saved virtual try-ons"],
            ["Reviews", "Write a review for a delivered purchase"],
            ["Notifications", "View order and account updates"],
            ["Support", "Contact FITORA customer support"],
            ["Change password", "Update your sign-in password"],
            ["Settings", "Account security and deactivation"],
            ...(profile ? [["Fitting settings", "Manage your fitting photo and measurements"]] : []),
          ] as [Panel, string][]).map(([title, copy]) => <button key={title} onClick={() => open(title)}>
            <strong>{title}</strong><small>{copy}</small>
          </button>)}
        </div>
      </div>}
      {panel !== "Profile" && panel !== "Cart" && panel !== "Checkout" && panel !== "Wishlist" && user &&
        <button className="account-back" onClick={() => open("Profile")}>My account</button>}
      {panel === "Account details" && user && <AccountDetails name={user.name} email={user.email} />}
      {panel === "Addresses" && user && <AddressBook name={user.name} />}
      {panel === "My orders" && <OrderHistory />}
      {panel === "Try-on history" && <TryOnHistory />}
      {panel === "Fitting settings" && profile && <Settings embedded initial={profile} onChange={() => router.refresh()} />}
      {panel === "Settings" && <AccountSecuritySettings onDeactivated={() => router.replace("/")} />}
      {panel === "Change password" && <form className="popup-password" onSubmit={password}>
        <p className="muted">Use at least 10 characters. Other devices will be signed out when you save.</p>
        <label>Current password<PasswordInput name="current" autoComplete="current-password" maxLength={200} required /></label>
        <label>New password<PasswordInput name="next" autoComplete="new-password" minLength={10} maxLength={200} required /></label>
        <label>Confirm new password<PasswordInput name="confirm" autoComplete="new-password" minLength={10} maxLength={200} required /></label>
        <button className="primary" disabled={pending}>Save password</button>
      </form>}
      {panel === "Wishlist" && <div className="favorite-list">
        {!favorites && !error && <p role="status">Loading wishlist…</p>}
        {favorites?.length === 0 && <p>Save a product with its heart button to see it here.</p>}
        {favorites?.map(item => <article key={item.id}>
          <button className="favorite-product" onClick={() => {
            setPanel(null);
            openProduct(item.id);
          }}><Image src={item.imagePath} alt="" width={64} height={80} /><span>{item.name}<small>{lkr.format(item.price)}</small></span></button>
          <button className="secondary" disabled={pending} onClick={() => void act(async () => {
            setFavorites(await request<Favorite[]>("/api/wishlist", {
              method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ productId: item.id, saved: false }),
            }));
          })}>Remove</button>
          <button className="secondary" disabled={pending || !item.defaultVariantId} onClick={() => void act(async () => {
            const cart = await request<{ itemCount: number }>("/api/wishlist", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ productId: item.id, variantId: item.defaultVariantId }) });
            setCartCount(cart.itemCount);
            window.dispatchEvent(new CustomEvent("fitora:cart-count", { detail: cart.itemCount }));
            setNotice("Added to your cart.");
          })}>{item.defaultVariantId ? "Move to cart" : "Out of stock"}</button>
        </article>)}
      </div>}
    </StorePopup>}
  </div>;
}
