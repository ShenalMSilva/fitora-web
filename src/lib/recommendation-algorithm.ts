import type { Product } from "./catalogue";
import { recommendedSize, type Measurements } from "./size-algorithm";

export type ShoppingPreferences = Measurements & {
  gender: string; style: string; favoriteColors?: string[]; hobbies?: string[];
  tshirtFit?: string; trouserFit?: string; purchases?: { category: string; color: string; count: number }[];
};

export function recommendedProducts<T extends Product & { gender: string; featured: boolean; fitType: string; subcategory: string; variants: { size: string; color: string; available: number }[] }>(
  products: T[], preferences: ShoppingPreferences,
) {
  return products.flatMap(product => {
    if (![preferences.gender.toLowerCase(), "unisex", ""].includes(product.gender.toLowerCase())) return [];
    const size = recommendedSize(product, preferences);
    const availableVariants = product.variants.filter(variant => variant.available > 0);
    if (!availableVariants.length) return [];
    const sizeAvailable = Boolean(size && availableVariants.some(variant => variant.size === size));
    const preferred = preferences.style && product.category === preferences.style;
    const preferredColor = (preferences.favoriteColors ?? []).some(color => availableVariants.some(variant => variant.color.toLowerCase().includes(color.toLowerCase())));
    const purchased = (preferences.purchases ?? []).reduce((score, signal) => score +
      (signal.category === product.category ? Math.min(signal.count, 6) * 2 : 0) +
      (availableVariants.some(variant => variant.color.toLowerCase() === signal.color.toLowerCase()) ? Math.min(signal.count, 4) : 0), 0);
    const isBottom = /bottom|skirt|short|trouser|pant|jean|legging/.test(product.category.toLowerCase());
    const fit = isBottom ? preferences.trouserFit : preferences.tshirtFit;
    const fitType = product.fitType.toLowerCase();
    const fitMatch = Boolean(fit && (fitType.includes(fit.toLowerCase()) ||
      (isBottom && /wide leg|a-line|wrap/.test(fitType) && ["Relaxed", "Straight"].includes(fit))));
    const itemText = `${product.name} ${product.category} ${product.subcategory} ${product.fitType} ${product.description}`.toLowerCase();
    const hobbyRules: Record<string, RegExp> = {
      "casual wear": /t-shirt|tee|top|shirt|jean|denim|short|dress|casual|everyday/,
      workwear: /blazer|shirt|trouser|bottom|skirt|tailored|formal|office/,
      travel: /dress|shirt|trouser|bottom|skirt|linen|wide leg|denim|layer/,
      fitness: /t-shirt|tee|top|short|training|active|sport|stretch/,
      outdoor: /outerwear|jacket|denim|jean|short|shirt|utility|layer/,
      "minimal style": /plain|solid|classic|tailored|clean|regular|black|white|beige|grey|navy/,
      streetwear: /t-shirt|tee|oversized|graphic|denim|jean|hoodie|jogger/,
    };
    const hobbyScore = (preferences.hobbies ?? []).reduce((score, hobby) => score + Number(hobbyRules[hobby.toLowerCase()]?.test(itemText) ?? false), 0);
    return [{ product, score: Number(sizeAvailable) * 8 + Number(!!preferred) * 4 + Number(preferredColor) * 3 + purchased + Number(fitMatch) * 2 + hobbyScore * 2 + Number(product.featured) }];
  }).sort((a, b) => b.score - a.score).slice(0, 6).map(row => row.product);
}
