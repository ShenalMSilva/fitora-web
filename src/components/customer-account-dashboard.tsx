"use client";

import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, type FormEvent } from "react";
import {
  Bell, Heart, MapPin, Package, Settings2, Shield, ShoppingBag, Star,
  UserRound, WandSparkles, type LucideIcon,
} from "lucide-react";
import type { ProfileView } from "@/lib/catalogue";
import type { StoreUser } from "@/lib/store";
import { AccountDetails, AccountReviewLinks, AccountSecuritySettings, AddressBook, OrderHistory, TryOnHistory } from "@/components/account-settings";
import { NotificationsPanel } from "@/components/notifications-panel";
import { Settings } from "@/components/settings";
import { SupportPanel } from "@/components/support-panel";
import { message, request } from "@/components/request";
import { AppIcon } from "@/components/app-icon";
import { PasswordInput } from "@/components/password-input";
import { SuccessToast } from "@/components/success-toast";
import { passwordValidationError, passwordsMatch } from "@/lib/phone-validation";
import styles from "@/app/(storefront)/account/account-dashboard.module.css";

type Section = { id: string; label: string; description: string; icon: LucideIcon };
type WishlistItem = { id: string; name: string; price: number; imagePath: string; available: number; defaultVariantId: string | null };
const sections: Section[] = [
  { id: "overview", label: "Overview", description: "Your account at a glance", icon: UserRound },
  { id: "profile", label: "Account details", description: "Name, email, and phone", icon: UserRound },
  { id: "addresses", label: "Addresses", description: "Shipping and billing details", icon: MapPin },
  { id: "orders", label: "My orders", description: "Purchases, delivery, and returns", icon: Package },
  { id: "wishlist", label: "Wishlist", description: "Products you have saved", icon: Heart },
  { id: "try-ons", label: "Try-on history", description: "Your saved virtual try-ons", icon: WandSparkles },
  { id: "fitting", label: "Your fitting profile", description: "Photo and measurements", icon: UserRound },
  { id: "reviews", label: "Reviews", description: "Review delivered purchases", icon: Star },
  { id: "notifications", label: "Notifications", description: "Order and account updates", icon: Bell },
  { id: "support", label: "Customer support", description: "Contact the FITORA team", icon: ShoppingBag },
  { id: "password", label: "Change password", description: "Update your sign-in password", icon: Shield },
  { id: "settings", label: "Settings", description: "Security and account settings", icon: Settings2 },
];

const routeFor = (id: string) => id === "overview" ? "/account" : `/account?section=${encodeURIComponent(id)}`;

function WishlistSection() {
  const [items, setItems] = useState<WishlistItem[] | null>(null);
  const [error, setError] = useState("");
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState("");
  useEffect(() => { request<WishlistItem[]>("/api/wishlist").then(setItems).catch(issue => setError(message(issue))); }, []);

  async function remove(id: string) {
    setBusy(id); setError(""); setStatus("");
    try {
      setItems(await request("/api/wishlist", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ productId: id, saved: false }) }));
      setStatus("Removed from your wishlist.");
    } catch (issue) { setError(message(issue)); }
    finally { setBusy(""); }
  }

  async function addToCart(item: WishlistItem) {
    if (!item.defaultVariantId) return;
    setBusy(item.id); setError(""); setStatus("");
    try {
      const cart = await request<{ itemCount: number }>("/api/wishlist", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ productId: item.id, variantId: item.defaultVariantId }) });
      window.dispatchEvent(new CustomEvent("fitora:cart-count", { detail: cart.itemCount }));
      setStatus("Added to your cart.");
    } catch (issue) { setError(message(issue)); }
    finally { setBusy(""); }
  }

  return <div className={styles.wishlist}>
    {error && <p className="error" role="alert">{error}</p>}{status && <p className="ready" role="status">{status}</p>}
    {!items && !error && <p role="status">Loading wishlist…</p>}
    {items?.length === 0 && <p className={styles.empty}>Your wishlist is empty. Save products with the heart button while shopping.</p>}
    {items?.map(item => <article className={styles.wishlistItem} key={item.id}>
      <Link href={`/shop?product=${encodeURIComponent(item.id)}#collection`} className={styles.wishlistProduct}>
        <Image src={item.imagePath} alt="" width={64} height={80} />
        <span><strong>{item.name}</strong><small>{new Intl.NumberFormat("en-LK", { style: "currency", currency: "LKR", maximumFractionDigits: 0 }).format(item.price)}</small></span>
      </Link>
      <div className={styles.wishlistActions}>
        <button className="secondary" disabled={busy === item.id} onClick={() => void remove(item.id)}>Remove</button>
        <button className="primary" disabled={busy === item.id || !item.defaultVariantId} onClick={() => void addToCart(item)}>{item.defaultVariantId ? "Add to cart" : "Out of stock"}</button>
      </div>
    </article>)}
  </div>;
}

function PasswordSection() {
  const [error, setError] = useState("");
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState(false);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setError(""); setStatus("");
    const form = event.currentTarget;
    const fields = new FormData(form);
    const current = fields.get("current");
    const next = fields.get("next");
    const validationError = passwordValidationError(next);
    if (validationError) { setError(validationError); return; }
    if (!passwordsMatch(next, fields.get("confirm"))) { setError("The new passwords do not match."); return; }
    setBusy(true);
    try {
      await request("/api/account/password", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ current, next }) });
      form.reset(); setStatus("Your password has been changed.");
    } catch (issue) { setError(message(issue)); }
    finally { setBusy(false); }
  }
  return <form className={`store-form panel ${styles.passwordForm}`} onSubmit={submit}>
    <p className="muted">Use at least 10 characters. Other devices will be signed out when you save.</p>
    <label>Current password<PasswordInput name="current" autoComplete="current-password" maxLength={200} required /></label>
    <label>New password<PasswordInput name="next" autoComplete="new-password" minLength={10} maxLength={200} required /></label>
    <label>Confirm new password<PasswordInput name="confirm" autoComplete="new-password" minLength={10} maxLength={200} required /></label>
    {error && <p className="error" role="alert">{error}</p>}{status && <p className="ready" role="status">{status}</p>}
    <SuccessToast message={status} onDismiss={() => setStatus("")} />
    <button className="primary" disabled={busy}>{busy ? "Saving…" : "Save password"}</button>
  </form>;
}

export function CustomerAccountDashboard({ user, section = "overview", profile }: { user: StoreUser; section?: string; profile: ProfileView | null }) {
  const router = useRouter();
  const active = sections.find(item => item.id === section) ?? sections[0];
  const sectionContent = () => {
    switch (active.id) {
      case "profile": return <AccountDetails name={user.name} email={user.email} />;
      case "addresses": return <AddressBook name={user.name} />;
      case "orders": return <OrderHistory />;
      case "wishlist": return <WishlistSection />;
      case "try-ons": return <TryOnHistory />;
      case "fitting": return profile ? <Settings initial={profile} dashboard /> : <p className={styles.empty}>Fitting profile settings are unavailable for this account.</p>;
      case "reviews": return <AccountReviewLinks />;
      case "notifications": return <NotificationsPanel />;
      case "support": return <SupportPanel mode="customer" />;
      case "password": return <PasswordSection />;
      case "settings": return <AccountSecuritySettings onDeactivated={() => router.replace("/")} />;
      default: return <Overview profile={profile} />;
    }
  };

  return <main className={`shell content-page ${styles.accountPage}`}>
    <div className={styles.breadcrumb}><Link href="/">Home</Link><span aria-hidden="true">/</span><strong>My account</strong><span aria-hidden="true">/</span><span>{active.label}</span></div>
    <header className={styles.heading}>
      <div><h1>{active.id === "overview" ? "My account" : active.label}</h1><p>{active.id === "overview" ? `Welcome back, ${user.name}` : active.description}</p></div>
    </header>
    <div className={styles.layout}>
      <aside className={styles.sidebar} data-overview={active.id === "overview"} aria-label="Customer account navigation">
        <div className={styles.identity}><span aria-hidden="true">{user.name.trim().slice(0, 1).toUpperCase()}</span><div><strong>{user.name}</strong><small>{user.email}</small></div></div>
        <nav>{sections.filter(item => item.id !== "fitting" || profile).map(item => <Link key={item.id} href={routeFor(item.id)} aria-current={active.id === item.id ? "page" : undefined}>
          <AppIcon icon={item.icon} /><span>{item.label}</span>
        </Link>)}</nav>
        <Link className={styles.shopLink} href="/shop">Continue shopping</Link>
      </aside>
      <section className={styles.main} data-overview={active.id === "overview"} data-section={active.id} aria-label={active.label}>
        {active.id !== "overview" && <div className={styles.sectionHeader}><div><span className={styles.sectionIcon}><AppIcon icon={active.icon} /></span><div><h2>{active.label}</h2><p>{active.description}</p></div></div></div>}
        <div className={styles.sectionContent}>{sectionContent()}</div>
      </section>
    </div>
  </main>;
}

function Overview({ profile }: { profile: ProfileView | null }) {
  const groups = [
    { title: "Your shortcuts", ids: ["orders", "wishlist", ...(profile ? ["fitting"] : []), "try-ons"] },
    { title: "Manage account", ids: ["profile", "addresses", "reviews", "notifications", "support", "password", "settings"] },
  ];
  return <div className={styles.overview}>
    <div className={styles.overviewGroups}>
      {groups.map(group => <section className={styles.overviewGroup} key={group.title}>
        <h2>{group.title}</h2>
        <div>{group.ids.map(id => {
          const item = sections.find(section => section.id === id);
          if (!item) return null;
          const description = item.id === "fitting"
            ? profile?.photoUrl ? "Your fitting photo is ready" : "Set up your photo and measurements"
            : item.description;
          return <Link className={styles.overviewLink} href={routeFor(item.id)} key={item.id}>
            <span className={styles.overviewIcon}><AppIcon icon={item.icon} /></span>
            <span className={styles.overviewLinkCopy}><strong>{item.label}</strong><small>{description}</small></span>
          </Link>;
        })}</div>
      </section>)}
    </div>
  </div>;
}
