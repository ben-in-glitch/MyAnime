import { catalog, filter, inLibrary, library, loadSavedAniListIds, tracked } from "./library.js";
import { fetchAniListMatch, fetchChineseTitleStages } from "./title-api.js";
import { anilistQuarters, byId, cloneTemplate, meta, notify, save, setCover } from "./ui.js";

export const seriesPreviews = new WeakMap();
export const matchedAniListIds = new Map();
const aniListMatches = new Map();
const importAnime = new WeakMap();
let pendingImportOrder = 0;
let seriesPreviewQueue = Promise.resolve();

export function matchBangumiAnime(anime) {
  const id = String(anime.id);
  if (!aniListMatches.has(id)) {
    const request = anime.title.native ? fetchAniListMatch(anime.title.native, anime.date) : Promise.resolve([null, []]);
    aniListMatches.set(id, request.then(result => {
      const [match] = result;
      if (match) matchedAniListIds.set(id, String(match.id));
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
    cover: image?.medium ?? image?.large ?? image?.extraLarge ?? season.cover,
    previewCover: image?.extraLarge || image?.large || season.previewCover,
  }, title);
}

function setImportTitles(row, season) {
  row.querySelector("strong").textContent = season.title;
  row.querySelector("input").setAttribute("aria-label", season.title);
  for (const [selector, title] of [
    ["[data-import-title-ja]", season.japanese],
    ["[data-import-title-en]", season.english],
  ]) {
    const label = row.querySelector(selector);
    label.textContent = title || "";
    label.hidden = !title || title === season.title;
  }
}

export function populateImport(card, show) {
  const form = card.querySelector("[data-import-form]");
  form.dataset.showId = show.id;
  form.querySelector("[data-import-count]").textContent = ` · ${show.seasons.length} 部動畫`;
  const rows = show.seasons.map(season => {
    const row = cloneTemplate("import-row");
    const checkbox = row.querySelector("input");
    checkbox.value = season.id;
    checkbox.checked = true;
    setCover(row.querySelector("[data-cover]"), null, `${show.title} ${season.title}`);
    setImportTitles(row, season);
    row.querySelector("[data-import-meta]").innerHTML = meta(season);
    return row;
  });
  form.querySelector("[data-import-seasons]").replaceChildren(...rows);
}

export function updateImportButton(form) {
  const count = new FormData(form).getAll("season").length;
  const button = form.querySelector("[data-import-button]");
  const importing = form.dataset.importing === "true";
  const loadingTitles = form.dataset.loadingTitles === "true";
  if (importing) button.textContent = "加入中…";
  else if (loadingTitles) button.textContent = "正在查詢中文片名…";
  else button.textContent = count ? `加入 ${count} 個項目` : "加入清單";
  button.disabled = importing || loadingTitles || count === 0;
}

export function refreshImport(card) {
  const resultId = card.dataset.resultId;
  card.querySelector("[data-saved-badge]").hidden = !inLibrary(resultId);
  const form = card.querySelector("[data-import-form]");
  form.querySelectorAll('input[name="season"]').forEach(checkbox => {
    const saved = inLibrary(checkbox.value);
    checkbox.disabled = saved;
    if (saved) checkbox.checked = false;
    const badge = checkbox.closest("label").querySelector(".chip");
    badge.textContent = saved ? "已收藏" : "目前選擇";
    badge.hidden = !saved && checkbox.value !== resultId;
  });
  updateImportButton(form);
}

async function loadSeriesPreview(card, seasonalResults) {
  const params = new URLSearchParams({ anilist_id: card.dataset.anilistId });
  const response = await fetch(`/lookup/pick_anime?${params}`);

  if (!response.ok) {
    throw new Error(`系列查詢失敗 (${response.status})`);
  }

  const entries = await response.json();
  if (!entries.length) throw new Error("找不到系列資訊");
  if (!card.isConnected) return;

  const knownTitles = new Map(seasonalResults.map(anime => [anime.id, anime.title.chinese]));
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

async function openSeriesPreview(card, rows, bangumiResults, seasonalResults) {
  try {
    if (!card.isConnected || !card.open) return;

    if (card.dataset.bangumiId && !card.dataset.anilistId) {
      const anime = bangumiResults?.find(item => String(item.id) === card.dataset.bangumiId);
      if (!anime) return;
      rows.textContent = "正在比對 AniList 作品…";
      const [match, alternatives] = await matchBangumiAnime(anime);
      if (match) {
        card.dataset.resultId = String(match.id);
        refreshImport(card);
      }
      if (match?.title.english) anime.title.english = match.title.english;
      if (!card.isConnected || !card.open) return;

      showAniListMatch(card, match, alternatives);
      if (anime.title.english) {
        const englishTitle = card.querySelector("[data-title-en]");
        englishTitle.textContent = anime.title.english;
        englishTitle.hidden = anime.title.english === card.querySelector("[data-title-zh]").textContent;
      }
      if (!match) {
        rows.replaceChildren();
        card.dataset.seriesState = "loaded";
        return;
      }
      card.dataset.anilistId = String(match.id);
    }

    rows.textContent = "正在載入系列資訊…";
    await loadSeriesPreview(card, seasonalResults);
    card.dataset.seriesState = "loaded";
  } catch (error) {
    rows.textContent = error instanceof Error ? error.message : "載入失敗，請收合後重新展開。";
  } finally {
    if (card.dataset.seriesState === "loading") delete card.dataset.seriesState;
  }
}

export function handleSeriesToggle(event, bangumiResults, seasonalResults) {
  const card = event.target;

  if (card.matches("[data-anilist-id], [data-bangumi-id]")) {
    if (!card.open || card.dataset.seriesState) return;

    card.dataset.seriesState = "loading";
    const rows = card.querySelector("[data-import-seasons]");
    rows.textContent = "等待查詢…";
    seriesPreviewQueue = seriesPreviewQueue.then(() => openSeriesPreview(card, rows, bangumiResults, seasonalResults));

    return;
  }
  if (card.matches("[data-result-id]") && card.open && !card.dataset.previewArtworkLoaded) {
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

  form.dataset.importing = "true";
  updateImportButton(form);

  let added = 0;
  const failures = [];
  try {
    await loadSavedAniListIds();
    const seasons = source.seasons.filter(season => chosen.has(season.id) && !inLibrary(season.id));
    if (!seasons.length) {
      refreshImport(form.closest("details"));
      notify("勾選的項目已收藏。");
      return;
    }
    const first = seasons[0];
    let show = importAnime.get(form);
    if (!show || show.deleted) {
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
    delete form.dataset.importing;
    updateImportButton(form);
  }

  if (added) Object.assign(filter, { title: "", year: "", finishedYear: "", quarter: "", type: "", rating: "", status: "待看" });
  const message = failures.length
    ? `已加入 ${added} 個項目。未儲存：${failures.join("、")}。可再次送出重試。`
    : `已加入待看清單，共 ${added} 個項目`;
  save(message, () => {
    byId("search-results").querySelectorAll("[data-result-id]").forEach(refreshImport);
  });
  if (!failures.length) form.closest("details")?.querySelector("summary")?.focus();
}
