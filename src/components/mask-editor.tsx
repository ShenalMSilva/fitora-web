"use client";
import { useEffect, useRef, useState } from "react";
import type { ProfileView } from "@/lib/catalogue";
import { message, request } from "./request";

export function MaskEditor({ profile, onSave }: { profile: ProfileView; onSave: (profile: ProfileView) => void }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const last = useRef<[number, number] | null>(null);
  const [erase, setErase] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [status, setStatus] = useState("");
  const maskUrl = profile.draftUrl ?? (profile.maskMode === "clothing" ? profile.maskUrl : null);
  useEffect(() => {
    const context = canvas.current?.getContext("2d");
    if (!context) return;
    context.clearRect(0, 0, 1024, 1536);
    if (!maskUrl) return;
    const image = new Image();
    image.onload = () => {
      context.fillStyle = "#245bdb";
      context.fillRect(0, 0, 1024, 1536);
      context.globalCompositeOperation = "destination-out";
      context.drawImage(image, 0, 0);
      context.globalCompositeOperation = "source-over";
    };
    image.src = maskUrl;
    return () => { image.onload = null; };
  }, [maskUrl, profile.photoVersion]);

  async function run(work: () => Promise<ProfileView>, notice: string) {
    setBusy(true); setError(""); setStatus("");
    try { onSave(await work()); setStatus(notice); }
    catch (issue) { setError(message(issue)); }
    finally { setBusy(false); }
  }
  async function save() {
    const exportCanvas = document.createElement("canvas");
    exportCanvas.width = 1024; exportCanvas.height = 1536;
    const context = exportCanvas.getContext("2d")!;
    context.fillRect(0, 0, 1024, 1536);
    context.globalCompositeOperation = "destination-out";
    context.drawImage(canvas.current!, 0, 0);
    const mask = await new Promise<Blob | null>(resolve => exportCanvas.toBlob(resolve, "image/png"));
    if (!mask) throw new Error("Could not export the mask.");
    const body = new FormData();
    body.set("mask", mask, "mask.png");
    body.set("photoVersion", String(profile.photoVersion));
    body.set("maskVersion", String(profile.maskVersion));
    return request<ProfileView>("/api/profile/mask", { method: "PUT", body });
  }
  function paint(event: React.PointerEvent<HTMLCanvasElement>) {
    const rect = event.currentTarget.getBoundingClientRect();
    const point: [number, number] = [(event.clientX - rect.left) * 1024 / rect.width, (event.clientY - rect.top) * 1536 / rect.height];
    const context = event.currentTarget.getContext("2d")!;
    context.globalCompositeOperation = erase ? "destination-out" : "source-over";
    context.strokeStyle = "#245bdb";
    context.lineWidth = 34;
    context.lineCap = "round";
    context.beginPath();
    context.moveTo(...(last.current ?? [point[0] - 0.1, point[1]]));
    context.lineTo(...point);
    context.stroke();
    context.globalCompositeOperation = "source-over";
    last.current = point;
  }
  return <section className="panel">
    <h2>Clothing mask</h2>
    <p>Paint only the garment you want to replace. Keep face, skin, hands and background clear. Automatic preparation marks tops. For bottoms, clear the canvas and mark the trousers or shorts.</p>
    <div className="actions">
      <button type="button" className="secondary" disabled={busy} onClick={() => void run(() => request<ProfileView>("/api/profile/mask", {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ photoVersion: profile.photoVersion, mode: "clothing" }),
      }), "Review the suggested mask before saving.")}>Suggest top mask</button>
      <button type="button" className="secondary" aria-pressed={!erase} onClick={() => setErase(false)}>Brush</button>
      <button type="button" className="secondary" aria-pressed={erase} onClick={() => setErase(true)}>Eraser</button>
      <button type="button" className="secondary" disabled={busy} onClick={() => canvas.current?.getContext("2d")?.clearRect(0, 0, 1024, 1536)}>Clear</button>
    </div>
    <div style={{ maxWidth: 320, background: `url("${profile.photoUrl}") center / contain no-repeat` }}>
    <canvas ref={canvas} width={1024} height={1536} aria-label="Editable clothing mask" style={{
      display: "block", width: "100%", height: "auto", touchAction: "none", opacity: 0.55,
    }} onPointerDown={event => { if (!busy) { event.currentTarget.setPointerCapture(event.pointerId); paint(event); } }}
      onPointerMove={event => { if (last.current && !busy) paint(event); }}
      onLostPointerCapture={() => { last.current = null; }} /></div>
    <button className="primary" disabled={busy} onClick={() => void run(save, "Clothing mask saved.")}>Save mask</button>
    {profile.maskNote && <p>{profile.maskNote}</p>}
    {status && <p role="status">{status}</p>}{error && <p role="alert" className="error">{error}</p>}
  </section>;
}
