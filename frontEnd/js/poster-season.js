/**
 * Season selection for library posters.
 * Check completion, choose a representative season, and determine the next episode.
 */

export function isComplete(season) {
  if (season.status === "已看完") return true;
  if (!(season.total > 0)) return false;
  const watched = season.logs
    ? season.logs.filter(log => log.number >= 1 && log.number <= season.total).length
    : season.watchedInRange;
  return watched >= season.total;
}

// Seasons are in release order. Keep the series sort key independent of the +1 target.
export function representativeSeason(matches, seasons, initial) {
  const candidates = seasons.filter(season =>
    matches.includes(season) || initial?.statuses.has(season.id));
  const unfinished = candidates.filter(season => !isComplete(season));
  for (const status of ["觀看中", "馬上看", "待看"]) {
    const target = unfinished.find(season => season.status === status);
    if (target) return target;
  }
  return candidates.find(season => season.id === initial?.sortKey.id) ?? matches[0] ?? candidates.at(-1);
}

export function nextEpisode(season) {
  if (!season.logs) {
    // A count alone cannot locate a missing episode in a non-contiguous history.
    return season.highestEpisode === season.watchedCount ? season.watchedCount + 1 : null;
  }
  const watched = new Set(season.logs.map(log => log.number));
  let number = 1;
  while (watched.has(number)) number += 1;
  return number;
}
