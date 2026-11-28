import type { Size } from "./catalogue";

type GarmentType = "top" | "dress" | "skirt" | "trousers" | "outerwear";
type Entry = { id:string; name:string; color:string; category:string; subcategory:string; type:GarmentType; price:number; file:string; note:string };

// Starter catalogue from the supplied photos. Prices and fit ranges are drafts for the store owner to review.
const entries:Entry[] = [
  {id:"womens-rose-peplum-blouse",name:"Rose Peplum Blouse",color:"Rose Pink",category:"Women's Tops",subcategory:"Blouses",type:"top",price:4800,file:"696d7d93c21d54338297ff36fc5a4d26.jpg.jpeg",note:"Short puff sleeves with a fitted button front."},
  {id:"womens-ruffle-sleeve-blouse",name:"Mauve Ruffle Sleeve Blouse",color:"Dusty Mauve",category:"Women's Tops",subcategory:"Blouses",type:"top",price:4950,file:"9808076ced592771c666a4f85134e57d.jpg.jpeg",note:"Button-front blouse with soft ruffle sleeves."},
  {id:"womens-charcoal-peplum-top",name:"Charcoal Peplum Top",color:"Charcoal",category:"Women's Tops",subcategory:"Blouses",type:"top",price:4650,file:"5ea2c2e1389565d6936f0c338898772b.jpg.jpeg",note:"Short-sleeve peplum top with a rounded collar."},
  {id:"womens-blue-polka-dot-dress",name:"Blue Polka Dot Dress",color:"Cobalt Blue",category:"Women's Dresses",subcategory:"Midi Dresses",type:"dress",price:8900,file:"33f29b561e4693dd3724f9237f78b5ac.jpg.jpeg",note:"Full-skirted short-sleeve dress with a dotted print."},
  {id:"womens-emerald-fit-flare-dress",name:"Emerald Fit-and-Flare Dress",color:"Emerald Green",category:"Women's Dresses",subcategory:"Midi Dresses",type:"dress",price:9200,file:"ee2fb3eb55fe33fbe9d3959d60418e33.jpg.jpeg",note:"Collared button-front dress with a flared skirt."},
  {id:"womens-navy-floral-wrap-dress",name:"Navy Floral Wrap Dress",color:"Navy Floral",category:"Women's Dresses",subcategory:"Midi Dresses",type:"dress",price:9800,file:"d434a2c432a812077732efad5d94601a.jpg.jpeg",note:"Short-sleeve wrap dress with a matching waist tie."},
  {id:"womens-burgundy-long-coat-dress",name:"Burgundy Long Coat Dress",color:"Burgundy",category:"Women's Dresses",subcategory:"Maxi Dresses",type:"dress",price:11800,file:"bef667a7eb372645276b83bfcc07a517.jpg.jpeg",note:"Long-sleeve button-front coat-style dress."},
  {id:"womens-chocolate-a-line-skirt",name:"Chocolate A-Line Skirt",color:"Chocolate Brown",category:"Women's Skirts",subcategory:"Midi Skirts",type:"skirt",price:5600,file:"bfc6e950b63aeed3e42afdc87132e692.jpg (1).jpeg",note:"High-waist, softly gathered A-line skirt."},
  {id:"womens-olive-wrap-maxi-dress",name:"Olive Wrap Maxi Dress",color:"Olive",category:"Women's Dresses",subcategory:"Maxi Dresses",type:"dress",price:10800,file:"24fceba891e94d3053974ed0e7fabd23.jpg (1).jpeg",note:"Long-sleeve wrap-front dress with a waist tie."},
  {id:"womens-teal-floral-wrap-dress",name:"Teal Floral Wrap Dress",color:"Teal Floral",category:"Women's Dresses",subcategory:"Midi Dresses",type:"dress",price:10400,file:"486ca1862de3d387f2c33dcbc13bd41f.jpg.jpeg",note:"Floral wrap dress with a tie waist and gathered sleeves."},
  {id:"womens-plum-shirt-maxi-dress",name:"Plum Shirt Maxi Dress",color:"Plum",category:"Women's Dresses",subcategory:"Maxi Dresses",type:"dress",price:11200,file:"51323c50c9848d2667d49c4a7ba35ef4.jpg.jpeg",note:"Long button-front shirt dress with a relaxed skirt."},
  {id:"womens-sage-wrap-skirt",name:"Sage Wrap Skirt",color:"Sage Green",category:"Women's Skirts",subcategory:"Maxi Skirts",type:"skirt",price:5900,file:"7e0337b54f960f5e9bac64ed19f5dfcd.jpg (1).jpeg",note:"High-waist wrap skirt with a side bow."},
  {id:"womens-denim-tiered-shirt-dress",name:"Denim Tiered Shirt Dress",color:"Mid Blue Denim",category:"Women's Dresses",subcategory:"Maxi Dresses",type:"dress",price:10900,file:"500d5ba15d240bc07e7cf873a792eee6.jpg.jpeg",note:"Short-sleeve button-front dress with a waist belt."},
  {id:"womens-burgundy-bow-party-dress",name:"Burgundy Bow Party Dress",color:"Burgundy",category:"Women's Dresses",subcategory:"Occasion Dresses",type:"dress",price:12500,file:"9dfd43cf1f9a5e0fe17826352b2d5e3f.jpg.jpeg",note:"Occasion dress with puff sleeves, bow and full skirt."},
  {id:"womens-emerald-wide-leg-trousers",name:"Emerald Wide-Leg Trousers",color:"Emerald Green",category:"Women's Bottoms",subcategory:"Trousers",type:"trousers",price:6900,file:"19529ec8737831b2261c944bb2e8df29.jpg.jpeg",note:"High-rise tailored trousers with a straight wide leg."},
  {id:"womens-ivory-wide-leg-trousers",name:"Ivory Wide-Leg Trousers",color:"Ivory",category:"Women's Bottoms",subcategory:"Trousers",type:"trousers",price:7200,file:"839bb87ccadb939bc74a19ad0247d3cb.jpg.jpeg",note:"High-rise tailored trousers with a relaxed wide leg."},
  {id:"womens-forest-bow-midi-dress",name:"Forest Bow Midi Dress",color:"Forest Green",category:"Women's Dresses",subcategory:"Occasion Dresses",type:"dress",price:12800,file:"45b357d332bd28d0d32cb0fa38496277.jpg.jpeg",note:"Structured occasion dress with a statement bow neckline."},
  {id:"womens-rust-flare-trousers",name:"Rust Flare Trousers",color:"Rust",category:"Women's Bottoms",subcategory:"Trousers",type:"trousers",price:6800,file:"307e1d5cd8c7684e92dfa77c70cbc7e0.jpg.jpeg",note:"High-rise flared trousers with a decorative waist chain."},
  {id:"womens-black-straight-trousers",name:"Black Straight-Leg Trousers",color:"Black",category:"Women's Bottoms",subcategory:"Trousers",type:"trousers",price:6800,file:"3406e480c37ba990f3fafda39c0c274a.jpg.jpeg",note:"Classic straight-leg trousers with a clean tailored waist."},
  {id:"womens-chocolate-wide-leg-trousers",name:"Chocolate Wide-Leg Trousers",color:"Chocolate Brown",category:"Women's Bottoms",subcategory:"Trousers",type:"trousers",price:7100,file:"e1391ed020744668fa05885800f3916f.jpg.jpeg",note:"High-rise wide-leg trousers with a matching belt detail."},
  {id:"womens-burgundy-tailored-blazer",name:"Burgundy Tailored Blazer",color:"Burgundy",category:"Women's Outerwear",subcategory:"Blazers",type:"outerwear",price:11900,file:"dd882e89785480d42cec76492e4c9c4f.jpg.jpeg",note:"Single-button tailored blazer with notch lapels."},
  {id:"womens-stone-pleated-trousers",name:"Stone Pleated Trousers",color:"Stone Beige",category:"Women's Bottoms",subcategory:"Trousers",type:"trousers",price:7200,file:"b54d374916313a07586011dde33175dc.jpg (1).jpeg",note:"High-rise wide-leg trousers with front pleats."},
  {id:"womens-blue-wide-leg-jeans",name:"Blue Wide-Leg Jeans",color:"Mid Blue Denim",category:"Women's Bottoms",subcategory:"Jeans",type:"trousers",price:7500,file:"2cd5ddde716e85ec1ee7b90fa696d3f6.jpg (1).jpeg",note:"High-rise wide-leg jeans in a classic five-pocket style."},
  {id:"womens-camel-wide-leg-trousers",name:"Camel Wide-Leg Trousers",color:"Camel",category:"Women's Bottoms",subcategory:"Trousers",type:"trousers",price:6900,file:"d312079d50fe4280a1ce6d4d0ef1d868.jpg.jpeg",note:"High-rise wide-leg trousers with a gold-tone waist detail."},
  {id:"womens-grey-cross-waist-trousers",name:"Grey Cross-Waist Trousers",color:"Heather Grey",category:"Women's Bottoms",subcategory:"Trousers",type:"trousers",price:7200,file:"7f7efb868baea568c0b59c602f6841a9.jpg.jpeg",note:"Wide-leg trousers with a distinctive crossover waistband."},
  {id:"womens-navy-overlay-trousers",name:"Navy Overlay Trousers",color:"Navy",category:"Women's Bottoms",subcategory:"Trousers",type:"trousers",price:7300,file:"d827755b56150dfc8c76bc112bf06943.jpg.jpeg",note:"Wide-leg trousers with an asymmetric overlay panel."},
  {id:"womens-ivory-wide-leg-pants",name:"Ivory Wide-Leg Pants",color:"Ivory",category:"Women's Bottoms",subcategory:"Trousers",type:"trousers",price:7200,file:"6f47c5e69cd3979d5e94e34891ebd5ac.jpg (1).jpeg",note:"High-rise pleated wide-leg trousers."},
  {id:"womens-charcoal-tailored-trousers",name:"Charcoal Tailored Trousers",color:"Charcoal",category:"Women's Bottoms",subcategory:"Trousers",type:"trousers",price:7400,file:"d288eafd011005f6c42d00819f6c7ca2.jpg (1).jpeg",note:"Straight wide-leg trousers with a tailored waistband."},
  {id:"womens-deep-teal-maxi-dress",name:"Deep Teal Ruffle Maxi Dress",color:"Deep Teal",category:"Women's Dresses",subcategory:"Maxi Dresses",type:"dress",price:11800,file:"f2aac5f3e3085fd74dec09ccad9e095b.jpg (1).jpeg",note:"Long-sleeve maxi dress with a ruffled collar and cuffs."},
  {id:"womens-lavender-flower-blouse",name:"Lavender Flower Blouse",color:"Lavender",category:"Women's Tops",subcategory:"Blouses",type:"top",price:4750,file:"b23608207ead7df93bb7b32b6e5886ef.jpg (1).jpeg",note:"Short-sleeve button blouse with a floral accent."},
  {id:"womens-orange-bow-blouse",name:"Orange Bow Blouse",color:"Burnt Orange",category:"Women's Tops",subcategory:"Blouses",type:"top",price:4550,file:"617f3a45d99f4d48ad2652165744ed7c.jpg.jpeg",note:"Short-sleeve blouse with a soft collar and tie detail."},
  {id:"womens-citrus-button-blouse",name:"Citrus Button Blouse",color:"Citrus Yellow",category:"Women's Tops",subcategory:"Blouses",type:"top",price:4450,file:"8196fbf73a73ac8f89ea4ea9b60ed865.jpg.jpeg",note:"Collared blouse with three-quarter sleeves and button front."},
  {id:"womens-floral-sheer-blouse",name:"Floral Sheer Blouse",color:"Multicolour Floral",category:"Women's Tops",subcategory:"Blouses",type:"top",price:4950,file:"0ac074c73e2248bbd89bfce170191e1d.jpg.jpeg",note:"Lightweight sheer blouse with an all-over floral print."},
  {id:"womens-red-tie-blouse",name:"Red Tie-Neck Blouse",color:"Red",category:"Women's Tops",subcategory:"Blouses",type:"top",price:4850,file:"f913392875893fdeebc1e14d688768be.jpg.jpeg",note:"Long-sleeve blouse with a tie neckline."},
  {id:"womens-rose-square-neck-blouse",name:"Rose Square-Neck Blouse",color:"Rose Pink",category:"Women's Tops",subcategory:"Blouses",type:"top",price:4850,file:"b69ddaeec4dfe830337691696bb687fe.jpg.jpeg",note:"Square-neck blouse with gathered sleeves."},
  {id:"womens-teal-tailored-trousers",name:"Teal Tailored Trousers",color:"Teal",category:"Women's Bottoms",subcategory:"Trousers",type:"trousers",price:6900,file:"206e3bdf2acebe515e821eafd6125b80.jpg.jpeg",note:"High-rise tailored trousers with a gently flared leg."},
  {id:"womens-pink-pearl-blouse",name:"Pink Pearl-Collar Blouse",color:"Dusty Pink",category:"Women's Tops",subcategory:"Blouses",type:"top",price:4950,file:"a14de29a6aa52024bc1cee2e9cced69b.jpg.jpeg",note:"Long-sleeve blouse with a stand collar and pearl detail."},
  {id:"womens-navy-pleat-blouse",name:"Navy Pleat Blouse",color:"Navy",category:"Women's Tops",subcategory:"Blouses",type:"top",price:4550,file:"cc2bf75e4cd9c90840c6cd900f5a656b.jpg.jpeg",note:"Short-sleeve blouse with a front pleat and button detail."},
  {id:"womens-sky-blue-cuff-blouse",name:"Sky Blue Cuff Blouse",color:"Sky Blue",category:"Women's Tops",subcategory:"Blouses",type:"top",price:4650,file:"173af14ff03c3d74bb92bb72b3817204.jpg.jpeg",note:"Collared blouse with three-quarter sleeves and turned cuffs."},
  {id:"womens-emerald-ruffle-blouse",name:"Emerald Ruffle Blouse",color:"Emerald Green",category:"Women's Tops",subcategory:"Blouses",type:"top",price:4950,file:"e034eb51ac0e90b3db6ddffedee50c92.jpg.jpeg",note:"Long-sleeve blouse with a ruffled front detail."},
  {id:"womens-mustard-button-blouse",name:"Mustard Button Blouse",color:"Mustard",category:"Women's Tops",subcategory:"Blouses",type:"top",price:4650,file:"31440fac86873ae627d7c5dd1901c2c9.jpg.jpeg",note:"Short-sleeve collared blouse with a button front."},
  {id:"womens-blue-floral-wrap-dress",name:"Blue Floral Wrap Dress",color:"Cobalt Floral",category:"Women's Dresses",subcategory:"Midi Dresses",type:"dress",price:9200,file:"5ed12cd3b34cdbff3e982d5c2b46efe1.jpg.jpeg",note:"Short-sleeve wrap dress with a floral print."},
  {id:"womens-blue-texture-fit-flare-dress",name:"Blue Textured Fit-and-Flare Dress",color:"Royal Blue",category:"Women's Dresses",subcategory:"Midi Dresses",type:"dress",price:9900,file:"5756d372286aa2527514890090427ca7.jpg.jpeg",note:"Textured short-sleeve dress with a flared skirt."},
  {id:"womens-navy-floral-shirt-dress",name:"Navy Floral Shirt Dress",color:"Navy Floral",category:"Women's Dresses",subcategory:"Midi Dresses",type:"dress",price:9800,file:"29c505fd05a3bfeb184ae313bae10645.jpg.jpeg",note:"Short-sleeve shirt dress with a floral print and waist tie."},
];

const alphaSizes = ["XS", "S", "M", "L", "XL"];
const pantsSizes = ["28", "30", "32", "34", "36"];
function chartFor(type:GarmentType):Size[] {
  if (type === "trousers") return pantsSizes.map((label,index) => ({label,
    waistMin:66+index*5,waist:70+index*5,hipMin:90+index*5,hip:94+index*5,inseamMin:76,inseam:82}));
  return alphaSizes.map((label,index) => {
    const row:Size = {label,waistMin:62+index*6,waist:66+index*6};
    if (type === "skirt") return {...row,hipMin:86+index*6,hip:90+index*6,lengthMin:76,length:84};
    row.chestMin = 80+index*6; row.chest = 84+index*6;
    row.hipMin = 86+index*6; row.hip = 90+index*6;
    row.shoulderMin = 34+index*2; row.shoulder = 36+index*2;
    row.sleeveMin = 20; row.sleeve = type === "dress" ? 62 : 60;
    if (type === "dress") { row.lengthMin = 112; row.length = 128; }
    return row;
  });
}

export const womenswearProducts = entries.map(entry => ({
  ...entry,
  tryOn: true,
  sizes: entry.type === "trousers" ? pantsSizes : alphaSizes,
  sizeChart: chartFor(entry.type),
  imagePath: `/src/${entry.id}.webp`,
  longDescription: `${entry.note} Starter size chart uses general women's garment measurements in centimetres. Confirm actual garment measurements before publishing.`,
  careInstructions: "Follow the garment care label. Wash similar colours together.",
  fitType: entry.type === "trousers" ? "Wide leg" : entry.type === "skirt" ? "A-line / wrap" : "Regular fit",
}));
