"use client";
import Image from "next/image";
import { Check, Circle, CircleCheck, ImagePlus, LockKeyhole } from "lucide-react";
import { useRef, useState } from "react";
import type { ProfileView } from "@/lib/catalogue";
import { AppIcon } from "./app-icon";
import { message, request } from "./request";
import { StorePopup } from "./store-popup";
import { SuccessToast } from "./success-toast";

function uploadFittingPhoto(photo: File, progress: (value: number) => void) {
  return new Promise<ProfileView>((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    const body = new FormData();
    body.set("photo", photo);
    xhr.open("POST", "/api/profile/photo");
    xhr.upload.onprogress = event => {
      if (event.lengthComputable) progress(8 + Math.round(event.loaded / event.total * 68));
    };
    xhr.onload = () => {
      let result: ProfileView & { error?: string };
      try { result = JSON.parse(xhr.responseText) as ProfileView & { error?: string }; }
      catch { reject(new Error("The photo upload returned an invalid response.")); return; }
      if (xhr.status < 200 || xhr.status >= 300) reject(new Error(result.error || "Could not upload your photo. Please try again."));
      else resolve(result);
    };
    xhr.onerror = () => reject(new Error("Could not upload your photo. Check your connection and try again."));
    xhr.onabort = () => reject(new Error("Photo upload was cancelled."));
    xhr.send(body);
  });
}


export function Settings({ initial, embedded = false, dashboard = false, onChange }: { initial: ProfileView; embedded?: boolean; dashboard?: boolean; onChange?: (profile: ProfileView) => void }) {
  const [profile, setProfile] = useState(initial);
  function updateProfile(next: ProfileView) {
    setProfile(next);
    onChange?.(next);
    window.dispatchEvent(new CustomEvent<ProfileView>("fitora:fitting-profile-updated", { detail: next }));
  }
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const upload = useRef<HTMLInputElement>(null);
  const working = useRef(false);
  const [photoTipsOpen, setPhotoTipsOpen] = useState(false);
  const [photoTipsSeen, setPhotoTipsSeen] = useState(false);
  const [photoProgress, setPhotoProgress] = useState(0);
  const [photoStage, setPhotoStage] = useState<"uploading" | "preparing" | "complete" | null>(null);
  const [successToast, setSuccessToast] = useState("");

  function requestPhotoUpload() {
    if (photoTipsSeen) upload.current?.click();
    else setPhotoTipsOpen(true);
  }

  async function run(label: string, work: () => Promise<unknown>, done: string) {
    if (working.current) return;
    working.current = true;
    setBusy(label);
    setError("");
    setSuccessToast("");
    try { await work(); setSuccessToast(done); }
    catch (error) { setError(message(error)); }
    finally { working.current = false; setBusy(""); }
  }

  async function prepare(photoVersion: number, source: "generated" | "original" = "generated"): Promise<ProfileView> {
    const next = await request<ProfileView>("/api/profile/base", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ confirmed: true, photoVersion, source }),
    });
    updateProfile(next);
    return next;
  }

  const Shell = embedded || dashboard ? "section" : "main";
  return <Shell className={embedded ? "settings account-settings" : dashboard ? "settings account-fitting-settings" : "shell settings"}>
    {!embedded && !dashboard && <h1>Virtual fitting profile</h1>}
    <div className="fitting-profile-intro">
      <p>Use a clear, front-facing photo with your body in frame.</p>
      <p className={profile.ready ? "ready" : "muted"}><AppIcon icon={profile.ready ? CircleCheck : Circle} /> {profile.ready ? "Ready for try-on" : "Setup needed"}</p>
    </div>
    {busy && <p className="fitting-profile-status" role="status">{busy}</p>}
    {error && <p className="error" role="alert">{error}</p>}
    <div className="settings-grid">
      <section className="panel">
        <h2>Your photo</h2>
        <p className="muted">JPG, PNG or WebP · Up to 12 MB</p>
        <div className="fitting-photo-stage" data-state={photoStage ?? undefined}>
          {profile.photoUrl ? <Image unoptimized width={1024} height={1536} className="photo-thumb"
            src={profile.photoUrl} alt="Your original fitting photo" /> : <div className="fitting-photo-empty"><AppIcon icon={ImagePlus} /><span>Your fitting photo will appear here</span></div>}
          {photoStage && <div className={`fitting-photo-processing${photoStage === "complete" ? " is-complete" : ""}`} role="status" aria-live="polite">
            <span className="fitting-photo-lock">{photoStage === "complete" ? <Check size={19} /> : <LockKeyhole size={18} />}</span>
            <strong>{photoStage === "uploading" ? "Uploading your photo" : photoStage === "preparing" ? "Preparing your fitting profile" : "Ready for try-on"}</strong>
            <span>{photoStage === "complete" ? "Your photo is ready to use." : "Keep this page open while we finish."}</span>
            <span className="fitting-photo-progress" role="progressbar" aria-label="Photo setup progress" aria-valuemin={0} aria-valuemax={100} aria-valuenow={photoProgress}><span style={{ width: `${photoProgress}%` }} /></span>
            <small>{photoProgress}%</small>
          </div>}
        </div>
        <input hidden ref={upload} type="file" accept="image/jpeg,image/png,image/webp" onChange={event => {
          const photo = event.currentTarget.files?.[0];
          event.currentTarget.value = "";
          if (!photo) return;
          if (!/^image\/(jpeg|png|webp)$/.test(photo.type) || photo.size > 12 * 1024 * 1024) {
            setError(photo.size > 12 * 1024 * 1024 ? "Choose an image under 12 MB." : "Choose a JPG, PNG or WebP image.");
            return;
          }
          void run("Uploading photo and preparing private fitting reference…", async () => {
            setPhotoStage("uploading"); setPhotoProgress(3);
            try {
              const saved = await uploadFittingPhoto(photo, setPhotoProgress);
              updateProfile(saved);
              setPhotoStage("preparing"); setPhotoProgress(current => Math.max(current, 78));
              const timer = window.setInterval(() => setPhotoProgress(current => Math.min(94, current + 2)), 500);
              try {
                const prepared = await prepare(saved.photoVersion);
                if (!prepared.ready) throw new Error("Your photo uploaded, but the fitting profile is not ready yet. Please try again.");
              } finally { window.clearInterval(timer); }
              setPhotoProgress(100); setPhotoStage("complete");
              window.setTimeout(() => setPhotoStage(null), 1100);
            } catch (issue) { setPhotoStage(null); setPhotoProgress(0); throw issue; }
          }, "Your fitting profile is ready for try-on.");
        }} />
        <div className="actions">
          <button className="primary" disabled={!!busy} onClick={requestPhotoUpload}>
            {profile.photoUrl ? "Replace photo" : "Upload photo"}
          </button>
          <button type="button" className="secondary" disabled={!!busy} onClick={() => setPhotoTipsOpen(true)}>Photo tips</button>
          {profile.photoUrl && <button className="secondary" disabled={!!busy} onClick={() => {
            if (window.confirm("Delete your photo, private fitting reference and saved previews?")) {
              void run("Deleting your photo…", async () => {
                updateProfile(await request<ProfileView>("/api/profile/photo", { method: "DELETE" }));
              }, "Photo and fitting data deleted.");
            }
          }}>Delete photo</button>}
        </div>
        {profile.photoUrl && !profile.ready && <div className="actions">
          <button className="secondary" disabled={!!busy} onClick={() => {
            if (window.confirm("Prepare a private fitting reference from your saved photo? Your photo will be processed for virtual try-on.")) {
              void run("Preparing your fitting reference…", () => prepare(profile.photoVersion), "Your fitting profile is ready.");
            }
          }}>Prepare fitting profile</button>
          <button className="secondary" disabled={!!busy} onClick={() => {
            void run("Preparing your original photo…", () => prepare(profile.photoVersion, "original"), "Your fitting profile is ready.");
          }}>Use original photo</button>
        </div>}
        <details className="fitting-privacy"><summary>How your photo is used</summary>
          <p className="muted">FITORA uses your uploaded photo to prepare a private fitting reference and stores it with your account. New try-ons process the reference, your original photo, selected product image and saved measurements through our image service. Your original photo and previews are available only in your account. Deleting your photo also removes your saved fitting data.</p>
        </details>
      </section>
      <section className="panel">
        <form onSubmit={event => {
          event.preventDefault();
          const values = new FormData(event.currentTarget);
          const body = JSON.stringify(Object.fromEntries(["heightCm", "chestCm", "waistCm", "shoulderCm", "hipCm", "inseamCm"].map(key =>
            [key, values.get(key) ? Number(values.get(key)) : null])));
          void run("Saving measurements…", async () => {
            updateProfile(await request<ProfileView>("/api/profile", {
              method: "PATCH", headers: { "Content-Type": "application/json" }, body,
            }));
          }, "Measurements saved.");
        }}>
          <h2>Measurements</h2>
          <p className="muted">Used for size suggestions and to assess how a selected garment may fit in virtual try-on previews.</p>
          <div className="measurements">
            {([["heightCm", "Height", 80, 250], ["chestCm", "Chest / bust", 0.1, 350], ["waistCm", "Waist", 0.1, 350],
              ["shoulderCm", "Shoulder width", 20, 100], ["hipCm", "Hips", 30, 300], ["inseamCm", "Inside leg", 30, 150]] as const).map(
              ([name, label, min, max]) => <label key={name}>{label} (cm)
                <input name={name} type="number" min={min} max={max} step="any" defaultValue={initial[name] ?? ""} />
              </label>
            )}
            <button className="primary" disabled={!!busy}>Save measurements</button>
          </div>
        </form>
      </section>
    </div>
    <SuccessToast message={successToast} onDismiss={() => setSuccessToast("")} />
    {photoTipsOpen && <StorePopup title="Choose a fitting photo" close={() => { setPhotoTipsSeen(true); setPhotoTipsOpen(false); }}>
      <div className="fitting-photo-tips">
        <p>For the clearest try-on, choose a recent full-body photo with:</p>
        <ul>
          <li>A sleeveless top or short-sleeved shirt so both arms are visible</li>
          <li>Shorts, with your full body in frame from head to feet</li>
          <li>A front-facing pose, good lighting, and no one else in the photo</li>
        </ul>
        <p className="muted">After you choose it, we’ll upload your photo and prepare your private fitting profile.</p>
        <button className="primary" type="button" onClick={() => { setPhotoTipsSeen(true); setPhotoTipsOpen(false); upload.current?.click(); }}>Got it — choose photo</button>
      </div>
    </StorePopup>}
  </Shell>;
}
