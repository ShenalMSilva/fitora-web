import colorNames from "color-name";

const fashionColors: Record<string, string> = {
  burgundy: "#722F37", "burnt orange": "#CC5500", camel: "#C19A6B", charcoal: "#36454F",
  "chocolate brown": "#7B3F00", "citrus yellow": "#D4CC25", cobalt: "#0047AB", "cobalt blue": "#0047AB",
  "cobalt floral": "#2455A4", "deep teal": "#005F61", "dusty mauve": "#A77B82", "dusty pink": "#DCAEAE",
  "emerald green": "#046A38", "forest green": "#228B22", "heather grey": "#9AA0A0", "ice blue": "#D9F0FA",
  "lake blue": "#7195C3", "mid blue denim": "#5B7FA3", mocha: "#967969", "multicolour floral": "linear-gradient(135deg,#d77b91,#397e89,#d9bd52)",
  mustard: "#D4A017", "navy floral": "#243B68", "optic white": "#FFFFFF", oxblood: "#4A001F",
  "rose pink": "#F080A5", rust: "#B7410E", "sage green": "#9CAF88", sand: "#C2B280",
  slate: "#708090", "soft white": "#F5F5F0", "stone beige": "#D8CAB8", "teal floral": "#2E7D7A",
  terracotta: "#E2725B", "white / black": "linear-gradient(135deg,#fff 0 48%,#252525 52% 100%)",
  "white / olive": "linear-gradient(135deg,#fff 0 48%,#66724c 52% 100%)",
};

function hexFromRgb(rgb: [number, number, number]) {
  return `#${rgb.map(value => Math.max(0, Math.min(255, value)).toString(16).padStart(2, "0")).join("")}`.toUpperCase();
}

function blend(rgb: [number, number, number], target: number, amount: number): [number, number, number] {
  return rgb.map(value => Math.round(value + (target - value) * amount)) as [number, number, number];
}

export function colourSwatch(value: string) {
  const normalized = value.trim().toLowerCase().replace(/\s+/g, " ");
  const exact = fashionColors[normalized];
  if (exact) return exact;
  if (/^#(?:[\da-f]{3}|[\da-f]{6})$/i.test(normalized)) return normalized.length === 4
    ? `#${normalized[1]}${normalized[1]}${normalized[2]}${normalized[2]}${normalized[3]}${normalized[3]}`.toUpperCase()
    : normalized.toUpperCase();

  const keyword = normalized.replace(/[^a-z]/g, "");
  const rgb = colorNames[keyword] ?? normalized.split(/[\s/-]+/).reverse()
    .map(token => colorNames[token] ?? (fashionColors[token] && /^#[\da-f]{6}$/i.test(fashionColors[token])
      ? [1, 3, 5].map(index => parseInt(fashionColors[token].slice(index, index + 2), 16)) as [number, number, number]
      : undefined))
    .find((candidate): candidate is [number, number, number] => Boolean(candidate));
  if (!rgb) return "#AEB2AD";

  let adjusted = rgb;
  if (/\b(light|pale|soft|ice)\b/.test(normalized)) adjusted = blend(adjusted, 255, 0.28);
  else if (/\b(dark|deep)\b/.test(normalized)) adjusted = blend(adjusted, 0, 0.22);
  else if (/\b(dusty|muted|heather)\b/.test(normalized)) adjusted = blend(adjusted, 128, 0.22);
  return hexFromRgb(adjusted);
}

export function colourHex(value: string) {
  const swatch = colourSwatch(value);
  return swatch.startsWith("#") ? swatch : null;
}
