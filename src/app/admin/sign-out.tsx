"use client";

import { useState } from "react";
import { request } from "@/components/request";
import styles from "./overview.module.css";

export function AdminSignOut() {
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  async function signOut() {
    setBusy(true);
    setFailed(false);
    try {
      await request("/api/auth/logout", { method: "POST" });
      window.location.replace("/login");
    } catch {
      setFailed(true);
      setBusy(false);
    }
  }

  return <>
    <button className={styles.signOut} type="button" disabled={busy} onClick={signOut}>
      {busy ? "Signing out…" : "Sign out"}
    </button>
    {failed && <p className={styles.signOutError} role="alert">Could not sign out. Try again.</p>}
  </>;
}
