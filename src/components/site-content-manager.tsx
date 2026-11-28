"use client";
import { AdminSectionSwitch } from "./admin-section-switch";
import styles from "./fulfillment-panel.module.css";
import Image from "next/image";
import { useEffect,useState,type ChangeEvent,type FormEvent } from "react";
import type { ContentItem,SiteSettings } from "@/lib/site-content";
import type { ShippingRate } from "@/lib/checkout-shipping";
import { isValidPhone, normalizePhone } from "@/lib/phone-validation";

type Page={slug:string;title:string;body:string;status:"DRAFT"|"PUBLISHED"};
type ProductPlacement={id:string;name:string;imagePath:string;featured:number;newArrival:number};
type Data={settings:SiteSettings;items:ContentItem[];pages:Page[];products:ProductPlacement[];rates:ShippingRate[]};
type ItemDraft=Partial<ContentItem>&{type:string};
async function read(response:Response){const body=await response.json();if(!response.ok)throw new Error(body.error||"Could not save changes.");return body;}
const freshItem=(type:ItemDraft["type"]="PROMO"):ItemDraft=>({type,title:"",body:"",imagePath:"",imageAlt:"",label:"",href:"/shop#collection",refId:"",status:"DRAFT",sortOrder:0});

export function SiteContentManager(){
 const [section,setSection]=useState<"store"|"home"|"pages"|"shipping">("store");
 const [data,setData]=useState<Data|null>(null);const [settings,setSettings]=useState<SiteSettings>({});const [item,setItem]=useState<ItemDraft|null>(null);
 const [page,setPage]=useState<Page|null>(null);const [rates,setRates]=useState<ShippingRate[]>([]);const [error,setError]=useState("");const [notice,setNotice]=useState("");const [busy,setBusy]=useState(false);
 async function load(){const result=await read(await fetch("/api/admin/content",{cache:"no-store"}));setData(result);setSettings(result.settings);setRates(result.rates);if(!page&&result.pages.length)setPage(result.pages[0]);}
 useEffect(()=>{let alive=true;fetch("/api/admin/content",{cache:"no-store"}).then(read).then(result=>{if(alive){setData(result);setSettings(result.settings);setRates(result.rates);setPage(result.pages[0]??null);setItem(result.items.find((row:ContentItem)=>row.type==="HERO")??null);}}).catch(issue=>{if(alive)setError(issue.message);});return()=>{alive=false;};},[]);
 function settingChange(event:ChangeEvent<HTMLInputElement|HTMLTextAreaElement|HTMLSelectElement>){setSettings(current=>({...current,[event.target.name]:event.target.value}));}
 async function upload(file:File|undefined){if(!file)return "";const form=new FormData();form.set("image",file);const body=await read(await fetch("/api/admin/content/media",{method:"POST",body:form}));return body.path as string;}
 async function uploadSetting(event:ChangeEvent<HTMLInputElement>){try{const path=await upload(event.target.files?.[0]);if(path)setSettings(current=>({...current,logoPath:path}));}catch(issue){setError(issue instanceof Error?issue.message:"Image upload failed.");}}
 async function saveSettings(event:FormEvent<HTMLFormElement>){event.preventDefault();setBusy(true);setError("");setNotice("");try{const body=await read(await fetch("/api/admin/content",{method:"PATCH",headers:{"Content-Type":"application/json"},body:JSON.stringify({kind:"settings",values:settings})}));setSettings(body.settings);setNotice("Store information saved.");await load();}catch(issue){setError(issue instanceof Error?issue.message:"Could not save settings.");}finally{setBusy(false);}}
 async function saveItem(event:FormEvent<HTMLFormElement>){event.preventDefault();if(!item)return;setBusy(true);setError("");setNotice("");try{const body=await read(await fetch("/api/admin/content",{method:"PATCH",headers:{"Content-Type":"application/json"},body:JSON.stringify({kind:"item",values:item})}));await load();setItem(body.item);setNotice("Homepage content saved.");}catch(issue){setError(issue instanceof Error?issue.message:"Could not save homepage content.");}finally{setBusy(false);}}
 async function uploadItem(event:ChangeEvent<HTMLInputElement>){try{const path=await upload(event.target.files?.[0]);if(path)setItem(current=>current?({...current,imagePath:path}):current);}catch(issue){setError(issue instanceof Error?issue.message:"Image upload failed.");}}
 async function savePage(event:FormEvent<HTMLFormElement>){event.preventDefault();if(!page)return;setBusy(true);setError("");setNotice("");try{const body=await read(await fetch("/api/admin/content",{method:"PATCH",headers:{"Content-Type":"application/json"},body:JSON.stringify({kind:"page",values:page})}));setPage(body.page);await load();setNotice("Website page saved.");}catch(issue){setError(issue instanceof Error?issue.message:"Could not save page.");}finally{setBusy(false);}}
 async function place(product:ProductPlacement,key:"featured"|"newArrival",value:boolean){if(!data)return;const next={...product,[key]:Number(value)};setData({...data,products:data.products.map(item=>item.id===product.id?next:item)});setError("");try{await read(await fetch("/api/admin/content",{method:"PATCH",headers:{"Content-Type":"application/json"},body:JSON.stringify({kind:"product",values:{id:product.id,featured:Boolean(next.featured),newArrival:Boolean(next.newArrival)}})}));setNotice("Homepage product placement updated.");}catch(issue){setError(issue instanceof Error?issue.message:"Could not update product.");await load();}}
 async function saveRates(event:FormEvent<HTMLFormElement>){event.preventDefault();setBusy(true);setError("");setNotice("");try{const result=await read(await fetch("/api/admin/content",{method:"PATCH",headers:{"Content-Type":"application/json"},body:JSON.stringify({kind:"shipping",values:rates})}));setRates(result.rates);setNotice("Shipping settings saved.");}catch(issue){setError(issue instanceof Error?issue.message:"Could not save shipping settings.");}finally{setBusy(false);}}
 if(!data)return <main className="shell content-page"><p role="status">Loading website content…</p>{error&&<p className="error">{error}</p>}</main>;
 const hero=data.items.find(row=>row.type==="HERO");const contentItems=data.items.filter(row=>row.type!=="HERO");
 return <main className="shell content-page site-content-admin"><h1>Website content & settings</h1><AdminSectionSwitch label="Website settings sections" value={section} change={setSection} options={[["store","Store details"],["home","Homepage"],["pages","Website pages"],["shipping","Shipping"]]} />
  {error&&<p className="error" role="alert">{error}</p>}{notice&&<p className="site-admin-notice" role="status">{notice}</p>}
  <section className={`panel site-admin-section ${styles.settingsSection}`} hidden={section !== "store"}><h2>Store information and preferences</h2><form className="store-form" onSubmit={saveSettings}>
    <div className="site-admin-grid"><label>Store name<input name="storeName" maxLength={80} value={settings.storeName??""} onChange={settingChange} required/></label>
      <label>Currency<select name="currency" value={settings.currency??"LKR"} onChange={settingChange}><option value="LKR">LKR</option></select><small>Product and checkout prices are stored in Sri Lankan rupees.</small></label>
      <label>Contact email<input name="contactEmail" type="email" maxLength={254} value={settings.contactEmail??""} onChange={settingChange}/></label>
      <label>Contact phone<input name="contactPhone" type="tel" inputMode="numeric" pattern="[0-9]{10}" maxLength={10} value={settings.contactPhone??""} aria-invalid={!!settings.contactPhone&&!isValidPhone(settings.contactPhone)} onChange={event=>setSettings(current=>({...current,contactPhone:normalizePhone(event.target.value)}))}/><small>Optional · enter 10 digits.</small></label>
      <label className="site-wide">Store address<textarea name="contactAddress" maxLength={240} value={settings.contactAddress??""} onChange={settingChange}/></label>
      <label>Instagram URL<input name="socialInstagram" type="url" placeholder="https://…" value={settings.socialInstagram??""} onChange={settingChange}/></label>
      <label>Facebook URL<input name="socialFacebook" type="url" placeholder="https://…" value={settings.socialFacebook??""} onChange={settingChange}/></label>
      <label>TikTok URL<input name="socialTikTok" type="url" placeholder="https://…" value={settings.socialTikTok??""} onChange={settingChange}/></label>
      <label>Store logo<input type="file" accept="image/jpeg,image/png,image/webp" onChange={event=>void uploadSetting(event)}/></label>
    </div>
    {settings.logoPath&&<div className="site-logo-preview"><Image src={settings.logoPath} alt="Store logo preview" width={148} height={58}/><button className="secondary" type="button" onClick={()=>setSettings({...settings,logoPath:""})}>Remove logo</button></div>}
    <fieldset className="site-toggle-group"><legend>Store preferences</legend>{[["announcementEnabled","Show announcement bar"],["showNewArrivals","Show new arrivals"],["showFeaturedProducts","Show featured products"],["showCollections","Show collections"]].map(([key,label])=><label className="check-label" key={key}><input type="checkbox" checked={settings[key]==="1"} onChange={event=>setSettings({...settings,[key]:event.target.checked?"1":"0"})}/>{label}</label>)}</fieldset>
    <div className="site-admin-grid"><label>Announcement text<input name="announcementText" maxLength={200} value={settings.announcementText??""} onChange={settingChange}/></label>
      <label>Returns enabled<select name="returnsEnabled" value={settings.returnsEnabled??"1"} onChange={settingChange}><option value="1">Enabled</option><option value="0">Disabled</option></select></label>
      <label>Return window (days)<input name="returnWindowDays" type="number" min="0" max="365" value={settings.returnWindowDays??"14"} onChange={settingChange}/></label>
      <label className="site-wide">Return instructions<textarea name="returnInstructions" maxLength={2000} value={settings.returnInstructions??""} onChange={settingChange}/></label>
    </div><button className="primary" disabled={busy}>{busy?"Saving…":"Save store settings"}</button>
  </form></section>

  <section className={`panel site-admin-section ${styles.settingsSection}`} hidden={section !== "home"}><div className="site-section-heading"><div><h2>Homepage hero</h2><p className="muted">This is the first banner customers see.</p></div></div>
    {hero&&<form className="store-form" onSubmit={saveItem}>
      <div className="site-admin-grid"><label>Headline (use a new line for a line break)<textarea maxLength={180} value={item?.id===hero.id?item.title??"":hero.title} onChange={event=>{setItem(item?.id===hero.id?{...item,title:event.target.value}:{...hero,title:event.target.value});}} /></label>
        <label>Supporting text<textarea maxLength={500} value={item?.id===hero.id?item.body??"":hero.body} onChange={event=>setItem(item?.id===hero.id?{...item,body:event.target.value}:{...hero,body:event.target.value})}/></label>
        <label>Button label<input maxLength={40} value={item?.id===hero.id?item.label??"":hero.label} onChange={event=>setItem(item?.id===hero.id?{...item,label:event.target.value}:{...hero,label:event.target.value})}/></label>
        <label>Button link<input maxLength={300} value={item?.id===hero.id?item.href??"":hero.href} onChange={event=>setItem(item?.id===hero.id?{...item,href:event.target.value}:{...hero,href:event.target.value})}/></label>
        <label>Hero image<input type="file" accept="image/jpeg,image/png,image/webp" onChange={event=>void uploadItem(event)}/></label>
        <label>Image description<input maxLength={160} value={item?.id===hero.id?item.imageAlt??"":hero.imageAlt} onChange={event=>setItem(item?.id===hero.id?{...item,imageAlt:event.target.value}:{...hero,imageAlt:event.target.value})}/></label>
      </div>{(item?.id===hero.id?item.imagePath:hero.imagePath)&&<Image className="content-image-preview" src={(item?.id===hero.id?item.imagePath:hero.imagePath)!} alt="" width={240} height={120}/>}<button className="primary" disabled={busy}>Save hero</button>
    </form>}
  </section>

  <section className={`panel site-admin-section ${styles.settingsSection}`} hidden={section !== "home"}><div className="site-section-heading"><div><h2>Promotional banners</h2><p className="muted">Publish or keep promotional cards as drafts.</p></div><button className="secondary" onClick={()=>setItem(freshItem("PROMO"))}>Add banner</button></div>
    <div className="content-item-list">{contentItems.filter(row=>row.type==="PROMO").map(row=><button key={row.id} className="content-item-choice" onClick={()=>setItem({...row})}><strong>{row.title}</strong><span>{row.status} · Order {row.sortOrder}</span></button>)}{!contentItems.some(row=>row.type==="PROMO")&&<p className="muted">No promotional banners yet.</p>}</div>
    {item?.type==="PROMO"&&<form className="store-form content-item-editor" onSubmit={saveItem}><div className="site-admin-grid">
      <label>Banner title<input required maxLength={120} value={item.title??""} onChange={event=>setItem({...item,title:event.target.value})}/></label><label>Supporting text<input maxLength={500} value={item.body??""} onChange={event=>setItem({...item,body:event.target.value})}/></label>
      <label>Button label<input maxLength={40} value={item.label??""} onChange={event=>setItem({...item,label:event.target.value})}/></label><label>Link<input maxLength={300} value={item.href??""} onChange={event=>setItem({...item,href:event.target.value})}/></label>
      <label>Banner image<input type="file" accept="image/jpeg,image/png,image/webp" onChange={event=>void uploadItem(event)}/></label><label>Image description<input maxLength={160} value={item.imageAlt??""} onChange={event=>setItem({...item,imageAlt:event.target.value})}/></label>
      <label>Order<input type="number" min="0" max="9999" value={item.sortOrder??0} onChange={event=>setItem({...item,sortOrder:Number(event.target.value)})}/></label><label>Publication<select value={item.status??"DRAFT"} onChange={event=>setItem({...item,status:event.target.value as "DRAFT"|"PUBLISHED"})}><option>DRAFT</option><option>PUBLISHED</option></select></label>
    </div>{item.imagePath&&<Image className="content-image-preview" src={item.imagePath} alt="" width={240} height={120}/>}<div className="button-row"><button className="primary" disabled={busy}>Save banner</button><button className="secondary" type="button" onClick={()=>setItem(null)}>Close editor</button></div></form>}
  </section>

  <section className={`panel site-admin-section ${styles.settingsSection}`} hidden={section !== "home"}><h2>Featured products and new arrivals</h2><p className="muted">These flags control the homepage sections and retain the product catalogue settings.</p><div className="placement-list">{data.products.map(product=><article key={product.id}>
    <Image src={product.imagePath} width={54} height={68} alt=""/><strong>{product.name}</strong><label className="check-label"><input type="checkbox" checked={Boolean(product.featured)} onChange={event=>void place(product,"featured",event.target.checked)}/>Featured</label>
    <label className="check-label"><input type="checkbox" checked={Boolean(product.newArrival)} onChange={event=>void place(product,"newArrival",event.target.checked)}/>New arrival</label></article>)}</div></section>

  <section className={`panel site-admin-section ${styles.settingsSection}`} hidden={section !== "home"}><div className="site-section-heading"><div><h2>Collections and category imagery</h2><p className="muted">Choose each tile’s image, link and display order.</p></div><div className="button-row"><button className="secondary" onClick={()=>setItem(freshItem("COLLECTION"))}>Add collection</button><button className="secondary" onClick={()=>setItem(freshItem("CATEGORY"))}>Add category tile</button></div></div><div className="content-item-list">{contentItems.filter(row=>row.type==="COLLECTION"||row.type==="CATEGORY").map(row=><button key={row.id} className="content-item-choice" onClick={()=>setItem({...row})}><strong>{row.type}: {row.title}</strong><span>{row.status}</span></button>)}</div>
    {item&&(item.type==="COLLECTION"||item.type==="CATEGORY")&&<form className="store-form content-item-editor" onSubmit={saveItem}><div className="site-admin-grid">
      <label>Title<input required maxLength={120} value={item.title??""} onChange={event=>setItem({...item,title:event.target.value})}/></label><label>Category/collection name<input required maxLength={100} value={item.refId??""} onChange={event=>setItem({...item,refId:event.target.value})}/></label>
      <p className="muted">The shop link is created automatically from the category/collection name when you save.</p><label>Button label<input maxLength={40} value={item.label??""} onChange={event=>setItem({...item,label:event.target.value})}/></label>
      <label>Image<input type="file" accept="image/jpeg,image/png,image/webp" onChange={event=>void uploadItem(event)}/></label><label>Image description<input maxLength={160} value={item.imageAlt??""} onChange={event=>setItem({...item,imageAlt:event.target.value})}/></label>
      <label>Order<input type="number" min="0" max="9999" value={item.sortOrder??0} onChange={event=>setItem({...item,sortOrder:Number(event.target.value)})}/></label><label>Publication<select value={item.status??"DRAFT"} onChange={event=>setItem({...item,status:event.target.value as "DRAFT"|"PUBLISHED"})}><option>DRAFT</option><option>PUBLISHED</option></select></label>
    </div>{item.imagePath&&<Image className="content-image-preview" src={item.imagePath} alt="" width={240} height={120}/>}<div className="button-row"><button className="primary" disabled={busy}>Save content</button><button className="secondary" type="button" onClick={()=>setItem(null)}>Close editor</button></div></form>}
  </section>

  <section className={`panel site-admin-section ${styles.settingsSection}`} hidden={section !== "pages"}><h2>Website pages</h2><div className="site-page-editor"><nav aria-label="Website pages">{data.pages.map(row=><button className="secondary" aria-pressed={page?.slug===row.slug} key={row.slug} onClick={()=>setPage(row)}>{row.title}</button>)}</nav>
    {page&&<form className="store-form" onSubmit={savePage}><label>Page title<input required maxLength={120} value={page.title} onChange={event=>setPage({...page,title:event.target.value})}/></label><label>Page text<textarea required maxLength={12000} rows={6} value={page.body} onChange={event=>setPage({...page,body:event.target.value})}/></label>
      <label>Publication<select value={page.status} onChange={event=>setPage({...page,status:event.target.value as Page["status"]})}><option>DRAFT</option><option>PUBLISHED</option></select></label><button className="primary" disabled={busy}>Save page</button></form>}
  </div></section>

  <section className={`panel site-admin-section ${styles.settingsSection}`} hidden={section !== "shipping"}><h2>Shipping zones and fees</h2><p className="muted">Existing checkout rates are shared with this settings screen.</p><form className="store-form" onSubmit={saveRates}>
    {!rates.length&&<p className="shipping-rate-empty">No shipping zones yet. Add a standard or express rate to show delivery options at checkout.</p>}
    <div className="shipping-rate-admin">{rates.map((rate,index)=><div className="shipping-rate-row" key={index}><label>Zone<input value={rate.zone} onChange={event=>setRates(rates.map((row,i)=>i===index?{...row,zone:event.target.value}:row))}/></label>
      <label>Method<select value={rate.method} onChange={event=>setRates(rates.map((row,i)=>i===index?{...row,method:event.target.value as ShippingRate["method"]}:row))}><option value="STANDARD">Standard</option><option value="EXPRESS">Express</option></select></label>
      <label>Fee<input type="number" min="0" value={rate.fee} onChange={event=>setRates(rates.map((row,i)=>i===index?{...row,fee:Number(event.target.value)}:row))}/></label>
      <label>Free from<input type="number" min="0" value={rate.freeFrom??""} onChange={event=>setRates(rates.map((row,i)=>i===index?{...row,freeFrom:event.target.value?Number(event.target.value):null}:row))}/></label>
      <label className="check-label"><input type="checkbox" checked={Boolean(rate.active)} onChange={event=>setRates(rates.map((row,i)=>i===index?{...row,active:Number(event.target.checked)}:row))}/>Active</label>
      <button type="button" className="secondary" disabled={!rate.active} onClick={()=>setRates(rates.map((row,i)=>i===index?{...row,active:0}:row))}>Disable</button></div>)}</div>
    <div className="button-row"><button className="secondary" type="button" onClick={()=>setRates([...rates,{zone:"*",method:"STANDARD",fee:500,freeFrom:10000,active:1}])}>Add standard zone</button><button className="secondary" type="button" onClick={()=>setRates([...rates,{zone:"*",method:"EXPRESS",fee:1000,freeFrom:null,active:1}])}>Add express zone</button><button className="primary" disabled={busy}>Save shipping</button></div>
  </form></section>
 </main>;
}
