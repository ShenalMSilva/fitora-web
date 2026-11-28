import Image from "next/image";
import { cookies } from "next/headers";
import Link from "next/link";
import { currentUser, guestCartCookieName, guestCartItemCount, isFittingOwner, userCartItemCount, withUserFittingProfile } from "@/lib/store";
import { storefrontCatalogue } from "@/lib/storefront-catalogue";
import { profileView } from "@/lib/db";
import { HeaderActions } from "@/components/header-actions";
import { Shop } from "@/components/shop";
import { publicSiteContent } from "@/lib/site-content";
import { ShoppingChat } from "@/components/shopping-chat";
export default async function Layout({ children }: { children: React.ReactNode }) {
  const user = await currentUser();
  const site=publicSiteContent();const settings=site.settings;
  const guestToken = (await cookies()).get(guestCartCookieName)?.value;
  const cartCount = user ? userCartItemCount(user.id) : guestToken ? guestCartItemCount(guestToken) : 0;
  const profile = user && await isFittingOwner(user) ? withUserFittingProfile(user, () => profileView()) : null;
  return <>
    <header className="site-header"><div className="shell nav">
      <Link className="logo" href="/">{settings.logoPath?<Image src={settings.logoPath} alt={settings.storeName||"FITORA"} width={132} height={42} className="site-logo-image"/>:<>{settings.storeName||"FITORA"}<span>.</span></>}</Link>
      <nav aria-label="Main navigation"><Link href="/">Home</Link><Link href="/shop">Shop</Link><Link href="/shop?gender=Men#collection">Men</Link><Link href="/shop?gender=Women#collection">Women</Link><Link href="/#new-arrivals">New arrivals</Link><Link href="/#collections">Collections</Link><Link href="/#try-on">Try on</Link></nav>
      <HeaderActions key={user?.id ?? "guest"} user={user && { name: user.name, email: user.email, role: user.role }} profile={profile} cartCount={cartCount} />
    </div></header>
    {children}
    <Shop key={`shop-${user?.id ?? "guest"}`} products={storefrontCatalogue()} profile={profile} signedIn={!!user} popupOnly />
    <ShoppingChat key={`shopping-chat-${user?.id ?? "guest"}`} />
    <footer className="site-footer">
      <div className="site-footer-inner">
        <div className="site-footer-main">
          <section className="site-footer-brand" aria-label={`${settings.storeName||"FITORA"} information`}>
            <Link className="site-footer-logo" href="/">{settings.logoPath?<Image src={settings.logoPath} alt={settings.storeName||"FITORA"} width={132} height={42} className="site-logo-image"/>:<>{settings.storeName||"FITORA"}<span>.</span></>}</Link>
            <p>Contemporary clothing, chosen for your everyday. Find your fit and make it yours.</p>
            <div className="site-footer-contact">
              {settings.contactEmail&&<a href={`mailto:${settings.contactEmail}`}>{settings.contactEmail}</a>}
              {settings.contactPhone&&<a href={`tel:${settings.contactPhone}`}>{settings.contactPhone}</a>}
              {settings.contactAddress&&<span>{settings.contactAddress}</span>}
            </div>
            <div className="site-footer-socials" aria-label="Social media">
              {([["Instagram",settings.socialInstagram],["Facebook",settings.socialFacebook],["TikTok",settings.socialTikTok]] as [string,string][]).filter(([,href])=>href).map(([name,href])=><a href={href} target="_blank" rel="noreferrer" key={name}>{name}</a>)}
            </div>
          </section>
          <nav className="site-footer-links" aria-label="Footer navigation">
            <section><h2>Shop</h2><Link href="/shop">Shop all</Link>{site.home.categories.map(item=><Link href={item.href||`/shop?category=${encodeURIComponent(item.refId||item.title)}#collection`} key={item.id}>{item.title}</Link>)}<Link href="/#try-on">Virtual Fit-On</Link></section>
            <section><h2>Customer care</h2><Link href="/account">My account</Link><Link href="/account?section=orders">My orders</Link><Link href="/content/faq">FAQs</Link><Link href="/content/delivery-policy">Delivery</Link><Link href="/content/return-policy">Returns</Link><Link href="/content/contact">Contact support</Link></section>
            <section><h2>About &amp; policies</h2><Link href="/content/about">About FITORA</Link><Link href="/content/contact">Contact us</Link><Link href="/content/terms">Terms of use</Link><Link href="/content/privacy">Privacy policy</Link></section>
          </nav>
        </div>
        <div className="site-footer-meta"><span>Payment options: bank transfer and cash on delivery</span></div>
        <div className="site-footer-bottom"><span>© {new Date().getFullYear()} {settings.storeName||"FITORA"}. All rights reserved.</span></div>
      </div>
    </footer>
  </>;
}
