import { randomUUID } from "node:crypto";
import { db } from "./db";
import { InputError } from "./http";
import { storeDb } from "./store";
import { writeAudit } from "./audit-log";

export type ProductVariantInput = {
  id?: string; sku: string; size: string; color: string; price: number; compareAtPrice?: number | null; active?: boolean;
};
export type ProductInput = {
  id?: string; name: string; description: string; category: string; subcategory?: string; gender?: string;
  price?: number;
  collection?: string; brand?: string; material?: string; fitType?: string; longDescription?: string;
  careInstructions?: string; imagePath?: string; sizes?: string[]; sizeChart?: import("./catalogue").Size[];
  tryOn?: boolean; published?: boolean; archived?: boolean; featured?: boolean; newArrival?: boolean; bestSeller?: boolean;
  discountPrice?: number | null; variants?: ProductVariantInput[];
};
export type ProductUpdateInput = Partial<ProductInput>;

function clean(value: unknown, max: number, fallback = "") {
  return typeof value === "string" ? value.trim().slice(0, max) : fallback;
}
function validImage(path: string) { return path.startsWith("/src/") || path.startsWith("/api/product-images/"); }
function slug(value: string) { return value.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 90); }
export type AdminVariantRecord = { id: string; sku: string; size: string; color: string; price: number; compareAtPrice?: number | null; onHand: number; reserved: number; active: number };
export type AdminProductRecord = {
  id: string; name: string; description: string; price: number; category: string; imagePath: string; sizes: string[];
  sizeChart: import("./catalogue").Size[]; tryOn: boolean; slug: string; brand: string; material: string; fitType: string;
  subcategory: string; gender: string; collection: string; longDescription: string; careInstructions: string; published: boolean; featured: boolean;
  newArrival: boolean; bestSeller: boolean; archived: boolean; discountPrice: number | null; variants: AdminVariantRecord[];
  gallery: { id: string; path: string; alt: string; sortOrder: number; isCover: number }[];
};
function validateVariants(variants: ProductVariantInput[] | undefined) {
  if (!variants) return [];
  const seen = new Set<string>();
  return variants.map((variant, index) => {
    const size = clean(variant.size, 16); const color = clean(variant.color, 48); const sku = clean(variant.sku, 80).toUpperCase();
    const price = variant.price; const compareAtPrice = variant.compareAtPrice == null ? null : variant.compareAtPrice;
    if (!size || !color || !/^[A-Z0-9][A-Z0-9._-]{1,79}$/.test(sku) || seen.has(`${size.toLowerCase()}|${color.toLowerCase()}`) ||
      !Number.isInteger(price) || price < 0 || price > 10000000 || (compareAtPrice !== null && (!Number.isInteger(compareAtPrice) || compareAtPrice < price))) {
      throw new InputError(`Enter valid details for variant ${index + 1}.`);
    }
    seen.add(`${size.toLowerCase()}|${color.toLowerCase()}`);
    return { id: typeof variant.id === "string" ? variant.id : undefined, sku, size, color, price, compareAtPrice,
      active: variant.active !== false };
  });
}
function validateChart(chart: ProductInput["sizeChart"], sizes: string[]) {
  if (!chart) return sizes.map((label, index) => ({ label, chest: 94 + 8 * index, waist: 78 + 8 * index }));
  const seen = new Set<string>();
  const result = chart.map((entry, index) => {
    const label = clean(entry.label, 16);
    if (!label || seen.has(label.toLowerCase()) || !Number.isFinite(entry.waist) || entry.waist! <= 0 ||
      (entry.chest !== undefined && (!Number.isFinite(entry.chest) || entry.chest <= 0))) {
      throw new InputError(`Enter valid measurements for chart row ${index + 1}.`);
    }
    const row = { label, waist: entry.waist } as import("./catalogue").Size;
    if (entry.chest !== undefined) row.chest = entry.chest;
    for (const area of ["chest", "waist", "shoulder", "hip", "inseam", "length", "sleeve"] as const) {
      const max = entry[area];
      const minKey = `${area}Min` as const;
      const min = entry[minKey];
      if (max !== undefined && (!Number.isFinite(max) || max <= 0) ||
          min !== undefined && (!Number.isFinite(min) || min <= 0 || max === undefined || min >= max)) {
        throw new InputError(`Enter a valid ${area} range for ${label}.`);
      }
      if (max !== undefined) row[area] = max;
      if (min !== undefined) row[minKey] = min;
    }
    seen.add(label.toLowerCase());
    return row;
  });
  return result;
}
function ensureTaxonomy(connection: ReturnType<typeof db>, category: string, brand: string, collection: string) {
  if (category) connection.prepare("INSERT OR IGNORE INTO StoreCategory(id,name) VALUES (?,?)").run(slug(category), category);
  if (brand) connection.prepare("INSERT OR IGNORE INTO StoreBrand(id,name) VALUES (?,?)").run(slug(brand), brand);
  if (collection) connection.prepare("INSERT OR IGNORE INTO StoreCollection(id,name) VALUES (?,?)").run(slug(collection), collection);
}

export function adminProducts(): AdminProductRecord[] {
  const connection = storeDb();
  return connection.prepare(`SELECT p.*,m.slug,m.brand,m.material,m.fitType,m.subcategory,m.gender,m.collection,m.longDescription,
    m.careInstructions,m.published,m.featured,m.newArrival,m.bestSeller,m.archived,m.discountPrice,m.createdAt AS metaCreatedAt,m.updatedAt
    FROM Product p JOIN StoreProductMeta m ON m.productId=p.id ORDER BY m.updatedAt DESC,p.rowid`).all().map(row => {
      const raw = row as Record<string, unknown>; const id = String(raw.id);
      return { id, name: String(raw.name), description: String(raw.description), price: Number(raw.price), category: String(raw.category), imagePath: String(raw.imagePath),
        sizes: JSON.parse(String(raw.sizes)), sizeChart: JSON.parse(String(raw.sizeChart)), tryOn: Boolean(raw.tryOn), slug: String(raw.slug), brand: String(raw.brand), material: String(raw.material),
        fitType: String(raw.fitType), subcategory: String(raw.subcategory), gender: String(raw.gender), collection: String(raw.collection), longDescription: String(raw.longDescription), careInstructions: String(raw.careInstructions),
        published: Boolean(raw.published), featured: Boolean(raw.featured), newArrival: Boolean(raw.newArrival), bestSeller: Boolean(raw.bestSeller), archived: Boolean(raw.archived),
        discountPrice: raw.discountPrice == null ? null : Number(raw.discountPrice),
        variants: connection.prepare("SELECT id,sku,size,color,price,compareAtPrice,onHand,reserved,active FROM StoreVariant WHERE productId=? ORDER BY rowid").all(id) as AdminVariantRecord[],
        gallery: connection.prepare("SELECT id,path,alt,sortOrder,isCover FROM StoreProductImage WHERE productId=? ORDER BY sortOrder,id").all(id) as AdminProductRecord["gallery"] };
    });
}

export function createProduct(input: ProductInput,actorId?:string) {
  const connection = storeDb();
  const id = clean(input.id, 80).toLowerCase(); const name = clean(input.name, 100); const description = clean(input.description, 180);
  const category = clean(input.category, 80); const imagePath = clean(input.imagePath, 240);
  const sizes = [...new Set((input.sizes ?? []).map(size => clean(size, 16)).filter(Boolean))];
  const price = input.variants?.[0]?.price ?? input.price;
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(id) || name.length < 2 || description.length < 2 || !category ||
      !imagePath || !validImage(imagePath) || !sizes.length || !Number.isInteger(price) || price! < 0 || price! > 10000000) {
    throw new InputError("Enter a product name, category, image, price and at least one size.");
  }
  if (connection.prepare("SELECT 1 FROM Product WHERE id=?").get(id)) throw new InputError("A product already uses that product ID.", 409);
  const suppliedVariants = input.variants && input.variants.length ? input.variants : sizes.map(size => ({ sku: `${id}-${size}-${description}`.toUpperCase().replace(/[^A-Z0-9]+/g, "-").slice(0, 80), size, color: description, price: price! }));
  const variants = validateVariants(suppliedVariants);
  const chart = validateChart(input.sizeChart, sizes);
  const brand = clean(input.brand, 80, "FITORA"); const collection = clean(input.collection, 100);
  connection.transaction(() => {
    connection.prepare(`INSERT INTO Product(id,name,description,price,category,imagePath,sizes,sizeChart,tryOn) VALUES (?,?,?,?,?,?,?,?,?)`)
      .run(id, name, description, price, category, imagePath, JSON.stringify(sizes), JSON.stringify(chart), input.tryOn === true ? 1 : 0);
    connection.prepare(`INSERT INTO StoreProductMeta(productId,slug,brand,material,fitType,subcategory,gender,collection,longDescription,careInstructions,published,featured,newArrival,bestSeller,archived,discountPrice)
      VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(id, id, brand, clean(input.material, 100), clean(input.fitType, 80), clean(input.subcategory, 80), clean(input.gender, 30, "Unisex"), collection,
      clean(input.longDescription, 2000), clean(input.careInstructions, 1000), input.published === true ? 1 : 0, input.featured === true ? 1 : 0,
      input.newArrival === true ? 1 : 0, input.bestSeller === true ? 1 : 0, input.archived === true ? 1 : 0, input.discountPrice ?? null);
    ensureTaxonomy(connection, category, brand, collection);
    connection.prepare("INSERT INTO StoreProductImage(id,productId,path,alt,sortOrder,isCover) VALUES (?,?,?,?,0,1)").run(randomUUID(), id, imagePath, name);
    const add = connection.prepare("INSERT INTO StoreVariant(id,productId,sku,size,color,price,compareAtPrice,onHand,reserved,active) VALUES (?,?,?,?,?,?,?,0,0,?)");
    for (const variant of variants) {
      if (connection.prepare("SELECT 1 FROM StoreVariant WHERE sku=?").get(variant.sku)) throw new InputError(`SKU ${variant.sku} is already in use.`, 409);
      add.run(randomUUID(), id, variant.sku, variant.size, variant.color, variant.price, variant.compareAtPrice, variant.active ? 1 : 0);
    }
    if(actorId)writeAudit(actorId,"PRODUCT_CREATED","PRODUCT",id,{category,published:input.published===true,price});
  })();
  return adminProducts().find(item => item.id === id)!;
}

export function updateProduct(id: string, input: ProductUpdateInput,actorId?:string) {
  const connection = storeDb();
  const existing = connection.prepare("SELECT * FROM Product WHERE id=?").get(id) as { id: string } | undefined;
  if (!existing) throw new InputError("Product not found.", 404);
  const current = adminProducts().find(item => item.id === id)!;
  const name = input.name === undefined ? current.name : clean(input.name, 100);
  const description = input.description === undefined ? current.description : clean(input.description, 180);
  const category = input.category === undefined ? current.category : clean(input.category, 80);
  const imagePath = input.imagePath === undefined ? current.imagePath : clean(input.imagePath, 240);
  if (name.length < 2 || description.length < 2 || !category || !validImage(imagePath)) throw new InputError("Enter valid product details.");
  const sizes = input.sizes ? [...new Set(input.sizes.map(size => clean(size, 16)).filter(Boolean))] : current.sizes;
  const chart = validateChart(input.sizeChart, sizes);
  const variants = validateVariants(input.variants);
  connection.transaction(() => {
    connection.prepare("UPDATE Product SET name=?,description=?,price=?,category=?,imagePath=?,sizes=?,sizeChart=?,tryOn=? WHERE id=?")
      .run(name, description, input.variants?.[0]?.price ?? current.price, category, imagePath, JSON.stringify(sizes), JSON.stringify(chart), input.tryOn === undefined ? (current.tryOn ? 1 : 0) : (input.tryOn ? 1 : 0), id);
    connection.prepare(`UPDATE StoreProductMeta SET brand=?,material=?,fitType=?,subcategory=?,gender=?,collection=?,longDescription=?,careInstructions=?,published=?,featured=?,newArrival=?,bestSeller=?,archived=?,discountPrice=?,updatedAt=CURRENT_TIMESTAMP WHERE productId=?`)
      .run(input.brand === undefined ? current.brand : clean(input.brand, 80), input.material === undefined ? current.material : clean(input.material, 100),
        input.fitType === undefined ? current.fitType : clean(input.fitType, 80), input.subcategory === undefined ? current.subcategory : clean(input.subcategory, 80),
        input.gender === undefined ? current.gender : clean(input.gender, 30), input.collection === undefined ? current.collection : clean(input.collection, 100),
        input.longDescription === undefined ? current.longDescription : clean(input.longDescription, 2000), input.careInstructions === undefined ? current.careInstructions : clean(input.careInstructions, 1000),
        input.published === undefined ? (current.published ? 1 : 0) : (input.published ? 1 : 0), input.featured === undefined ? (current.featured ? 1 : 0) : (input.featured ? 1 : 0),
        input.newArrival === undefined ? (current.newArrival ? 1 : 0) : (input.newArrival ? 1 : 0), input.bestSeller === undefined ? (current.bestSeller ? 1 : 0) : (input.bestSeller ? 1 : 0),
        input.archived === undefined ? (current.archived ? 1 : 0) : (input.archived ? 1 : 0), input.discountPrice === undefined ? current.discountPrice : input.discountPrice, id);
    ensureTaxonomy(connection, category, input.brand === undefined ? current.brand : clean(input.brand, 80), input.collection === undefined ? current.collection : clean(input.collection, 100));
    if (input.imagePath && input.imagePath !== current.imagePath) connection.prepare("UPDATE StoreProductImage SET isCover=0 WHERE productId=?").run(id);
    if (input.imagePath && input.imagePath !== current.imagePath) connection.prepare("INSERT INTO StoreProductImage(id,productId,path,alt,sortOrder,isCover) VALUES (?,?,?,?,0,1)").run(randomUUID(), id, imagePath, name);
    if (input.price !== undefined && !input.variants) connection.prepare("UPDATE StoreVariant SET price=? WHERE productId=?").run(input.price, id);
    for (const variant of variants) {
      if (variant.id) {
        const sameSku = connection.prepare("SELECT id FROM StoreVariant WHERE sku=? AND id<>?").get(variant.sku, variant.id);
        if (sameSku) throw new InputError(`SKU ${variant.sku} is already in use.`, 409);
        const stock = connection.prepare("SELECT onHand,reserved FROM StoreVariant WHERE id=? AND productId=?").get(variant.id, id) as { onHand: number; reserved: number } | undefined;
        if (!stock) throw new InputError("Variant not found.", 404);
        connection.prepare("UPDATE StoreVariant SET sku=?,size=?,color=?,price=?,compareAtPrice=?,active=? WHERE id=? AND productId=?")
          .run(variant.sku, variant.size, variant.color, variant.price, variant.compareAtPrice, variant.active ? 1 : 0, variant.id, id);
      } else {
        if (connection.prepare("SELECT 1 FROM StoreVariant WHERE sku=?").get(variant.sku)) throw new InputError(`SKU ${variant.sku} is already in use.`, 409);
        connection.prepare("INSERT INTO StoreVariant(id,productId,sku,size,color,price,compareAtPrice,onHand,reserved,active) VALUES (?,?,?,?,?,?,?,0,0,?)")
          .run(randomUUID(), id, variant.sku, variant.size, variant.color, variant.price, variant.compareAtPrice, variant.active ? 1 : 0);
      }
    }
    if(actorId){const changed=Object.keys(input).filter(key=>key!=="variants"&&key!=="sizeChart"&&key!=="longDescription"&&key!=="careInstructions");
      writeAudit(actorId,"PRODUCT_UPDATED","PRODUCT",id,{changedFields:changed.join(", "),category,published:input.published??current.published,
        archived:input.archived??current.archived,price:input.price??input.variants?.[0]?.price??current.price});}
  })();
  return adminProducts().find(item => item.id === id)!;
}

export function duplicateProduct(id: string,actorId?:string) {
  const source = adminProducts().find(item => item.id === id); if (!source) throw new InputError("Product not found.", 404);
  const base = `${id}-copy`; const connection = storeDb(); let next = base; let index = 2;
  while (connection.prepare("SELECT 1 FROM Product WHERE id=?").get(next)) next = `${base}-${index++}`;
  return createProduct({ id: next, name: `${source.name} copy`, description: source.description, category: source.category, subcategory: source.subcategory,
    gender: source.gender, collection: source.collection, brand: source.brand, material: source.material, fitType: source.fitType, longDescription: source.longDescription,
    careInstructions: source.careInstructions, imagePath: source.imagePath, sizes: source.sizes, sizeChart: source.sizeChart, tryOn: source.tryOn,
    published: false, variants: source.variants.map(variant => ({ sku: `${variant.sku}-COPY`.slice(0, 80), size: variant.size, color: variant.color, price: variant.price, compareAtPrice: variant.compareAtPrice })) },actorId);
}

