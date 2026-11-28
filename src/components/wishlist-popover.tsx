"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useState } from "react";
import { ChevronRight, Heart, X } from "lucide-react";
import { AppIcon } from "./app-icon";
import { message, request } from "./request";

type Favorite = { id: string; name: string; price: number; imagePath: string; available: number };
const money = new Intl.NumberFormat("en-LK", { style: "currency", currency: "LKR", maximumFractionDigits: 0 });

export function WishlistPopover({ id, onClose, onViewAll }: { id: string; onClose: () => void; onViewAll: () => void }) {
  const [items, setItems] = useState<Favorite[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  useEffect(() => {
    let live = true;
    request<Favorite[]>("/api/wishlist")
      .then(result => { if (live) { setItems(result); setError(""); } })
      .catch(issue => { if (live) setError(message(issue)); })
      .finally(() => { if (live) setLoading(false); });
    return () => { live = false; };
  }, []);

  async function remove(productId: string) {
    try {
      const next = await request<Favorite[]>("/api/favorites", {
        method: "PUT", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ productId, saved: false }),
      });
      setItems(next);
      setError("");
    } catch (issue) { setError(message(issue)); }
  }

  return <section id={id} className="notification-popover wishlist-popover" aria-label="Wishlist">
    <header className="notification-popover-header">
      <span className="notification-popover-bell wishlist-popover-heart"><AppIcon icon={Heart} /></span>
      <strong>Wishlist</strong>
      <span className="notification-unread-count">{items.length}</span>
      <button className="notification-close" type="button" aria-label="Close wishlist" onClick={onClose}><AppIcon icon={X} /></button>
    </header>
    <div className="notification-popover-list wishlist-popover-list" aria-live="polite">
      {error && <p className="notification-popover-empty" role="alert">{error}</p>}
      {loading && !items.length && !error && <p className="notification-popover-empty">Loading your saved styles…</p>}
      {!loading && !items.length && !error && <p className="notification-popover-empty">Your saved styles will appear here. Tap a heart to save a piece.</p>}
      {items.slice(0, 5).map(item => <article key={item.id} className="wishlist-popover-item">
        <Link href={`/shop?product=${encodeURIComponent(item.id)}#collection`} className="wishlist-popover-product" onClick={onClose}>
          <Image unoptimized src={item.imagePath} alt="" width={52} height={64} />
          <span><strong>{item.name}</strong><small>{money.format(item.price)}{item.available < 1 ? " · Out of stock" : ""}</small></span>
        </Link>
        <button type="button" className="wishlist-popover-remove" aria-label={`Remove ${item.name} from wishlist`} onClick={() => void remove(item.id)}><AppIcon icon={X} /></button>
      </article>)}
    </div>
    <button className="notification-alert-center wishlist-view-all" type="button" onClick={onViewAll}>View wishlist <AppIcon icon={ChevronRight} /></button>
  </section>;
}
