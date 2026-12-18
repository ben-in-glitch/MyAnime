/**
 * Dashboard entry point.
 * Initialize the library and update center, switch views, and handle navigation and scrolling.
 */

import {
  applyLibraryFilter,
  clearLibraryFilters,
  handleLibraryAction,
  handleLibraryChange,
  libraryView,
  loadLibrary,
  updateLibraryFilterColors,
  updateLibrarySummary,
} from "./library.js";
import {
  changeSeasonPage,
  clearSearch,
  explore,
  findSeasons,
  getSeasonalAnime,
  search,
  searchExternalAnime,
  setSeasonFields,
} from "./search.js";
import {
  importSelectedSeasons,
  refreshSearchImports,
  updateImportButton,
} from "./series-preview.js";
import { byId, hideCoverPreview, main, notify } from "./ui.js";
import { setupSearchGrid } from "./search-grid.js";
import { setupLibraryGrid } from "./library-grid.js";
import { setupSeasonUpdates } from "./season-updates.js";

let page = "library";
const isExplorePage = () => page === "explore";
const backToTop = byId("back-to-top");

function scrollToTop(behavior = "auto") {
  window.scrollTo({ top: 0, left: 0, behavior });
  main.querySelector(`[data-view="${page}"] h1`)?.focus({ preventScroll: true });
}

function navigate(next) {
  if (page === "library") applyLibraryFilter();
  page = next;
  render();
  scrollToTop();
}

function render(options) {
  hideCoverPreview();
  updateLibrarySummary();
  document.querySelectorAll("nav button").forEach(button => {
    const current = page === "explore" ? "explore" : "library";
    if (button.dataset.page === current) button.setAttribute("aria-current", "page");
    else button.removeAttribute("aria-current");
  });
  main.querySelectorAll("[data-view]").forEach(view => {
    view.hidden = view.dataset.view !== page;
  });
  const renderView = { explore, library: libraryView }[page];
  renderView(options);
}

document.addEventListener("click", event => {
  const options = event.target.closest(".card-options");
  main.querySelectorAll(".card-options[open]").forEach(menu => {
    if (menu !== options) menu.open = false;
  });
  const button = event.target.closest("button");
  if (!button) return;
  if (options) {
    options.open = false;
    options.querySelector("summary").focus();
  }
  if (button.dataset.page) navigate(button.dataset.page);
  const { action: kind, id } = button.dataset;
  if (!kind) return;

  switch (kind) {
    case "clear-search":
    case "clear-filters":
      if (kind === "clear-filters") clearLibraryFilters();
      else clearSearch();
      render();
      button.form.querySelector("input").focus({ preventScroll: true });
      break;
    case "search-mode":
      search.mode = id;
      render();
      break;
    case "current-season":
      setSeasonFields({ currentQuarter: true });
      break;
    case "season-page":
      changeSeasonPage(Number(id), render, isExplorePage);
      break;
    case "back-to-top":
      scrollToTop(window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth");
      break;
    case "close-preview": {
      const card = button.closest("details");
      card.open = false;
      card.querySelector("summary").focus({ preventScroll: true });
      break;
    }
    default:
      handleLibraryAction(button, render, show => findSeasons(show, navigate, render, isExplorePage));
  }
});

main.addEventListener("keydown", event => {
  if (event.key !== "Escape") return;
  const options = event.target.closest(".card-options[open]");
  if (!options) return;
  options.open = false;
  options.querySelector("summary").focus();
  event.preventDefault();
});

main.addEventListener("submit", event => {
  event.preventDefault();
  const data = new FormData(event.target);
  if (event.target.id === "search-form") {
    const title = String(data.get("title") ?? "").trim();
    if (!title) return;
    Object.assign(search, { title, mode: "search_anime", seriesId: "" });
    searchExternalAnime(title, render, isExplorePage);
  } else if (event.target.id === "season-form") {
    getSeasonalAnime(data.get("year"), data.get("quarter"), render, isExplorePage);
  } else if (event.target.id === "filter-form") {
    applyLibraryFilter(Object.fromEntries(data));
    render();
  } else if (event.target.matches("[data-import-form]")) {
    importSelectedSeasons(event.target, data);
  }
});

main.addEventListener("change", event => {
  const control = event.target;
  if (control.form?.id === "filter-form" && control.matches("select")) {
    updateLibraryFilterColors(control.form);
  }
  if (control.matches("[data-season-status], [data-season-rating]")) {
    handleLibraryChange(control, render);
    return;
  }
  if (control.form?.matches("[data-import-form]")) {
    updateImportButton(control.form);
  }
});

function updateBackToTop() {
  backToTop.hidden = window.scrollY <= 240;
}

window.addEventListener("scroll", updateBackToTop, { passive: true });
updateBackToTop();
setupSearchGrid();
setupLibraryGrid();
setSeasonFields();
render();
async function reloadLibrary() {
  await loadLibrary();
  if (page === "library") render();
  else {
    updateLibrarySummary();
    refreshSearchImports();
  }
}

const initialLoad = reloadLibrary().catch(error => notify(error.message));
setupSeasonUpdates(async () => {
  await initialLoad;
  await reloadLibrary();
});
