"use client";
import { useEffect, useId, useRef, type ReactNode } from "react";
import { X } from "lucide-react";
import { AppIcon } from "./app-icon";

export function StorePopup({ title, children, close }: { title: string; children: ReactNode; close: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const id = useId();
  useEffect(() => { ref.current?.showModal(); }, []);
  return <dialog ref={ref} className="store-popup" data-panel={title} aria-labelledby={id}
    onClick={event => { if (event.target === event.currentTarget) ref.current?.close(); }} onClose={close}>
    <header><h2 id={id}>{title}</h2>
      <button className="secondary" aria-label="Close popup" onClick={() => ref.current?.close()}><AppIcon icon={X} /></button>
    </header>
    {children}
  </dialog>;
}
