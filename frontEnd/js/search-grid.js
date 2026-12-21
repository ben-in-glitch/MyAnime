/**
 * Poster grid interactions in the Explore view.
 * Scroll the season timeline, update navigation arrows, and preview titles.
 */

import { byId, hideCoverPreview } from "./ui.js";

export function inPosterGrid(card) {
  return Boolean(card.closest('#search-results[data-layout="grid"]'));
}

export function updateSeriesHeading(card) {
  const title = card.querySelector("[data-title-zh]").textContent;
  card.querySelector("[data-series-title]").textContent = title;
  for (const language of ["ja", "en"]) {
    const source = card.querySelector(`[data-title-${language}]`);
    const subtitle = card.querySelector(`.preview-titles [lang="${language}"]`);
    subtitle.textContent = source.textContent;
    subtitle.hidden = source.hidden;
  }
  card.querySelector("[data-import-form]").setAttribute("aria-label", title + " 系列作品");
}

function updateArrows(track) {
  const form = track.closest(".preview-body");
  form.querySelector('[data-scroll="-1"]').disabled = track.scrollLeft <= 1;
  form.querySelector('[data-scroll="1"]').disabled =
    track.scrollLeft + track.clientWidth >= track.scrollWidth - 1;
}

export function centerTimeline(card) {
  if (!card.isConnected || !card.open) return;
  centerTrack(card.querySelector("[data-timeline]"));
}

export function centerTrack(track) {
  const current = track.querySelector('[aria-current="true"]');
  if (current) {
    track.scrollLeft = current.offsetLeft + (current.offsetWidth - track.clientWidth) / 2;
  }
  updateArrows(track);
}

export function setupTimeline(results) {
  results.addEventListener("click", event => {
    const arrow = event.target.closest("[data-scroll]");
    if (arrow) {
      const track = arrow.closest(".preview-body").querySelector("[data-timeline]");
      track.scrollBy({
        left: Number(arrow.dataset.scroll) * track.clientWidth * 0.8,
        behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth",
      });
    }
  });
  results.addEventListener("wheel", event => {
    if (event.ctrlKey || event.shiftKey) return;
    const track = event.target.closest("[data-timeline]");
    if (!track || track.scrollWidth <= track.clientWidth || Math.abs(event.deltaX) >= Math.abs(event.deltaY)) return;
    // Preserve native horizontal trackpad gestures. Convert vertical wheel units to pixels.
    const unit = event.deltaMode === WheelEvent.DOM_DELTA_LINE ? 18 :
      event.deltaMode === WheelEvent.DOM_DELTA_PAGE ? track.clientWidth : 1;
    event.preventDefault();
    hideCoverPreview();
    track.scrollLeft += event.deltaY * unit;
  }, { passive: false });
  results.addEventListener("scroll", event => {
    if (event.target.matches("[data-timeline]")) updateArrows(event.target);
  }, true);
}

function setupTitlePreview(results) {
  const preview = byId("search-title-preview");
  let timer;
  function hide() {
    clearTimeout(timer);
    preview.hidden = true;
  }

  results.addEventListener("pointerover", event => {
    if (event.pointerType === "touch") return;
    const label = event.target.closest("[data-search-titles] > *, .search-season strong, .poster-open strong, .poster-season");
    if (!label) return;
    hide();
    timer = setTimeout(() => {
      if (!label.isConnected || !label.getClientRects().length) return;
      preview.textContent = label.textContent;
      preview.lang = label.lang || document.documentElement.lang;
      preview.hidden = false;
      const gap = 10;
      const rect = label.getBoundingClientRect();
      const { width, height } = preview.getBoundingClientRect();
      const left = Math.min(rect.left, document.documentElement.clientWidth - width - gap);
      const top = rect.top >= height + 2 * gap ? rect.top - height - gap : rect.bottom + gap;
      preview.style.left = `${Math.max(gap, left)}px`;
      preview.style.top = `${Math.max(gap, Math.min(top, window.innerHeight - height - gap))}px`;
    }, 200);
  });
  results.addEventListener("pointerout", hide);
  document.addEventListener("pointerdown", hide, true);
  document.addEventListener("keydown", hide);
  window.addEventListener("scroll", hide, { capture: true, passive: true });
  window.addEventListener("resize", hide);
}

export function setupSearchGrid() {
  const results = byId("search-results");
  setupTitlePreview(byId("main"));
  const options = document.querySelectorAll("button[data-layout]");
  document.addEventListener("click", event => {
    if (results.dataset.layout !== "grid") return;
    const card = results.querySelector(".search-card[open]");
    if (!card || card.contains(event.target) || event.target.closest(".search-summary, #toast")) return;
    card.open = false;
    hideCoverPreview();
  }, true);

  for (const option of options) {
    option.addEventListener("click", () => {
      if (results.dataset.layout === option.dataset.layout) return;
      results.querySelectorAll(".search-card[open]").forEach(card => { card.open = false; });
      results.dataset.layout = option.dataset.layout;
      options.forEach(button => button.setAttribute("aria-pressed", button === option));
      hideCoverPreview();
    });
  }

  results.addEventListener("click", event => {
    if (results.dataset.layout !== "grid") return;
    const summary = event.target.closest(".search-summary");
    if (summary) {
      hideCoverPreview();
      // Close the old panel before the native summary opens its own form.
      const previous = results.querySelector(".search-card[open]");
      summary.parentElement.classList.toggle("switching", Boolean(previous && previous !== summary.parentElement));
      if (previous && previous !== summary.parentElement) previous.open = false;
    }
  });
  setupTimeline(results);
  window.addEventListener("resize", () => {
    results.querySelectorAll(".search-card[open]").forEach(centerTimeline);
  });
  document.addEventListener("keydown", event => {
    if (event.key !== "Escape" || results.dataset.layout !== "grid") return;
    const card = results.querySelector(".search-card[open]");
    if (!card || card.closest("[hidden]")) return;
    hideCoverPreview();
    card.open = false;
    card.querySelector("summary").focus({ preventScroll: true });
  });
}
