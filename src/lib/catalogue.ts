import { recommendedSize } from "./size-algorithm";

export const products = [
  ["graphic-jersey", "Lifting Division Jersey", "White / Black", "Tops", 4850, "60c6c49e-d4aa-4e62-aee4-fa71e0d4aec7"],
  ["training-tank", "Training Tank", "Oxblood", "Tops", 3850, "dc9cac5d-9477-4bed-a4aa-f2745448b5b2"],
  ["oversized-tee", "Oversized Logo Tee", "Optic White", "T-shirts", 4500, "a238989f-dbc7-4519-9b89-449fb15df9d6"],
  ["pique-polo", "Piqué Polo", "Ice Blue", "T-shirts", 5400, "5813b170-f519-497f-b7d3-f28aa8c5debc"],
  ["zip-collar-polo", "Zip Collar Polo", "White / Olive", "T-shirts", 5400, "e8674c1c-f5a4-4746-9e02-b9b53e8f0a65"],
  ["tailored-trouser", "Tailored Trouser", "Slate", "Bottoms", 7200, "62512e3e-528d-4964-9c3a-19494c1a3870"],
  ["stretch-chino", "Stretch Chino", "Mocha", "Bottoms", 6800, "4387be66-d9d8-4ba2-934c-a13faea2b3a4"],
  ["linen-shirt", "Linen Resort Shirt", "Soft White", "Shirts", 6450, "f6797e69-309c-42c9-8b18-1ddc46c131c2"],
  ["short-sleeve-shirt", "Short Sleeve Shirt", "Cobalt", "Shirts", 5900, "f3bb3fbf-21a4-4463-b988-468ae99918e6"],
  ["plaid-shirt", "Plaid Oxford", "Lake Blue", "Shirts", 6450, "7d9fa0c6-df34-4ecb-bfd7-54a7b7872fe6"],
  ["band-collar-shirt", "Band Collar Shirt", "Terracotta", "Shirts", 6400, "9e9e344c-72c9-48b8-b93c-b85fcd2cb1bf"],
  ["cuffed-short", "Cuffed Chino Short", "Sand", "Bottoms", 4600, "6fefc23c-729e-4378-a965-9be22d7b8adb"],
  ["tailored-short", "Tailored Short", "Black", "Bottoms", 4600, "6f34d3ed-bd92-4469-bbd9-856e1e27f2e7"],
] as const;
export type Size = { label: string; chest?: number; waist?: number; chestMin?: number; waistMin?: number;
  shoulder?: number; shoulderMin?: number; hip?: number; hipMin?: number; inseam?: number; inseamMin?: number;
  length?: number; lengthMin?: number; sleeve?: number; sleeveMin?: number };
export type Product = {
  id: string; name: string; description: string; category: string; price: number;
  imagePath: string; sizes: string[]; sizeChart: Size[]; tryOn: boolean;
};
export type ProfileView = {
  heightCm: number | null; chestCm: number | null; waistCm: number | null;
  shoulderCm?: number | null; hipCm?: number | null; inseamCm?: number | null;
  photoVersion: number; maskVersion: number; photoUrl: string | null;
  maskUrl: string | null; draftUrl: string | null; ready: boolean;
  maskNote: string | null;
  maskMode: "face" | "clothing"; draftMode: "face" | "clothing";
};
export function recommend(product: Product, profile: ProfileView | null) {
  if (!product.sizeChart.length) return "A size chart is unavailable.";
  const category = product.category.toLowerCase();
  const needsChest = !/bottom|skirt|short|trouser|pant|jean|legging/.test(category);
  if (!profile?.waistCm || (needsChest && !profile.chestCm)) return "Add your measurements for a size suggestion.";
  const size = recommendedSize(product, profile);
  return size ? `Suggested size: ${size}` : "Your measurements fall outside this size chart.";
}
