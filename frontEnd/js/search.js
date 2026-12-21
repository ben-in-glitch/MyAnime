/**
 * Explore anime by release season or title.
 * Fetch and cache result pages, load Chinese titles, and mark entries already in the library.
 */

import { catalog, inLibrary, loadSavedAniListIds } from "./library.js";
import { quotes } from "./quotes.js";
import { fetchChineseTitleStages } from "./title-api.js";
import { findLastPage, pageNumbers, SeasonRequestBuffer } from "./season-pagination.js";
import { releaseKey } from "./saved-titles.js";
import {
  handleSeriesToggle,
  populateImport,
  refreshImport,
  refreshSearchImports,
  seriesPreviews,
  setSearchArtwork,
  setSearchCover,
  setSearchTitles,
} from "./series-preview.js";
import {
  anilistQuarters,
  byId,
  cloneTemplate,
  main,
  matchesTitle,
  meta,
  options,
  preserveTitleSelection,
} from "./ui.js";

let seasonalResults = [];
let seasonalRequest;
const seasonPages = new Map();
const seasonRequests = new SeasonRequestBuffer();
const maxCachedPages = 24;
let selectedSeason;
let seasonalError = "";
let seasonPage = 0;
let hasNextSeasonPage = false;
let seasonTotal;
let countRequest;
const pageCounts = new Map();
const cacheLifetime = 15 * 60 * 1000;
let seasonPaginationMessage = "";
let bangumiResults = null;
let bangumiRequest;
let bangumiError = "";
let librarySeriesResult;
const defaultQuarter = () => ["冬", "春", "夏", "秋"][Math.floor(new Date().getMonth() / 3)];
export const search = { title: "", mode: "search_anime", seriesId: "" };

function createSearchCard(anime, isSeasonal) {
  const card = cloneTemplate("search-card");
  if (anime.originAnimeId != null) {
    card.querySelector("[data-import-form]").dataset.originAnimeId = anime.originAnimeId;
  }
  if (isSeasonal) {
    card.dataset.anilistId = String(anime.id);
    card.dataset.resultId = String(anime.id);
  } else {
    card.dataset.bangumiId = String(anime.id);
    card.dataset.releaseKey = releaseKey(anime.title.native, anime.seasonYear, anime.season);
  }
  if (isSeasonal) refreshImport(card);
  const animeTitle = setSearchTitles(card, anime.title);

  const airQuarter = Object.keys(anilistQuarters).find(quarter => anilistQuarters[quarter] === anime.season);
  card.querySelector("[data-anime-meta]").textContent = [
    [anime.seasonYear, airQuarter && `${airQuarter}季`].filter(Boolean).join(" "),
    anime.episodes > 0 ? `${anime.episodes} 集` : "集數未定",
  ].filter(Boolean).join(" · ");

  setSearchCover(card.querySelector("summary"), anime, animeTitle);
  return card;
}

async function refreshSavedResults() {
  try {
    await loadSavedAniListIds();
  } catch {
    return;
  }
  refreshSearchImports();
}

export function explore({ restoringSeasonPage = false } = {}) {
  const isSeasonal = search.mode === "search_season";
  const title = isSeasonal ? "" : search.title.trim();
  const showResults = Boolean(isSeasonal ? selectedSeason : title || search.seriesId);
  const form = byId("search-form");
  form.hidden = isSeasonal;
  byId("season-form").hidden = !isSeasonal;
  main.querySelectorAll('[data-action="search-mode"]').forEach(button => {
    button.setAttribute("aria-pressed", button.dataset.id === search.mode);
  });

  byId("search-hint").hidden = showResults;
  byId("search-hint").textContent = isSeasonal ? "輸入年份即可查詢全年動畫，也可以指定季度。" : "輸入片名搜尋動畫。";
  byId("search-results-section").hidden = !showResults;
  const loading = isSeasonal ? Boolean(seasonalRequest) && !seasonPage : Boolean(bangumiRequest);
  updateSeasonPagination(isSeasonal);
  byId("seasonal-loading").hidden = !loading;
  byId("search-loading-text").textContent = isSeasonal ? quotes.loading : quotes.searching;
  byId("search-empty").textContent = (isSeasonal ? seasonalError : bangumiError) || quotes.notFound;
  if (loading || !showResults) {
    byId("search-results").replaceChildren();
    byId("search-count").textContent = "";
    byId("search-empty").hidden = true;
    return;
  }
  const matchingShows = showResults ? catalog.filter(show => search.seriesId
    ? show.id === search.seriesId
    : matchesTitle(show, title)) : [];

  if (!isSeasonal && librarySeriesResult && search.seriesId === String(librarySeriesResult.id)) {
    const card = createSearchCard(librarySeriesResult, true);
    byId("search-results").replaceChildren(card);
    byId("search-count").textContent = "1 個項目";
    byId("search-empty").hidden = true;
    return;
  }

  if (isSeasonal || bangumiResults !== null) {
    const cards = (isSeasonal ? seasonalResults : bangumiResults)
      .map(anime => createSearchCard(anime, isSeasonal));

    byId("search-results").replaceChildren(...cards);
    if (!isSeasonal) refreshSearchImports();
    else if (!restoringSeasonPage) refreshSavedResults();
    if (isSeasonal && selectedSeason) updateSeasonCount();
    else byId("search-count").textContent = `${cards.length} 個項目`;
    byId("search-empty").hidden = cards.length > 0;
    return;
  }

  const results = matchingShows.flatMap(show => show.seasons
    .map(season => {
      const card = cloneTemplate("search-card");
      card.dataset.resultId = season.id;
      setSearchTitles(card, {
        chinese: `${show.title} · ${season.title}`, native: season.japanese, english: season.english,
      });
      card.querySelector("[data-anime-meta]").innerHTML = meta(season);
      populateImport(card, show);
      setSearchArtwork(card);
      refreshImport(card);
      return card;
    }));
  byId("search-results").replaceChildren(...results);
  byId("search-count").textContent = `${results.length} 個項目`;
  byId("search-empty").hidden = results.length > 0;
}

function resetTitleResults() {
  bangumiRequest?.abort();
  bangumiRequest = undefined;
  bangumiResults = null;
  bangumiError = "";
  librarySeriesResult = undefined;
}

export function clearSearch() {
  if (search.mode === "search_season") {
    resetSeasonResults();
    const fields = byId("season-form").elements;
    fields.year.value = "";
    fields.quarter.value = "";
  } else {
    resetTitleResults();
    search.title = search.seriesId = "";
    byId("search-form").elements.title.value = "";
  }
}

export function findSeasons(show, navigate, render, isExplorePage) {
  resetTitleResults();
  const source = catalog.find(entry => entry.id === show.id);
  const season = show.seasons.find(entry => /^\d+$/.test(entry.id));
  librarySeriesResult = season ? {
    originAnimeId: show.animeId,
    id: Number(season.id),
    title: { chinese: season.title, native: season.japanese, english: season.english },
    cover: season.cover, seasonYear: season.year, season: anilistQuarters[season.quarter], episodes: season.total,
  } : undefined;
  Object.assign(search, {
    title: source?.title ?? show.title, mode: "search_anime",
    seriesId: librarySeriesResult ? String(librarySeriesResult.id) : source?.id ?? "",
  });
  byId("search-form").elements.title.value = search.title;
  navigate("explore");
  if (!librarySeriesResult && !source) {
    searchExternalAnime(search.title, render, isExplorePage, show.animeId);
    return;
  }
  const results = [...byId("search-results").children];
  const card = results.find(result => !inLibrary(result.dataset.resultId)) ?? results[0];
  if (card) {
    card.open = true;
    card.querySelector("summary").focus();
  }
}

export function setSeasonFields({ currentQuarter = false } = {}) {
  const fields = byId("season-form").elements;
  fields.year.value = new Date().getFullYear();
  fields.quarter.innerHTML = options(["冬", "春", "夏", "秋"], currentQuarter ? defaultQuarter() : "", "全年");
}

function resetSeasonResults() {
  seasonalRequest?.abort();
  seasonalRequest = undefined;
  countRequest?.abort();
  countRequest = undefined;
  seasonTotal = undefined;
  selectedSeason = undefined;
  seasonPaginationMessage = "";
  seasonalResults = [];
  seasonPage = 0;
  hasNextSeasonPage = false;
  seasonalError = "";
}

export async function getSeasonalAnime(year, quarter, render, isExplorePage) {
  resetSeasonResults();
  selectedSeason = { year, quarter };
  await loadSeasonPage(1, render, isExplorePage);
}

export async function changeSeasonPage(page, render, isExplorePage) {
  if (search.mode !== "search_season" || !seasonPage || seasonalRequest) return;
  const last = seasonTotal ?? seasonPage + Number(hasNextSeasonPage);
  if (!Number.isInteger(page) || page < 1 || page > last || page === seasonPage) return;
  await loadSeasonPage(page, render, isExplorePage);
}

function seasonParams() {
  const { year, quarter } = selectedSeason;
  const params = new URLSearchParams({ year });
  if (quarter) params.set("season", anilistQuarters[quarter]);
  return params;
}

function rememberTotal(key, total) {
  seasonTotal = total;
  pageCounts.set(key, { total, expires: Date.now() + cacheLifetime });
}

function fetchSeasonPage(params, signal) {
  return seasonRequests.page(async () => {
    const response = await fetch(`/lookup/seasonal_anime?${params}`, { signal });
    if (!response.ok) throw new Error(`取得季度動畫失敗 (${response.status})`);
    return response.json();
  });
}

async function countSeasonPages(isExplorePage) {
  const params = seasonParams();
  const key = params.toString();
  const cached = pageCounts.get(key);
  if (cached?.expires > Date.now() && cached.total > 1) {
    seasonTotal = cached.total;
    return;
  }
  const request = new AbortController();
  countRequest = request;
  params.set("ids_only", "true");
  try {
    const total = await findLastPage(async page => {
      await seasonRequests.waitForProbe(request.signal);
      params.set("page", page);
      return fetchSeasonPage(params, request.signal);
    });
    if (!request.signal.aborted && total > seasonPage) rememberTotal(key, total);
  } catch {
    // Previous and next remain available if AniList limits background requests.
  } finally {
    if (countRequest === request) {
      countRequest = undefined;
      if (isExplorePage() && search.mode === "search_season") {
        updateSeasonCount();
        updateSeasonPagination(true);
      }
    }
  }
}

function updateSeasonCount() {
  const { year, quarter } = selectedSeason;
  const period = quarter ? `${quarter}季` : "全年";
  const total = seasonTotal ? `，共 ${seasonTotal} 頁` : countRequest ? "（計算總頁數中…）" : "";
  const position = seasonPage && seasonalResults.length ? `第 ${seasonPage} 頁${total} · ` : "";
  byId("search-count").textContent = `${year} 年 ${period} · ${position}本頁 ${seasonalResults.length} 個項目`;
}

function updateSeasonPagination(isSeasonal) {
  main.querySelectorAll(".season-pagination").forEach(bar => {
    bar.hidden = !isSeasonal || (seasonPage <= 1 && !hasNextSeasonPage);
    if (bar.hidden) return;
    const numbers = seasonTotal ? pageNumbers(seasonPage, seasonTotal).map(page => {
      if (page === null) return '<span class="page-gap" aria-hidden="true">…</span>';
      if (page === seasonPage) return `<button type="button" aria-current="page" disabled>${page}</button>`;
      const compactStart = Math.max(1, Math.min(seasonPage - 1, seasonTotal - 2));
      const distant = page < compactStart || page > compactStart + 2;
      return `<button type="button" class="${distant ? "page-distant" : ""}" data-action="season-page" data-id="${page}"
        aria-label="第 ${page} 頁" ${seasonalRequest ? "disabled" : ""}>${page}</button>`;
    }).join("") : `<span>第 ${seasonPage} 頁</span>`;
    bar.innerHTML = `
      <div class="page-strip" role="group" aria-label="搜尋結果分頁">
        <button type="button" class="page-prev" title="上一頁" aria-label="上一頁" data-action="season-page" data-id="${seasonPage - 1}"
          ${seasonalRequest || seasonPage === 1 ? "disabled" : ""}></button>
        ${numbers}
        <button type="button" class="page-next" title="下一頁" aria-label="下一頁" data-action="season-page" data-id="${seasonPage + 1}"
          ${seasonalRequest || !hasNextSeasonPage ? "disabled" : ""}></button>
      </div>
      <span class="meta" role="status"></span>`;
    bar.querySelector('[role="status"]').textContent = seasonPaginationMessage;
  });
}

function cacheSeasonPage(key, media, hasNextPage) {
  if (seasonPages.size >= maxCachedPages) {
    const oldest = seasonPages.keys().next().value;
    seasonPages.get(oldest).titles.abort();
    seasonPages.delete(oldest);
  }
  const entry = { media, hasNextPage, expires: Date.now() + cacheLifetime, titles: new AbortController() };
  seasonPages.set(key, entry);
  return entry;
}

function cachedSeasonPage(key) {
  const entry = seasonPages.get(key);
  if (!entry) return;
  seasonPages.delete(key);
  if (entry.expires <= Date.now()) {
    entry.titles.abort();
    return;
  }
  // Move the most recently viewed page to the end of the eviction order.
  seasonPages.set(key, entry);
  return entry;
}

async function loadSeasonPage(page, render, isExplorePage) {
  const changingPage = seasonPage > 0;
  const request = new AbortController();
  seasonalRequest = request;
  seasonPaginationMessage = changingPage ? `正在載入第 ${page} 頁…` : "";
  const params = seasonParams();
  const key = params.toString();
  params.set("page", page);
  const pageKey = params.toString();
  const cached = cachedSeasonPage(pageKey);
  let entry = cached;

  try {
    if (!entry) {
      if (changingPage) updateSeasonPagination(true);
      else render();
      const { media, hasNextPage } = await fetchSeasonPage(pageKey, request.signal);
      if (seasonalRequest !== request) return;
      if (changingPage && !media.length) {
        pageCounts.delete(key);
        seasonTotal = undefined;
        throw new Error("此頁已無資料");
      }
      entry = cacheSeasonPage(pageKey, media, hasNextPage);
    }
    const { media, hasNextPage } = entry;
    seasonalResults = media;
    seasonPage = page;
    hasNextSeasonPage = hasNextPage;
    if (!hasNextPage) {
      countRequest?.abort();
      countRequest = undefined;
      rememberTotal(key, page);
    } else if (!changingPage || seasonTotal <= page) {
      if (seasonTotal <= page) pageCounts.delete(key);
      seasonTotal = undefined;
      countSeasonPages(isExplorePage);
    }
    seasonPaginationMessage = "";
  } catch {
    if (seasonalRequest !== request) return;
    if (changingPage) seasonPaginationMessage = `無法載入第 ${page} 頁，請再試一次。`;
    else seasonalError = quotes.searchFailed;
  } finally {
    if (seasonalRequest === request) seasonalRequest = undefined;
  }

  if (isExplorePage() && search.mode === "search_season") {
    if (changingPage && seasonPage !== page) {
      updateSeasonPagination(true);
      return;
    }
    render({ restoringSeasonPage: Boolean(cached) });
    if (changingPage) {
      const heading = byId("results-heading");
      heading.focus({ preventScroll: true });
      heading.scrollIntoView({ block: "start" });
    }
  }
  if (entry && !entry.titlesStarted && entry.media.length) {
    entry.titlesStarted = true;
    loadSeasonalChineseTitles(entry.media, entry.titles.signal, isExplorePage).catch(() => {
      entry.titlesStarted = false;
    });
  }
}

async function loadSeasonalChineseTitles(results, signal, isExplorePage) {
  const entries = results
    .filter(anime => !anime.title.chinese)
    .map(anime => ({ id: anime.id, native: anime.title.native }));
  if (!entries.length) return;

  for await (const titles of fetchChineseTitleStages(entries, signal)) {
    if (signal.aborted) return;

    const updated = new Map();
    for (const anime of results) {
      if (!titles[anime.id]) continue;
      anime.title.chinese = titles[anime.id];
      updated.set(String(anime.id), anime.title);
    }
    if (results !== seasonalResults || !isExplorePage() || search.mode !== "search_season") continue;

    byId("search-results").querySelectorAll("[data-anilist-id]").forEach(card => {
      const title = updated.get(card.dataset.anilistId);
      if (!title) return;
      setSearchTitles(card, title);
      const preview = seriesPreviews.get(card.querySelector("[data-import-form]"));
      if (preview) preview.title = title.chinese;
    });
  }
}

function toBangumiCard(anime) {
  const [airYear, month] = (anime.date || "").split("-");
  const season = ["WINTER", "SPRING", "SUMMER", "FALL"][Math.floor((Number(month) - 1) / 3)];
  const image = anime.images ?? anime.image;
  return {
    id: anime.id,
    title: { chinese: anime.name_cn, native: anime.name, english: anime.name_en },
    cover: image?.large || image?.medium || image?.common || image?.small,
    previewCover: image?.large || image?.common,
    seasonYear: airYear,
    date: anime.date,
    season,
    episodes: anime.eps,
  };
}

export async function searchExternalAnime(title, render, isExplorePage, originAnimeId) {
  bangumiRequest?.abort();
  const request = new AbortController();
  bangumiRequest = request;
  bangumiResults = [];
  bangumiError = "";
  render();

  const params = new URLSearchParams({ title });
  try {
    const response = await fetch(`/lookup/anime_external_cn?${params}`, { signal: request.signal });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const results = await response.json();
    if (bangumiRequest !== request) return;
    bangumiResults = results.map(result => ({ ...toBangumiCard(result), originAnimeId }));
  } catch {
    if (bangumiRequest !== request) return;
    bangumiError = quotes.searchFailed;
  } finally {
    if (bangumiRequest === request) {
      bangumiRequest = undefined;
      if (isExplorePage() && search.mode === "search_anime") render();
    }
  }
}

const searchResults = byId("search-results");
preserveTitleSelection(searchResults, '[data-layout="list"] .search-card > summary');

searchResults.addEventListener("toggle", event => {
  handleSeriesToggle(event, bangumiResults, seasonalResults, search.mode === "search_season" ? seasonRequests : null);
}, true);
