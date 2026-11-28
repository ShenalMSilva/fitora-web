import { Star } from "lucide-react";
import { AppIcon } from "./app-icon";

export function RatingStars({ rating, size = 14 }: { rating: number; size?: number }) {
  const safeRating = Math.max(0, Math.min(5, Math.round(rating)));
  return <span className="rating-stars" role="img" aria-label={`${safeRating} out of 5 stars`}>
    {Array.from({ length: 5 }, (_, index) => <AppIcon key={index} icon={Star} size={size} fill={index < safeRating ? "currentColor" : "none"} />)}
  </span>;
}
