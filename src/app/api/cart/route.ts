import { cookies } from "next/headers";
import { endpoint, InputError, json } from "@/lib/http";
import {
  addCartItem, addGuestCartItem, changeCartVariant, changeGuestCartVariant, createGuestCart,
  getCart, getGuestCart, guestCartCookie, guestCartCookieName, hasGuestCart, currentUser,
  setCartQuantity, setGuestCartQuantity,
} from "@/lib/store";

export const runtime = "nodejs";

async function cartContext() {
  const user = await currentUser();
  if (user) return { kind: "user" as const, user };
  const jar = await cookies();
  let token = jar.get(guestCartCookieName)?.value;
  if (!token || !hasGuestCart(token)) {
    token = createGuestCart();
    jar.set(guestCartCookie(token));
  }
  return { kind: "guest" as const, token };
}

export const GET = endpoint(async () => {
  const context = await cartContext();
  const cart = context.kind === "user" ? getCart(context.user.id) : getGuestCart(context.token);
  if (!cart) throw new InputError("Your guest cart expired. Refresh and try again.", 401);
  return Response.json(cart, { headers: { "Cache-Control": "no-store" } });
});

export const POST = endpoint(async request => {
  const context = await cartContext();
  const body = await json(request);
  if (typeof body.variantId !== "string" || typeof body.quantity !== "number") throw new InputError("Choose a product option and quantity.");
  const cart = context.kind === "user"
    ? addCartItem(context.user.id, body.variantId, body.quantity)
    : addGuestCartItem(context.token, body.variantId, body.quantity);
  if (!cart) throw new InputError("Your guest cart expired. Refresh and try again.", 401);
  return Response.json(cart, { status: 201, headers: { "Cache-Control": "no-store" } });
});

export const PATCH = endpoint(async request => {
  const context = await cartContext();
  const body = await json(request);
  if (typeof body.itemId !== "string") throw new InputError("Choose a cart item.");
  let cart;
  if (typeof body.variantId === "string") {
    cart = context.kind === "user"
      ? changeCartVariant(context.user.id, body.itemId, body.variantId)
      : changeGuestCartVariant(context.token, body.itemId, body.variantId);
  } else {
    if (typeof body.quantity !== "number") throw new InputError("Choose a valid quantity.");
    cart = context.kind === "user"
      ? setCartQuantity(context.user.id, body.itemId, body.quantity)
      : setGuestCartQuantity(context.token, body.itemId, body.quantity);
  }
  if (!cart) throw new InputError("Your guest cart expired. Refresh and try again.", 401);
  return Response.json(cart, { headers: { "Cache-Control": "no-store" } });
});

export const DELETE = endpoint(async request => {
  const context = await cartContext();
  const itemId = new URL(request.url).searchParams.get("item");
  if (!itemId) throw new InputError("Choose a cart item.");
  const cart = context.kind === "user"
    ? setCartQuantity(context.user.id, itemId, 0)
    : setGuestCartQuantity(context.token, itemId, 0);
  if (!cart) throw new InputError("Your guest cart expired. Refresh and try again.", 401);
  return Response.json(cart, { headers: { "Cache-Control": "no-store" } });
});
