import { catalog, filter, inLibrary, library, tracked } from "./library.js";
import { fetchAniListMatch, fetchChineseTitleStages } from "./title-api.js";
import { anilistQuarters, byId, cloneTemplate, meta, save, setCover } from "./ui.js";

export const seriesPreviews = new WeakMap();
let seriesPreviewQueue = Promise.resolve();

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
  }, title);
  const thumbnail = artwork.querySelector("img");
  if (thumbnail) thumbnail.dataset.previewSrc = image?.extraLarge || image?.large || season.previewCover || thumbnail.src;
}

const coverPreview = byId("search-cover-preview");
const searchResults = byId("search-results");
let hoveredCover;

export function hideSearchCoverPreview() {
  coverPreview.hidden = true;
  hoveredCover = undefined;
}

searchResults.addEventListener("pointerover", event => {
  const thumbnail = event.target.closest("img[data-preview-src]");
  if (!thumbnail || event.pointerType === "touch") return;

  hoveredCover = thumbnail;
  coverPreview.src = thumbnail.dataset.previewSrc;
  coverPreview.hidden = false;

  const gap = 12;
  const { top, left, right } = thumbnail.getBoundingClientRect();
  const { width, height } = coverPreview.getBoundingClientRect();
  const maxLeft = document.documentElement.clientWidth - width - gap;
  const maxTop = window.innerHeight - height - gap;
  const preferredLeft = right + gap <= maxLeft ? right + gap : left - width - gap;
  coverPreview.style.left = `${Math.max(gap, Math.min(preferredLeft, maxLeft))}px`;
  coverPreview.style.top = `${Math.max(gap, Math.min(top, maxTop))}px`;
});

searchResults.addEventListener("pointerout", event => {
  if (event.target === hoveredCover) hideSearchCoverPreview();
});

coverPreview.addEventListener("error", () => {
  if (hoveredCover && coverPreview.src !== hoveredCover.src) {
    coverPreview.src = hoveredCover.src;
  } else {
    hideSearchCoverPreview();
  }
});

window.addEventListener("scroll", hideSearchCoverPreview, { passive: true });
window.addEventListener("resize", hideSearchCoverPreview);

function setImportTitles(row, season) {
  row.querySelector("strong").textContent = season.title;
  row.querySelector("input").setAttribute("aria-label", season.title);
  for (const [selector, title] of [
    ["[data-import-title-ja]", season.japanese],
    ["[data-import-title-en]", season.english],
  ]) {
    const label = row.querySelector(selector);
    label.textContent = title || "";
    label.parentElement.hidden = !title || title === season.title;
  }
}

export function populateImport(card, show) {
  const form = card.querySelector("[data-import-form]");
  form.dataset.showId = show.id;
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
  button.textContent = count ? `加入 ${count} 個項目` : "加入清單";
  button.disabled = count === 0;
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

  seriesPreviews.set(card.querySelector("[data-import-form]"), show);
  populateImport(card, show);
  refreshImport(card);

  const seasonsById = new Map(show.seasons.map(season => [season.id, season]));
  const inputs = [...card.querySelectorAll('[data-import-seasons] input[name="season"]')];
  inputs.forEach(input => {
    const season = seasonsById.get(input.value);
    setSearchCover(input.closest("label"), season, season.title);
  });
  const missing = entries
    .filter(entry => !entry.title && !knownTitles.get(entry.id))
    .map(entry => ({ id: entry.id, native: entry.title_jp }));
  for (let start = 0; start < missing.length; start += 50) {
    loadSeriesChineseTitles(card, inputs, seasonsById, missing.slice(start, start + 50));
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
    const { chinese, native, english, romaji } = anime.title;
    const names = [...new Set([chinese, native || romaji, english].filter(Boolean))];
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
      const title = card.dataset.titleJp;
      rows.textContent = "正在比對 AniList 作品…";
      anime.anilistMatch ??= title ? await fetchAniListMatch(title, anime.date) : [null, []];
      const [match, alternatives] = anime.anilistMatch;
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
      card.dataset.resultId = String(match.id);
    }

    rows.textContent = "正在載入系列資訊…";
    await loadSeriesPreview(card, seasonalResults);
    card.dataset.seriesState = "loaded";
  } catch {
    rows.textContent = "載入失敗，請收合後重新展開。";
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

export function importSelectedSeasons(form, data) {
  const source = seriesPreviews.get(form) ?? catalog.find(item => item.id === form.dataset.showId);
  if (!source) return;
  const chosen = new Set(data.getAll("season"));
  const seasons = source.seasons.filter(season => chosen.has(season.id) && !inLibrary(season.id));
  if (!seasons.length) return;
  const existing = library.find(item => item.id === source.id);
  if (existing) existing.seasons.push(...seasons.map(season => tracked(season)));
  else library.push({ ...source, seasons: seasons.map(season => tracked(season)) });
  Object.assign(filter, { title: "", year: "", quarter: "", total: "", rating: "", status: "全部" });
  save(`已加入待看清單，共 ${seasons.length} 個項目`, () => {
    byId("search-results").querySelectorAll("[data-result-id]").forEach(refreshImport);
  });
  form.closest("details").querySelector("summary").focus();
}
