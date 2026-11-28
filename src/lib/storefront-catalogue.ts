import { cache } from "react";
import { productsForShop } from "./store";

export const storefrontCatalogue = cache(productsForShop);
