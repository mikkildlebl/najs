/** Lowercase, drop accents/punctuation and collapse whitespace. */
export function normalize(s: string): string {
  return s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function levenshtein(a: string, b: string): number {
  if (a === b) return 0;
  if (!a.length) return b.length;
  if (!b.length) return a.length;
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + cost);
    }
    prev = cur;
  }
  return prev[b.length];
}

/**
 * Lenient check for typed answers: small typos are forgiven, and a longer
 * answer that contains the accepted answer as whole words also counts.
 */
export function isShortAnswerCorrect(given: string, accepted: string[]): boolean {
  const g = normalize(given);
  if (!g) return false;
  return accepted.some((acc) => {
    const a = normalize(acc);
    if (!a) return false;
    if (g === a) return true;
    const allowed = a.length <= 3 ? 0 : a.length <= 6 ? 1 : Math.floor(a.length * 0.2);
    if (levenshtein(g, a) <= allowed) return true;
    // "det var 1914" should match "1914"
    return a.length >= 3 && ` ${g} `.includes(` ${a} `);
  });
}
