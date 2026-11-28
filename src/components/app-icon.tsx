import type { LucideIcon } from "lucide-react";

export function AppIcon({ icon: Icon, size = 18, fill = "none" }: {
  icon: LucideIcon;
  size?: number;
  fill?: string;
}) {
  return <Icon aria-hidden="true" size={size} strokeWidth={1.7} fill={fill} />;
}
