/**
 * Poster grid and detail drawer for the saved library.
 * Build series cards, calculate ratings, and open the selected season for editing.
 */

import {
  byId,
  cloneTemplate,
  disableUpcomingAction,
  hideCoverPreview,
  isUpcoming,
  progressText,
  setButtonIds,
  setCover,
} from "./ui.js";
import { centerTrack, setupTimeline } from "./search-grid.js";
import { isComplete, nextEpisode } from "./poster-season.js";
import { quotes } from "./quotes.js";

export const display = { layout: "grid", showId: null, seasonId: null };

export function revealSeasonEditor() {
  hideCoverPreview();
  const editor = byId("library-season-editor");
  const body = editor.closest(".preview-body");
  const view = body.getBoundingClientRect();
  const card = editor.getBoundingClientRect();
  if (card.top >= view.top && card.bottom <= view.bottom) return;

  // Keep the timeline visible where possible. For tall cards, show the controls first.
  const top = Math.min(card.top - view.top - 8, card.bottom - view.bottom + 8);
  body.scrollBy({
    top,
    behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth",
  });
}

export function closeLibraryDrawer(restoreFocus = false) {
  if (display.showId == null) return;
  const drawer = byId("library-drawer");
  const trigger = byId("library-groups").querySelector('.poster-open[aria-expanded="true"]');
  display.showId = display.seasonId = null;
  drawer.hidden = true;
  drawer.querySelector("[data-season-editor]").replaceChildren();
  drawer.querySelector("[data-timeline]").replaceChildren();
  trigger?.setAttribute("aria-expanded", "false");
  if (restoreFocus) trigger?.focus({ preventScroll: true });
  hideCoverPreview();
}

export function setupLibraryGrid() {
  const drawer = byId("library-drawer");
  setupTimeline(byId("library-results"));
  document.addEventListener("click", event => {
    if (drawer.hidden || drawer.contains(event.target) || event.target.closest("dialog, .poster-open, #toast")) return;
    closeLibraryDrawer();
  }, true);
  document.addEventListener("keydown", event => {
    if (event.key === "Escape" && !event.defaultPrevented && !document.querySelector("dialog[open]")) {
      closeLibraryDrawer(true);
    }
  });
  window.addEventListener("resize", () => {
    if (!drawer.hidden) centerTrack(drawer.querySelector("[data-timeline]"));
  });
}

function setState(container, season, code) {
  const state = container.querySelector(".poster-state");
  state.textContent = season.status;
  state.dataset.watchStatus = code;
}

function hasRating(season) {
  return String(season.rating ?? "").trim() !== "";
}

export function averageRating(seasons) {
  const rated = seasons.filter(hasRating);
  if (!rated.length) return null;
  const total = rated.reduce((sum, season) => sum + Number(season.rating), 0);
  return total / rated.length;
}

export function libraryPoster(show, season, code, pending, loadSeasonLogs) {
  const poster = cloneTemplate("library-poster");
  poster.dataset.showId = show.id;
  const trigger = poster.querySelector(".poster-open");
  trigger.setAttribute("aria-expanded", String(display.showId === show.id));
  trigger.querySelector("strong").textContent = show.title;
  setCover(trigger.querySelector("[data-cover]"), { cover: season?.cover || show.cover }, show.title, season);
  const increment = poster.querySelector(".poster-increment");
  const subtitle = poster.querySelector(".poster-season");
  const rating = poster.querySelector(".poster-rating");
  if (!season) {
    subtitle.textContent = "尚無季度 · 探索續作";
    increment.hidden = rating.hidden = true;
    poster.querySelector(".poster-state").hidden = true;
    poster.querySelector(".season-progress").hidden = true;
    return poster;
  }
  trigger.dataset.seasonId = increment.dataset.seasonId = season.id;
  const name = season.title || show.title;
  const date = [season.year, season.quarter && `${season.quarter}季`].filter(Boolean).join(" ");
  const subtitleName = name.startsWith(show.title) ? name.slice(show.title.length).trim() : name;
  subtitle.textContent = [subtitleName, date, `共 ${show.seasons.length} 部`].filter(Boolean).join(" · ");
  setState(poster, season, code);
  const average = averageRating(show.seasons)?.toFixed(1);
  rating.hidden = average === undefined;
  if (average !== undefined) {
    rating.textContent = `★ ${average}`;
    rating.title = `平均評分 ${average}`;
  }
  if (isUpcoming(season)) {
    disableUpcomingAction(increment);
    return poster;
  }
  const complete = isComplete(season);
  increment.disabled = pending || complete;
  if (complete) increment.textContent = quotes.complete;
  const updateHint = episode => {
    const action = complete ? "全集已看" : episode == null ? "下一個未看集數" : `第 ${episode} 集`;
    increment.title = [name, date, action].filter(Boolean).join(" · ");
    increment.setAttribute("aria-label", complete ? increment.title : `+1 集，${increment.title}`);
  };
  const episode = complete ? null : nextEpisode(season);
  updateHint(episode);
  if (!complete && episode == null) {
    const resolveHint = async () => {
      try {
        await loadSeasonLogs(season);
        updateHint(nextEpisode(season));
      } catch {
        // Keep the generic hint. Clicking +1 retries the read before writing.
      }
    };
    increment.addEventListener("pointerenter", resolveHint);
    increment.addEventListener("focus", resolveHint);
  }
  return poster;
}

export function renderLibraryDrawer(show, seasons, active, row, stats, statusCodes) {
  const drawer = byId("library-drawer");
  const changedShow = drawer.hidden || drawer.dataset.showId !== show.id;
  const body = drawer.querySelector(".preview-body");
  const scrollTop = changedShow ? 0 : body.scrollTop;
  drawer.dataset.showId = show.id;
  drawer.hidden = false;
  byId("library-drawer-title").textContent = show.title;
  for (const [lang, name] of [["ja", show.japanese], ["en", show.english]]) {
    const label = drawer.querySelector(`[lang="${lang}"]`);
    label.hidden = !name || name === show.title;
    label.textContent = name || "";
  }
  drawer.querySelector("[data-library-stats]").textContent = stats;
  setButtonIds(drawer.querySelector(".search-import-actions"), show.id);
  const track = drawer.querySelector("[data-timeline]");
  track.replaceChildren(...seasons.map(season => {
    const item = cloneTemplate("library-season");
    item.dataset.seasonId = season.id;
    item.setAttribute("aria-current", String(active === season));
    const date = [season.year, season.quarter && `${season.quarter}季`].filter(Boolean).join(" ");
    const label = item.querySelector(".timeline-date");
    label.textContent = date || quotes.undated;
    if (!date) label.title = "播出未定";
    const cover = item.querySelector("[data-cover]");
    setCover(cover, season, season.title, season);
    item.querySelector("strong").textContent = season.title;
    item.querySelector(".timeline-meta").textContent = progressText(season);
    const score = item.querySelector(".season-score");
    if (hasRating(season)) {
      score.hidden = false;
      score.textContent = `★ ${season.rating}`;
      score.title = `本季評分 ${season.rating}`;
    }
    setState(item, season, statusCodes[season.status]);
    return item;
  }));
  drawer.querySelector("[data-season-editor]").replaceChildren(row || "尚未加入季度，可使用「探索續作」新增作品。");
  body.scrollTop = scrollTop;
  if (changedShow) drawer.querySelector(".preview-titles").scrollTop = 0;
  centerTrack(track);
}
