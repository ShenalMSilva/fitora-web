"use client";

import { useEffect, useState, type FormEvent } from "react";
import { message, request } from "./request";
import { PasswordInput } from "./password-input";
import { SuccessToast } from "./success-toast";
import { passwordValidationError, passwordsMatch } from "@/lib/phone-validation";

export type StaffTask = {
  id: string; title: string; description: string; status: string; kind: string;
  assignee: string; assigneeId: string; assigneeActive: number; creator: string;
};
export type StaffActivity = { id: string; subjectId: string; kind: string; detail: string; createdAt: string; actor: string };
type Workspace = {
  summary: { label: string; value: number }[];
  tasks: StaffTask[]; assigned: StaffTask[]; staff: { id: string; name: string; role: string }[];
  notices: { id: string; text: string; readAt: string | null }[];
  reports: { orders: { open: number; pendingTransfers: number } | null; inventory: { variants: number; available: number; low: number } | null } | null;
};
const endpoint = "/api/staff/workspace";
const statuses = { OPEN:"Open", IN_PROGRESS:"In progress", BLOCKED:"Blocked", DONE:"Done" };

export function StaffWorkspace({ name, email, role, manage, view = "tasks" }: {
  name: string; email: string; role: string; manage: boolean; view?: "tasks" | "account";
}) {
  const [data, setData] = useState<Workspace>();
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (view === "account") return;
    let active = true;
    request<Workspace>(endpoint).then(value => { if (active) setData(value); }).catch(issue => { if (active) setError(message(issue)); });
    return () => { active = false; };
  }, [view]);
  async function update(url: string, method: string, body: object, done?: () => void) {
    setError("");
    setNotice("");
    setBusy(true);
    try {
      const response = await request<Workspace>(url, { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      if (url === endpoint) setData(response);
      setNotice(url === endpoint ? "Saved." : "Password changed.");
      done?.();
    } catch (issue) { setError(message(issue)); }
    finally { setBusy(false); }
  }
  function submit(event: FormEvent<HTMLFormElement>, action: string, extra?: object) {
    event.preventDefault();
    const form = event.currentTarget;
    void update(endpoint, "PATCH", { action, ...Object.fromEntries(new FormData(form)), ...extra }, () => form.reset());
  }
  const options = data?.staff.map(member => <option key={member.id} value={member.id}>{member.name} · {member.role.replaceAll("_"," ")}</option>);
  function taskCard(task: StaffTask, reassign = false) {
    return <article className="panel staff-task-card" key={task.id}>
      <div className="staff-task-copy"><header><h3>{task.title}</h3><span className="staff-task-kind" data-kind={task.kind}>{task.kind === "ISSUE" ? "Operational issue" : "Task"}</span></header>
        {task.description&&<p>{task.description}</p>}<small>{task.assignee}{!task.assigneeActive&&" · Inactive"} · Assigned by {task.creator}</small></div>
      <div className="staff-task-actions"><label>Status<select value={task.status} disabled={busy} onChange={e => void update(endpoint, "PATCH", { action: "status", id: task.id, status: e.target.value })}>
        {Object.entries(statuses).map(([value,label]) => <option key={value} value={value}>{label}</option>)}
      </select></label>
      {reassign && task.status !== "DONE" && <details className="staff-task-reassign"><summary>Reassign task</summary><form className="store-form" onSubmit={e => submit(e, "reassign", { id: task.id })}>
        <label>Assign to<select name="assigneeId" required defaultValue=""><option value="">Select staff member</option>{options}</select></label>
        <button className="secondary" disabled={busy}>Reassign</button>
      </form></details>}</div>
    </article>;
  }
  return <>
    {view === "tasks" && <div className="staff-workspace-content">
    <section id="summary" className="panel staff-work-summary"><h2>Work summary</h2>
      <div className="staff-work-metrics">{data&&<>
        <article><span>Open tasks</span><strong>{data.tasks.filter(task => task.status !== "DONE").length}</strong></article>
        <article><span>Unread notifications</span><strong>{data.notices.filter(item => !item.readAt).length}</strong></article>
        {manage&&<article><span>Open issues</span><strong>{data.assigned.filter(task => task.kind === "ISSUE" && task.status !== "DONE").length}</strong></article>}
        {data.summary.map(item=><article key={item.label}><span>{item.label}</span><strong>{item.value}</strong></article>)}
        {data.reports?.orders&&<article><span>Pending transfers</span><strong>{data.reports.orders.pendingTransfers}</strong></article>}
        {data.reports?.inventory&&<><article><span>Active variants</span><strong>{data.reports.inventory.variants}</strong></article><article><span>Available units</span><strong>{data.reports.inventory.available}</strong></article></>}
      </>}</div>
      {!data && !error && <p role="status">Loading workspace…</p>}
      {error && <p role="alert" className="error">{error}</p>}
      {notice && <p role="status" className="ready">{notice}</p>}
    </section>
    {data&&data.notices.length>0&&<section id="notifications" className="orders-list staff-task-section staff-task-notifications"><header><div><h2>Notifications</h2><p>Updates about task assignments and progress.</p></div></header>
      {data.notices.map(item => <article className={`panel staff-notice${item.readAt?"":" is-unread"}`} key={item.id}><p>{item.text}</p>
        {!item.readAt && <button className="secondary" disabled={busy} onClick={() => void update(endpoint, "PATCH", { action: "read", id: item.id })}>Mark as read</button>}
      </article>)}
    </section>}
    <section id="my-tasks" className="orders-list staff-task-section"><header><div><h2>My tasks</h2><p>Work assigned to your account. Update each status as you make progress.</p></div></header>
      {data?.tasks.length === 0 && <p className="staff-work-empty">No tasks assigned yet. A manager can assign work to you below.</p>}{data?.tasks.map(task => taskCard(task))}
    </section>
    {manage && <section id="assigned" className="orders-list staff-task-section"><header><div><h2>Assign work</h2><p>Choose a staff member. They’ll get a notification and can update the task status.</p></div></header>
      <form className="panel store-form staff-task-create" onSubmit={e => submit(e, "assign")}>
        <div className="staff-task-fields"><label>Task title<input name="title" placeholder="e.g. Receive supplier delivery" required maxLength={120} /></label>
        <label>Type<select name="kind"><option value="WORK">Task</option><option value="ISSUE">Operational issue</option></select><small>Use “Operational issue” for a problem that needs attention.</small></label>
        <label className="staff-task-description">Description<textarea name="description" rows={3} placeholder="Add instructions or context (optional)" maxLength={2000} /></label>
        <label>Assign to<select name="assigneeId" required defaultValue=""><option value="">Select staff member</option>{options}</select></label>
        <button className="primary" disabled={busy || !data?.staff.length}>{busy?"Assigning…":"Assign task"}</button></div>
        {!data?.staff.length&&<p className="staff-work-empty">No active staff members are available to assign work to.</p>}
      </form>
      {data?.assigned.length===0?<p className="staff-work-empty">No tasks or operational issues have been assigned yet.</p>:data?.assigned.map(task => taskCard(task, true))}
    </section>}
    </div>}
    {view === "account" && <div className="staff-account-content">
    <section id="staff-profile" className="panel staff-account-profile" aria-labelledby="staff-profile-heading">
      <div className="staff-account-avatar" aria-hidden="true">{name.trim().charAt(0).toUpperCase()}</div>
      <div className="staff-account-identity">
        <span className="staff-account-eyebrow">YOUR ACCOUNT</span>
        <h2 id="staff-profile-heading">{name}</h2>
        <span className="staff-account-role">{role.replaceAll("_", " ")}</span>
      </div>
      <div className="staff-account-email"><span>Email address</span><strong>{email}</strong></div>
    </section>
    <section id="staff-password" className="panel staff-password-panel" aria-labelledby="staff-password-heading">
      <header className="staff-account-section-heading"><div><h2 id="staff-password-heading">Change your password</h2><p>Use a strong password you don’t use on other websites.</p></div></header>
      <form className="store-form staff-password-form" onSubmit={event => {
        event.preventDefault();
        const form = event.currentTarget;
        const { current, next, confirm } = Object.fromEntries(new FormData(form));
        const validationError = passwordValidationError(next);
        if (validationError) { setError(validationError); return; }
        if (!passwordsMatch(next, confirm)) { setError("The new passwords do not match."); return; }
        void update("/api/account/password", "POST", { current, next }, () => form.reset());
      }}>
        <label>Current password<PasswordInput name="current" autoComplete="current-password" maxLength={200} required /></label>
        <label>New password<PasswordInput name="next" autoComplete="new-password" minLength={10} maxLength={200} required /></label>
        <label>Confirm password<PasswordInput name="confirm" autoComplete="new-password" minLength={10} maxLength={200} required /></label>
        <small className="staff-password-hint">Choose at least 10 characters. Your new password must match in both fields.</small>
        <button className="primary" disabled={busy}>{busy ? "Updating password…" : "Update password"}</button>
        {error && <p role="alert" className="error">{error}</p>}
        <SuccessToast message={notice} onDismiss={() => setNotice("")} />
      </form>
    </section>
    </div>}
  </>;
}
