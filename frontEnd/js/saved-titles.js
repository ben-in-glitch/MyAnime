/**
 * Match search results to saved series.
 * Find possible import destinations and identify unambiguous matches for the saved badge.
 */

// Resolve the whole series, including disabled (already collected) seasons.
export function importTargetIds(originAnimeId, seasons, ownerOf) {
  if (originAnimeId) return [Number(originAnimeId)];
  const ids = new Set();
  for (const season of seasons) {
    const owner = ownerOf(season.id);
    if (owner != null) ids.add(owner);
  }
  return [...ids];
}

// This key is only for the search badge. It must never stand in for an AniList ID.
export function releaseKey(title, year, season) {
  const name = typeof title === "string" && title.normalize("NFC").trim();
  if (!name || !/^[1-9]\d{3}$/.test(year) || !season) return "";
  return `${year}:${season}:${name}`;
}

export function uniqueSavedReleases(savedKeys, resultKeys) {
  const counts = new Map();
  for (const key of resultKeys) {
    if (key) counts.set(key, counts.has(key) ? null : 0);
  }
  for (const key of savedKeys) {
    const count = counts.get(key);
    if (count != null) counts.set(key, count + 1);
  }
  return new Set(resultKeys.filter(key => counts.get(key) === 1));
}
