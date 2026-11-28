"use client";
import { useEffect,useRef,useState,type FormEvent } from "react";
import { RatingStars } from "@/components/rating-stars";
import { message } from "./request";
type ReviewData={average:number|null;count:number;reviews:{id:string;rating:number;title:string;body:string;createdAt:string;customerName:string;isOwn:boolean}[];
 eligible:{orderItemId:string;productName:string;size:string;color:string;orderNumber:string}[];
 own:{id:string;orderItemId:string;rating:number;title:string;body:string;createdAt:string;updatedAt:string}[]};
export function ProductReviews({productId,signedIn,focusReview=false,orderItemId}:{productId:string;signedIn:boolean;focusReview?:boolean;orderItemId?:string}){
 const section=useRef<HTMLElement>(null);
 const [data,setData]=useState<ReviewData|null>(null);const [error,setError]=useState("");const [busy,setBusy]=useState(false);const [notice,setNotice]=useState("");
 async function load(){const response=await fetch(`/api/store/products/${encodeURIComponent(productId)}/reviews`);const body=await response.json();if(!response.ok)throw new Error(body.error||"Could not load reviews.");setData(body);}
 useEffect(()=>{let live=true;fetch(`/api/store/products/${encodeURIComponent(productId)}/reviews`).then(async response=>{const body=await response.json();if(!response.ok)throw new Error(body.error||"Could not load reviews.");if(live)setData(body);}).catch(issue=>{if(live)setError(message(issue));});return()=>{live=false;};},[productId]);
 useEffect(()=>{if(!focusReview||!data)return;const frame=window.requestAnimationFrame(()=>section.current?.scrollIntoView({behavior:"smooth",block:"start"}));return()=>window.cancelAnimationFrame(frame);},[focusReview,data]);
 async function submit(event:FormEvent<HTMLFormElement>){event.preventDefault();setBusy(true);setError("");setNotice("");const form=new FormData(event.currentTarget);
  try{const response=await fetch(`/api/store/products/${encodeURIComponent(productId)}/reviews`,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({orderItemId:form.get("orderItemId"),rating:Number(form.get("rating")),title:form.get("title"),body:form.get("body")})});const result=await response.json();if(!response.ok)throw new Error(result.error||"Could not save review.");setNotice("Your review has been saved.");await load();}
  catch(issue){setError(message(issue));}finally{setBusy(false);}}
 const selected=data?(orderItemId?data.eligible.find(item=>item.orderItemId===orderItemId):data.eligible[0]):undefined;
 const old=selected?data?.own.find(review=>review.orderItemId===selected.orderItemId):undefined;
 const privateReviews=data?.own.filter(review=>!data.reviews.some(published=>published.id===review.id))??[];
 return <section ref={section} className="product-reviews"><h3>Customer reviews {data?.count?`· ${data.average} / 5 (${data.count})`:""}</h3>
  {error&&<p className="error" role="alert">{error}</p>}{data?.reviews.length?data.reviews.map(review=><article className="review-card" key={review.id}>
    <strong><RatingStars rating={review.rating} /> {review.title}</strong><small>{review.isOwn?"Your review":review.customerName} · {new Date(review.createdAt).toLocaleDateString()}</small><p>{review.body}</p></article>):!privateReviews.length&&<p className="muted">No published reviews yet.</p>}
  {privateReviews.map(review=><article className="review-card" key={`own-${review.id}`}><strong><RatingStars rating={review.rating} /> {review.title||"Your review"}</strong><small>Your review</small><p>{review.body}</p></article>)}
  {signedIn&&selected? <form className="review-form" onSubmit={submit}><h4>{old?"Edit your review":"Write a verified review"}</h4>
    <label>Verified purchase<select name="orderItemId" defaultValue={old?.orderItemId??selected?.orderItemId}>{data!.eligible.map(item=><option key={item.orderItemId} value={item.orderItemId}>{item.orderNumber} · {item.size} / {item.color}</option>)}</select></label>
    <label>Rating<select name="rating" defaultValue={old?.rating??5}>{[5,4,3,2,1].map(value=><option key={value} value={value}>{value} / 5</option>)}</select></label>
    <label>Title (optional)<input name="title" maxLength={100} defaultValue={old?.title??""}/></label><label>Your review<textarea name="body" required minLength={10} maxLength={2000} defaultValue={old?.body??""}/></label>
    <button className="secondary" disabled={busy}>{busy?"Saving…":old?"Update review":"Submit review"}</button>{notice&&<p role="status">{notice}</p>}</form>
    :signedIn&&orderItemId&&data?.own.some(review=>review.orderItemId===orderItemId)?<p className="muted">You’ve already reviewed this purchase. Your review is shown above.</p>
    :signedIn?<p className="muted">{orderItemId?"This purchase is not currently eligible for a review.":"Reviews are available after a paid order has been delivered."}</p>:<p className="muted"><a href="/login">Sign in</a> after a delivered purchase to leave a verified review.</p>}
 </section>;
}
