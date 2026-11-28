"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { NavIcon } from "./nav-icon";

export function SignOutButton() {
  const router = useRouter(); const [busy, setBusy] = useState(false);
  async function signOut() {
    setBusy(true);
    try {
      await fetch("/api/auth/logout", { method: "POST" });
      router.replace("/");
      router.refresh();
    } finally { setBusy(false); }
  }
  return <button className="profile-link nav-button icon-link" type="button" onClick={() => void signOut()} disabled={busy}>
    <NavIcon name="logout" /><span className="icon-label">{busy ? "Signing out…" : "Sign out"}</span>
  </button>;
}
