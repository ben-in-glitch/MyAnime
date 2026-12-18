/**
 * Title lookup requests for search and import.
 * Fetch Chinese titles from Wikidata, fill gaps via Bangumi, and match titles and air dates to AniList.
 */

async function fetchChineseTitles(entries, source, signal) {
  const params = new URLSearchParams({ source });
  const response = await fetch(`/lookup/anime_chinese_titles?${params}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(entries),
    signal,
  });
  if (!response.ok) throw new Error(`中文片名查詢失敗 (${response.status})`);
  return response.json();
}

export async function* fetchChineseTitleStages(entries, signal) {
  let wikidataTitles = {};
  try {
    wikidataTitles = await fetchChineseTitles(entries, "wikidata", signal);
  } catch {
    if (signal?.aborted) return;
  }
  if (signal?.aborted) return;
  yield wikidataTitles;

  const missing = entries.filter(entry => entry.native && !wikidataTitles[entry.id]);
  if (!signal?.aborted && missing.length) {
    yield await fetchChineseTitles(missing, "bangumi", signal);
  }
}

export async function fetchAniListMatch(title, airDate) {
  const params = new URLSearchParams({ anime: title, year_date: airDate || "" });
  const response = await fetch(`/lookup/anime_external_jp?${params}`);
  const result = await response.json().catch(() => null);
  if (!response.ok || !result) {
    const detail = result?.detail;
    throw new Error(typeof detail === "string" ? detail : `AniList 作品比對失敗 (${response.status})`);
  }
  return result;
}
