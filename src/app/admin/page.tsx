import Image from "next/image";
import Link from "next/link";
import type { CSSProperties } from "react";
import { redirect } from "next/navigation";
import { ChartNoAxesColumnIncreasing, ClipboardCheck, ClipboardList, CreditCard, Package, PackageCheck, RotateCcw, Shirt, ShoppingBag, Tag, TriangleAlert, Truck, UsersRound, type LucideIcon } from "lucide-react";
import { RatingStars } from "@/components/rating-stars";
import { AppIcon } from "@/components/app-icon";
import { currentUser } from "@/lib/store";
import { StaffWorkspace } from "@/components/staff-workspace";
import { adminDashboard, recentOrderVolume } from "@/lib/admin-reporting";
import styles from "./overview.module.css";

export const dynamic = "force-dynamic";

const money = new Intl.NumberFormat("en-LK", { style: "currency", currency: "LKR", maximumFractionDigits: 0 });
const number = new Intl.NumberFormat("en-LK");
const chartDate = new Intl.DateTimeFormat("en-LK", { day: "numeric", month: "short", timeZone: "UTC" });
const activityDate = new Intl.DateTimeFormat("en-LK", { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit", timeZone: "UTC" });
const readable = (value: string) => value.toLowerCase().replaceAll("_", " ").replace(/^./, character => character.toUpperCase());
const asUtcDate = (value: string) => new Date(/[zZ]|[+-]\d\d:\d\d$/.test(value) ? value : `${value.replace(" ", "T")}Z`);

const dashboardIcons: Record<"orders" | "orderQueue" | "customers" | "products" | "stock" | "payments" | "returns" | "activity" | "ai" | "promotion", LucideIcon> = {
  orders: ShoppingBag,
  orderQueue: ClipboardList,
  customers: UsersRound,
  products: Package,
  stock: TriangleAlert,
  payments: CreditCard,
  returns: RotateCcw,
  activity: ChartNoAxesColumnIncreasing,
  ai: Shirt,
  promotion: Tag,
};
function Icon({ kind }: { kind: keyof typeof dashboardIcons }) {
  const DashboardIcon = dashboardIcons[kind];
  return <AppIcon icon={DashboardIcon} />;
}
function activityIcon(action: string, entityType: string): LucideIcon {
  const value = `${action} ${entityType}`.toUpperCase();
  if (value.includes("SHIPMENT") || value.includes("DISPATCH")) return Truck;
  if (value.includes("PAYMENT")) return CreditCard;
  if (value.includes("FULFILLMENT") || value.includes("INVENTORY") || value.includes("RECEIVED")) return PackageCheck;
  if (value.includes("TASK")) return ClipboardCheck;
  if (value.includes("ORDER") || value.includes("PURCHASE")) return ClipboardList;
  if (value.includes("AI") || value.includes("TRY_ON")) return Shirt;
  return ChartNoAxesColumnIncreasing;
}

export default async function AdminPage({ searchParams }: { searchParams: Promise<{ view?: string }> }) {
  const user = await currentUser();
  if (!user) redirect("/login");
  if (user.role !== "ADMIN" && user.role !== "SUPER_ADMIN") redirect("/staff");
  const { view } = await searchParams;
  if (view === "account") return <main className="shell content-page"><header className={styles.heading}><div><span className={styles.eyebrow}>FITORA · STORE ADMIN</span><h1>Profile &amp; password</h1><p>Manage your staff account.</p></div></header><StaffWorkspace name={user.name} email={user.email} role={user.role} manage={false} view="account" /></main>;

  const { metrics, recentActivity, topSelling, recentReviews, seededCatalogue } = adminDashboard(user);
  const days = recentOrderVolume(user);
  const weekTotal = days.reduce((total, day) => total + day.total, 0);
  const chartMax = Math.max(1, ...days.map(day => day.total));
  const summary = [
    { label: "Orders", value: number.format(metrics.orders), href: "/admin/orders", icon: "orders" as const },
    { label: "Customers", value: number.format(metrics.customers), href: "/admin/reports", icon: "customers" as const },
    { label: "Products", value: number.format(metrics.products), href: "/admin/products", icon: "products" as const, note: seededCatalogue ? "Starter catalogue included" : undefined },
    { label: "Low stock", value: number.format(metrics.lowStock), href: "/admin/inventory", icon: "stock" as const },
  ];
  const attention = [
    { label: "Pending orders", value: metrics.pendingOrders, href: "/admin/orders", icon: "orderQueue" as const },
    { label: "Pending payments", value: metrics.pendingPayments, href: "/admin/orders", icon: "payments" as const },
    { label: "Pending returns", value: metrics.pendingReturns, href: "/admin/returns", icon: "returns" as const },
    { label: "Low-stock variants", value: metrics.lowStock, href: "/admin/inventory", icon: "stock" as const },
  ];
  const salesArt = topSelling[0]?.imagePath;

  return <main className={styles.overview}>
      <header className={styles.heading}>
        <div><span className={styles.eyebrow}>FITORA · STORE ADMIN</span><h1>Store Overview</h1><p>Welcome back, {user.name}</p></div>
        <Link className={styles.primary} href="/admin/products">Manage products</Link>
      </header>

      <section className={styles.summary} aria-label="Store performance">
        <Link className={styles.salesCard} href="/admin/reports" style={salesArt ? { "--sales-art": `url("${salesArt}")` } as CSSProperties : undefined}>
          <span className={styles.salesLabel}>NET COLLECTED SALES · ALL TIME</span>
          <strong>{money.format(metrics.sales)}</strong>
          <small>Paid orders less recorded refunds</small>
          <span className={styles.salesLink}>View sales report</span>
        </Link>
        <div className={styles.metricStack}>
        {summary.map(metric => <Link className={styles.metric} key={metric.label} href={metric.href}>
          <span className={styles.metricIcon}><Icon kind={metric.icon}/></span><span className={styles.metricLabel}>{metric.label}</span>
          <strong>{metric.value}</strong>{metric.note && <small>{metric.note}</small>}
        </Link>)}
        </div>
      </section>

      <div className={styles.dashboardGrid}>
        <section className={`${styles.card} ${styles.chartCard}`} aria-labelledby="orders-trend-heading">
          <div className={styles.cardHeader}>
            <div><h2 id="orders-trend-heading">Orders this week</h2><p className={styles.chartCaption}>Last 7 days · UTC · Excludes cancelled orders</p></div>
            <div className={styles.chartTotal}><strong>{number.format(weekTotal)}</strong><span>total orders</span></div>
          </div>
          {weekTotal ? <ol className={styles.orderChart} aria-label="Daily order counts">
            {days.map(day => <li key={day.day} title={`${number.format(day.total)} orders`}>
              <span className={styles.barTrack}>
                <strong>{number.format(day.total)}</strong>
                <span className={styles.barFill} style={{ height: `${Math.max(day.total ? 5 : 0, 100 * day.total / chartMax)}%` }} aria-hidden="true" />
              </span>
              <time dateTime={day.day}>{chartDate.format(new Date(day.day))}</time>
            </li>)}
          </ol> : <div className={styles.chartEmpty}><span>No orders in the last seven days.</span><p>New orders will appear here as they arrive.</p></div>}
          {weekTotal > 0 && <div className={styles.chartFooter}><span>Daily order volume</span><Link href="/admin/orders">View orders</Link></div>}
        </section>

        <section className={`${styles.card} ${styles.queueCard}`} aria-labelledby="action-heading">
          <div className={styles.cardHeader}><div><h2 id="action-heading">Operations queue</h2><p className={styles.chartCaption}>Work that may need attention</p></div></div>
          <ul className={styles.attention}>
            {attention.map(item => <li key={item.label} data-pending={item.value > 0 || undefined}><Link href={item.href}>
              <span className={styles.queueIcon}><Icon kind={item.icon}/></span><span>{item.label}</span><strong className={item.value ? styles.alertCount : styles.zeroCount}>{number.format(item.value)}</strong>
            </Link></li>)}
          </ul>
          <div className={styles.secondaryMetrics}>
            <Link href="/admin/staff"><span>Active staff</span><strong>{number.format(metrics.activeStaff)}</strong></Link>
            <Link href="/admin/ai"><span>AI attempts today</span><strong>{number.format(metrics.aiGenerations)}</strong></Link>
          </div>
        </section>

        <section className={`${styles.card} ${styles.activityCard}`} aria-labelledby="activity-heading">
          <div className={styles.cardHeader}><h2 id="activity-heading">Recent activity</h2><Link href="/admin/audit">View audit history</Link></div>
          {recentActivity.length ? <ul className={styles.activity}>
            {recentActivity.slice(0, 5).map((entry, index) => <li key={`${entry.id}-${index}`}>
              <div className={styles.activityEntry}><span className={styles.activityMark} aria-hidden="true"><AppIcon icon={activityIcon(entry.action, entry.entityType)} /></span><div><strong>{readable(entry.action)}</strong><span>{entry.actor} <i>·</i> {readable(entry.entityType)}</span></div></div>
              <time dateTime={entry.createdAt}>{activityDate.format(asUtcDate(entry.createdAt))}</time>
            </li>)}
          </ul> : <p className={styles.empty}>Staff and admin actions will appear here.</p>}
        </section>

        <section className={`${styles.card} ${styles.quickCard}`} aria-labelledby="quick-heading">
          <div className={styles.cardHeader}><h2 id="quick-heading">Quick actions</h2></div>
          <div className={styles.quickActions}>
            <Link href="/admin/products"><Icon kind="products"/>Manage products</Link>
            <Link href="/admin/promotions"><Icon kind="promotion"/>Create promotion</Link>
            <Link href="/admin/reports"><Icon kind="activity"/>View reports</Link>
          </div>
          <div className={styles.subWidget}>
            <div className={styles.subHeader}><h3>Top-selling products</h3><span>Last 30 days</span></div>
            {topSelling.length ? <ul className={styles.productList}>{topSelling.slice(0, 3).map(product => <li key={product.id}>
              <Image src={product.imagePath} alt="" width={48} height={58}/><div><strong>{product.name}</strong><span>{money.format(product.price)}</span></div><small>{number.format(product.units)} sold</small>
            </li>)}</ul> : <p className={styles.widgetEmpty}>Paid sales will appear here.</p>}
          </div>
        </section>

        <section className={`${styles.card} ${styles.reviewsCard}`} aria-labelledby="reviews-heading">
          <div className={styles.cardHeader}><h2 id="reviews-heading">Recent reviews</h2><Link href="/admin/reviews">View all reviews</Link></div>
          {recentReviews.length ? <ul className={styles.reviewList}>{recentReviews.map(review => <li key={review.id}>
            <Image src={review.imagePath} alt="" width={62} height={76}/><div className={styles.reviewBody}>
              <div className={styles.reviewTitle}><strong>{review.productName}</strong><time dateTime={review.createdAt}>{activityDate.format(asUtcDate(review.createdAt))}</time></div>
              <RatingStars rating={review.rating} />
              {review.title && <strong className={styles.reviewHeading}>{review.title}</strong>}<p>{review.body}</p>
            </div>
          </li>)}</ul> : <p className={styles.widgetEmpty}>Approved customer reviews will appear here.</p>}
        </section>
      </div>
    </main>;
}
