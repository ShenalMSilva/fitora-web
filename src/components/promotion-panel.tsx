"use client";

import { useEffect, useMemo, useState, type FormEvent } from "react";
import Image from "next/image";
import { AdminRecordDialog } from "./admin-record-dialog";
import styles from "./fulfillment-panel.module.css";

type Redemption = { codeSnapshot:string; nameSnapshot:string; kindSnapshot:string; discountAmount:number; shippingDiscount:number; createdAt:string; customerName:string; email:string; orderNumber:string };
type Promotion = { id:string; code:string|null; name:string; kind:"PERCENT"|"FIXED"|"FREE_SHIPPING"; value:number; minimumSubtotal:number;
  startsAt:string|null; expiresAt:string|null; totalLimit:number|null; perCustomerLimit:number|null; productIds:string[]; categories:string[];
  automatic:number; active:number; uses:number; lastUsed:string|null; redemptions:Redemption[] };
type ProductOption={id:string;name:string;category:string;imagePath:string};
const money = new Intl.NumberFormat("en-LK", { style:"currency", currency:"LKR", maximumFractionDigits:0 });
function localDateInput(value?: string | null) {
  if (!value) return "";
  const date = new Date(value);
  return new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
}

export function PromotionPanel() {
  const [rows,setRows]=useState<Promotion[]>([]); const [selected,setSelected]=useState<Promotion|null>(null);
  const [error,setError]=useState(""); const [notice,setNotice]=useState(""); const [busy,setBusy]=useState(false);
  const [editorOpen, setEditorOpen] = useState(false);
  const [automatic, setAutomatic] = useState(false);
  const [kind, setKind] = useState<Promotion["kind"]>("PERCENT");
  const [loading, setLoading] = useState(true);
  const [products,setProducts]=useState<ProductOption[]>([]);
  const [categories,setCategories]=useState<string[]>([]);
  const [productIds,setProductIds]=useState<string[]>([]);
  const [categoryNames,setCategoryNames]=useState<string[]>([]);
  const [productQuery,setProductQuery]=useState("");
  const [suggestionsOpen,setSuggestionsOpen]=useState(false);
  const [categoryMenuOpen,setCategoryMenuOpen]=useState(false);
  const [optionsLoading,setOptionsLoading]=useState(false);
  const matchingProducts=useMemo(()=>{
    const query=productQuery.trim().toLocaleLowerCase();
    if(!query)return [];
    return products.filter(product=>!productIds.includes(product.id)&&`${product.name} ${product.id}`.toLocaleLowerCase().includes(query)).slice(0,7);
  },[productQuery,products,productIds]);
  useEffect(()=>{
    if(!editorOpen)return;
    let active=true;
    Promise.all([fetch("/api/admin/products").then(async response=>{const body=await response.json();if(!response.ok)throw new Error(body.error||"Could not load products.");return body.products as ProductOption[];}),
      fetch("/api/admin/catalogue").then(async response=>{const body=await response.json();if(!response.ok)throw new Error(body.error||"Could not load categories.");return body.categories as string[];})])
      .then(([productOptions,categoryOptions])=>{if(active){setProducts(productOptions);setCategories(categoryOptions);}})
      .catch(issue=>{if(active)setError(issue instanceof Error?issue.message:"Could not load product and category options.");})
      .finally(()=>{if(active)setOptionsLoading(false);});
    return()=>{active=false;};
  },[editorOpen]);
  async function load(){const response=await fetch("/api/admin/promotions");const body=await response.json();if(!response.ok)throw new Error(body.error||"Could not load promotions.");setRows(body.promotions);}
  useEffect(()=>{let active=true;fetch("/api/admin/promotions").then(async response=>{const body=await response.json();if(!response.ok)throw new Error(body.error||"Could not load promotions.");if(active)setRows(body.promotions);})
    .catch(issue=>{if(active)setError(issue instanceof Error?issue.message:"Could not load promotions.");}).finally(()=>{if(active)setLoading(false);});return()=>{active=false;};},[]);
  async function save(event:FormEvent<HTMLFormElement>){event.preventDefault();setBusy(true);setError("");setNotice("");const data=new FormData(event.currentTarget);
    try {
    const body={name:String(data.get("name")),code:automatic?"":String(data.get("code")),kind,value:kind==="FREE_SHIPPING"?0:Number(data.get("value")),minimumSubtotal:Number(data.get("minimumSubtotal")),
      startsAt:data.get("startsAt")?new Date(String(data.get("startsAt"))).toISOString():null,expiresAt:data.get("expiresAt")?new Date(String(data.get("expiresAt"))).toISOString():null,
      totalLimit:data.get("totalLimit")?Number(data.get("totalLimit")):null,perCustomerLimit:data.get("perCustomerLimit")?Number(data.get("perCustomerLimit")):null,
      productIds,categories:categoryNames,automatic,active:data.get("active")==="on"};
    const response=await fetch(selected?`/api/admin/promotions/${selected.id}`:"/api/admin/promotions",{method:selected?"PATCH":"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(body)});const result=await response.json();if(!response.ok)throw new Error(result.error||"Could not save promotion.");setEditorOpen(false);setSelected(null);setNotice("Promotion saved.");await load();}
    catch(issue){setError(issue instanceof Error?issue.message:"Could not save promotion.");}finally{setBusy(false);}}
  function edit(row:Promotion|null){setSelected(row);setAutomatic(Boolean(row?.automatic));setKind(row?.kind??"PERCENT");setProductIds(row?.productIds??[]);setCategoryNames(row?.categories??[]);setProductQuery("");setSuggestionsOpen(false);setCategoryMenuOpen(false);setOptionsLoading(true);setNotice("");setError("");setEditorOpen(true);}
  function closeEditor(){setEditorOpen(false);setSelected(null);setError("");setSuggestionsOpen(false);setCategoryMenuOpen(false);}
  return <main className="shell content-page"><h1>Promotions</h1>
    {editorOpen && <AdminRecordDialog title={selected?"Edit promotion":"Create promotion"} subtitle="Each order can use one offer." close={closeEditor}>
    <form className={`store-form ${styles.promotionForm}`} onSubmit={save}>
      {error&&<p className="error" role="alert">{error}</p>}
      <div className="admin-form-grid"><label>Promotion name<input name="name" defaultValue={selected?.name} maxLength={100} required /></label>
        <label>Discount type<select name="kind" value={kind} onChange={e=>setKind(e.target.value as Promotion["kind"])}><option value="PERCENT">Percentage</option><option value="FIXED">Fixed amount</option><option value="FREE_SHIPPING">Free shipping</option></select></label>
        {kind!=="FREE_SHIPPING" && <label>{kind==="PERCENT"?"Discount (%)":"Discount (LKR)"}<input name="value" type="number" min="1" max={kind==="PERCENT"?100:undefined} step="1" defaultValue={selected?.value||10} required /></label>}
        <label>Minimum basket (LKR)<input name="minimumSubtotal" type="number" min="0" step="1" defaultValue={selected?.minimumSubtotal??0} /></label>
        <label className="check-label"><input name="automatic" type="checkbox" checked={automatic} onChange={e=>setAutomatic(e.target.checked)} /> Apply automatically</label>
        <label hidden={automatic}>Coupon code<input name="code" disabled={automatic} required={!automatic} defaultValue={selected?.code??""} maxLength={32} placeholder="e.g. FITORA10" /></label>
        <label>Starts at (local time)<input name="startsAt" type="datetime-local" defaultValue={localDateInput(selected?.startsAt)} /></label>
        <label>Expires at (local time)<input name="expiresAt" type="datetime-local" defaultValue={localDateInput(selected?.expiresAt)} /></label>
        <label>Total uses<input name="totalLimit" type="number" min="1" defaultValue={selected?.totalLimit??""} placeholder="Unlimited" /></label>
        <label>Uses per customer<input name="perCustomerLimit" type="number" min="1" defaultValue={selected?selected.perCustomerLimit??"":1} placeholder="Unlimited" /></label>
        <label className={styles.productPickerLabel}>Products<input type="hidden" name="productIds" value={productIds.join(",")} />
          <div className={styles.productSearchField}><input type="search" role="combobox" aria-autocomplete="list" aria-expanded={suggestionsOpen&&matchingProducts.length>0} aria-controls="promotion-product-options" autoComplete="off"
            value={productQuery} onChange={event=>{setCategoryMenuOpen(false);setProductQuery(event.target.value);setSuggestionsOpen(true);}} onFocus={()=>{setCategoryMenuOpen(false);setSuggestionsOpen(true);}}
            onKeyDown={event=>{if(event.key==="Enter"&&matchingProducts[0]){event.preventDefault();setProductIds(ids=>[...ids,matchingProducts[0].id]);setProductQuery("");setSuggestionsOpen(true);}else if(event.key==="Escape")setSuggestionsOpen(false);}}
            placeholder={optionsLoading?"Loading products…":"Search products by name or ID"} aria-label="Search products by name or ID" />
          {suggestionsOpen&&matchingProducts.length>0&&<div className={styles.productSuggestions} id="promotion-product-options" role="listbox" aria-label="Matching products">{matchingProducts.map(product=><button key={product.id} type="button" role="option" aria-selected="false" onMouseDown={event=>event.preventDefault()} onClick={()=>{setProductIds(ids=>[...ids,product.id]);setProductQuery("");setSuggestionsOpen(true);}}><Image src={product.imagePath} width={42} height={50} alt="" unoptimized/><span><strong>{product.name}</strong><small>{product.category} · {product.id}</small></span></button>)}</div>}
          {productQuery.trim()&&!matchingProducts.length&&!optionsLoading&&<small className={styles.pickerHint}>No matching products.</small>}</div>
          {productIds.length>0?<div className={styles.selectedProducts}>{productIds.map(id=>{const product=products.find(item=>item.id===id);return <span key={id}>{product?.name??id}<button type="button" aria-label={`Remove ${product?.name??id}`} onClick={()=>setProductIds(ids=>ids.filter(value=>value!==id))}>×</button></span>;})}</div>:<small className={styles.pickerHint}>Leave empty to include all products.</small>}
        </label>
        <div className={styles.categoryPicker}><span>Categories</span><input type="hidden" name="categories" value={categoryNames.join(",")} />
          <button className="secondary" type="button" aria-expanded={categoryMenuOpen} aria-controls="promotion-category-options" onClick={()=>{setSuggestionsOpen(false);setCategoryMenuOpen(open=>!open);}}>{categoryNames.length?`${categoryNames.length} selected`:"All categories"}<span aria-hidden="true">⌄</span></button>
          {categoryMenuOpen&&<div className={styles.categoryOptions} id="promotion-category-options">{categories.map(category=><label key={category}><input type="checkbox" checked={categoryNames.includes(category)} onChange={event=>setCategoryNames(names=>event.target.checked?[...names,category]:names.filter(name=>name!==category))}/>{category}</label>)}{!categories.length&&<small>{optionsLoading?"Loading categories…":"No categories available."}</small>}</div>}
          {categoryNames.length>0&&<div className={styles.selectedCategories}>{categoryNames.map(category=><span key={category}>{category}<button type="button" aria-label={`Remove ${category}`} onClick={()=>setCategoryNames(names=>names.filter(name=>name!==category))}>×</button></span>)}</div>}
          <small className={styles.pickerHint}>Leave empty to include every category.</small>
        </div>
        <label className="check-label"><input name="active" type="checkbox" defaultChecked={selected?Boolean(selected.active):true} /> Enabled</label></div>
      <div className={styles.editorActions}><button className="secondary" type="button" disabled={busy} onClick={closeEditor}>Cancel</button><button className="primary" disabled={busy}>{busy?"Saving…":selected?"Save changes":"Create promotion"}</button></div>
    </form></AdminRecordDialog>}
    {!editorOpen&&error&&<p className="error" role="alert">{error}</p>}{notice&&<p role="status">{notice}</p>}
    <section className={styles.index} aria-label="Promotions"><div className={styles.indexHeader}>
      <div><h2>Offers</h2><p>Manage coupon codes and automatic discounts.</p></div>
      <button type="button" className="primary" aria-haspopup="dialog" disabled={busy} onClick={()=>edit(null)}>Create promotion</button>
    </div>{loading?<p className={styles.empty} role="status">Loading promotions…</p>:rows.length===0?<p className={styles.empty}>{error?"Offers unavailable.":"No promotions created yet."}</p>:<div className={styles.tableWrap}><table className={styles.table}><thead><tr><th>Offer</th><th>Rules</th><th>Uses</th><th>Status</th><th>Actions</th></tr></thead><tbody>{rows.map(row=><tr key={row.id}>
      <td><strong>{row.name}</strong><br/><span>{row.automatic?"Automatic":row.code}</span><br/><span>{row.kind==="PERCENT"?`${row.value}%`:row.kind==="FIXED"?money.format(row.value):"Free shipping"}</span></td>
      <td>Min. {money.format(row.minimumSubtotal)}<br/>Per customer: {row.perCustomerLimit??"Unlimited"}<br/>{row.expiresAt?`Until ${new Date(row.expiresAt).toLocaleDateString()}:`:"No expiry"} {row.productIds.length?"Products restricted":row.categories.length?row.categories.join(", "):"All items"}</td>
      <td>{row.uses}{row.totalLimit?` / ${row.totalLimit}`:""}{row.lastUsed&&<><br/><span>Last {new Date(row.lastUsed).toLocaleDateString()}</span></>}</td><td><span className={styles.badge} data-state={row.active?"PAID":"INACTIVE"}>{row.active?"Enabled":"Disabled"}</span></td><td><button type="button" className="secondary" aria-haspopup="dialog" onClick={()=>edit(row)}>Edit</button></td>
      </tr>)}</tbody></table></div>}
      {rows.some(row=>row.redemptions.length>0)&&<details className="promotion-history"><summary>Recent redemptions</summary><div className="table-scroll"><table><thead><tr><th>Order</th><th>Customer</th><th>Offer</th><th>Discount</th><th>Date</th></tr></thead><tbody>{rows.flatMap(row=>row.redemptions.map(redemption=><tr key={`${row.id}-${redemption.orderNumber}`}><td>{redemption.orderNumber}</td><td>{redemption.customerName}<br/>{redemption.email}</td><td>{redemption.codeSnapshot||redemption.nameSnapshot}</td><td>{money.format(redemption.discountAmount)}{redemption.shippingDiscount?` + ${money.format(redemption.shippingDiscount)} delivery`:""}</td><td>{new Date(redemption.createdAt).toLocaleString()}</td></tr>))}</tbody></table></div></details>}
    </section>
  </main>;
}
