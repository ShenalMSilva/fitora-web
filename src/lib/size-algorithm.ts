import type { Product, Size } from "./catalogue";

export type Measurements = { heightCm: number | null; chestCm: number | null; waistCm: number | null;
  shoulderCm?: number | null; hipCm?: number | null; inseamCm?: number | null };

export function fitAreas(product: Product) {
  const category = product.category.toLowerCase();
  if (/skirt/.test(category)) return ["waist", "hip"] as const;
  if (/dress|jumpsuit|romper/.test(category)) return ["chest", "waist", "hip"] as const;
  if (/bottom|short|trouser|pant|jean|legging/.test(category)) return ["waist", "hip", "inseam"] as const;
  return ["chest", "waist", "shoulder", "hip"] as const;
}

export function sizeRange(product: Product, row: Size, area: ReturnType<typeof fitAreas>[number]) {
  const max = row[area];
  if (!max) return null;
  const min = row[`${area}Min`];
  const prior = product.sizeChart.map(size => size[area] ?? 0).filter(value => value > 0 && value < max);
  return { max, min: min ?? (prior.length ? Math.max(...prior) : null), explicit: min !== undefined };
}

export function assessSize(product: Product, fit: Measurements, label: string) {
  const row = product.sizeChart.find(size => size.label === label);
  if (!row) return [];
  return fitAreas(product).flatMap(area => {
    const range = sizeRange(product, row, area);
    const value = fit[`${area}Cm`];
    if (!range || !value) return [];
    const status = value > range.max ? "above" : range.min !== null && (range.explicit ? value < range.min : value <= range.min) ? "below" : "within";
    return [{ area, value, ...range, status }];
  });
}

export function recommendedSize(product: Product, fit: Measurements | null) {
  const category = product.category.toLowerCase();
  const needsChest = !/bottom|skirt|short|trouser|pant|jean|legging/.test(category);
  if (!fit?.waistCm || (needsChest && !fit.chestCm)) return null;
  const candidates = product.sizeChart.map(row => ({ row, checks: assessSize(product, fit, row.label) }))
    .filter(({ checks }) => checks.every(check => check.status !== "above"));
  return (candidates.find(({ checks }) => checks.every(check => check.status === "within")) ??
    candidates.find(({ checks }) => checks.every(check => check.status !== "below" || !check.explicit)))?.row.label ?? null;
}
