import type { ReactNode } from "react";
import Link from "next/link";
import {
  Bell, ClipboardCheck, Package, RotateCcw, ShoppingBag, Truck, UserRound,
  UsersRound, type LucideIcon,
} from "lucide-react";
import { AppIcon } from "@/components/app-icon";
import { AdminWorkspace } from "@/app/admin/workspace";
import styles from "@/app/admin/overview.module.css";
import { StaffWorkspace } from "./staff-workspace";

type Tool = { id: string; title: string; content: ReactNode };
type Section = readonly [string, string];
const hrefFor = (id: string) => "/staff?view=" + id;

const sectionIcons: Record<string, LucideIcon> = {
  orders: ShoppingBag,
  stock: Package,
  products: Package,
  returns: RotateCcw,
  support: UsersRound,
  notifications: Bell,
  tasks: ClipboardCheck,
  account: UserRound,
};

const summaryIcons: Record<string, LucideIcon> = {
  "Low-stock variants": Package,
  "Assigned deliveries": Truck,
  "Orders ready to process": ShoppingBag,
  "Open orders": ShoppingBag,
};

const sectionDescriptions: Record<string, string> = {
  orders: "Process eligible orders and assign a delivery rider after packing.",
  stock: "Review availability, receive stock, and inspect inventory.",
  products: "Create catalogue products and enter their sizes, prices, variants, and fit details.",
  returns: "Review return requests and record returned items.",
  support: "Respond to customer questions and check order details.",
  notifications: "See updates about work assigned to you.",
  tasks: "Review tasks and operational reports available to your role.",
  account: "Manage your profile and password.",
};

export function StaffDashboard({ title, description, name, email, role, manage, tools, view, summary }: {
  title: string; description: string; name: string; email: string; role: string;
  manage: boolean; tools: Tool[]; view?: string;
  summary: { label: string; value: number }[];
}) {
  const sections: Section[] = [
    ...tools.map(item => [item.id, item.title] as const),
    ["tasks", manage ? "Tasks & reports" : "My tasks"],
    ["account", "Profile & password"],
  ];
  const active = sections.find(([id]) => id === view);
  const tool = tools.find(item => item.id === active?.[0]);
  const primary = sections[0];
  const roleName = role.toLowerCase().replaceAll("_", " ");

  return <AdminWorkspace name={name} role={role} staff={{
    active: active ? hrefFor(active[0]) : "/staff",
    links: sections.map(([id, label]) => [label, hrefFor(id)] as const),
  }}>
    <main className="shell content-page">
      <header className={styles.heading}>
        <div>
          <span className={styles.eyebrow}>FITORA · {roleName.toUpperCase()} DASHBOARD</span>
          <h1>{active?.[1] ?? title}</h1>
          <p>{active ? title : `Welcome back, ${name}`}</p>
        </div>
      </header>
      {active ? (tool?.content ?? <StaffWorkspace key={active[0]} name={name} email={email}
        role={role} manage={manage} view={active[0] === "account" ? "account" : "tasks"} />) : <>
        <section className={`${styles.summary} ${summary.length ? styles.staffSummary : styles.staffSummaryEmpty}`} aria-label="Your work summary">
          <Link className={styles.staffHero} href={hrefFor(primary[0])}>
            <span className={styles.salesLabel}>YOUR ROLE WORKSPACE</span>
            <strong>{title}</strong>
            <small>{description}</small>
            <span className={styles.salesLink}>Open {primary[1]}</span>
          </Link>
          {summary.length > 0 && <div className={styles.staffMetricStack}>
            {summary.map(metric => {
              const MetricIcon = summaryIcons[metric.label] ?? ClipboardCheck;
              const destination = metric.label.toLowerCase().includes("stock") ? "stock" : "orders";
              return <Link className={styles.metric} key={metric.label} href={hrefFor(destination)}>
                <span className={styles.metricIcon}><AppIcon icon={MetricIcon} /></span>
                <span className={styles.metricLabel}>{metric.label}</span>
                <strong>{metric.value}</strong>
              </Link>;
            })}
          </div>}
        </section>

        <div className={styles.staffDashboardGrid}>
          <section className={styles.card} aria-labelledby="staff-workspaces-heading">
            <div className={styles.cardHeader}>
              <div><h2 id="staff-workspaces-heading">Your workspaces</h2><p className={styles.chartCaption}>Tools available for your role</p></div>
            </div>
            <ul className={styles.staffWorkspaceList}>
              {sections.map(([id, label]) => {
                const SectionIcon = sectionIcons[id] ?? ClipboardCheck;
                return <li key={id}><Link href={hrefFor(id)}>
                  <span className={styles.activityMark} aria-hidden="true"><AppIcon icon={SectionIcon} /></span>
                  <span className={styles.staffWorkspaceText}><strong>{label}</strong><small>{sectionDescriptions[id] ?? "Open your workspace."}</small></span>
                  <span className={styles.staffOpenLabel}>Open</span>
                </Link></li>;
              })}
            </ul>
          </section>

          <section className={styles.card} aria-labelledby="staff-overview-heading">
            <div className={styles.cardHeader}><h2 id="staff-overview-heading">Role overview</h2></div>
            <div className={styles.staffOverviewBody}>
              <span className={styles.staffRoleIcon} aria-hidden="true"><AppIcon icon={sectionIcons[primary[0]] ?? Truck} /></span>
              <h3>{title}</h3>
              <p>{description}</p>
              <p className={styles.staffGreeting}>Signed in as <strong>{name}</strong></p>
              {summary.length > 0 && <ul className={styles.staffHighlights}>
                {summary.map(metric => <li key={metric.label}><span>{metric.label}</span><strong>{metric.value}</strong></li>)}
              </ul>}
              <Link className={styles.primary} href={hrefFor(primary[0])}>Go to {primary[1]}</Link>
            </div>
          </section>
        </div>
      </>}
    </main>
  </AdminWorkspace>;
}
