const STOP_WORDS = new Set([
  'the', 'and', 'for', 'with', 'that', 'this', 'from', 'near', 'lost', 'found',
  'item', 'campus', 'have', 'been', 'please', 'contact', 'color', 'inside', 'around',
]);

export function extractKeywords(...parts) {
  const tokens = parts
    .filter((p) => typeof p === 'string')
    .join(' ')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((word) => word.length >= 3 && !STOP_WORDS.has(word));

  return Array.from(new Set(tokens)).slice(0, 20);
}

export function findKeywordMatches(sourceKeywords = [], candidates = []) {
  if (!sourceKeywords.length || !candidates.length) return [];

  const sourceSet = new Set(sourceKeywords);
  const scored = [];

  for (const candidate of candidates) {
    const candidateKeywords = candidate.keywords?.length
      ? candidate.keywords
      : extractKeywords(candidate.title, candidate.description, candidate.category, candidate.location);

    const overlap = candidateKeywords.filter((k) => sourceSet.has(k));
    if (overlap.length > 0) {
      scored.push({
        candidate,
        overlapCount: overlap.length,
        matchedKeywords: overlap,
      });
    }
  }

  return scored.sort((a, b) => b.overlapCount - a.overlapCount).slice(0, 5);
}
