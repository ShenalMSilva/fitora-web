export function searchTokens(value: string) {
  return value.normalize("NFKD").toLowerCase().replace(/\p{Diacritic}/gu, "")
    .split(/[^\p{L}\p{N}]+/u).filter(Boolean);
}

export function searchScore(query: string, primary: string, details = "") {
  const terms = searchTokens(query);
  const names = searchTokens(primary);
  const extra = searchTokens(details);
  let score = 0;
  for (const term of terms) {
    if (term.length === 1) {
      if (names.some(word => word.startsWith(term)) || extra.some(word => word.startsWith(term))) score += 4;
      else return -1;
      continue;
    }
    const startsWith = (word: string) => word === term || word.startsWith(term);
    const contains = (word: string) => term.length >= 2 && word.includes(term);
    if (names.includes(term)) score += 10;
    else if (names.some(startsWith)) score += 7;
    else if (names.some(contains)) score += 4;
    else if (extra.some(startsWith)) score += 3;
    else if (extra.some(contains)) score += 1;
    else return -1;
  }
  return score;
}
