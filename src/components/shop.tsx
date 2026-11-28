"use client";
import Image from "next/image";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { Check, CircleAlert, X } from "lucide-react";
import { AppIcon } from "./app-icon";
import { recommend, type Product, type ProfileView } from "@/lib/catalogue";
import { assessSize, fitAreas, recommendedSize, sizeRange } from "@/lib/size-algorithm";
import type { productsForShop } from "@/lib/store";
import { message, request } from "./request";
import { NavIcon } from "./nav-icon";
import { ProductReviews } from "./product-reviews";
import { colourSwatch } from "@/lib/color-swatch";

const money = new Intl.NumberFormat("en-LK", { style: "currency", currency: "LKR", maximumFractionDigits: 0 });
type Preview = { image: string; download: string; cached: boolean; size?: string; fitChecks?: ReturnType<typeof assessSize> };
const areaLabels = { chest: "Chest / bust", waist: "Waist", shoulder: "Shoulders", hip: "Hips", inseam: "Inside leg" };
function rangeLabel(range: ReturnType<typeof sizeRange>) {
  if (!range) return "—";
  if (range.min === null) return `Up to ${range.max}`;
  return range.explicit ? `${range.min}–${range.max}` : `Over ${range.min} to ${range.max}`;
}
type ShopProduct = ReturnType<typeof productsForShop>[number];
type PageInfo = { total: number; page: number; pageSize: number };
type ShopFilters = { gender: string; size: string; color: string; brand: string; material: string; sort: string; minPrice: string; maxPrice: string; stock: string };
type ShopOptions = { categories: string[]; subcategories: string[]; sizes: string[]; colors: string[]; brands: string[]; materials: string[] };
export function Shop({ products, profile, initialProductId, initialProduct, initialReviewFocus = false, initialReviewOrderItem, initialCategory = "All", popupOnly = false, signedIn = false, query = "", pageInfo, filters, options }: {
  products: ShopProduct[]; profile: ProfileView | null; initialProductId?: string; initialProduct?: ShopProduct; initialReviewFocus?: boolean; initialReviewOrderItem?: string; initialCategory?: string; popupOnly?: boolean; signedIn?: boolean; query?: string;
  pageInfo?: PageInfo; filters?: ShopFilters; options?: ShopOptions;
}) {
  const collectionCategories = options?.categories ?? ["T-shirts", "Tops", "Shirts", "Bottoms"];
  const styleCategories = options?.subcategories ?? [];
  const categories = ["All", ...new Set([...collectionCategories, ...styleCategories])];
  const menCategories = collectionCategories.filter(name => !name.startsWith("Women's "));
  const womenCategories = collectionCategories.filter(name => name.startsWith("Women's "));
  const menCategoryOpen = filters?.gender === "Men" || menCategories.includes(initialCategory);
  const womenCategoryOpen = filters?.gender === "Women" || womenCategories.includes(initialCategory) || styleCategories.includes(initialCategory);
  const [fittingProfile, setFittingProfile] = useState(profile);
  const [previousProfile, setPreviousProfile] = useState(profile);
  const [selectedColor, setSelectedColor] = useState(filters?.color ?? "");
  if (profile !== previousProfile) { setPreviousProfile(profile); setFittingProfile(profile); }
  useEffect(() => {
    const update = (event: Event) => setFittingProfile((event as CustomEvent<ProfileView>).detail);
    window.addEventListener("fitora:fitting-profile-updated", update);
    return () => window.removeEventListener("fitora:fitting-profile-updated", update);
  }, []);
  const defaultVariant = useCallback((product?: ShopProduct) => {
    if (!product) return "";
    const size = recommendedSize(product, fittingProfile);
    return (product.variants.find(v => v.available > 0 && v.size === size) ??
      product.variants.find(v => v.available > 0))?.id ?? "";
  }, [fittingProfile]);
  const selectedInitialProduct = products.find(product => product.id === initialProductId) ??
    (initialProduct?.id === initialProductId ? initialProduct : undefined);
  const [category] = useState(categories.includes(initialCategory) ? initialCategory : "All");
  const [selected, select] = useState<ShopProduct | null>(selectedInitialProduct ?? null);
  const [selectedImage, setSelectedImage] = useState(selectedInitialProduct?.imagePath ?? "");
  const [variantId, setVariantId] = useState(() => defaultVariant(selectedInitialProduct));
  const [cartMessage, setCartMessage] = useState("");
  const [show, setShow] = useState(false);
  const [favoriteIds, setFavoriteIds] = useState<string[] | null>(null);
  const [savingFavorite, setSavingFavorite] = useState(false);
  const [favoriteError, setFavoriteError] = useState("");
  useEffect(() => {
    if (!cartMessage) return;
    const timeout = window.setTimeout(() => setCartMessage(""), cartMessage.startsWith("Added") ? 4500 : 7000);
    return () => window.clearTimeout(timeout);
  }, [cartMessage]);
  useEffect(() => {
    if (!popupOnly) return;
    function open(event: Event) {
      const item = products.find(product => product.id === (event as CustomEvent<string>).detail);
      if (!item) return;
      select(item);
      setSelectedImage(item.imagePath);
      setVariantId(defaultVariant(item));
      setCartMessage("");
      setFavoriteError("");
    }
    window.addEventListener("fitora:product", open);
    return () => window.removeEventListener("fitora:product", open);
  }, [popupOnly, products, defaultVariant]);
  useEffect(() => {
    if (!signedIn || !selected) return;
    let active = true;
    request<{ id: string }[]>("/api/favorites")
      .then(items => { if (active) { setFavoriteIds(items.map(item => item.id)); setFavoriteError(""); } })
      .catch(issue => { if (active) setFavoriteError(message(issue)); });
    return () => { active = false; };
  }, [selected, signedIn]);
  const details = useRef<HTMLDialogElement>(null);
  const sizeGuide = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    if (selected && !show) details.current?.showModal();
    else details.current?.close();
  }, [selected, show]);
  useEffect(() => { sizeGuide.current?.close(); }, [selected?.id]);
  const visible = products.filter(p => category === "All" || p.category === category || p.subcategory === category);
  function preserveQuery(extra: Record<string, string | number | undefined>) {
    const params = new URLSearchParams();
    if (query) params.set("q", query);
    const nextCategory = Object.prototype.hasOwnProperty.call(extra, "category") ? extra.category : category;
    if (nextCategory && nextCategory !== "All") params.set("category", String(nextCategory));
    for (const [key, value] of Object.entries({ ...(filters ?? {}), ...extra })) if (key !== "category" && value) params.set(key, String(value));
    return `/shop?${params.toString()}#collection`;
  }
  async function toggleFavorite(item: ShopProduct) {
    setSavingFavorite(true);
    setFavoriteError("");
    try {
      const items = await request<{ id: string }[]>("/api/favorites", {
        method: "PUT", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ productId: item.id, saved: !favoriteIds?.includes(item.id) }),
      });
      setFavoriteIds(items.map(favorite => favorite.id));
    } catch (issue) { setFavoriteError(message(issue)); }
    finally { setSavingFavorite(false); }
  }
  async function addSelectedToCart() {
    setCartMessage("");
    try {
      const response = await fetch("/api/cart", { method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ variantId, quantity: 1 }) });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Could not add this option to your cart.");
      window.dispatchEvent(new CustomEvent("fitora:cart-count", { detail: result.itemCount }));
      setCartMessage("Added to your cart.");
    } catch (error) { setCartMessage(message(error)); }
  }
  const Container = popupOnly ? "div" : "main";
  return <Container className={popupOnly ? undefined : "shell shop"}>
    {!popupOnly && <>
    <section id="collection" className="shop-layout">
      {pageInfo && <form className="shop-sidebar" method="get" action="/shop#collection">
        {query && <input type="hidden" name="q" value={query} />}{category !== "All" && <input type="hidden" name="category" value={category} />}
        <div className="shop-sidebar-heading"><span className="eyebrow">FITORA · DISCOVER</span><h2>Find your style</h2><p>Explore the collection and make it yours.</p></div>
        <fieldset className="shop-filter-group"><legend>Collection</legend><div className="shop-filter-options">{["Men", "Women", "Unisex"].map(value =>
          <label key={value}><input type="radio" name="gender" value={value} defaultChecked={filters?.gender === value} />{value}</label>)}</div></fieldset>
        <fieldset className="shop-filter-group"><legend>Categories</legend><div className="shop-category-list">
          <Link href={preserveQuery({ category: "All", page: 1 })} aria-current={category === "All" ? "page" : undefined} className={category === "All" ? "active" : ""}>All categories</Link>
          {!!menCategories.length && <details className="shop-category-group" open={menCategoryOpen}>
            <summary><span>Men</span><small>{menCategories.length} categories</small></summary>
            <div>{menCategories.map(name => <Link key={name} href={preserveQuery({ category: name, page: 1 })} aria-current={name === category ? "page" : undefined} className={name === category ? "active" : ""}>{name}</Link>)}</div>
          </details>}
          {!!womenCategories.length && <details className="shop-category-group" open={womenCategoryOpen}>
            <summary><span>Women</span><small>{womenCategories.length} categories</small></summary>
            <div>{womenCategories.map(name => <Link key={name} href={preserveQuery({ category: name, page: 1 })} aria-current={name === category ? "page" : undefined} className={name === category ? "active" : ""}>{name.replace("Women's ", "")}</Link>)}</div>
            {!!styleCategories.length && <details className="shop-style-group" open={styleCategories.includes(category)}>
              <summary>Shop by style <small>{styleCategories.length}</small></summary>
              <div>{styleCategories.map(name => <Link key={name} href={preserveQuery({ category: name, page: 1 })} aria-current={name === category ? "page" : undefined} className={name === category ? "active" : ""}>{name}</Link>)}</div>
            </details>}
          </details>}
        </div></fieldset>
        <fieldset className="shop-filter-group"><legend>Price range</legend><div className="shop-price-inputs">
          <label><span>From</span><input name="minPrice" type="number" min="0" step="500" placeholder="0" defaultValue={filters?.minPrice} /></label>
          <label><span>To</span><input name="maxPrice" type="number" min="0" step="500" placeholder="25,000" defaultValue={filters?.maxPrice} /></label>
        </div></fieldset>
        <fieldset className="shop-filter-group"><legend>Colour</legend><div className="shop-color-options" role="radiogroup" aria-label="Filter by colour">
          <label title="Any colour"><input type="radio" name="color" value="" checked={!selectedColor} onChange={event => setSelectedColor(event.target.value)} aria-label="Any colour" /><span className="shop-color-any">All</span></label>
          {(options?.colors ?? []).map(value => <label key={value} title={value}>
            <input type="radio" name="color" value={value} checked={selectedColor === value} onChange={event => setSelectedColor(event.target.value)} aria-label={value} />
            <span style={{ "--swatch": colourSwatch(value) } as React.CSSProperties} />
          </label>)}
        </div><small className="shop-selected-color" aria-live="polite">{selectedColor ? <><span>Selected colour</span><strong>{selectedColor}</strong></> : "Select a colour to filter"}</small></fieldset>
        <fieldset className="shop-filter-group"><legend>Size</legend><div className="shop-size-options">
          {(options?.sizes ?? []).map(value => <label key={value}><input type="radio" name="size" value={value} defaultChecked={filters?.size === value} /><span>{value}</span></label>)}
          {(options?.sizes?.length ?? 0) === 0 && <span className="muted">No sizes listed</span>}
        </div></fieldset>
        <details className="shop-more-filters"><summary>More filters</summary>
          <label>Brand<select name="brand" defaultValue={filters?.brand}><option value="">Any brand</option>{(options?.brands ?? []).map(value => <option key={value}>{value}</option>)}</select></label>
          <label>Material<select name="material" defaultValue={filters?.material}><option value="">Any material</option>{(options?.materials ?? []).map(value => <option key={value}>{value}</option>)}</select></label>
          <label>Availability<select name="stock" defaultValue={filters?.stock}><option value="">Any stock</option><option value="in">In stock</option><option value="out">Out of stock</option></select></label>
        </details>
        <label className="shop-sort-control">Sort by<select name="sort" defaultValue={filters?.sort || "newest"}><option value="newest">Newest</option><option value="featured">Featured</option><option value="price-asc">Price: low to high</option><option value="price-desc">Price: high to low</option><option value="name">Name</option></select></label>
        <div className="shop-filter-actions"><button className="primary" type="submit">Apply filters</button><Link href="/shop#collection">Clear all</Link></div>
      </form>}
      <div className="shop-results">
      <div className="collection-heading shop-heading"><div><span className="eyebrow">FITORA · STORE</span><h1>{query ? "Search results" : category === "All" ? "Shop the collection" : category}</h1></div>
        <span className="muted">{pageInfo ? pageInfo.total : visible.length} {(pageInfo?.total ?? visible.length) === 1 ? "style" : "styles"}</span></div>
      {query && <p>Search results for <strong>{query}</strong> · <Link href="/shop#collection">Clear search</Link></p>}
      {!fittingProfile?.ready && <div className="profile-prompt"><span>{fittingProfile
        ? "Prepare your fitting profile to try on selected styles."
        : "Sign in to save your fitting photo and try selected styles."}</span>
        {profile && <button className="secondary" onClick={() => window.dispatchEvent(new Event("fitora:fitting-settings"))}>Set up profile</button>}</div>}
      {visible.length ? <div className="product-grid">{visible.map(item =>
      <button key={item.id} className="product" aria-pressed={selected?.id === item.id} onClick={() => { select(item); setSelectedImage(item.imagePath); setVariantId(defaultVariant(item)); setCartMessage(""); }}>
          <div className="product-image"><Image unoptimized width={1024} height={1536} src={item.imagePath} alt={item.name + " in " + item.description} loading="lazy" />
            {item.tryOn && <span className="product-badge">Virtual try-on</span>}
            {item.available < 1 && <span className="product-stock">Out of stock</span>}
          </div>
          <div className="product-details"><strong>{item.name}</strong><div className="muted">{item.description}</div>
            <div className="product-meta"><strong>{money.format(item.price)}</strong><span>{item.available > 0 ? `${item.available} available` : "Out of stock"}</span></div>
          </div>
        </button>)}</div> : <p className="empty">No products match your selection.</p>}
      </div>
     </section>
    </>}
    <dialog ref={details} className="product-dialog" aria-labelledby="product-title"
      onCancel={event => event.preventDefault()}>
    {selected && <div className="product-dialog-grid">
      <div className="product-gallery"><Image className="gallery-main" src={selectedImage || selected.imagePath} width={480} height={600} alt={selected.name} />
        <div className="gallery-thumbs" aria-label="Product images">{[selected.imagePath, ...selected.gallery.filter(image => image.path !== selected.imagePath).map(image => image.path)].map((path, index) =>
          <button type="button" key={`${path}-${index}`} className={path === selectedImage ? "active" : ""} onClick={() => setSelectedImage(path)}><Image src={path} width={64} height={80} alt="" /></button>)}</div>
      </div>
      <div className="selected-product-info">
      <button type="button" className="secondary product-close" onClick={() => select(null)} aria-label="Close product details"><AppIcon icon={X} /></button>
      <span className="eyebrow">{[selected.brand, selected.category].filter(Boolean).join(" · ")}</span><h2 id="product-title">{selected.name}</h2>
      <p className="product-availability"><span className={selected.available > 0 ? "in-stock-dot" : "out-stock-dot"} />{selected.available > 0 ? "In stock" : "Out of stock"}{selected.available > 0 && selected.available <= 5 ? ` · Only ${selected.available} left` : ""}</p>
      <div className="product-price"><strong>{money.format(selected.discountPrice ?? selected.price)}</strong>{selected.discountPrice && <del className="muted">{money.format(selected.price)}</del>}</div>
      {signedIn && <button className="secondary product-favorite" aria-pressed={favoriteIds?.includes(selected.id) ?? false} disabled={savingFavorite || !favoriteIds}
        onClick={() => void toggleFavorite(selected)}><NavIcon name="heart" filled={favoriteIds?.includes(selected.id)} />
        {favoriteIds?.includes(selected.id) ? "Saved to favorites" : "Save to favorites"}</button>}
      {favoriteError && <p role="alert" className="error">{favoriteError}</p>}
      <p className="product-recommendation">{recommend(selected, fittingProfile)}</p>
      <section className="product-description" aria-labelledby="product-description-title">
        <h3 id="product-description-title">About this style</h3>
        <p>{selected.longDescription || `${selected.name} in ${selected.description}.`}</p>
      </section>
      {(selected.material || selected.fitType || selected.collection) && <dl className="product-specs">
        {selected.material && <div><dt>Fabric</dt><dd>{selected.material}</dd></div>}
        {selected.fitType && <div><dt>Fit</dt><dd>{selected.fitType}</dd></div>}
        {selected.collection && <div><dt>Collection</dt><dd>{selected.collection}</dd></div>}
      </dl>}
      {selected.careInstructions && <details className="product-care"><summary>Care instructions</summary><p>{selected.careInstructions}</p></details>}
      <fieldset className="product-variant-fieldset"><legend>Choose size &amp; colour</legend><div className="product-variant-heading"><span>{selected.variants.find(v => v.id === variantId)?.size || "Choose a size"}{selected.variants.find(v => v.id === variantId)?.color ? ` · ${selected.variants.find(v => v.id === variantId)?.color}` : ""}</span>
        <button type="button" className="product-size-guide-link" onClick={() => sizeGuide.current?.showModal()}>Size guide <span>(cm)</span></button></div><div className="product-options">
        {selected.variants.map(v => <button key={v.id} className="secondary" type="button" disabled={v.available < 1}
          aria-pressed={v.id === variantId} title={v.color + (v.available < 1 ? " · Out of stock" : "")}
          onClick={() => setVariantId(v.id)}>{v.size}{new Set(selected.variants.map(option => option.color)).size > 1 ? ` · ${v.color}` : ""}</button>)}
      </div></fieldset>
      <button className="primary" disabled={!variantId || !selected.variants.some(v => v.available > 0)} onClick={() => void addSelectedToCart()}>
        {selected.available > 0 ? `Add to bag · ${money.format(selected.variants.find(v => v.id === variantId)?.price ?? selected.price)}` : "Out of stock"}
      </button>
      {selected.tryOn && <button className="primary product-fit-action" onClick={() => setShow(true)}>Fit On</button>}
      <ProductReviews productId={selected.id} signedIn={signedIn} focusReview={initialReviewFocus && selected.id === initialProductId} orderItemId={initialReviewOrderItem} />
      {visible.filter(item => item.id !== selected.id && (item.category === selected.category || item.subcategory === selected.subcategory)).slice(0, 3).length > 0 && <section className="related-products"><strong>Related styles</strong><div>{visible.filter(item => item.id !== selected.id && (item.category === selected.category || item.subcategory === selected.subcategory)).slice(0, 3).map(item => <button type="button" className="secondary" key={item.id} onClick={() => { select(item); setSelectedImage(item.imagePath); }}>{item.name}</button>)}</div></section>}
      </div></div>}
      {cartMessage && <div role={cartMessage.startsWith("Added") ? "status" : "alert"} aria-live={cartMessage.startsWith("Added") ? "polite" : "assertive"} aria-atomic="true"
        className={`product-cart-toast ${cartMessage.startsWith("Added") ? "success" : "failure"}`}>
        <span className="product-cart-toast-icon"><AppIcon icon={cartMessage.startsWith("Added") ? Check : CircleAlert} /></span>
        <span>{cartMessage}{cartMessage.includes("Sign in") && <> <Link href="/login">Sign in</Link></>}</span>
        <button type="button" className="product-cart-toast-dismiss" aria-label="Dismiss notification" onClick={() => setCartMessage("")}><AppIcon icon={X} size={15} /></button>
      </div>}
    </dialog>
    <dialog ref={sizeGuide} className="size-guide-dialog" aria-labelledby="size-guide-title" onClick={event => { if (event.target === event.currentTarget) sizeGuide.current?.close(); }}>
      {selected && <div className="size-guide-content"><header><div><span className="eyebrow">FITORA · FIT GUIDE</span><h2 id="size-guide-title">Size guide</h2><p>Body measurement ranges in centimetres</p></div>
        <button type="button" className="secondary size-guide-close" aria-label="Close size guide" onClick={() => sizeGuide.current?.close()}><AppIcon icon={X} /></button></header>
        {selected.sizeChart.length ? <div className="size-guide-table-wrap"><table><thead><tr><th scope="col">Size</th>{fitAreas(selected).map(area => selected.sizeChart.some(row => row[area]) && <th scope="col" key={area}>{areaLabels[area]}</th>)}</tr></thead>
          <tbody>{selected.sizeChart.map(size => <tr key={size.label}><th scope="row">{size.label}</th>{fitAreas(selected).map(area => selected.sizeChart.some(row => row[area]) && <td key={area}>{rangeLabel(sizeRange(selected, size, area))}</td>)}</tr>)}</tbody></table></div>
          : <p className="size-guide-empty">Measurements are not available for this style yet. Check the size options or contact us for help.</p>}
        <p className="size-guide-note">For the best fit, compare these ranges with your body measurements. If you are between sizes, choose the fit you prefer.</p>
      </div>}
    </dialog>
    {show && selected && <Fitting item={selected} profile={fittingProfile}
      sizes={[...new Set(products.find(product => product.id === selected.id)?.variants.filter(option => option.available > 0).map(option => option.size) ?? [])]}
      variant={selected.variants.find(option => option.id === variantId && option.available > 0)}
      addToCart={addSelectedToCart} cartMessage={cartMessage} close={() => setShow(false)} setup={() => {
      setShow(false);
      select(null);
      window.dispatchEvent(new Event("fitora:fitting-settings"));
    }} />}
    {!popupOnly && pageInfo && pageInfo.total > pageInfo.pageSize && <nav className="pagination" aria-label="Product pages">
      {pageInfo.page > 1 && <Link className="secondary" href={preserveQuery({ page: pageInfo.page - 1 })}>Previous</Link>}
      <span>Page {pageInfo.page} of {Math.ceil(pageInfo.total / pageInfo.pageSize)}</span>
      {pageInfo.page < Math.ceil(pageInfo.total / pageInfo.pageSize) && <Link className="secondary" href={preserveQuery({ page: pageInfo.page + 1 })}>Next</Link>}
    </nav>}
  </Container>;
}

function Fitting({ item, profile, close, setup, variant, addToCart, cartMessage, sizes }: {
  item: Product; profile: ProfileView | null; close: () => void; setup: () => void;
  sizes: string[];
  variant?: { size: string; color: string }; addToCart: () => Promise<void>; cartMessage: string;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const active = useRef(false);
  const generation = useRef<AbortController | null>(null);
  const [stage, setStage] = useState("");
  const [loadingProgress, setLoadingProgress] = useState(0);
  const [error, setError] = useState("");
  const [preview, setPreview] = useState<Preview | null>(null);
  const [percent, slide] = useState(50);
  const loadingCopy = stage === "Generating" ? "Applying this style to your photo." :
    stage === "Processing" ? "Finishing your preview." :
    stage === "Complete" ? "Your preview is ready." : "Getting your photo ready.";
  useEffect(() => { dialog.current?.showModal(); }, []);
  useEffect(() => {
    if (!stage || stage === "Complete") return;
    const timer = window.setInterval(() => setLoadingProgress(current => {
      if (current >= 92) return 92;
      const step = current < 55 ? 1.4 : current < 78 ? 0.55 : 0.18;
      return Math.min(92, current + step);
    }), 250);
    return () => window.clearInterval(timer);
  }, [stage]);
  async function generate(regenerate: boolean) {
    if (active.current) return;
    active.current = true;
    const controller = new AbortController();
    generation.current = controller;
    setError(""); setLoadingProgress(3); setStage("Preparing");
    try {
      const response = await fetch("/api/try-on", { method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ confirmed: true, productId: item.id, regenerate, size: variant?.size }), signal: controller.signal });
      if (!response.ok || !response.body) throw new Error((await response.json()).error || "Could not start the preview.");
      const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
      let pending = "", completed = false;
      try {
        for (;;) {
          const { value, done } = await reader.read();
          if (done) break;
          pending += value;
          const lines = pending.split("\n");
          pending = lines.pop() ?? "";
          for (const line of lines) {
            if (!line) continue;
            const update = JSON.parse(line);
            if (update.stage) setStage(update.stage);
            if (update.error) throw new Error(update.error);
            if (update.result?.image) {
              completed = true;
              setStage("Complete"); setLoadingProgress(100);
              await new Promise<void>(resolve => window.setTimeout(resolve, 450));
              setPreview(update.result); slide(50);
            }
          }
        }
      } finally { reader.releaseLock(); }
      if (!completed) throw new Error("The connection ended before the preview was ready.");
    } catch (error) { if (!controller.signal.aborted) setError(message(error)); }
    finally { generation.current = null; active.current = false; setStage(""); }
  }
  return <dialog ref={dialog} className={`fit-dialog${preview && profile?.photoUrl ? " has-preview" : ""}`}
    onClose={() => { if (active.current) generation.current?.abort(); close(); }}
    onCancel={event => event.preventDefault()} aria-labelledby="fit-title">
    <header><div><span className="eyebrow">VIRTUAL TRY-ON</span><h2 id="fit-title">{item.name}</h2></div>
      <button type="button" className="secondary" aria-label="Close fitting room" onClick={() => dialog.current?.close()}><AppIcon icon={X} /></button></header>
    {stage ? <div className="tryon-loading" role="status" aria-live="polite" aria-atomic="false">
        <div className="tryon-loading-art" aria-hidden="true">
          <div className="tryon-garment-stage">
            <span className="tryon-garment-kicker">FITORA · FIT STUDIO</span>
            <svg className="tryon-garment-icon" viewBox="0 0 120 104" fill="none">
              <defs>
                <clipPath id="tryon-garment-clip"><path d="M47 13 32 18 12 30l9 24 13-6v43c0 3 2 5 5 5h42c3 0 5-2 5-5V48l13 6 9-24-20-12-15-5c-2 9-6 14-13 14s-11-5-13-14Z" /></clipPath>
                <linearGradient id="tryon-garment-gradient" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0" stopColor="#bfd5a8" />
                  <stop offset="1" stopColor="#527c54" />
                </linearGradient>
              </defs>
              <path className="tryon-garment-fill" d="M47 13 32 18 12 30l9 24 13-6v43c0 3 2 5 5 5h42c3 0 5-2 5-5V48l13 6 9-24-20-12-15-5c-2 9-6 14-13 14s-11-5-13-14Z" />
              <rect className="tryon-garment-fill-progress" x="0" y="0" width="120" height="104" clipPath="url(#tryon-garment-clip)" />
              <path className="tryon-garment-outline" pathLength="1000" d="M47 13 32 18 12 30l9 24 13-6v43c0 3 2 5 5 5h42c3 0 5-2 5-5V48l13 6 9-24-20-12-15-5c-2 9-6 14-13 14s-11-5-13-14Z" />
              <path className="tryon-garment-detail" d="M47 13c2 9 6 14 13 14s11-5 13-14M34 48l8 4m44-4-8 4M42 87h36" />
            </svg>
            <span className="tryon-garment-caption">Your style is loading</span>
          </div>
        </div>
        <div className="tryon-loading-copy">
          <span className="eyebrow">VIRTUAL TRY-ON</span>
          <h3>Preparing your try-on</h3>
          <p>{loadingCopy}</p>
          <div className="tryon-loading-progress-row">
            <div className="tryon-loading-progress" role="progressbar" aria-label="Try-on in progress" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(loadingProgress)} aria-valuetext={`${Math.round(loadingProgress)}% · ${loadingCopy}`}><span style={{ width: `${loadingProgress}%` }} /></div>
            <span className="tryon-loading-percent" aria-hidden="true">{Math.round(loadingProgress)}%</span>
          </div>
          <span className="tryon-loading-hint">This can take a little while.</span>
        </div>
      </div>
      : preview && profile?.photoUrl ? <div className="tryon-result-layout">
        <section className="tryon-result-visual" aria-label="Virtual try-on comparison">
          <div className="compare"><Image unoptimized width={1024} height={1536} src={preview.image} alt="Try-on preview" />
            <Image unoptimized width={1024} height={1536} className="before" src={profile.photoUrl} alt="Original photo" style={{ clipPath: "inset(0 " + (100 - percent) + "% 0 0)" }} />
            {percent > 0 && percent < 100 && <span className="divider" style={{ left: percent + "%" }} />}
          </div>
          <label className="range-label">Before / After<input aria-label="Compare original photo and try-on preview" type="range" min="0" max="100" value={percent} onChange={e => slide(+e.target.value)} /></label>
          <div className="tryon-preview-tools"><button className="secondary" onClick={() => slide(100)}>Original</button>
            <button className="secondary" onClick={() => slide(0)}>Preview</button><a className="primary" href={preview.download}>Download Preview</a></div>
        </section>
        <aside className="tryon-result-info" aria-label="Fit details and actions">
          {error && <p className="error" role="alert">{error}</p>}
          <section className="tryon-fit-assessment" aria-label="Fit assessment">
            <span className="eyebrow">SIZE {preview.size || "GUIDANCE"}</span>
            <h3>{preview.size ? `Fit for size ${preview.size}` : "Fit assessment"}</h3>
            {preview.fitChecks?.length ? <>
              <p>{preview.fitChecks.some(check => check.status === "above") ? "This size may feel tight or short in the areas below." :
                preview.fitChecks.some(check => check.status === "below") ? "This size may feel loose or long in some areas." : "Your checked measurements are within this size range."}</p>
              <ul className="tryon-fit-checks">{preview.fitChecks.map(check => <li key={check.area} className={`fit-check-${check.status}`}>
                <div className="fit-check-heading"><strong>{areaLabels[check.area]}</strong><span>{check.status === "above" ? (check.area === "inseam" ? "May be short" : "May feel tight") :
                  check.status === "below" ? (check.area === "inseam" ? "May be long" : "May feel loose") : "Within range"}</span></div>
                <small>Your measurement {check.value} cm <span>·</span> Size range {rangeLabel(check)} cm</small>
              </li>)}</ul>
              {fitAreas(item).filter(area => !preview.fitChecks?.some(check => check.area === area)).map(area =>
                <p className="tryon-fit-unavailable" key={area}>{areaLabels[area]} could not be assessed because a measurement or size range is missing.</p>)}
            </> : <p>Add body measurements and a size chart to see fit guidance here.</p>}
          </section>
          <p className="tryon-preview-note">{preview.cached ? "Saved preview. " : ""}Visual preview only. Actual garment fit may vary.</p>
          <div className="tryon-result-actions">
            {variant ? <button className="primary" onClick={() => void addToCart()}>Add to bag · {variant.size} / {variant.color}</button>
              : <p>Close the preview to choose an available size and colour.</p>}
            {cartMessage && <p role="status">{cartMessage}</p>}
            <button className="secondary" onClick={() => {
              window.dispatchEvent(new CustomEvent("fitora:ask-about-fitted-product", { detail: {
                id: item.id,
                name: item.name,
                imagePath: item.imagePath,
                sizes,
              } }));
              dialog.current?.close();
            }}>Ask the style assistant about this item</button>
            <button className="secondary" onClick={() => {
              if (window.confirm("Generate a fresh preview? Your current preview will remain available while it is created.")) void generate(true);
            }}>Regenerate</button>
          </div>
        </aside>
      </div> : <div className="fit-confirm"><Image unoptimized width={1024} height={1536} src={item.imagePath} alt={item.name} /><div>
        <p>{profile?.ready ? "Your fitting profile is ready." : profile ? "Prepare your private fitting profile before generating." : "Sign in with a customer account to use Fit On."}</p>
        {profile?.ready ? <><p className="muted">
          FITORA reuses saved previews when available. New previews process your fitting photo, saved measurements and selected product image through our image service. Your fitting data stays private to your account.</p>
          {variant && <p>Selected size: <strong>{variant.size}</strong></p>}
          <button className="primary" onClick={() => void generate(false)}>{error ? "Try again" : "Generate preview"}</button></>
          : profile ? <button className="primary" onClick={setup}>Open fitting settings</button> : <Link className="primary" href="/login">Sign in to set up your fitting profile</Link>}
      </div></div>}
    {error && !preview && <p className="error" role="alert">{error}</p>}
  </dialog>;
}
