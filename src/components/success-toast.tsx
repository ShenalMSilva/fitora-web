"use client";

import { Check, X } from "lucide-react";
import { useEffect, useEffectEvent } from "react";

export function SuccessToast({ message, onDismiss }: { message: string; onDismiss: () => void }) {
  const dismiss = useEffectEvent(onDismiss);
  useEffect(() => {
    if (!message) return;
    const timer = window.setTimeout(() => dismiss(), 4500);
    return () => window.clearTimeout(timer);
  }, [message]);
  if (!message) return null;
  return <div className="product-cart-toast success" role="status" aria-live="polite" aria-atomic="true">
    <span className="product-cart-toast-icon"><Check size={16} aria-hidden="true" /></span>
    <span>{message}</span>
    <button type="button" className="product-cart-toast-dismiss" aria-label="Dismiss notification" onClick={onDismiss}><X size={15} aria-hidden="true" /></button>
  </div>;
}
