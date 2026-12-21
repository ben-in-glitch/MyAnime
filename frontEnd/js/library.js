/**
 * Library data, filtering, and watch history.
 * Load series and seasons, render progress, and save changes to ratings and episode logs.
 */

import {
  averageRating,
  closeLibraryDrawer,
  display,
  libraryPoster,
  renderLibraryDrawer,
  revealSeasonEditor,
} from "./library-grid.js";
import { confirm, openEditor } from "./dialogs.js";
import { nextEpisode, representativeSeason } from "./poster-season.js";
import { collectionMessage, collectionSnapshot, statusMessage, watchMessage, finishMessage, incrementMessage, quotes, ratingMessage } from "./quotes.js";
import {
  anilistQuarters,
  byId,
  cloneTemplate,
  dateToday,
  disableUpcomingAction,
  field,
  isUpcoming,
  main,
  matchesTitle,
  meta,
  notify,
  options,
  preserveTitleSelection,
  progressText,
  quarters,
  save,
  select,
  setButtonIds,
  setCover,
  textInput,
  watchedCount,
} from "./ui.js";

const statuses = ["待看", "馬上看", "觀看中", "已看完", "棄番"];
const statusLabels = { plan: "待看", next: "馬上看", watching: "觀看中", finished: "已看完", quit: "棄番" };
const statusCodes = Object.fromEntries(Object.entries(statusLabels).map(([code, label]) => [label, code]));
const quarterLabels = { winter: "冬", spring: "春", summer: "夏", fall: "秋" };
const chronologicalQuarters = Object.values(quarterLabels);
const typeTones = {
  TV: "tv", TV_SHORT: "tv", MOVIE: "movie", 劇場版: "movie", OVA: "ova", OAD: "ova",
  ONA: "ona", SPECIAL: "special", TV_SPECIAL: "special", 特別篇: "special", MUSIC: "music", PV: "music",
};
const achievementTitles = ["陌生人", "動畫小手", "動畫好手", "動畫高手", "入門宅宅", "高級宅宅", "走火入魔", "尊榮宅宅", "至尊宅宅", "禁咒宅宅", "你宅斃了"];
export const catalog = [];
export let library = [];
const emptyFilters = { title: "", year: "", finishedYear: "", quarter: "", type: "", rating: "" };
export const filter = { ...emptyFilters, status: statusLabels.plan };
let initialStatusPending = true;

export function clearLibraryFilters() {
  applyLibraryFilter({ ...emptyFilters, status: "全部" });
}
const expandedShows = new Set();
const initialMatches = new Map();

export function applyLibraryFilter(values = {}) {
  if (values.status !== undefined) initialStatusPending = false;
  Object.assign(filter, values);
  initialMatches.clear();
  closeLibraryDrawer();
}

const expandedSeasons = new Set();
const pendingSeasonWrites = new Set();
const seasonLogRequests = new WeakMap();
const ratings = [0, 1, 2, 3, 4, 5];
preserveTitleSelection(byId("library-groups"), ".series-card > summary");
export const tracked = season => ({ ...season, status: statuses[0], rating: "", logs: [] });
let savedOwners = new Map();
let savedIdsRequest;
export const inLibrary = id => savedOwners.has(String(id)) ||
  library.some(show => show.seasons.some(season => season.id === id));

export function savedAnimeId(id) {
  return savedOwners.get(String(id)) ??
    library.find(show => show.seasons.some(season => season.id === String(id)))?.animeId;
}

export function loadSavedAniListIds() {
  savedIdsRequest ??= (async () => {
    const response = await fetch("/lookup/season_status");
    if (!response.ok) throw new Error("無法確認已收藏的項目");
    const seasons = await response.json();
    savedOwners = new Map((seasons ?? [])
      .filter(season => season.anilist_id != null)
      .map(season => [String(season.anilist_id), season.id]));
    return savedOwners.size;
  })().finally(() => { savedIdsRequest = undefined; });
  return savedIdsRequest;
}

async function fetchLibraryRows(path) {
  const response = await fetch(path);
  if (!response.ok) throw new Error(`載入清單失敗 (${response.status})`);
  return (await response.json()) ?? [];
}

function libraryLog(row) {
  return { id: row.episode_id, number: row.episode, title: row.episode_title, date: row.watch_date };
}

function loadSeasonLogs(season) {
  if (season.logs) return Promise.resolve();
  if (!seasonLogRequests.has(season)) {
    const request = fetchLibraryRows(`/seasons/${season.seasonStatusId}/episodes`).then(rows => {
      season.logs = rows.map(libraryLog);
      updateWatchDates(season);
    }).finally(() => seasonLogRequests.delete(season));
    seasonLogRequests.set(season, request);
  }
  return seasonLogRequests.get(season);
}

export async function writeLibrary(path, method, body) {
  try {
    const response = await fetch(path, {
      method,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    const result = await response.json().catch(() => null);
    if (!response.ok || !result) {
      throw new Error(typeof result?.detail === "string" ? result.detail : `HTTP ${response.status}`);
    }
    return result;
  } catch (error) {
    if (method === "DELETE") throw error;
    throw new Error(`${quotes.saveFailed} ${error.message}`, { cause: error });
  }
}

async function deleteLibraryItem(path, succeeded, failure) {
  try {
    const result = await writeLibrary(path, "DELETE");
    if (!succeeded(result.status)) throw new Error(failure);
  } catch (error) {
    throw new Error(`${quotes.deleteFailed} ${error.message}`, { cause: error });
  }
}

async function patchSeason(season, fields) {
  const result = await writeLibrary(`/seasons/${season.seasonStatusId}`, "PATCH", fields);
  if (result.status !== "season status updated successfully") throw new Error(`${quotes.saveFailed} 無法更新本季`);
}

export async function loadLibrary() {
  const [animeRows, seasonRows] = await Promise.all([
    fetchLibraryRows("/anime"), fetchLibraryRows("/lookup/season_status"),
  ]);
  const shows = new Map(animeRows.map(row => [row.id, {
    id: `anime-${row.id}`, animeId: row.id, title: row.anime_title,
    japanese: row.anime_title_jp, english: row.anime_title_en,
    cover: row.main_image, seasons: [],
  }]));
  const seasons = seasonRows.filter(row => row.season_status_id != null && shows.has(row.id));
  for (const row of seasons) {
    const show = shows.get(row.id);
    show.seasons.push({
      id: row.anilist_id == null ? `season-${row.season_status_id}` : String(row.anilist_id),
      seasonStatusId: row.season_status_id, title: row.season_title || show.title,
      japanese: row.season_title_jp, english: row.season_title_en,
      type: row.season, year: row.air_year, quarter: quarterLabels[row.air_season],
      total: row.total_episodes, cover: row.cover_image, status: statusLabels[row.status],
      rating: row.rate >= 0 && row.rate != null ? row.rate : "",
      firstWatchDate: row.first_watch_date, lastWatchDate: row.last_watch_date,
      highestEpisode: row.cur_episode, watchedCount: row.watched_count, watchedInRange: row.watched_in_range,
      logs: row.cur_episode == null ? [] : undefined,
    });
  }
  for (const existing of library) {
    const show = shows.get(existing.animeId);
    if (!show) shows.set(existing.animeId, existing);
    else show.seasons.push(...existing.seasons.filter(season => !show.seasons.some(row => row.id === season.id)));
  }
  library = [...shows.values()];
  if (initialStatusPending) {
    const available = new Set(seasons.map(row => row.status));
    const status = available.has("watching") ? statusLabels.watching
      : available.has("next") ? statusLabels.next : statusLabels.plan;
    applyLibraryFilter({ status });
  }
}

function compareReleaseSeasons(a, b) {
  return (b.year ?? 0) - (a.year ?? 0) ||
    chronologicalQuarters.indexOf(b.quarter) - chronologicalQuarters.indexOf(a.quarter);
}

function quarterOrder(quarter) {
  const index = chronologicalQuarters.indexOf(quarter);
  return index < 0 ? chronologicalQuarters.length : index;
}

function chronologicalOrder(a, b) {
  return (a.year || Infinity) - (b.year || Infinity) ||
    quarterOrder(a.quarter) - quarterOrder(b.quarter) ||
    (a.seasonStatusId ?? Infinity) - (b.seasonStatusId ?? Infinity);
}

function compareSeasons(a, b) {
  return compareReleaseSeasons(a, b) ||
    (b.pendingOrder ?? 0) - (a.pendingOrder ?? 0) ||
    (b.seasonStatusId ?? 0) - (a.seasonStatusId ?? 0);
}

function setLibraryArtwork(card, show) {
  const firstSeason = show.seasons[0];
  const summary = card.querySelector(".series-summary");
  const banner = summary.querySelector(".series-banner");
  if (show.banner_image) {
    banner.src = show.banner_image;
    banner.hidden = false;
  }
  setLibraryCover(summary, show.cover === undefined ? firstSeason : { cover: show.cover }, show.title);

  card.querySelectorAll("[data-season-id]").forEach(row => {
    const season = show.seasons.find(entry => entry.id === row.dataset.seasonId);
    setLibraryCover(row, season, `${show.title} ${season.title}`);
  });
}

function setLibraryCover(container, season, title) {
  setCover(container.querySelector("[data-cover]"), { cover: season?.cover_image ?? season?.cover }, title);
}

function seasonCounts(seasons) {
  const movieFormats = ["MOVIE", "劇場版"];
  const seasonFormats = ["TV", "TV_SHORT"];
  const episodic = seasons.filter(season => !movieFormats.includes(season.type?.trim().toUpperCase()));
  const seasonCount = episodic.filter(season => seasonFormats.includes(season.type?.trim().toUpperCase())).length;
  const knownEpisodes = episodic.reduce((sum, season) => sum + (season.total ?? 0), 0);
  const unknownTotals = episodic.filter(season => season.total == null).length;
  const episodeCount = unknownTotals ? `已知 ${knownEpisodes} 集（${unknownTotals} 個集數未定）` : `${knownEpisodes} 集`;
  return `${seasonCount} 季 · ${episodeCount} · ${seasons.length - episodic.length} 部劇場版`;
}

function seriesStats(seasons) {
  const finished = seasons.filter(season => season.status === statusLabels.finished);
  const dropped = seasons.filter(season => season.status === statusLabels.quit);
  const unfinished = seasons.filter(season => season.status !== statusLabels.finished && season.status !== statusLabels.quit);
  const average = averageRating(seasons)?.toFixed(1) ?? "尚未評分";
  return [
    ["總計", `${seasonCounts(seasons)} · 平均分數 (${average})`],
    ["已看完", seasonCounts(finished)],
    ["還沒看完", seasonCounts(unfinished)],
    ["棄番", seasonCounts(dropped)],
  ];
}

function markFilterChange(row, season, matches, initial) {
  const previousStatus = initial?.statuses.get(season.id);
  const change = row.querySelector("[data-filter-change]");
  if (previousStatus && !matches.includes(season)) {
    change.hidden = false;
    change.textContent = previousStatus !== season.status ? `已移至「${season.status}」` : "已不符合目前篩選";
  }
}

function createSeasonRow(show, season, matches, initial, hasSeasonFilters) {
  const row = cloneTemplate("season-row");
  row.dataset.seasonId = season.id;
  row.classList.toggle("filter-match", hasSeasonFilters && matches.includes(season));
  markFilterChange(row, season, matches, initial);
  const title = `${show.title} ${season.title}`;
  row.querySelector("h3").textContent = season.title;
  for (const [selector, name] of [["[data-season-title-ja]", season.japanese], ["[data-season-title-en]", season.english]]) {
    const label = row.querySelector(selector);
    label.textContent = name || "";
    label.hidden = !name || name === season.title;
  }
  row.querySelector("[data-season-meta]").innerHTML = meta(season);
  const status = row.querySelector("[data-season-status]");
  status.dataset.seasonStatus = season.id;
  status.dataset.watchStatus = statusCodes[season.status] ?? "";
  status.setAttribute("aria-label", `${title}觀看狀態`);
  status.innerHTML = options(statuses, season.status);
  const pending = pendingSeasonWrites.has(season.id);
  status.disabled = pending;
  const rating = row.querySelector("[data-season-rating]");
  rating.setAttribute("aria-label", `${title}評分`);
  rating.dataset.ratingValue = season.rating;
  rating.innerHTML = options(ratings, season.rating, "尚未評分");
  rating.disabled = pending;
  const increment = row.querySelector('[data-action="increment"]');
  const finish = row.querySelector('[data-action="finish"]');
  increment.disabled = pending;
  const savedEpisodes = season.logs?.filter(log => log.id != null && log.number >= 1 && log.number <= season.total).length
    ?? season.watchedInRange;
  finish.disabled = pending || !season.total ||
    (season.status === statusLabels.finished && savedEpisodes >= season.total);
  if (isUpcoming(season)) {
    disableUpcomingAction(increment);
    disableUpcomingAction(finish);
  }
  renderSeasonProgress(row, season, title);
  renderSeasonLogs(row, season);
  return row;
}

function matchesSeason(season, status) {
  const finished = status === statusLabels.finished;
  const year = finished ? filter.finishedYear : filter.year;
  return (status === "全部" || season.status === status) &&
    (!year || (finished ? season.lastWatchDate?.slice(0, 4) : String(season.year)) === year) &&
    (!filter.quarter || season.quarter === filter.quarter) &&
    (!filter.type || season.type === filter.type);
}

function matchesSeriesRating(show) {
  if (filter.rating === "") return true;
  const average = averageRating(show.seasons);
  return average !== null && Math.round(average) === Number(filter.rating);
}

export function libraryView() {
  const filteringFinished = filter.status === statusLabels.finished;
  let compareVisibleSeasons = compareSeasons;
  if (filter.status === statusLabels.plan) {
    compareVisibleSeasons = compareReleaseSeasons;
  } else if (filteringFinished) {
    compareVisibleSeasons = (a, b) =>
      (b.lastWatchDate ?? "").localeCompare(a.lastWatchDate ?? "") || compareSeasons(a, b);
  }
  const year = filteringFinished ? filter.finishedYear : filter.year;
  const hasSeasonFilters = Boolean(year || filter.quarter || filter.type || filter.rating || filter.status !== "全部");
  const candidates = library.filter(show => matchesTitle(show, filter.title) && matchesSeriesRating(show));
  const matchingShows = new Set(candidates);
  const visibleShows = library.flatMap(show => {
    const matchesRating = matchingShows.has(show);
    if (!matchesRating && !initialMatches.has(show.id)) return [];
    const matches = matchesRating ? show.seasons.filter(season => matchesSeason(season, filter.status)) : [];
    // Keep the series in place while its seasons are edited under the same filter.
    let initial = initialMatches.get(show.id);
    if (initial && !show.seasons.some(season => initial.statuses.has(season.id))) {
      initialMatches.delete(show.id);
      initial = undefined;
    }
    if (!matches.length && !initial && (show.seasons.length || hasSeasonFilters)) return [];
    const sortKey = initial?.sortKey ?? matches.sort(compareVisibleSeasons)[0];
    if (!initial && sortKey && hasSeasonFilters) {
      initial = {
        sortKey: { ...sortKey },
        statuses: new Map(matches.map(season => [season.id, season.status])),
      };
      initialMatches.set(show.id, initial);
    }
    return [{ show, matches, initial, sortKey }];
  });
  visibleShows.sort((a, b) => {
    if (a.sortKey && b.sortKey) return compareVisibleSeasons(a.sortKey, b.sortKey);
    return Number(Boolean(b.sortKey)) - Number(Boolean(a.sortKey));
  });
  const groups = visibleShows.map(({ show, matches, initial }) => {
    const seasons = [...show.seasons].sort(chronologicalOrder);
    if (display.layout === "grid") {
      const primary = representativeSeason(matches, seasons, initial);
      const poster = libraryPoster(show, primary, statusCodes[primary?.status], pendingSeasonWrites.has(primary?.id), loadSeasonLogs);
      if (primary) {
        renderProgressMeter(poster, primary, primary.title);
        markFilterChange(poster, primary, matches, initial);
      }
      if (display.showId === show.id) {
        const active = seasons.find(season => season.id === display.seasonId) ?? primary;
        display.seasonId = active?.id;
        const row = active && createSeasonRow(show, active, matches, initial, hasSeasonFilters);
        if (row) setLibraryCover(row, active, active.title);
        renderLibraryDrawer(show, seasons, active, row, seriesStats(seasons)[0][1], statusCodes);
      }
      return poster;
    }
    const wrapper = cloneTemplate("series-card");
    const card = wrapper.querySelector(".series-card");
    card.dataset.showId = show.id;
    card.open = expandedShows.has(show.id);
    card.querySelector("[data-series-count]").textContent = ` · ${seasons.length} 部動畫`;
    card.querySelector("strong").textContent = show.title;
    card.querySelector('[lang="ja"]').textContent = show.japanese || "—";
    card.querySelector('[lang="en"]').textContent = show.english || "—";
    const stats = card.querySelector(".series-stats");
    seriesStats(show.seasons).forEach(([label, value]) => {
      const item = document.createElement("span");
      const heading = document.createElement("b");
      heading.textContent = label;
      item.append(heading, ` ${value}`);
      stats.append(item);
    });
    const actions = wrapper.querySelector(".group-actions");
    setButtonIds(actions, show.id);
    const rows = seasons.map(season => createSeasonRow(show, season, matches, initial, hasSeasonFilters));
    card.querySelector("[data-series-seasons]").append(...rows);
    setLibraryArtwork(card, show);
    return wrapper;
  });
  if (display.showId && !visibleShows.some(({ show }) => show.id === display.showId)) closeLibraryDrawer();
  byId("library-results").dataset.layout = display.layout;
  main.querySelectorAll('[data-action="library-layout"]').forEach(button => {
    button.setAttribute("aria-pressed", button.dataset.id === display.layout);
  });
  const filters = byId("status-filters");
  if (!filters.hasChildNodes()) {
    ["全部", ...statuses].forEach(status => {
      const button = document.createElement("button");
      button.type = "button";
      button.dataset.action = "status-filter";
      button.dataset.id = status;
      if (statusCodes[status]) button.dataset.watchStatus = statusCodes[status];
      button.append(status, document.createElement("span"));
      filters.append(button);
    });
  }
  filters.querySelectorAll("button").forEach(button => {
    const status = button.dataset.id;
    const count = candidates.filter(show => show.seasons.some(season => matchesSeason(season, status)) ||
      (!show.seasons.length && status === "全部" && !filter.year && !filter.quarter && !filter.type && !filter.rating)).length;
    button.querySelector("span").textContent = count;
    button.setAttribute("aria-pressed", status === filter.status);
  });
  const form = byId("filter-form");
  const fields = form.elements;
  fields.title.value = filter.title;
  const yearInput = form.querySelector("[data-library-year]");
  yearInput.name = filteringFinished ? "finishedYear" : "year";
  yearInput.value = year;
  form.querySelector("[data-library-year-label]").textContent = filteringFinished ? "看完年份" : "播出年份";
  fields.quarter.innerHTML = options(quarters, filter.quarter, "全部");
  const types = new Set(library.flatMap(show => show.seasons.map(season => season.type)).filter(Boolean));
  if (filter.type) types.add(filter.type);
  fields.type.innerHTML = options([...types].sort(), filter.type, "全部");
  fields.rating.innerHTML = options(ratings, filter.rating, "全部");
  updateLibraryFilterColors(form);
  byId("library-groups").replaceChildren(...groups);
  const empty = byId("library-empty");
  empty.hidden = groups.length > 0;
  if (!groups.length) empty.textContent = quotes.emptyLibrary;
}

export function updateLibraryFilterColors(form) {
  const { quarter, type, rating } = form.elements;
  quarter.dataset.filterQuarter = anilistQuarters[quarter.value]?.toLowerCase() ?? "";
  type.dataset.filterType = type.value ? (typeTones[type.value.toUpperCase()] ?? "other") : "";
  rating.dataset.ratingValue = rating.value;
}

function renderProgressMeter(container, season, title) {
  const progress = container.querySelector("[data-season-progress]");
  const hasTotal = season.total > 0;
  const track = container.querySelector("[data-progress-track]");
  track.hidden = !hasTotal;
  progress.max = hasTotal ? season.total : 1;
  progress.value = watchedCount(season);
  progress.style.setProperty("--episodes", progress.max);
  progress.setAttribute("aria-label", `${title}觀看進度`);
  const progressLabel = progressText(season);
  const marker = container.querySelector("[data-episode-marker]");
  marker.hidden = !hasTotal || !progress.value;
  marker.textContent = progress.value;
  if (!marker.hidden) {
    track.style.setProperty("--position", `${100 * (progress.value - 0.5) / progress.max}%`);
  }
  container.querySelector("[data-progress-label]").textContent = hasTotal ? season.total : progressLabel;
  return progressLabel;
}

function renderSeasonProgress(container, season, title) {
  const progressLabel = renderProgressMeter(container, season, title);
  const progress = container.querySelector("[data-season-progress]");
  const button = progress.closest("button");
  const details = container.querySelector("[data-season-details]");
  details.id = `season-details-${season.id}`;
  details.hidden = !expandedSeasons.has(season.id);
  button.setAttribute("aria-controls", details.id);
  button.setAttribute("aria-expanded", String(!details.hidden));
  const remaining = season.total > 0 ? `，剩餘 ${progress.max - progress.value} 集` : "";
  button.title = `${progressLabel}${remaining}，點擊查看觀看紀錄`;
  button.setAttribute("aria-label", `${title}，${progressLabel}${remaining}，本季觀看紀錄`);

  const firstDate = season.firstWatchDate;
  const lastDate = season.status === statusLabels.finished ? season.lastWatchDate : undefined;
  container.querySelector("[data-watch-dates]").hidden = !firstDate;
  container.querySelector("[data-watch-separator]").textContent = lastDate ? "-" : " -";
  for (const [selector, date] of [["[data-watch-start]", firstDate], ["[data-watch-end]", lastDate]]) {
    const time = container.querySelector(selector);
    time.textContent = date?.replaceAll("-", "/") ?? "";
    if (date) time.dateTime = date;
  }
}

function renderSeasonLogs(container, season) {
  const details = container.querySelector("[data-season-details]");
  const status = details.querySelector("[data-log-status]");
  status.hidden = Boolean(season.logs);
  status.textContent = season.logLoadError || quotes.loading;
  details.querySelector("[data-log-actions]").hidden = !season.logs;
  const rows = [...(season.logs ?? [])].sort((a, b) => a.number - b.number).map(log => {
    const row = cloneTemplate("log-row");
    row.cells[0].textContent = `第 ${log.number} 集`;
    row.cells[1].textContent = log.title || "—";
    row.cells[2].textContent = log.date;
    setButtonIds(row, log.number);
    return row;
  });
  details.querySelector("tbody").replaceChildren(...rows);
  details.querySelector("[data-log-table]").hidden = rows.length === 0;
  const empty = details.querySelector("[data-log-empty]");
  empty.textContent = quotes.unwatched;
  empty.hidden = !season.logs || rows.length > 0;
}

export function updateLibrarySummary() {
  main.querySelectorAll("details[data-show-id]").forEach(group => {
    if (group.open) expandedShows.add(group.dataset.showId);
    else expandedShows.delete(group.dataset.showId);
  });
  const seasons = library.flatMap(show => show.seasons);
  const isFinished = season => season.status === statusLabels.finished;
  const finished = seasons.filter(isFinished).length;
  const finishedShows = library.filter(show => show.seasons.some(isFinished)).length;
  const watched = seasons.reduce((count, season) => count + watchedCount(season), 0);
  const rank = Math.min(Math.floor(finished / 10), achievementTitles.length - 1);
  const title = finished >= 500 ? "轉生者" : achievementTitles[rank];
  document.querySelector("#achievement").textContent = `${title}，`;
  document.querySelector("#achievement-summary").textContent = `已看完${finishedShows}部動畫，共${finished}季，${watched}集。`;
}

function updateWatchDates(season, logs = season.logs) {
  const dates = logs.map(log => log.date).filter(Boolean).sort();
  season.firstWatchDate = dates[0];
  season.lastWatchDate = dates.at(-1);
}

async function withSeasonWrite(season, render, operation) {
  if (pendingSeasonWrites.has(season.id)) throw new Error(quotes.saving);
  if (season.seasonStatusId == null) throw new Error("找不到本季的資料庫 ID");
  pendingSeasonWrites.add(season.id);
  render();
  try {
    await operation();
  } finally {
    pendingSeasonWrites.delete(season.id);
    render();
  }
}

function reportWrite(promise) {
  promise.catch(error => notify(error.message));
}

function watchContext(season) {
  const show = library.find(item => item.seasons.includes(season));
  const previous = season.status;
  const lastDate = show.seasons.map(s => s.lastWatchDate).filter(Boolean).sort().at(-1);
  const before = collectionSnapshot(library);
  return (added, todayAdded, batch) => watchMessage({
    show, previous, lastDate, added, todayAdded, batch,
    finished: season.status === statusLabels.finished,
    cleared: before.waiting && !collectionSnapshot(library).waiting,
  });
}

async function addWatchLog(season, values, onAdded = () => "又看了一集") {
  const path = `/seasons/${season.seasonStatusId}/episodes`;
  const messageFor = watchContext(season);
  const result = await writeLibrary(path, "POST", {
    episode: values.number, title: values.title, watch_date: values.date,
  });
  if (result.episode_log_id == null) throw new Error(`${quotes.saveFailed} 無法儲存觀看紀錄`);
  if (result.res) {
    season.logs.push({ id: result.episode_log_id, number: result.episode, title: result.title, date: result.watch_date });
  } else {
    season.logs = (await fetchLibraryRows(path)).map(libraryLog);
  }
  updateWatchDates(season);
  try {
    const [current] = await fetchLibraryRows(`/season/resolve?season_id=${season.seasonStatusId}`);
    if (current) season.status = statusLabels[current.status] ?? season.status;
  } catch {
    return "觀看紀錄已儲存，請重新載入以確認觀看狀態";
  }
  if (!result.res) return quotes.duplicateLog;
  return await messageFor(1, Number(result.watch_date === dateToday()), false)
    || (season.status === statusLabels.finished ? quotes.finished : onAdded());
}

async function finishSeason(season, render) {
  if (pendingSeasonWrites.has(season.id)) return;
  if (season.seasonStatusId == null) { notify("找不到本季的資料庫 ID"); return; }
  pendingSeasonWrites.add(season.id);
  render();

  const path = `/seasons/${season.seasonStatusId}/episodes`;
  const localLogs = new Map((season.logs ?? []).map(log => [log.number, log]));
  const watchDate = dateToday();
  const messageFor = watchContext(season);
  let added = 0, todayAdded = 0;
  let recorded;
  let message;
  try {
    await seasonLogRequests.get(season)?.catch(() => {});
    recorded = new Map((await fetchLibraryRows(path)).map(row => [row.episode, libraryLog(row)]));
    for (let episode = 1; episode <= season.total; episode++) {
      if (recorded.has(episode)) continue;
      const existing = localLogs.get(episode);
      const result = await writeLibrary(path, "POST", {
        episode, title: existing?.title || undefined, watch_date: existing?.date || watchDate,
      });
      if (result.episode_log_id == null) throw new Error(`${quotes.saveFailed} 無法儲存第 ${episode} 集`);
      if (result.res) {
        added++;
        if (result.watch_date === watchDate) todayAdded++;
        recorded.set(episode, { id: result.episode_log_id, number: episode, title: result.title, date: result.watch_date });
      } else {
        const rows = await fetchLibraryRows(path);
        rows.forEach(row => recorded.set(row.episode, libraryLog(row)));
        if (!recorded.has(episode)) throw new Error(`找不到第 ${episode} 集的觀看紀錄`);
      }
      season.status = statusLabels.watching;
    }
    await patchSeason(season, { status: "finished" });
    season.status = statusLabels.finished;
    message = (added && await messageFor(added, todayAdded, true)) || finishMessage();
  } catch (error) {
    message = `未能完成整季補登：${error.message}。已儲存的集數會保留。`;
  } finally {
    if (recorded) {
      season.logs = [...recorded.values(), ...[...localLogs.values()].filter(log => !recorded.has(log.number))];
      updateWatchDates(season, [...recorded.values()]);
    }
    pendingSeasonWrites.delete(season.id);
    save(message, render);
  }
}

function editShow(show, render) {
  openEditor("編輯作品",
    field("中文片名", textInput("title", show.title)) +
    field("日文片名", textInput("japanese", show.japanese)) +
    field("英文片名", textInput("english", show.english)), async data => {
      const title = data.title.trim();
      if (!title) return "請輸入作品名稱。";
      if (show.animeId == null) return "找不到作品的資料庫 ID。";
      const titles = { title, japanese: data.japanese.trim(), english: data.english.trim() };
      const result = await writeLibrary(`/anime/${show.animeId}`, "PATCH", {
        title, title_jp: titles.japanese, title_en: titles.english,
      });
      if (result.status !== "anime updated successfully") throw new Error(`${quotes.saveFailed} 無法更新作品`);
      Object.assign(show, titles);
      save(quotes.saved, render);
    });
}

function editSeason(season, render) {
  const types = [...new Set(["TV", "劇場版", "OVA", "特別篇", season.type].filter(Boolean))];
  openEditor("編輯本季",
    field("季別或名稱", textInput("title", season.title, "例如第 2 季")) +
    field("日文片名", textInput("japanese", season.japanese)) +
    field("英文片名", textInput("english", season.english)) +
    field("作品類型", select("type", types, season.type, season.type ? undefined : "未設定")) +
    field("播出年份", textInput("year", season.year, "", "number")) +
    field("播出季度", select("quarter", quarters, season.quarter, "未設定")) +
    field("總集數", textInput("total", season.total, "未知時留空", "number")), async data => {
      if (!data.title.trim()) return "請輸入季別或名稱。";
      const total = data.total ? Number(data.total) : null;
      const exceedsTotal = season.logs ? season.logs.some(log => log.number > total) : season.highestEpisode > total;
      if (total != null && (!Number.isInteger(total) || total < 1 || total > 999 || exceedsTotal)) {
        return "總集數須介於 1 至 999，且不能少於已記錄的最高集數。";
      }
      const values = {
        title: data.title.trim(), japanese: data.japanese.trim(), english: data.english.trim(),
        type: data.type, year: data.year || null, quarter: data.quarter, total,
      };
      await withSeasonWrite(season, render, async () => {
        if (total !== season.total) await loadSeasonLogs(season);
        await patchSeason(season, {
          season_title: values.title, season_title_jp: values.japanese || null,
          season_title_en: values.english || null, type: values.type || undefined,
          air_year: values.year, air_season: anilistQuarters[values.quarter]?.toLowerCase() ?? "",
          total_episodes: values.total,
        });
        Object.assign(season, values);
        notify(quotes.saved);
      });
    });
}

function editLog(season, log, render) {
  openEditor(log ? "編輯觀看紀錄" : "補登集數",
    field("集數", textInput("number", log?.number ?? nextEpisode(season), "", "number")) +
    field("單集標題", textInput("title", log?.title)) +
    field("觀看日期", textInput("date", log?.date ?? dateToday(), "", "date")), async data => {
      const number = Number(data.number);
      if (!Number.isInteger(number) || number < 1 || number > 999 || (season.total != null && number > season.total)) return "請輸入有效集數。";
      if (season.logs.some(existing => existing !== log && existing.number === number)) return "這一集已經有觀看紀錄。";
      const values = { number, date: data.date || dateToday(), title: data.title.trim() };
      await withSeasonWrite(season, render, async () => {
        if (log) {
          if (log.id == null) throw new Error("找不到觀看紀錄的資料庫 ID");
          const result = await writeLibrary(`/episodes/${log.id}`, "PATCH", {
            episode: values.number, episode_title: values.title, watch_date: values.date,
          });
          if (!result.res) throw new Error(`${quotes.saveFailed} 無法更新觀看紀錄`);
          Object.assign(log, values);
          updateWatchDates(season);
          notify(quotes.saved);
        } else notify(await addWatchLog(season, values));
      });
    });
}

export function handleLibraryAction(button, render, findSeasons) {
  const { action: kind, id } = button.dataset;
  const seasonId = button.closest("[data-season-id]")?.dataset.seasonId;
  const showId = button.closest("[data-show-id]")?.dataset.showId;
  const show = library.find(item => item.id === showId);
  const season = show?.seasons.find(item => item.id === seasonId);
  const targetShow = library.find(item => item.id === id);
  const log = season?.logs?.find(item => item.number === Number(id));
  if (show?.deleting || targetShow?.deleting || (season && pendingSeasonWrites.has(season.id))) return;
  if ((kind === "increment" || kind === "finish") && (!season || isUpcoming(season))) return;
  switch (kind) {
    case "library-layout":
      closeLibraryDrawer();
      display.layout = id;
      render();
      break;
    case "close-library": closeLibraryDrawer(true); break;
    case "open-library":
    case "select-library-season":
      if (kind === "open-library" && display.showId === showId) {
        closeLibraryDrawer(true);
        break;
      }
      display.showId = showId;
      display.seasonId = seasonId;
      render();
      byId("library-drawer").querySelector(kind === "open-library" ? ".drawer-close" : '[aria-current="true"]')
        ?.focus({ preventScroll: true });
      if (kind === "select-library-season") revealSeasonEditor();
      break;
    case "status-filter": applyLibraryFilter({ status: id }); render(); break;
    case "toggle-season-details": {
      const details = button.closest("[data-season-id]").querySelector("[data-season-details]");
      details.hidden = !details.hidden;
      button.setAttribute("aria-expanded", String(!details.hidden));
      if (details.hidden) {
        expandedSeasons.delete(seasonId);
      } else {
        expandedSeasons.add(seasonId);
        if (!season.logs && !seasonLogRequests.has(season)) {
          delete season.logLoadError;
          details.querySelector("[data-log-status]").textContent = quotes.loading;
          loadSeasonLogs(season).catch(error => {
            season.logLoadError = `無法載入觀看紀錄（${error.message}）。請收合後重新開啟。`;
          }).finally(() => {
            const restoreFocus = document.activeElement === button;
            render();
            if (restoreFocus) {
              byId(details.id)?.closest("[data-season-id]")
                .querySelector(".season-progress")?.focus({ preventScroll: true });
            }
          });
        }
      }
      break;
    }
    case "increment": {
      reportWrite(withSeasonWrite(season, render, async () => {
        await loadSeasonLogs(season);
        const number = nextEpisode(season);
        if (season.total != null && number > season.total) { notify(quotes.noMoreEpisodes); return; }
        notify(await addWatchLog(season, { number, title: "", date: dateToday() }, incrementMessage));
      }));
      break;
    }
    case "finish":
      confirm("整季看完", "將以今天的日期補登剩餘集數，既有觀看紀錄會保留。", "標記為看完",
        () => finishSeason(season, render), false);
      break;
    case "edit-show": editShow(targetShow, render); break;
    case "find-seasons": findSeasons(targetShow); break;
    case "edit-season": editSeason(season, render); break;
    case "add-log": editLog(season, undefined, render); break;
    case "edit-log": editLog(season, log, render); break;
    case "delete-show": {
      const logs = targetShow.seasons.reduce((sum, entry) => sum + watchedCount(entry), 0);
      const titles = targetShow.seasons.map(entry => entry.title).join("、");
      confirm(`刪除《${targetShow.title}》？`, `將刪除這部作品、${targetShow.seasons.length} 個季度或條目${titles ? `（${titles}）` : ""}及 ${logs} 筆觀看紀錄。`, "刪除作品", () => {
        reportWrite(deleteShow(targetShow, render));
      });
      break;
    }
    case "delete-season":
      confirm(`刪除《${show.title}》${season.title}？`, `將一併刪除本季的 ${watchedCount(season)} 筆觀看紀錄。`, "刪除本季", () => {
        reportWrite(withSeasonWrite(season, render, async () => {
          await deleteLibraryItem(`/seasons/${season.seasonStatusId}`,
            status => status === "season status deleted successfully", "無法刪除本季");
          const before = collectionSnapshot(library);
          show.seasons = show.seasons.filter(item => item !== season);
          if (show.cover === season.cover) {
            show.cover = [...show.seasons].sort((a, b) => (a.seasonStatusId ?? Infinity) - (b.seasonStatusId ?? Infinity))[0]?.cover;
          }
          savedOwners.delete(season.id);
          notify(collectionMessage(before, library) || quotes.deleteSeason);
        }));
      });
      break;
    case "delete-log":
      confirm(`刪除第 ${log.number} 集紀錄？`, `將移除《${show.title}》${season.title}第 ${log.number} 集的觀看紀錄，並重新計算進度。`, "刪除紀錄", () => {
        reportWrite(withSeasonWrite(season, render, async () => {
          if (log.id == null) throw new Error("找不到觀看紀錄的資料庫 ID");
          await deleteLibraryItem(`/episodes/${log.id}`,
            status => status === "episode log deleted successfully", "無法刪除觀看紀錄");
          season.logs = season.logs.filter(item => item !== log);
          updateWatchDates(season);
          if (season.status === statusLabels.finished && (!season.total || season.logs.length < season.total)) {
            try {
              await patchSeason(season, { status: "watching" });
              season.status = statusLabels.watching;
            } catch {
              throw new Error("觀看紀錄已刪除，但觀看狀態未能更新，請手動調整");
            }
          }
          notify(quotes.deleteLog);
        }));
      });
      break;
  }
}

async function deleteShow(show, render) {
  if (show.animeId == null) throw new Error("找不到作品的資料庫 ID");
  if (show.deleting || show.deleted) return;
  if (show.seasons.some(season => pendingSeasonWrites.has(season.id))) throw new Error(quotes.saving);
  show.deleting = true;
  try {
    await deleteLibraryItem(`/anime/${show.animeId}`,
      status => status?.endsWith(" was deleted successfully"), "無法刪除作品");
    const before = collectionSnapshot(library);
    show.deleted = true;
    library = library.filter(item => item !== show);
    show.seasons.forEach(season => savedOwners.delete(season.id));
    save(collectionMessage(before, library) || quotes.deleteShow, render);
  } finally {
    show.deleting = false;
  }
}

export async function handleLibraryChange(control, render) {
  const group = control.closest("[data-show-id]");
  const show = library.find(item => item.id === group.dataset.showId);
  const { seasonId } = control.closest("[data-season-id]").dataset;
  const season = show.seasons.find(item => item.id === seasonId);
  const isStatus = control.hasAttribute("data-season-status");
  if (show.deleting || pendingSeasonWrites.has(season.id)) return;
  if (season.seasonStatusId == null) {
    render();
    notify("找不到本季的資料庫 ID");
    return;
  }
  const value = control.value;
  const fields = isStatus ? { status: statusCodes[value] } : { rate: value === "" ? -1 : Number(value) };
  pendingSeasonWrites.add(season.id);
  render();
  try {
    const previous = season.status;
    const before = collectionSnapshot(library);
    await patchSeason(season, fields);
    season[isStatus ? "status" : "rating"] = value;
    if (!isStatus) notify(ratingMessage(fields.rate, show.title || season.title || "無名作品"));
    else {
      const special = statusMessage(show, previous, value, season.addedAt);
      notify(special || collectionMessage(before, library)
        || (fields.status === "quit" ? quotes.quit : fields.status === "finished" ? quotes.finished : quotes.saved));
    }
  } catch (error) {
    notify(error.message);
  } finally {
    pendingSeasonWrites.delete(season.id);
    render();
  }
  const field = isStatus ? "data-season-status" : "data-season-rating";
  const updatedControl = main.querySelector(`[data-season-id="${CSS.escape(seasonId)}"] [${field}]`);
  const summary = main.querySelector(`[data-show-id="${CSS.escape(show.id)}"] summary`);
  (updatedControl || summary || main.querySelector('[data-action="status-filter"][aria-pressed="true"]'))?.focus();
}
