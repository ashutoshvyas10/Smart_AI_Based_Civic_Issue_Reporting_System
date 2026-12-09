const STOP_WORDS = new Set([
  "the", "is", "at", "which", "on", "a", "an", "and", "or", "in", "to", "for",
  "of", "with", "near", "since", "from", "by", "this", "that", "there", "are",
  "please", "sir", "madam", "kindly", "hai", "hain", "ki", "ke", "ka", "me", "se", "pe",
]);

export function normalizeTextTokens(text: string): string[] {
  const cleaned = text
    .normalize("NFC")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .trim();
  if (!cleaned) return [];
  return cleaned
    .split(/\s+/)
    .filter((t) => t.length > 1 && !STOP_WORDS.has(t));
}

export function computeTextSimilarity(textA: string, textB: string): number {
  const tokensA = new Set(normalizeTextTokens(textA));
  const tokensB = new Set(normalizeTextTokens(textB));
  if (tokensA.size === 0 || tokensB.size === 0) return 0;

  let intersection = 0;
  for (const t of tokensA) {
    if (tokensB.has(t)) intersection++;
  }
  const union = tokensA.size + tokensB.size - intersection;
  return union === 0 ? 0 : Number((intersection / union).toFixed(4));
}

export function haversineMeters(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number
): number {
  const R = 6371000;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}
