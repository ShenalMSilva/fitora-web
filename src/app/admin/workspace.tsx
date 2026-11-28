"use client";

import type { ReactNode } from "react";
import Link, { useLinkStatus } from "next/link";
import { usePathname } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Bell, ChartNoAxesColumnIncreasing, House, Menu, Package, ReceiptText, Settings2, X, type LucideIcon } from "lucide-react";
import { AppIcon } from "@/components/app-icon";
import { AdminSignOut } from "./sign-out";
import { NotificationsPanel } from "@/components/notifications-panel";
import { NotificationsPopover } from "@/components/notifications-popover";
import { StorePopup } from "@/components/store-popup";
import styles from "./overview.module.css";

const sections = [
  { label: "Sales", icon: ReceiptText, links: [["Orders", "/admin/orders"], ["Returns & refunds", "/admin/returns"], ["Promotions", "/admin/promotions"]] },
  { label: "Catalogue", icon: Package, links: [["Products", "/admin/products"], ["Inventory", "/admin/inventory"], ["Product reviews", "/admin/reviews"]] },
  { label: "Reports", icon: ChartNoAxesColumnIncreasing, links: [["Sales & operations", "/admin/reports"], ["Audit history", "/admin/audit"]] },
  { label: "Settings", icon: Settings2, links: [["Staff access", "/admin/staff"], ["Website & settings", "/admin/content"], ["AI management", "/admin/ai"]] },
];

function NavigationStatus() {
  const { pending } = useLinkStatus();
  return <span className={styles.navPending} role="status">{pending ? "Loading…" : ""}</span>;
}

export function AdminWorkspace({ name, role, children, staff }: {
  name: string; role: string; children: ReactNode;
  staff?: { active: string; links: readonly (readonly [string, string])[] };
}) {
  const path = usePathname();
  const [menuOpen, setMenuOpen] = useState(false);
  const [notificationCount, setNotificationCount] = useState(0);
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const [alertCenterOpen, setAlertCenterOpen] = useState(false);
  const notificationRoot = useRef<HTMLDivElement>(null);
  const router = useRouter();
  const updateNotificationCount = useCallback((count: number) => setNotificationCount(count), []);
  useEffect(() => {
    fetch("/api/notifications").then(response => response.ok ? response.json() : null)
      .then(data => { if (data) setNotificationCount(data.unread ?? 0); }).catch(() => {});
    function update(event: Event) {
      const count = (event as CustomEvent<number>).detail;
      if (Number.isInteger(count) && count >= 0) setNotificationCount(count);
    }
    window.addEventListener("fitora:notifications-count", update);
    return () => window.removeEventListener("fitora:notifications-count", update);
  }, []);
  useEffect(() => {
    if (!notificationsOpen) return;
    function dismissOutside(event: PointerEvent) {
      if (notificationRoot.current && !notificationRoot.current.contains(event.target as Node)) setNotificationsOpen(false);
    }
    function dismissEscape(event: KeyboardEvent) {
      if (event.key === "Escape") setNotificationsOpen(false);
    }
    document.addEventListener("pointerdown", dismissOutside);
    document.addEventListener("keydown", dismissEscape);
    return () => {
      document.removeEventListener("pointerdown", dismissOutside);
      document.removeEventListener("keydown", dismissEscape);
    };
  }, [notificationsOpen]);
  const home = staff ? "/staff" : "/admin";
  const workspaceLabel = staff ? "Staff workspace" : "Store admin";
  const current = staff ? staff.links.find(([, href]) => href === staff.active)
    : sections.flatMap(section => section.links).find(([, href]) => path === href || path.startsWith(href + "/"));
  return <div className={styles.workspace}>
    <aside className={styles.sidebar} data-open={menuOpen}>
      <div className={styles.sidebarHead}>
        <Link href={home} className={styles.brand}>FITORA<span>.</span><small>{workspaceLabel}</small></Link>
        <button className={styles.menuToggle} type="button" aria-label={menuOpen ? "Close navigation" : "Open navigation"} aria-expanded={menuOpen} aria-controls="admin-navigation" onClick={() => setMenuOpen(open => !open)}><AppIcon icon={menuOpen ? X : Menu} /></button>
      </div>
      <nav id="admin-navigation" className={styles.navigation} aria-label={workspaceLabel}>
        <Link href={home} aria-current={(staff ? staff.active === home : path === home) ? "page" : undefined} onClick={() => setMenuOpen(false)}><House aria-hidden="true" size={18} strokeWidth={1.7} />Overview<NavigationStatus /></Link>
        {staff ? staff.links.map(([label, href]) => <Link key={href} href={href}
          aria-current={href === staff.active ? "page" : undefined} onClick={() => setMenuOpen(false)}>{label}<NavigationStatus /></Link>) : sections.map(section => {
          const active = section.links.some(([, href]) => current?.[1] === href);
          const SectionIcon: LucideIcon = section.icon;
          return <section className={styles.navSection} key={section.label} aria-label={section.label}>
            <h2 className={styles.navTopic} data-active={active || undefined}>
              <AppIcon icon={SectionIcon} />
              <span>{section.label}</span>
            </h2>
            <div className={styles.navChildren}>
              {section.links.map(([label, href]) => <Link key={href} href={href}
                aria-current={current?.[1] === href ? "page" : undefined} onClick={() => setMenuOpen(false)}>{label}<NavigationStatus /></Link>)}
            </div>
          </section>;
        })}
      </nav>
      <Link className={styles.storeLink} href="/">View storefront</Link>
    </aside>
    <div className={styles.content}>
      <header className={styles.topbar}>
        <div className={styles.breadcrumb}><Link href={home}>{workspaceLabel}</Link><span aria-hidden="true">/</span><strong>{current?.[0] ?? "Overview"}</strong></div>
        <div className={styles.notificationAnchor} ref={notificationRoot}>
          <button className={styles.notifications} type="button" aria-expanded={notificationsOpen} aria-controls="workspace-notification-popover" aria-label={`Notifications${notificationCount ? `, ${notificationCount} unread` : ""}`} title="Notifications" onClick={() => setNotificationsOpen(open => !open)}>
            <AppIcon icon={Bell} />
            {notificationCount > 0 && <span>{notificationCount > 99 ? "99+" : notificationCount}</span>}
          </button>
          {notificationsOpen && <NotificationsPopover id="workspace-notification-popover" unread={notificationCount}
            onUpdate={updateNotificationCount} onClose={() => setNotificationsOpen(false)} onAlertCenter={() => {
              setNotificationsOpen(false);
              if (staff) router.push("/staff?view=notifications");
              else setAlertCenterOpen(true);
            }} />}
        </div>
        <details className={styles.account} key={path}>
          <summary><span className={styles.avatar} aria-hidden="true">{name.trim().slice(0, 1).toUpperCase()}</span><span>{name}<small>{role.toLowerCase().replaceAll("_", " ").replace(/\b\w/g, letter => letter.toUpperCase())}</small></span></summary>
          <div className={styles.accountMenu}><AdminSignOut /></div>
        </details>
      </header>
      {children}
      {alertCenterOpen && <StorePopup title="Notifications" close={() => setAlertCenterOpen(false)}><NotificationsPanel /></StorePopup>}
    </div>
  </div>;
}
