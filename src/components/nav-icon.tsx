import { Bell, Heart, LogOut, Search, ShoppingBag, UserRound } from "lucide-react";
import { AppIcon } from "./app-icon";

const icons = { bag: ShoppingBag, account: UserRound, logout: LogOut, heart: Heart, search: Search, notifications: Bell };

export function NavIcon({ name, filled = false }: { name: keyof typeof icons; filled?: boolean }) {
  const Icon = icons[name];
  return <AppIcon icon={Icon} fill={name === "heart" && filled ? "currentColor" : "none"} />;
}
