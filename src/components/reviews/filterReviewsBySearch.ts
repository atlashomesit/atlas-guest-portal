/** MKT-117: keyword and topic narrowing over the already-public (4 star and up) review list. */
export function filterReviewsBySearch<T extends { title?: string | null; body?: string | null }>(
  reviews: T[],
  keyword: string,
  topic: string | null,
): T[] {
  const needles = [keyword, topic ?? ""]
    .map((n) => normalise(n))
    .filter(Boolean);
  if (needles.length === 0) return reviews;
  return reviews.filter((r) => {
    const hay = normalise(`${r.title ?? ""} ${r.body ?? ""}`);
    return needles.every((n) => hay.includes(n));
  });
}

// "Wi-Fi" and "wifi" are the same word to a guest.
function normalise(value: string): string {
  return value.toLowerCase().replace(/wi[- ]fi/g, "wifi").trim();
}
