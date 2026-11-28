import Image from "next/image";
import Link from "next/link";
import { storefrontCatalogue } from "@/lib/storefront-catalogue";
import { publicSiteContent } from "@/lib/site-content";
import hero from "@/assets/storefront/hero.webp";
import men from "@/assets/storefront/menswear.webp";
import fitting from "@/assets/storefront/fit-on.webp";
import { ProductLink } from "@/components/header-actions";
import { currentUser, customerOnboardingComplete, shoppingPreferences, withUserFittingProfile } from "@/lib/store";
import { profileView } from "@/lib/db";
import { recommendedProducts } from "@/lib/recommendation-algorithm";

export const dynamic = "force-dynamic";

function currency(value:number,code:string){try{return new Intl.NumberFormat("en-LK",{style:"currency",currency:code,maximumFractionDigits:0}).format(value);}catch{return new Intl.NumberFormat("en-LK",{style:"currency",currency:"LKR",maximumFractionDigits:0}).format(value);}}

export default async function Page() {
  const products = storefrontCatalogue();
  const user = await currentUser();
  const preferences = user?.role === "CUSTOMER" ? shoppingPreferences(user.id) : undefined;
  const onboardingComplete = user?.role === "CUSTOMER" && customerOnboardingComplete(user.id);
  const suggestions = preferences && user && onboardingComplete
    ? recommendedProducts(products, { ...withUserFittingProfile(user, profileView), ...preferences }) : [];
  const site=publicSiteContent();const content=site.home;const settings=site.settings;
  const arrivals=products.filter(item=>item.newArrival).sort((a,b)=>b.updatedAt.localeCompare(a.updatedAt));const featured=products.filter(item=>item.featured);
  const arrivalItems=(arrivals.length?arrivals:products).slice(0,6);
  const savedHeroTitle = content.hero?.title;
  const heroTitle = (savedHeroTitle && savedHeroTitle !== "Everyday pieces. A better fit."
    ? savedHeroTitle : "Style for Him.\nStyle for Her.").split("\n");
  function productRow(items: typeof products) {
    return <div className="editorial-products">{items.map(item => <ProductLink key={item.id} id={item.id}>
      <Image src={item.imagePath} width={360} height={450} alt={item.name} />
      <strong>{item.name}</strong><span>{currency(item.discountPrice??item.price,settings.currency??"LKR")}</span>
    </ProductLink>)}</div>;
  }

  return <main className="editorial-home">
    <section className="editorial-hero">
      <div className="editorial-hero-image"><Image src={content.hero?.imagePath||hero} fill priority sizes="100vw" alt={content.hero?.imageAlt||"Two models in neutral tailoring"} /></div>
      <div className="editorial-hero-copy">
        <h1>{heroTitle.map((line,index)=><span key={`${line}-${index}`}>{line}{index<heroTitle.length-1&&<br/>}</span>)}</h1>
        <p>{content.hero?.body||"Shop tees, shirts and trousers, and see how they look on your own photo."}</p>
        <div className="hero-actions"><Link className="editorial-cta" href={content.hero?.href||"/shop#collection"}>{content.hero?.label||"Shop collection"}</Link>
          <Link className="hero-fit-link" href="#try-on">How Fit On works</Link></div>
      </div>
    </section>
    {onboardingComplete && <section className="shell editorial-section editorial-recommendations">
      <h2>Recommended for you</h2>
      {suggestions.length > 0 ? productRow(suggestions) : <p className="muted">There are no in-stock styles in your collection right now. <Link href="/shop#collection">Browse all styles</Link></p>}
    </section>}
    {settings.showNewArrivals!=="0"&&<section className="shell editorial-section" id="new-arrivals">
      <h2>New arrivals</h2>{productRow(arrivalItems)}<Link className="editorial-outline" href="/shop?sort=newest#collection">View the collection</Link>
    </section>}
    {settings.announcementEnabled==="1"&&settings.announcementText&&<div className="site-announcement">{settings.announcementText}</div>}
    {content.promos.length>0&&<section className="shell promo-banners" aria-label="Promotions">{content.promos.map(item=><Link key={item.id} href={item.href||"/shop"} className="promo-banner">
      {item.imagePath&&<Image src={item.imagePath} width={120} height={90} alt={item.imageAlt}/>}<span><strong>{item.title}</strong>{item.body&&<small>{item.body}</small>}</span>{item.label&&<span className="promo-cta">{item.label}</span>}
    </Link>)}</section>}
    <nav className="shell shop-shortcuts" aria-label="Shop by category">
      <header><span className="eyebrow">Find your next favourite</span><h2>Shop by category</h2></header>
      <div className="shop-shortcuts-grid">{content.categories.map(item => <Link key={item.id} href={item.href||`/shop?category=${encodeURIComponent(item.refId||item.title)}#collection`}>{item.imagePath&&<Image src={item.imagePath} width={80} height={88} alt=""/>}<span><strong>{item.title}</strong><small>Explore styles</small></span></Link>)}</div>
    </nav>
    {settings.showFeaturedProducts!=="0"&&featured.length>0&&<section className="shell editorial-section">
      <h2>Featured pieces</h2>{productRow(featured.slice(0,6))}<Link className="editorial-outline" href="/shop?sort=featured#collection">Explore featured styles</Link>
    </section>}
    {settings.showCollections!=="0"&&<section className="editorial-stories" id="collections" aria-label="Collections">
      {content.collections.map(item => <Link href={item.href||"/shop"} key={item.id} className="editorial-story">
        <Image src={item.imagePath && item.imagePath !== "/src/storefront/menswear.webp" ? item.imagePath : men} fill sizes="(max-width: 700px) 100vw, 34vw" alt={item.imageAlt||""} />
        <div><h2>{item.title}</h2><span>{item.label||"Explore"}</span></div>
      </Link>)}
    </section>}
    <section className="editorial-fitting" id="try-on">
      <div className="editorial-fitting-image"><Image src={fitting} fill sizes="(max-width: 700px) 100vw, 40vw" alt="A virtual outfit preview on a phone" /></div>
      <div className="editorial-fitting-copy"><span className="eyebrow">Virtual fitting room</span>
        <h2>Virtual Fit-On</h2><p>See selected styles on your own photo before you buy.</p>
        <Link className="editorial-cta" href="/shop#collection">Find a style to try</Link>
      </div>
    </section>
    {products.length > 6 && <section className="shell editorial-section"><h2>Spring capsule</h2>
      {productRow(products.filter(item=>!arrivalItems.some(arrival=>arrival.id===item.id)).slice(0,6))}
    </section>}
  </main>;
}
