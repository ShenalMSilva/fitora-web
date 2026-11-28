export type ShippingMethod = "STANDARD" | "EXPRESS";
export type ShippingRate = {
  zone: string; method: ShippingMethod; fee: number; freeFrom: number | null; active: number;
};

export function checkoutShipping(subtotal: number, method: ShippingMethod): number;
export function checkoutShipping(subtotal: number, method: ShippingMethod, rates: ShippingRate[], district: string): number | null;
export function checkoutShipping(subtotal: number, method: ShippingMethod, rates: ShippingRate[] = [], district = "") {
  const rate = rates.find(row => row.method === method && row.zone.toLowerCase() === district.trim().toLowerCase())
    ?? rates.find(row => row.method === method && row.zone === "*");
  if (!rate) return method === "EXPRESS" ? 1000 : subtotal >= 10000 ? 0 : 500;
  if (!rate.active) return null;
  return rate.freeFrom !== null && subtotal >= rate.freeFrom ? 0 : rate.fee;
}
