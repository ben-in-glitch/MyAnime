/**
 * Series preview and season import.
 * Match Bangumi titles to AniList, load related seasons, and add selected entries to the library.
 */

import {
  applyLibraryFilter,
  catalog,
  inLibrary,
  library,
  loadSavedAniListIds,
  savedAnimeId,
  tracked,
} from "./library.js";
import { fetchAniListMatch, fetchChineseTitleStages } from "./title-api.js";
import { anilistQuarters, byId, cloneTemplate, notify, setCover } from "./ui.js";
import { centerTimeline, inPosterGrid, updateSeriesHeading } from "./search-grid.js";
import { importTargetIds, releaseKey, uniqueSavedReleases } from "./saved-titles.js";

export const seriesPreviews = new WeakMap();
const matchedAniListIds = new Map();
const aniListMatches = new Map();
const importAnime = new WeakMap();
const pendingSeasonIds = new Set();
let pendingImportOrder = 0;
let seriesPreviewQueue = Promise.resolve();

export function matchBangumiAnime(anime) {
  const id = String(anime.id);
  if (!aniListMatches.has(id)) {
    const request = anime.title.native ? fetchAniListMatch(anime.title.native, anime.date) : Promise.resolve([null, []]);
    aniListMatches.set(id, request.then(result => {
      const [match] = result;
      matchedAniListIds.set(id, match ? String(match.id) : null);
      return result;
    }).catch(error => {
      aniListMatches.delete(id);
      throw error;
    }));
  }
  return aniListMatches.get(id);
}

export function setSearchArtwork(card) {
  const form = card.querySelector("[data-import-form]");
  const show = catalog.find(entry => entry.id === form.dataset.showId);
  const season = show.seasons.find(entry => entry.id === card.dataset.resultId);
  setSearchCover(card.querySelector("summary"), season, show.title);
  if (!card.open) return;
  form.querySelectorAll('input[name="season"]').forEach(checkbox => {
    const entry = show.seasons.find(item => item.id === checkbox.value);
    setSearchCover(checkbox.closest("label"), entry, `${show.title} ${entry.title}`);
  });
  card.dataset.previewArtworkLoaded = "true";
}

export function setSearchCover(container, season, title) {
  const image = season.coverImage;
  const artwork = container.querySelector("[data-cover]");
  setCover(artwork, {
    cover: image?.large ?? image?.extraLarge ?? image?.medium ?? season.cover,
    previewCover: image?.extraLarge || image?.large || season.previewCover,
  }, title, season);
}

export function setSearchTitles(card, { chinese, native, english }) {
  const primary = chinese || native || english || "未命名";
  const seen = new Set();
  for (const [language, title] of [["zh", primary], ["ja", native], ["en", english]]) {
    const label = card.querySelector(`[data-title-${language}]`);
    label.textContent = title || "";
    label.hidden = !title || seen.has(title);
    seen.add(title);
  }
  if (card.open) updateSeriesHeading(card);
  return primary;
}

function setImportTitles(row, season) {
  const title = season.title || season.japanese || season.english || "未命名";
  const label = row.querySelector("strong");
  label.textContent = title;
  row.querySelector("input").setAttribute("aria-label", title);
}

export function populateImport(card, show) {
  const form = card.querySelector("[data-import-form]");
  form.dataset.showId = show.id;
  form.querySelector("[data-import-seasons]").removeAttribute("role");
  const rows = show.seasons.map(season => {
    const row = cloneTemplate("import-row");
    const checkbox = row.querySelector("input");
    checkbox.value = season.id;
    checkbox.checked = !inLibrary(season.id);
    const date = [season.year, season.quarter && `${season.quarter}季`].filter(Boolean).join(" ");
    row.querySelector(".timeline-date").textContent = date || "播出未定";
    row.querySelector(".timeline-meta").textContent =
      [season.type, season.total ? `${season.total} 集` : "集數未定"].filter(Boolean).join(" · ");
    setCover(row.querySelector("[data-cover]"), null, `${show.title} ${season.title}`);
    setImportTitles(row, season);
    return row;
  });
  form.querySelector("[data-import-seasons]").replaceChildren(...rows);
}

function refreshImportTarget(form, source) {
  const label = form.querySelector("[data-import-target]");
  const select = label.querySelector("select");
  const ids = importTargetIds(form.dataset.originAnimeId, source.seasons, savedAnimeId);
  const available = source.seasons.some(season => !inLibrary(season.id));
  const destination = form.querySelector("[data-import-destination]");
  const single = ids.length === 1 && library.find(item => item.animeId === ids[0]);
  destination.hidden = !single || !available;
  destination.textContent = single ? `將加入《${single.title}》` : "";
  label.hidden = select.disabled = ids.length < 2 || !available;
  if (ids.length < 2) return ids[0];

  const previous = select.value;
  select.replaceChildren(new Option("請選擇系列", ""), ...ids.map(id => {
    const show = library.find(item => item.animeId === id);
    return new Option(show?.title ?? `系列 #${id}`, String(id));
  }));
  if (ids.includes(Number(previous))) select.value = previous;
  return select.value ? Number(select.value) : null;
}

export function updateImportButton(form) {
  const count = new FormData(form).getAll("season").length;
  const button = form.querySelector("[data-import-button]");
  form.querySelector("[data-selected-count]").textContent = `已選取 ${count} 部`;
  const importing = form.dataset.importing === "true";
  const loadingTitles = form.dataset.loadingTitles === "true";
  if (importing) button.textContent = "加入中…";
  else if (loadingTitles) button.textContent = "正在查詢中文片名…";
  else button.textContent = count ? `加入 ${count} 個項目` : "加入清單";
  const target = form.elements.animeId;
  button.disabled = importing || loadingTitles || count === 0 || (!target.disabled && !target.value);
}

export function refreshSearchImports() {
  const cards = [...byId("search-results").querySelectorAll(".search-card")];
  const keys = cards.map(card => card.dataset.releaseKey).filter(Boolean);
  const local = keys.length ? uniqueSavedReleases(
    library.flatMap(show => show.seasons.map(season =>
      releaseKey(season.japanese, season.year, anilistQuarters[season.quarter]))),
    keys,
  ) : new Set();
  for (const card of cards) {
    card.toggleAttribute("data-local-match", local.has(card.dataset.releaseKey));
    refreshImport(card);
  }
}

export function refreshImport(card) {
  const bangumiId = card.dataset.bangumiId;
  const verified = matchedAniListIds.has(bangumiId);
  if (verified) card.dataset.resultId = matchedAniListIds.get(bangumiId) ?? "";
  const resultId = card.dataset.resultId;
  const savedLocally = !verified && card.hasAttribute("data-local-match");
  card.querySelector("[data-saved-badge]").hidden = !savedLocally && (!resultId || !inLibrary(resultId));
  const form = card.querySelector("[data-import-form]");
  const inputs = form.querySelectorAll('input[name="season"]');
  let savedCount = 0;
  inputs.forEach(checkbox => {
    const saved = inLibrary(checkbox.value);
    checkbox.disabled = saved;
    if (saved) {
      checkbox.checked = false;
      savedCount++;
    }
    const row = checkbox.closest("label");
    row.setAttribute("aria-current", String(checkbox.value === resultId));
    const badge = row.querySelector(".chip");
    badge.textContent = saved ? "✓ 已收藏" : "瀏覽中";
    badge.hidden = !saved && checkbox.value !== resultId;
  });
  form.querySelector("[data-import-count]").textContent = `共 ${inputs.length} 部作品 · 已收藏 ${savedCount} 部`;
  const source = seriesPreviews.get(form) ?? catalog.find(item => item.id === form.dataset.showId);
  if (source) refreshImportTarget(form, source);
  updateImportButton(form);
}

async function loadSeriesPreview(card, seasonalResults, matchedChineseTitle) {
  const params = new URLSearchParams({ anilist_id: card.dataset.anilistId });
  const response = await fetch(`/lookup/pick_anime?${params}`);

  if (!response.ok) {
    throw new Error(`系列查詢失敗 (${response.status})`);
  }

  const entries = await response.json();
  if (!entries.length) throw new Error("找不到系列資訊");
  if (!card.isConnected || !card.open) return false;

  const knownTitles = new Map(seasonalResults.map(anime => [anime.id, anime.title.chinese]));
  if (matchedChineseTitle) knownTitles.set(Number(card.dataset.anilistId), matchedChineseTitle);
  const show = {
    id: card.dataset.anilistId,
    title: card.querySelector("[data-title-zh]").textContent,
    seasons: entries.map(entry => ({
      id: String(entry.id),
      title: entry.title || knownTitles.get(entry.id) || entry.title_jp || entry.title_en || "未命名",
      japanese: entry.title_jp,
      english: entry.title_en,
      type: entry.format,
      year: entry.seasonYear,
      quarter: Object.keys(anilistQuarters).find(quarter => anilistQuarters[quarter] === entry.season),
      total: entry.episodes,
      coverImage: entry.coverImage,
    })),
  };

  const form = card.querySelector("[data-import-form]");
  const missing = entries
    .filter(entry => !entry.title && !knownTitles.get(entry.id))
    .map(entry => ({ id: entry.id, native: entry.title_jp }));
  if (missing.length) form.dataset.loadingTitles = "true";
  seriesPreviews.set(form, show);
  populateImport(card, show);
  refreshImport(card);
  centerTimeline(card);

  const seasonsById = new Map(show.seasons.map(season => [season.id, season]));
  const inputs = [...card.querySelectorAll('[data-import-seasons] input[name="season"]')];
  inputs.forEach(input => {
    const season = seasonsById.get(input.value);
    setSearchCover(input.closest("label"), season, season.title);
  });
  if (missing.length) {
    const requests = [];
    for (let start = 0; start < missing.length; start += 50) {
      requests.push(loadSeriesChineseTitles(card, inputs, seasonsById, missing.slice(start, start + 50)));
    }
    Promise.allSettled(requests).then(() => {
      delete form.dataset.loadingTitles;
      updateImportButton(form);
    });
  }
  return true;
}

async function loadSeriesChineseTitles(card, inputs, seasonsById, entries) {
  try {
    for await (const titles of fetchChineseTitleStages(entries)) {
      if (!card.isConnected) return;

      for (const input of inputs) {
        const title = titles[input.value];
        if (!title) continue;
        const season = seasonsById.get(input.value);
        season.title = title;
        setImportTitles(input.closest("label"), season);
      }
    }
  } catch {
    // Keep the preview usable if the title lookup fails.
  }
}

function showAniListMatch(card, match, alternatives) {
  const describe = anime => {
    const { chinese, native, english } = anime.title;
    const names = [...new Set([chinese, native, english].filter(Boolean))];
    return [names.join(" / ") || "未命名", anime.seasonYear].filter(Boolean).join(" · ");
  };

  const result = card.querySelector("[data-anilist-match]");
  result.querySelector("[data-anilist-selected]").textContent = match ? describe(match) : "沒有";
  const otherResults = result.querySelector("[data-anilist-alternatives]");
  otherResults.textContent = "沒有";
  if (alternatives.length) {
    const list = document.createElement("ul");
    for (const anime of alternatives) {
      const item = document.createElement("li");
      item.textContent = describe(anime);
      list.append(item);
    }
    otherResults.replaceChildren(list);
  }
  result.hidden = false;
  card.querySelector("[data-import-hint]").hidden = !match;
}

async function openSeriesPreview(card, rows, bangumiResults, seasonalResults, seasonRequests) {
  try {
    if (!card.isConnected || !card.open) return;
    if (seasonRequests) {
      rows.textContent = "等待分頁查詢與緩衝，稍後自動載入系列…";
      if (!await seasonRequests.waitForSeries(() => card.isConnected && card.open)) return;
    }

    const anime = card.dataset.bangumiId && bangumiResults?.find(item => String(item.id) === card.dataset.bangumiId);
    if (card.dataset.bangumiId && !card.dataset.anilistId) {
      if (!anime) return;
      rows.textContent = "正在比對 AniList 作品…";
      const [match, alternatives] = await matchBangumiAnime(anime);
      refreshImport(card);
      if (match?.title.english) {
        anime.title.english = match.title.english;
        setSearchTitles(card, anime.title);
      }
      if (!card.isConnected || !card.open) return;

      showAniListMatch(card, match, alternatives);
      if (!match) {
        rows.textContent = "找不到相符的 AniList 作品，請查看比對結果。";
        card.dataset.seriesState = "loaded";
        return;
      }
      card.dataset.anilistId = String(match.id);
    }

    rows.textContent = "正在載入系列資訊…";
    if (await loadSeriesPreview(card, seasonalResults, anime?.title.chinese)) card.dataset.seriesState = "loaded";
  } catch (error) {
    rows.textContent = error instanceof Error ? error.message : "載入失敗，請收合後重新展開。";
  } finally {
    if (card.dataset.seriesState === "loading") delete card.dataset.seriesState;
  }
}

export function handleSeriesToggle(event, bangumiResults, seasonalResults, seasonRequests) {
  const card = event.target;
  if (!card.matches(".search-card") || !card.open) return;
  updateSeriesHeading(card);
  const grid = inPosterGrid(card);
  if (grid) {
    const form = card.querySelector("[data-import-form]");
    if (form.dataset.showId && form.dataset.importing !== "true") {
      form.querySelectorAll('input[name="season"]:enabled').forEach(input => {
        input.checked = true;
      });
      updateImportButton(form);
    }
    card.querySelector(".preview-body").scrollTop = 0;
  }
  centerTimeline(card);

  if (card.matches("[data-anilist-id], [data-bangumi-id]")) {
    if (card.dataset.seriesState) return;

    card.dataset.seriesState = "loading";
    const rows = card.querySelector("[data-import-seasons]");
    rows.setAttribute("role", "status");
    rows.textContent = "等待查詢…";
    const preview = () => openSeriesPreview(card, rows, bangumiResults, seasonalResults, seasonRequests);
    // Each result owns its own form. A slow lookup must not block a newly opened drawer.
    if (grid) preview();
    else seriesPreviewQueue = seriesPreviewQueue.then(preview);

    return;
  }
  if (card.matches("[data-result-id]") && !card.dataset.previewArtworkLoaded) {
    setSearchArtwork(card);
  }
}

async function postImport(path, body) {
  const response = await fetch(path, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const result = await response.json().catch(() => null);
  if (!response.ok || !result) {
    const detail = result?.detail;
    throw new Error(typeof detail === "string" ? detail : `儲存失敗 (${response.status})`);
  }
  return result;
}

export async function importSelectedSeasons(form, data) {
  if (form.dataset.importing === "true" || form.dataset.loadingTitles === "true") return;
  const source = seriesPreviews.get(form) ?? catalog.find(item => item.id === form.dataset.showId);
  if (!source) return;
  const chosen = new Set(data.getAll("season"));
  if (!chosen.size) return;
  if ([...chosen].some(id => pendingSeasonIds.has(id))) {
    notify("所選作品正在加入清單，請稍候。");
    return;
  }
  chosen.forEach(id => pendingSeasonIds.add(id));

  form.dataset.importing = "true";
  updateImportButton(form);

  let added = 0;
  const failures = [];
  try {
    await loadSavedAniListIds();
    const seasons = source.seasons.filter(season => chosen.has(season.id) && !inLibrary(season.id));
    if (!seasons.length) {
      notify("勾選的項目已收藏。");
      return;
    }
    const first = seasons[0];
    const targetId = refreshImportTarget(form, source);
    if (targetId === null) {
      notify("請先選擇要加入的系列。");
      return;
    }
    let show = targetId === undefined ? importAnime.get(form) : library.find(item => item.animeId === targetId);
    if ((targetId !== undefined && !show) || show?.deleted || show?.deleting) {
      throw new Error("清單已變更，請重新整理頁面後再試。");
    }
    if (!show) {
      const anime = await postImport("/anime", {
        title: first.title,
        title_jp: first.japanese,
        title_en: first.english,
      });
      if (!Number.isInteger(anime.id)) throw new Error("未收到作品 ID");
      show = library.find(item => item.animeId === anime.id) ?? {
        id: first.id,
        animeId: anime.id,
        title: anime.title,
        japanese: anime.title_jp,
        english: anime.title_en,
        seasons: [],
      };
      importAnime.set(form, show);
    }

    for (const season of seasons) {
      if (inLibrary(season.id)) continue;
      const image = season.coverImage;
      const cover = image?.extraLarge || image?.large || image?.medium || season.cover;
      try {
        const result = await postImport(`/anime/${show.animeId}/seasons`, {
          anilist_id: Number(season.id),
          type: season.type || "UNKNOWN",
          season_title: season.title,
          season_title_jp: season.japanese,
          season_title_en: season.english,
          total_episodes: season.total ?? null,
          air_year: season.year ?? undefined,
          air_season: anilistQuarters[season.quarter]?.toLowerCase(),
          cover_image: cover,
        });
        if (!result.res) throw new Error(result.status || "儲存失敗");
        show.seasons.push(tracked({
          ...season, cover, seasonStatusId: result.season_status_id,
          pendingOrder: result.season_status_id == null ? ++pendingImportOrder : undefined,
        }));
        if (!library.includes(show)) library.push(show);
        added++;
      } catch (error) {
        failures.push(`${season.title}（${error.message}）`);
      }
    }
  } catch (error) {
    notify(`無法加入收藏：${error.message}`);
    return;
  } finally {
    chosen.forEach(id => pendingSeasonIds.delete(id));
    delete form.dataset.importing;
    refreshSearchImports();
  }

  if (added) applyLibraryFilter({ title: "", year: "", finishedYear: "", quarter: "", type: "", rating: "", status: "待看" });
  const message = failures.length
    ? `已加入 ${added} 個項目。未儲存：${failures.join("、")}。可再次送出重試。`
    : `已加入待看清單，共 ${added} 個項目`;
  notify(message);
  const card = form.closest(".search-card");
  if (!failures.length && card?.open && !inPosterGrid(card)) card.querySelector("summary").focus();
}
