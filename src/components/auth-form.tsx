"use client";

import Link from "next/link";
import Image from "next/image";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { message, request } from "./request";
import { PasswordInput } from "./password-input";
import { OnboardingWizard } from "./onboarding-wizard";
import { RecoveryForm } from "./recovery-form";
import { passwordValidationError } from "@/lib/phone-validation";

export function AuthForm({ mode, initialRecovery = false }: { mode: "login" | "register"; initialRecovery?: boolean }) {
  const router = useRouter();
  const [opening, setOpening] = useState(false);
  const [onboarding, setOnboarding] = useState(false);
  const [afterOnboarding, setAfterOnboarding] = useState("/");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [recovering, setRecovering] = useState(initialRecovery && mode === "login");
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setBusy(true); setError("");
    const form = new FormData(event.currentTarget);
    if (mode === "register") {
      const passwordError = passwordValidationError(form.get("password"));
      if (passwordError) { setError(passwordError); setBusy(false); return; }
    }
    try {
      const result = await request<{ destination: string; onboardingRequired?: boolean }>(`/api/auth/${mode}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({
        name: form.get("name"), email: form.get("email"), password: form.get("password"),
      }) });
      const returnTo = new URLSearchParams(window.location.search).get("next");
      const accountDestination = result.destination === "/account" || result.destination === "/account/onboarding";
      const defaultDestination = result.destination === "/account/onboarding" ? "/" : result.destination;
      const destination = accountDestination && returnTo && /^\/(?![\/\\])/.test(returnTo) && !/[\\\s]/.test(returnTo)
        ? returnTo : defaultDestination;
      if (result.onboardingRequired) {
        setAfterOnboarding(destination);
        setOnboarding(true);
        setBusy(false);
        return;
      }
      setOpening(true);
      if (destination === "/admin" || destination === "/staff") router.replace(destination);
      else window.location.replace(destination);
    } catch (issue) { setError(message(issue)); setBusy(false); }
  }
  const registering = mode === "register";
  return <main className="shell content-page auth-page">
    <div className="auth-layout" data-mode={mode}>
      <section className="auth-main" aria-labelledby="auth-heading">
        <span className="eyebrow">FITORA ACCOUNT</span>
        <h1 id="auth-heading">{onboarding ? <>Find pieces<br />that feel like you.</> : registering ? <>A better fit<br />starts here.</> : recovering ? <>Forgot<br />password?</> : <>Welcome<br />back.</>}</h1>
        <p className="auth-lede">{onboarding ? "A few quick steps help us suggest better fitting clothes and styles you’ll enjoy." : registering ? "Create an account to keep your cart, saved styles and orders together." : recovering ? "We’ll help you get back into your FITORA account." : "Sign in to pick up where you left off."}</p>
        {onboarding ? <div className="auth-onboarding"><OnboardingWizard onComplete={() => { setOpening(true); window.location.replace(afterOnboarding); }} /></div> : recovering ? <RecoveryForm embedded onBack={() => { setError(""); setRecovering(false); }} /> : <form aria-busy={busy} className="store-form panel auth-form" onSubmit={submit}>
          <div className="auth-form-heading"><span>{registering ? "NEW TO FITORA" : "YOUR ACCOUNT"}</span><strong>{registering ? "Create your account" : "Sign in to your account"}</strong></div>
          {error && <p className="error auth-error" role="alert">{error}</p>}
          {registering && <label>Full name<input name="name" autoComplete="name" minLength={2} maxLength={100} placeholder="Your name" required /></label>}
          <label>Email address<input name="email" type="email" autoComplete="email" maxLength={254} placeholder="you@example.com" required /></label>
          <label className="auth-password-label"><span>Password{!registering && <button type="button" className="auth-inline-link" onClick={() => setRecovering(true)}>Forgot password?</button>}</span><PasswordInput name="password" autoComplete={registering ? "new-password" : "current-password"} minLength={registering ? 10 : undefined} maxLength={200} placeholder={registering ? "At least 10 characters" : "Enter your password"} required /></label>
          {registering && <p className="auth-password-hint">Use at least 10 characters. You can change it later in account settings.</p>}
          <button className="primary auth-submit" disabled={busy}>{busy ? (opening ? "Opening your account…" : registering ? "Creating account…" : "Signing in…") : registering ? "Create account" : "Sign in"}</button>
          <p className="auth-switch">{registering ? <>Already have an account? <Link href="/login">Sign in</Link></> : <>New to FITORA? <Link href="/register">Create an account</Link></>}</p>
        </form>}
        {!onboarding && !recovering && <p className="auth-privacy">Your account keeps your shopping details in one place.</p>}
      </section>
      <aside className="auth-aside" aria-label="FITORA account benefits">
        <div className="auth-hero-image"><Image src="/src/fitora-auth-hero.png" alt="FITORA clothing campaign with a model in a linen outfit" fill priority sizes="(max-width: 760px) 100vw, 42vw" /></div>
        <div className="auth-aside-copy"><span className="auth-aside-kicker">THE FITORA EDIT</span><h2>{registering ? "Find pieces that feel like you." : recovering ? "A fresh start for your account." : "Good to have you back."}</h2><p>{registering ? "Thoughtful everyday styles, with your favorites and orders always close by." : recovering ? "Request a secure reset link and get back to the styles you love." : "Your saved styles, orders and personal fit profile are right where you left them."}</p></div>
        <div className="auth-aside-caption"><span>EVERYDAY PIECES</span><span>MADE TO FEEL YOURS</span></div>
      </aside>
    </div>
  </main>;
}
