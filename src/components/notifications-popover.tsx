"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Bell, ChevronRight, CircleHelp, CreditCard, PackageCheck, ShieldAlert, Star, Truck, UserRound, X } from "lucide-react";
import { AppIcon } from "./app-icon";

type Notice={id:string;kind:string;title:string;message:string;href:string;readAt:string|null;createdAt:string};
type NoticeResponse={items:Notice[];unread:number};
const iconFor=(kind:string)=>{
  if(kind.includes("STOCK"))return ShieldAlert;
  if(kind.includes("PAYMENT")||kind.includes("REFUND"))return CreditCard;
  if(kind.includes("DISPATCH")||kind.includes("DELIVER"))return Truck;
  if(kind.includes("ORDER")||kind.includes("RETURN"))return PackageCheck;
  if(kind.includes("REVIEW"))return Star;
  if(kind.includes("SUPPORT"))return CircleHelp;
  return UserRound;
};

export function NotificationsPopover({id,unread,onUpdate,onClose,onAlertCenter}:{
  id:string;unread:number;onUpdate:(count:number)=>void;onClose:()=>void;onAlertCenter:()=>void;
}){
  const [items,setItems]=useState<Notice[]>([]);
  const [error,setError]=useState("");
  const [loading,setLoading]=useState(true);
  useEffect(()=>{
    let live=true;
    fetch("/api/notifications").then(async response=>{
      const body=await response.json();
      if(!response.ok)throw new Error(body.error||"Could not load notifications.");
      if(live){setItems(body.items??[]);onUpdate(body.unread??0);}
    }).catch(issue=>{if(live)setError(issue instanceof Error?issue.message:"Could not load notifications.");})
      .finally(()=>{if(live)setLoading(false);});
    return()=>{live=false;};
  },[onUpdate]);

  async function markRead(item:Notice){
    if(item.readAt)return;
    try{
      const response=await fetch("/api/notifications",{method:"PATCH",headers:{"Content-Type":"application/json"},body:JSON.stringify({id:item.id})});
      const body:NoticeResponse=await response.json();
      if(!response.ok)throw new Error("Could not update notification.");
      setItems(body.items??[]);onUpdate(body.unread??0);
    }catch(issue){setError(issue instanceof Error?issue.message:"Could not update notification.");}
  }

  return <section id={id} className="notification-popover" aria-label="Notifications">
    <header className="notification-popover-header">
      <span className="notification-popover-bell"><AppIcon icon={Bell}/></span>
      <strong>Notifications</strong>
      <span className="notification-unread-count">{unread}</span>
      <button className="notification-close" type="button" aria-label="Close notifications" onClick={onClose}><AppIcon icon={X}/></button>
    </header>
    <div className="notification-popover-list" aria-live="polite">
      {error&&<p className="notification-popover-empty" role="alert">{error}</p>}
      {loading&&!items.length&&!error&&<p className="notification-popover-empty">Loading notifications…</p>}
      {!loading&&!items.length&&!error&&<p className="notification-popover-empty">You’re all caught up.</p>}
      {items.slice(0,5).map(item=>{
        const Icon=iconFor(item.kind);
        return <Link key={item.id} href={item.href||"#"} className={`notification-popover-item${item.readAt?"":" is-unread"}`} onClick={()=>{void markRead(item);onClose();}}>
          <span className="notification-kind-icon"><AppIcon icon={Icon}/></span>
          <span className="notification-item-copy"><strong>{item.title}</strong><small>{item.message}</small><em>{new Date(item.createdAt).toLocaleString()}</em></span>
          <span className="notification-chevron"><AppIcon icon={ChevronRight}/></span>
        </Link>;
      })}
    </div>
    <button className="notification-alert-center" type="button" onClick={onAlertCenter}>Alert center <AppIcon icon={ChevronRight}/></button>
  </section>;
}
