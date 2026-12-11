import { catalog, inLibrary, loadSavedAniListIds } from "./library.js";
import { fetchChineseTitleStages } from "./title-api.js";
import {
  handleSeriesToggle, matchBangumiAnime, matchedAniListIds, populateImport, refreshImport,
  seriesPreviews, setSearchArtwork, setSearchCover,
} from "./series-preview.js";
import { anilistQuarters, byId, cloneTemplate, main, matchesTitle, meta, options, preserveTitleSelection } from "./ui.js";

let seasonalResults = [];
let seasonalRequest;
let seasonalTitlesRequest;
let selectedSeason;
let seasonalError = "";
let nextSeasonPage;
let seasonPaginationMessage = "";
let bangumiResults = null;
let bangumiRequest;
let bangumiError = "";
let librarySeriesResult;
const defaultQuarter = () => ["冬", "春", "夏", "秋"][Math.floor(new Date().getMonth() / 3)];
export const search = { title: "", mode: "search_anime", seriesId: "" };

function createSearchCard(anime, isSeasonal) {
  const card = cloneTemplate("search-card");
  if (isSeasonal) {
    card.dataset.anilistId = String(anime.id);
    card.dataset.resultId = String(anime.id);
  } else {
    card.dataset.bangumiId = String(anime.id);
    const matchedId = matchedAniListIds.get(card.dataset.bangumiId);
    if (matchedId) card.dataset.resultId = matchedId;
  }
  refreshImport(card);
  const { chinese, native, romaji, english } = anime.title;

  const animeTitle = chinese || native || romaji || english || "未命名";
  card.querySelector("[data-title-zh]").textContent = animeTitle;

  const japaneseTitle = card.querySelector("[data-title-ja]");
  japaneseTitle.textContent = native || "";
  japaneseTitle.hidden = !native || native === animeTitle;

  const englishTitle = card.querySelector("[data-title-en]");
  englishTitle.textContent = english || "";
  englishTitle.hidden = !english || english === animeTitle;

  const airQuarter = Object.keys(anilistQuarters).find(quarter => anilistQuarters[quarter] === anime.season);
  card.querySelector("[data-anime-meta]").textContent = [
    [anime.seasonYear, airQuarter && `${airQuarter}季`].filter(Boolean).join(" "),
    anime.episodes > 0 ? `${anime.episodes} 集` : "集數未定",
  ].filter(Boolean).join(" · ");

  setSearchCover(card.querySelector("summary"), anime, animeTitle);
  return card;
}

async function refreshSavedResults(results, isSeasonal) {
  let savedCount;
  try {
    savedCount = await loadSavedAniListIds();
  } catch {
    return;
  }
  const cards = byId("search-results").querySelectorAll(".search-card");
  cards.forEach(refreshImport);
  if (isSeasonal || !savedCount) return;

  for (const card of cards) {
    if (!card.isConnected) continue;
    const anime = results.find(item => String(item.id) === card.dataset.bangumiId);
    if (!anime || card.dataset.resultId) continue;
    try {
      await matchBangumiAnime(anime);
      const id = matchedAniListIds.get(card.dataset.bangumiId);
      if (card.isConnected && id) {
        card.dataset.resultId = id;
        refreshImport(card);
      }
    } catch {
      // Opening the card can retry a failed match.
    }
  }
}

export function explore() {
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
  byId("search-hint").textContent = isSeasonal ? "選擇年份和季度後，按「查詢」。" : "輸入片名搜尋動畫。";
  byId("search-results-section").hidden = !showResults;
  const loading = isSeasonal ? Boolean(seasonalRequest) && !nextSeasonPage : Boolean(bangumiRequest);
  updateSeasonPagination(isSeasonal);
  byId("seasonal-loading").hidden = !loading;
  byId("search-loading-text").textContent = isSeasonal ? "正在載入季度動畫…" : "正在搜尋動畫…";
  byId("search-empty").textContent = (isSeasonal ? seasonalError : bangumiError) || "找不到符合條件的動畫。";
  if (loading) {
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
    refreshSavedResults(isSeasonal ? seasonalResults : bangumiResults, isSeasonal);
    if (isSeasonal && selectedSeason) updateSeasonCount();
    else byId("search-count").textContent = `${cards.length} 個項目`;
    byId("search-empty").hidden = cards.length > 0;
    return;
  }

  const results = matchingShows.flatMap(show => show.seasons
    .map(season => {
      const card = cloneTemplate("search-card");
      card.dataset.resultId = season.id;
      card.querySelector("strong").textContent = `${show.title} · ${season.title}`;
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

export function findSeasons(show, navigate, render, isExplorePage) {
  bangumiRequest?.abort();
  bangumiRequest = undefined;
  bangumiResults = null;
  bangumiError = "";
  const source = catalog.find(entry => entry.id === show.id);
  const season = show.seasons.find(entry => /^\d+$/.test(entry.id));
  librarySeriesResult = season ? {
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
    searchExternalAnime(search.title, render, isExplorePage);
    return;
  }
  const results = [...byId("search-results").children];
  const card = results.find(result => !inLibrary(result.dataset.resultId)) ?? results[0];
  if (card) {
    card.open = true;
    card.querySelector("summary").focus();
  }
}

export function setCurrentSeasonFields() {
  const fields = byId("season-form").elements;
  fields.year.value = new Date().getFullYear();
  fields.quarter.innerHTML = options(["冬", "春", "夏", "秋"], defaultQuarter());
}

export async function getSeasonalAnime(year, quarter, render, isExplorePage) {
  seasonalRequest?.abort();
  seasonalTitlesRequest?.abort();
  seasonalTitlesRequest = new AbortController();
  selectedSeason = { year, quarter };
  seasonalResults = [];
  nextSeasonPage = undefined;
  seasonalError = "";
  await loadSeasonPage(1, render, isExplorePage);
}

export async function loadMoreSeasonalAnime(render, isExplorePage) {
  if (search.mode !== "search_season" || !nextSeasonPage || seasonalRequest) return;
  await loadSeasonPage(nextSeasonPage, render, isExplorePage);
}

function updateSeasonCount() {
  const { year, quarter } = selectedSeason;
  byId("search-count").textContent = `${year} 年 ${quarter}季 · ${seasonalResults.length} 個項目`;
}

function updateSeasonPagination(isSeasonal) {
  const footer = byId("season-pagination");
  footer.hidden = !isSeasonal || !nextSeasonPage;
  const button = footer.querySelector("button");
  button.disabled = Boolean(seasonalRequest);
  button.textContent = seasonalRequest ? "載入中…" : "載入更多";
  byId("season-pagination-status").textContent = seasonPaginationMessage;
}

async function loadSeasonPage(page, render, isExplorePage) {
  const request = new AbortController();
  seasonalRequest = request;
  seasonPaginationMessage = "";
  if (page === 1) render();
  else updateSeasonPagination(true);

  const { year, quarter } = selectedSeason;
  const params = new URLSearchParams({
    year,
    season: anilistQuarters[quarter],
    page: String(page),
  });

  const titleSignal = seasonalTitlesRequest.signal;
  let added = [];
  try {
    const response = await fetch(`/lookup/seasonal_anime?${params}`, { signal: request.signal });
    if (!response.ok) {
      throw new Error(`取得季度動畫失敗 (${response.status})`);
    }
    const { media, hasNextPage } = await response.json();
    if (seasonalRequest !== request) return;
    const previousIds = new Set(seasonalResults.map(anime => anime.id));
    added = media.filter(anime => !previousIds.has(anime.id));
    seasonalResults.push(...added);
    nextSeasonPage = hasNextPage ? page + 1 : undefined;
    if (page > 1) {
      seasonPaginationMessage = added.length ? `已新增 ${added.length} 部動畫。` : "這一頁沒有新的作品。";
    }
  } catch {
    if (seasonalRequest !== request) return;
    if (page === 1) seasonalError = "暫時無法載入季度動畫，請再按一次「查詢」。";
    else seasonPaginationMessage = "暫時無法載入下一頁，請再試一次。";
  } finally {
    if (seasonalRequest === request) {
      seasonalRequest = undefined;
      if (isExplorePage() && search.mode === "search_season") {
        if (page === 1) {
          render();
        } else {
          const cards = added.map(anime => createSearchCard(anime, true));
          byId("search-results").append(...cards);
          refreshSavedResults(added, true);
          byId("search-empty").hidden = seasonalResults.length > 0;
          updateSeasonCount();
          updateSeasonPagination(true);
          if (cards.length) {
            cards[0].querySelector("summary").focus({ preventScroll: true });
            cards[0].scrollIntoView({ block: "start" });
          }
        }
      }
    }
  }
  if (added.length) loadSeasonalChineseTitles(added, titleSignal, isExplorePage);
}

async function loadSeasonalChineseTitles(results, signal, isExplorePage) {
  const entries = results
    .filter(anime => !anime.title.chinese)
    .map(anime => ({ id: anime.id, native: anime.title.native }));
  if (!entries.length) return;

  try {
    for await (const titles of fetchChineseTitleStages(entries, signal)) {
      if (signal.aborted) return;

      for (const anime of results) {
        if (titles[anime.id]) anime.title.chinese = titles[anime.id];
      }
      if (!isExplorePage() || search.mode !== "search_season") continue;

      byId("search-results").querySelectorAll("[data-anilist-id]").forEach(card => {
        const title = titles[card.dataset.anilistId];
        if (!title) return;
        card.querySelector("[data-title-zh]").textContent = title;
        const japaneseTitle = card.querySelector("[data-title-ja]");
        japaneseTitle.hidden = !japaneseTitle.textContent || japaneseTitle.textContent === title;
        const englishTitle = card.querySelector("[data-title-en]");
        englishTitle.hidden = !englishTitle.textContent || englishTitle.textContent === title;
        const preview = seriesPreviews.get(card.querySelector("[data-import-form]"));
        if (preview) preview.title = title;
      });
    }
  } catch {
    // Keep the titles already displayed when enrichment fails.
  }
}

function toBangumiCard(anime) {
  const [airYear, month] = (anime.date || "").split("-");
  const season = ["WINTER", "SPRING", "SUMMER", "FALL"][Math.floor((Number(month) - 1) / 3)];
  const image = anime.images ?? anime.image;
  return {
    id: anime.id,
    title: { chinese: anime.name_cn, native: anime.name },
    cover: image?.medium || image?.large || image?.common || image?.small,
    previewCover: image?.large || image?.common,
    seasonYear: airYear,
    date: anime.date,
    season,
    episodes: anime.eps,
  };
}

export async function searchExternalAnime(title, render, isExplorePage) {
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
    bangumiResults = results.map(toBangumiCard);
  } catch {
    if (bangumiRequest !== request) return;
    bangumiError = "暫時無法搜尋動畫，請再試一次。";
  } finally {
    if (bangumiRequest === request) {
      bangumiRequest = undefined;
      if (isExplorePage() && search.mode === "search_anime") render();
    }
  }
}

const searchResults = byId("search-results");
preserveTitleSelection(searchResults, ".search-card > summary");

searchResults.addEventListener("toggle", event => {
  handleSeriesToggle(event, bangumiResults, seasonalResults);
}, true);
