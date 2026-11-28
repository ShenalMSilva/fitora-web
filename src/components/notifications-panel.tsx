"use client";
import { useEffect,useState } from "react";
import Link from "next/link";
type Notice={id:string;kind:string;title:string;message:string;href:string;readAt:string|null;createdAt:string};
export function NotificationsPanel(){const [items,setItems]=useState<Notice[]>([]);const [unread,setUnread]=useState(0);const [error,setError]=useState("");
 function update(body:{items:Notice[];unread:number}){setItems(body.items);setUnread(body.unread);window.dispatchEvent(new CustomEvent("fitora:notifications-count",{detail:body.unread}));}
 useEffect(()=>{let live=true;fetch("/api/notifications").then(async response=>{const body=await response.json();if(!response.ok)throw new Error(body.error||"Could not load notifications.");if(live)update(body);}).catch(issue=>{if(live)setError(issue.message);});return()=>{live=false;};},[]);
 async function mark(id:string){const response=await fetch("/api/notifications",{method:"PATCH",headers:{"Content-Type":"application/json"},body:JSON.stringify({id})});const body=await response.json();if(!response.ok){setError(body.error||"Could not update notification.");return;}update(body);}
 async function all(){const response=await fetch("/api/notifications",{method:"PATCH",headers:{"Content-Type":"application/json"},body:JSON.stringify({action:"all"})});const body=await response.json();if(!response.ok){setError(body.error||"Could not update notifications.");return;}update(body);}
 return <section className="notification-panel">{error&&<p className="error" role="alert">{error}</p>}<header><strong>{unread} unread</strong>{unread>0&&<button className="secondary" onClick={()=>void all()}>Mark all read</button>}</header>
  {!items.length?<p className="muted">You’re all caught up.</p>:items.map(item=><article className={`notification-row ${item.readAt?"read":"unread"}`} key={item.id}>
   <div><strong>{item.title}</strong><p>{item.message}</p><small>{new Date(item.createdAt).toLocaleString()}</small></div>
   {!item.readAt&&<button aria-label={`Mark ${item.title} as read`} onClick={()=>void mark(item.id)}>Mark read</button>}{item.href&&<Link href={item.href} onClick={()=>{if(!item.readAt)void mark(item.id);}}>Open</Link>}
  </article>)}
 </section>;
}
