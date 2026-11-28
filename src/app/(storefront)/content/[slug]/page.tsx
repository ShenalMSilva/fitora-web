import { notFound } from "next/navigation";
import { publicContentPage } from "@/lib/site-content";

export const dynamic="force-dynamic";
export default async function ContentPage({params}:{params:Promise<{slug:string}>}){
  const {slug}=await params;let data;
  try{data=publicContentPage(slug);}catch{notFound();}
  const {page,settings}=data;
  return <main className="shell content-page public-content-page"><span className="eyebrow">{settings.storeName||"FITORA"}</span><h1>{page.title}</h1>
    {slug==="contact"&&<div className="panel contact-details">{settings.contactEmail&&<p>Email <a href={`mailto:${settings.contactEmail}`}>{settings.contactEmail}</a></p>}{settings.contactPhone&&<p>Phone <a href={`tel:${settings.contactPhone}`}>{settings.contactPhone}</a></p>}{settings.contactAddress&&<p>Address {settings.contactAddress}</p>}</div>}
    {slug==="return-policy"&&<div className="panel policy-callout"><strong>{settings.returnsEnabled==="1"?`Return requests accepted within ${settings.returnWindowDays||"14"} days of delivery.`:"Returns are currently unavailable."}</strong><p>{settings.returnInstructions}</p></div>}
    <div className="public-content-body">{page.body.split(/\n{2,}/).map((paragraph,index)=><p key={index}>{paragraph}</p>)}</div>
  </main>;
}
