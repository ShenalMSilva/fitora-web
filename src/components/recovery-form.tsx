"use client";
import Link from "next/link";
import { useState, type FormEvent } from "react";
import { request, message } from "./request";
import { PasswordInput } from "./password-input";
import { passwordValidationError, passwordsMatch } from "@/lib/phone-validation";

export function RecoveryForm({ token, embedded = false, onBack }: { token?: string; embedded?: boolean; onBack?: () => void }) {
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");
  const [preview, setPreview] = useState("");
  const [busy, setBusy] = useState(false);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    if (token !== undefined) {
      const passwordError = passwordValidationError(fields.get("password"));
      if (passwordError) { setError(passwordError); return; }
      if (!passwordsMatch(fields.get("password"), fields.get("confirm"))) { setError("Passwords do not match."); return; }
    }
    setBusy(true); setError(""); setStatus(""); setPreview("");
    try {
      const result = await request<{ message?: string; resetUrl?: string }>(token === undefined ? "/api/auth/forgot-password" : "/api/auth/reset-password", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify(token === undefined ? { email: fields.get("email") } : { token, password: fields.get("password") }),
      });
      setStatus(result.message ?? "Password reset. Sign in with your new password.");
      setPreview(result.resetUrl ?? "");
    } catch (issue) { setError(message(issue)); }
    finally { setBusy(false); }
  }
  const requestReset = token === undefined;
  const form = <form className={`store-form panel${embedded ? " auth-form recovery-auth-form" : ""}`} onSubmit={submit}>
      {embedded && <div className="auth-form-heading"><span>ACCOUNT RECOVERY</span><strong>Reset your password</strong></div>}
      {embedded && <p className="recovery-intro">Enter the email address on your account and we’ll send you a password reset link.</p>}
      {requestReset ? <label>Email address<input type="email" name="email" maxLength={254} autoComplete="email" placeholder="you@example.com" required /></label> : <>
        <label>New password<PasswordInput name="password" minLength={10} maxLength={200} autoComplete="new-password" required /></label>
        <label>Confirm password<PasswordInput name="confirm" minLength={10} maxLength={200} autoComplete="new-password" required /></label></>}
      <button className={`primary${embedded ? " auth-submit" : ""}`} disabled={busy}>{busy ? "Please wait…" : requestReset ? "Send reset link" : "Continue"}</button>
      {status && <p role="status">{status}</p>}{error && <p role="alert" className="error">{error}</p>}
      {preview && <Link href={preview}>Development reset link</Link>}
      {embedded && onBack ? <button type="button" className="auth-back" onClick={onBack}>Back to sign in</button> : <Link href="/login">Back to sign in</Link>}
    </form>;
  return embedded ? form : <main className="shell content-page narrow"><h1>{requestReset ? "Forgot password" : "Reset password"}</h1>{form}</main>;
}
